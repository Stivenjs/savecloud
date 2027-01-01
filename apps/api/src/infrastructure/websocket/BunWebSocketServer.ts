/**
 * @file Servidor HTTP/WebSocket de Bun con Fastify como router HTTP.
 * Las solicitudes HTTP se delegan a Fastify; Bun valida y actualiza los sockets
 * WebSocket para conservar el transporte nativo.
 */

import type { FastifyInstance, InjectOptions } from "fastify";
import type { AccessSessionRepository } from "@domain/ports/AccessSessionRepository";
import type { CloudInviteRepository } from "@domain/ports/CloudInviteRepository";
import type { ConnectionRepository } from "@domain/ports/ConnectionRepository";
import type { SystemTelemetryProvider } from "@domain/ports/SystemTelemetryProvider";
import type { FastifyWebSocketNotifier } from "@infrastructure/websocket/FastifyWebSocketNotifier";
import { ApplicationError } from "@application/errors/ApplicationError";
import { BroadcastActivityUseCase } from "@application/use-cases/BroadcastActivityUseCase";
import {
  authenticateRequestCredential,
  extractRequestCredential,
  type AuthenticatedRequestIdentity,
} from "@application/use-cases/AuthenticateRequestCredential";

/** Rutas que la API publica para conexiones WebSocket de presencia. */
const WEBSOCKET_PATHS = new Set(["/", "/ws", "/dev", "/dev/ws"]);
/** Rutas dedicadas al streaming en tiempo real de telemetría y logs (solo API Key de host). */
const OBSERVABILITY_WS_PATHS = new Set(["/observability/stream", "/dev/observability/stream"]);
/** Intervalo de push de métricas de sistema y API para suscriptores de observabilidad. */
const OBSERVABILITY_METRICS_INTERVAL_MS = 2000;
/** Intervalo de push de salud de servicios dependientes para suscriptores de observabilidad. */
const OBSERVABILITY_SERVICES_INTERVAL_MS = 10000;
/** Duración de los registros de conexión en el repositorio. */
const CONNECTION_TTL_SECONDS = 24 * 60 * 60;
/** Agrupa los cambios frecuentes de actividad para reducir escrituras de presencia. */
const ACTIVITY_FLUSH_INTERVAL_MS = 250;
/** Respuesta reutilizada para los mensajes de ping de la aplicación. */
const PONG_MESSAGE = '{"type":"PONG"}';

/** Contexto persistente asociado a un socket WebSocket de Bun. */
export interface BunWsSocketData {
  /** Canal lógico del socket: presencia normal o streaming de observabilidad. */
  channel: "presence" | "observability";
  /** Identificador único de esta conexión. */
  connectionId: string;
  /** Usuario autenticado durante el handshake. */
  userId: string;
  /** Identificador opcional del dispositivo emisor. */
  deviceId?: string;
}

/** Campos reconocidos en los mensajes JSON de los clientes WebSocket. */
export interface BunWsIncomingPayload {
  /** Acción solicitada, como `ping` o `broadcast`. */
  action?: string;
  /** Tipo de evento opcional. */
  type?: string;
  /** Identificador del juego activo. */
  gameId?: string;
  /** Nombre del juego activo. */
  gameName?: string;
  /** Usuario declarado como emisor del evento. */
  broadcasterUserId?: string;
}

/** Dependencias necesarias para iniciar el servidor nativo de Bun. */
export interface StartBunServerOptions {
  /** Puerto TCP de escucha. */
  port: number;
  /** Host de escucha, normalmente `0.0.0.0`. */
  host: string;
  /** Aplicación Fastify preparada para resolver solicitudes HTTP. */
  app: FastifyInstance;
  /** Repositorio opcional de presencia y actividad de conexiones. */
  connectionRepository?: ConnectionRepository;
  /** Registro local usado para enviar notificaciones a sockets activos. */
  webSocketNotifier?: FastifyWebSocketNotifier;
  /** Membresías de nube utilizadas para propagar actividad a los clientes locales. */
  cloudInviteRepository?: CloudInviteRepository;
  /** Repositorio requerido para verificar tokens de sesión. */
  accessSessionRepository?: AccessSessionRepository;
  /** Proveedor opcional de telemetría del sistema y logs en tiempo real. */
  systemTelemetryProvider?: SystemTelemetryProvider;
  /** Función opcional para resumir métricas HTTP en la ventana solicitada. */
  summarizeHttpMetrics?: (window: string) => object;
}

