import type { FastifyInstance, FastifyRequest } from "fastify";
import { ApplicationError } from "@application/errors/ApplicationError";
import type { ServerLogLevel, SystemTelemetryProvider } from "@domain/ports/SystemTelemetryProvider";

const ALLOWED_LOG_LEVELS = new Set<ServerLogLevel>(["debug", "info", "warn", "error"]);

function assertHostApiKey(request: FastifyRequest): void {
  if (request.scAuthMode !== "api-key") {
    throw new ApplicationError("FORBIDDEN", "Solo el anfitrión de la nube puede consultar la telemetría global.");
  }
}

export async function registerObservabilityRoutes(
  app: FastifyInstance,
  summarizeMetrics: (window: string) => object,
  getActiveWebSocketConnectionCount?: () => number,
  systemTelemetryProvider?: SystemTelemetryProvider
): Promise<void> {
  app.get<{ Querystring: { window?: string } }>("/observability/desktop/summary", async (request, reply) => {
    assertHostApiKey(request);
    const window = request.query.window ?? "15m";
    const summary = summarizeMetrics(window);
    const activeConnections = getActiveWebSocketConnectionCount?.() ?? null;
    return reply.send({
      ...summary,
      websocket: {
        activeConnections,
        scope: activeConnections === null ? "unavailable" : "api_process",
      },
    });
  });

  app.get("/observability/system", async (request, reply) => {
    assertHostApiKey(request);
    if (!systemTelemetryProvider) {
      throw new ApplicationError("SERVICE_UNAVAILABLE", "La telemetría de sistema no está habilitada en este runtime.");
    }
    return reply.send(systemTelemetryProvider.getSystemMetrics());
  });

  app.get<{ Querystring: { refresh?: string } }>("/observability/services", async (request, reply) => {
    assertHostApiKey(request);
    if (!systemTelemetryProvider) {
      throw new ApplicationError(
        "SERVICE_UNAVAILABLE",
        "El monitoreo de servicios no está habilitado en este runtime."
      );
    }
    const forceRefresh = request.query.refresh === "true" || request.query.refresh === "1";
    const snapshot = await systemTelemetryProvider.getServicesHealth(forceRefresh);
    return reply.send(snapshot);
  });

  app.get<{ Querystring: { limit?: string; level?: string } }>("/observability/logs", async (request, reply) => {
    assertHostApiKey(request);
    if (!systemTelemetryProvider) {
      throw new ApplicationError("SERVICE_UNAVAILABLE", "El visor de logs no está habilitado en este runtime.");
    }
    const parsedLimit = Number(request.query.limit ?? 200);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 1000) : 200;
    const rawLevel = request.query.level?.toLowerCase() as ServerLogLevel | undefined;
    const minLevel = rawLevel && ALLOWED_LOG_LEVELS.has(rawLevel) ? rawLevel : undefined;
    return reply.send({
      entries: systemTelemetryProvider.getRecentLogs(limit, minLevel),
    });
  });
}