/** Estado de juego que se persiste para que las consultas de presencia lo reflejen. */
interface ConnectionActivity {
  lastActivityAt: number;
  activityGameId: string | null;
  activityGameName: string | null;
}

/** Última actividad pendiente de escritura para agrupar heartbeats cercanos. */
interface PendingActivity {
  value: ConnectionActivity;
  timer: ReturnType<typeof setTimeout>;
}

/** Serializa las escrituras por conexión para que un cierre no adelante a su alta. */
function enqueueConnectionOperation(
  operations: Map<string, Promise<void>>,
  connectionId: string,
  operation: () => Promise<void>
): Promise<void> {
  const previous = operations.get(connectionId) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(operation);
  operations.set(connectionId, current);
  void current.then(
    () => {
      if (operations.get(connectionId) === current) operations.delete(connectionId);
    },
    () => {
      if (operations.get(connectionId) === current) operations.delete(connectionId);
    }
  );
  return current;
}

/**
 * Difunde el inicio, cambio o fin de actividad a los miembros de la nube.
 * La persistencia local actualiza presencia; esta notificación independiente
 * es la que permite a los escritorios Docker mostrar el overlay de amistades.
 *
 * @param broadcaster Caso de uso disponible cuando están configurados sus tres adaptadores.
 * @param userId Identidad autenticada del usuario que envió el mensaje.
 * @param gameId Identificador del juego; vacío para indicar que dejó de jugar.
 * @param gameName Nombre mostrado del juego, si está disponible.
 */
function broadcastActivity(
  broadcaster: BroadcastActivityUseCase | null,
  userId: string,
  gameId: string,
  gameName: string
): void {
  if (!broadcaster) return;

  void broadcaster
    .execute({
      broadcasterUserId: userId,
      presenceStatus: gameId ? "playing" : "online",
      gameId: gameId || undefined,
      gameName: gameId ? gameName || gameId : undefined,
    })
    .catch((error: unknown) => {
      console.error("[SaveCloud WS Bun] Error propagando actividad:", error);
    });
}

/** Valida la credencial compartida con el hook HTTP y devuelve identidad + modo de autenticación. */
async function authenticateWebSocketUpgrade(
  request: Request,
  accessSessionRepository?: AccessSessionRepository
): Promise<{ userId: string; deviceId?: string; authMode: AuthenticatedRequestIdentity["authMode"] } | null> {
  const headers = request.headers;
  let identity: AuthenticatedRequestIdentity | null;
  try {
    identity = await authenticateRequestCredential({
      credential: extractRequestCredential(
        headers.get("x-api-key") ?? undefined,
        headers.get("authorization") ?? undefined
      ),
      declaredUserId: headers.get("x-user-id") ?? undefined,
      expectedApiKey: process.env.API_KEY,
      accessSessionRepository,
    });
  } catch (error) {
    if (error instanceof ApplicationError && error.code === "UNAUTHENTICATED") return null;
    throw error;
  }

  if (!identity) return null;
  return {
    userId: identity.userId ?? "host",
    deviceId: headers.get("x-device-id")?.trim() || undefined,
    authMode: identity.authMode,
  };
}

/** Convierte una solicitud Fetch de Bun a la entrada de prueba HTTP de Fastify. */
async function handleHttpRoute(
  req: Request,
  url: URL,
  app: FastifyInstance,
  remoteAddress?: string
): Promise<Response> {
  const headers: Record<string, string> = {};
  req.headers.forEach((value, name) => {
    headers[name] = value;
  });

  const body = req.body === null ? undefined : Buffer.from(await req.arrayBuffer());
  const result = await app.inject({
    method: req.method as InjectOptions["method"],
    url: url.pathname + url.search,
    headers,
    payload: body,
    remoteAddress,
  });

  const responseHeaders = new Headers();
  for (const [name, value] of Object.entries(result.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) responseHeaders.append(name, item);
    } else {
      responseHeaders.set(name, String(value));
    }
  }

  return new Response(result.rawPayload as unknown as BodyInit, {
    status: result.statusCode,
    headers: responseHeaders,
  });
}

/**
 * Inicia Bun.serve para HTTP y WebSocket, compartiendo la autenticación con Fastify.
 * En despliegues Docker, los mensajes `broadcast` actualizan presencia y se
 * difunden a los miembros conectados para activar sus notificaciones de overlay.
 *
 * @param options Puerto, adaptadores de persistencia, autenticación y notificación.
 */
export async function startBunServer(options: StartBunServerOptions): Promise<void> {
  const {
    port,
    host,
    app,
    connectionRepository,
    webSocketNotifier,
    cloudInviteRepository,
    accessSessionRepository,
    systemTelemetryProvider,
    summarizeHttpMetrics,
  } = options;
  const bunApi = (globalThis as unknown as { Bun?: typeof import("bun") }).Bun;
  if (!bunApi) throw new Error("[BunWebSocketServer] Bun runtime no detectado en el entorno global.");

  await app.ready();

  const connectionOperations = new Map<string, Promise<void>>();
  const pendingActivities = new Map<string, PendingActivity>();
  const observabilityCleanups = new Map<string, () => void>();
  const activityBroadcaster =
    connectionRepository && webSocketNotifier && cloudInviteRepository
      ? new BroadcastActivityUseCase(cloudInviteRepository, connectionRepository, webSocketNotifier)
      : null;

  const persistActivity = (connectionId: string, activity: ConnectionActivity): Promise<void> => {
    if (!connectionRepository) return Promise.resolve();
    return enqueueConnectionOperation(connectionOperations, connectionId, () =>
      connectionRepository.setConnectionActivity(connectionId, activity)
    );
  };

  bunApi.serve<BunWsSocketData>({
    port,
    hostname: host,
    maxRequestBodySize: 2 * 1024 * 1024,
    async fetch(request, server) {
      const url = new URL(request.url);
      const isWebSocketUpgrade = request.headers.get("upgrade")?.toLowerCase() === "websocket";

      if (isWebSocketUpgrade) {
        const isObservabilityStream = OBSERVABILITY_WS_PATHS.has(url.pathname);
        if (!isObservabilityStream && !WEBSOCKET_PATHS.has(url.pathname)) {
          return new Response("Not Found", { status: 404 });
        }

        const identity = await authenticateWebSocketUpgrade(request, accessSessionRepository);
        if (!identity) return new Response("No autorizado.", { status: 401 });

        if (isObservabilityStream) {
          if (identity.authMode !== "api-key") {
            return new Response("Solo el anfitrión de la nube puede acceder a observabilidad.", { status: 403 });
          }
          if (!systemTelemetryProvider) {
            return new Response("Telemetría de sistema no habilitada.", { status: 503 });
          }
          const upgraded = server.upgrade(request, {
            data: {
              channel: "observability",
              connectionId: crypto.randomUUID(),
              userId: identity.userId,
              deviceId: identity.deviceId,
            },
          });
          return upgraded ? undefined : new Response("No se pudo actualizar la conexión.", { status: 400 });
        }

        if (!request.headers.get("x-user-id")?.trim() && identity.authMode === "api-key") {
          return new Response("No autorizado.", { status: 401 });
        }

        const upgraded = server.upgrade(request, {
          data: {
            channel: "presence",
            connectionId: crypto.randomUUID(),
            userId: identity.userId,
            deviceId: identity.deviceId,
          },
        });
        return upgraded ? undefined : new Response("No se pudo actualizar la conexión.", { status: 400 });
      }

      const remoteAddress = server.requestIP(request)?.address;
      return handleHttpRoute(request, url, app, remoteAddress);
    },
    websocket: {
      perMessageDeflate: true,
      open(socket) {
        const { channel, connectionId, userId, deviceId } = socket.data;
        if (channel === "observability" && systemTelemetryProvider) {
          const safeSend = (payload: object): void => {
            try {
              socket.send(JSON.stringify(payload));
            } catch {
              // Socket ya cerrado; la limpieza correrá en close().
            }
          };

          const pushMetricsAndApi = (): void => {
            safeSend({
              type: "SYSTEM_METRICS",
              data: systemTelemetryProvider.getSystemMetrics(),
            });
            if (summarizeHttpMetrics) {
              safeSend({
                type: "API_SUMMARY",
                data: {
                  ...summarizeHttpMetrics("15m"),
                  websocket: {
                    activeConnections: webSocketNotifier?.getActiveConnectionCount() ?? 0,
                    scope: "api_process",
                  },
                },
              });
            }
          };

          const pushServices = (): void => {
            void systemTelemetryProvider
              .getServicesHealth(false)
              .then((snapshot) => {
                safeSend({
                  type: "SERVICE_HEALTH",
                  data: snapshot,
                });
              })
              .catch(() => undefined);
          };

          // Backfill inicial inmediato al conectar.
          pushMetricsAndApi();
          pushServices();
          safeSend({
            type: "LOG_BACKFILL",
            entries: systemTelemetryProvider.getRecentLogs(150),
          });

          const unsubscribeLogs = systemTelemetryProvider.subscribeLogs((entry) => {
            safeSend({
              type: "LOG_ENTRY",
              entry,
            });
          });
          const metricsTimer = setInterval(pushMetricsAndApi, OBSERVABILITY_METRICS_INTERVAL_MS);
          const servicesTimer = setInterval(pushServices, OBSERVABILITY_SERVICES_INTERVAL_MS);

          observabilityCleanups.set(connectionId, () => {
            clearInterval(metricsTimer);
            clearInterval(servicesTimer);
            unsubscribeLogs();
          });
          return;
        }

        webSocketNotifier?.registerSocket(connectionId, socket, userId);

        if (connectionRepository) {
          const expiresAt = Math.floor(Date.now() / 1000) + CONNECTION_TTL_SECONDS;
          void enqueueConnectionOperation(connectionOperations, connectionId, () =>
            connectionRepository.saveConnection(connectionId, userId, expiresAt, deviceId)
          ).catch((error: unknown) => {
            console.error("[SaveCloud WS Bun] Error registrando conexión:", error);
          });
        }
      },
      message(socket, message) {
        let payload: BunWsIncomingPayload;
        try {
          payload = JSON.parse(typeof message === "string" ? message : message.toString()) as BunWsIncomingPayload;
        } catch {
          return;
        }
        if (payload === null || typeof payload !== "object") return;

        if (payload.action === "ping") {
          socket.send(PONG_MESSAGE);
          return;
        }
        if (socket.data.channel === "observability") {
          if (payload.action === "refresh_services" && systemTelemetryProvider) {
            void systemTelemetryProvider
              .getServicesHealth(true)
              .then((snapshot) => {
                socket.send(JSON.stringify({ type: "SERVICE_HEALTH", data: snapshot }));
              })
              .catch(() => undefined);
          }
          return;
        }
        if (payload.action !== "broadcast" || !connectionRepository) return;

        const gameId = payload.gameId?.trim() ?? "";
        const gameName = payload.gameName?.trim() ?? "";
        const activity: ConnectionActivity = {
          lastActivityAt: Date.now(),
          activityGameId: gameId || null,
          activityGameName: gameId ? gameName || gameId : null,
        };
        const { connectionId } = socket.data;
        broadcastActivity(activityBroadcaster, socket.data.userId, gameId, gameName);
        const pending = pendingActivities.get(connectionId);
        if (pending) {
          pending.value = activity;
          return;
        }

        const timer = setTimeout(() => {
          const latest = pendingActivities.get(connectionId);
          if (!latest) return;
          pendingActivities.delete(connectionId);
          void persistActivity(connectionId, latest.value).catch((error: unknown) => {
            console.error("[SaveCloud WS Bun] Error actualizando actividad:", error);
          });
        }, ACTIVITY_FLUSH_INTERVAL_MS);
        pendingActivities.set(connectionId, { value: activity, timer });
      },
      close(socket) {
        const { channel, connectionId } = socket.data;
        if (channel === "observability") {
          const cleanup = observabilityCleanups.get(connectionId);
          if (cleanup) {
            observabilityCleanups.delete(connectionId);
            cleanup();
          }
          return;
        }

        webSocketNotifier?.unregisterSocket(connectionId);
        const pending = pendingActivities.get(connectionId);
        if (pending) {
          clearTimeout(pending.timer);
          pendingActivities.delete(connectionId);
          void persistActivity(connectionId, pending.value).catch((error: unknown) => {
            console.error("[SaveCloud WS Bun] Error actualizando actividad al cerrar:", error);
          });
        }
        if (connectionRepository) {
          void enqueueConnectionOperation(connectionOperations, connectionId, () =>
            connectionRepository.deleteConnection(connectionId)
          ).catch((error: unknown) => {
            console.error("[SaveCloud WS Bun] Error eliminando conexión:", error);
          });
        }
      },
    },
  });

  console.info(`[SaveCloud API] Bun HTTP/WS server listening on http://${host}:${port}`);
}
