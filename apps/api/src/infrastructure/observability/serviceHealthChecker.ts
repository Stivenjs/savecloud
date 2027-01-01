/**
 * @file Verificador ligero de salud y latencia para servicios dependientes
 * (PostgreSQL, MinIO/S3 y ElasticMQ) + proveedor compuesto de telemetría.
 */

import type {
  DependentServiceName,
  ServerLogEntry,
  ServerLogLevel,
  ServerLogListener,
  ServiceHealthItem,
  ServicesHealthSnapshot,
  SystemMetricsSnapshot,
  SystemTelemetryProvider,
} from "@domain/ports/SystemTelemetryProvider";
import { SystemMetricsCollector } from "@infrastructure/observability/systemMetricsCollector";
import { ServerLogBuffer } from "@infrastructure/observability/serverLogBuffer";

const PROBE_TIMEOUT_MS = 2000;
const HEALTH_CACHE_TTL_MS = 5000;

export interface ServiceHealthCheckerOptions {
  pingDatabase?: () => Promise<unknown>;
  s3Endpoint?: string;
  sqsEndpoint?: string;
}

async function probeHttpEndpoint(
  name: DependentServiceName,
  endpoint: string | undefined,
  healthPath: string
): Promise<ServiceHealthItem> {
  const checkedAtMs = Date.now();
  if (!endpoint) {
    return {
      name,
      status: "unconfigured",
      latencyMs: null,
      detail: "No configurado en entorno",
      checkedAtMs,
    };
  }

  const normalizedBase = endpoint.replace(/\/+$/, "");
  const targetUrl = `${normalizedBase}${healthPath}`;
  const start = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const response = await fetch(targetUrl, {
      method: "GET",
      signal: controller.signal,
    });
    const latencyMs = Math.max(0, Math.round(performance.now() - start));
    // Cualquier respuesta HTTP (<500) confirma que el servicio responde en red.
    const isUp = response.status < 500;
    return {
      name,
      status: isUp ? "up" : "down",
      latencyMs,
      detail: isUp ? `HTTP ${response.status}` : `HTTP ${response.status}`,
      checkedAtMs: Date.now(),
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      name,
      status: "down",
      latencyMs: null,
      detail: message.includes("abort") ? "Timeout (2s)" : message.slice(0, 120),
      checkedAtMs: Date.now(),
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function probePostgres(pingDatabase: (() => Promise<unknown>) | undefined): Promise<ServiceHealthItem> {
  const checkedAtMs = Date.now();
  if (!pingDatabase) {
    return {
      name: "postgres",
      status: "unconfigured",
      latencyMs: null,
      detail: "Sin cliente SQL activo",
      checkedAtMs,
    };
  }

  const start = performance.now();
  try {
    await Promise.race([
      pingDatabase(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Timeout (2s)")), PROBE_TIMEOUT_MS)),
    ]);
    return {
      name: "postgres",
      status: "up",
      latencyMs: Math.max(0, Math.round(performance.now() - start)),
      detail: "SELECT 1 OK",
      checkedAtMs: Date.now(),
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      name: "postgres",
      status: "down",
      latencyMs: null,
      detail: message.slice(0, 120),
      checkedAtMs: Date.now(),
    };
  }
}

export class ServiceHealthChecker {
  private readonly options: ServiceHealthCheckerOptions;
  private cachedSnapshot: ServicesHealthSnapshot | null = null;
  private inflightCheck: Promise<ServicesHealthSnapshot> | null = null;

  public constructor(options: ServiceHealthCheckerOptions = {}) {
    this.options = options;
  }

  public async check(forceRefresh = false): Promise<ServicesHealthSnapshot> {
    const now = Date.now();
    if (!forceRefresh && this.cachedSnapshot && now - this.cachedSnapshot.checkedAtMs < HEALTH_CACHE_TTL_MS) {
      return this.cachedSnapshot;
    }

    if (this.inflightCheck) return this.inflightCheck;

    this.inflightCheck = (async () => {
      const [postgres, minio, elasticmq] = await Promise.all([
        probePostgres(this.options.pingDatabase),
        probeHttpEndpoint("minio", this.options.s3Endpoint, "/minio/health/live"),
        probeHttpEndpoint("elasticmq", this.options.sqsEndpoint, "/"),
      ]);

      const snapshot: ServicesHealthSnapshot = {
        checkedAtMs: Date.now(),
        services: [postgres, minio, elasticmq],
      };
      this.cachedSnapshot = snapshot;
      return snapshot;
    })().finally(() => {
      this.inflightCheck = null;
    });

    return this.inflightCheck;
  }
}

export class DefaultSystemTelemetryProvider implements SystemTelemetryProvider {
  private readonly metricsCollector: SystemMetricsCollector;
  private readonly logBuffer: ServerLogBuffer;
  private readonly healthChecker: ServiceHealthChecker;

  public constructor(options: ServiceHealthCheckerOptions = {}, logBuffer = new ServerLogBuffer()) {
    this.metricsCollector = new SystemMetricsCollector();
    this.logBuffer = logBuffer;
    this.healthChecker = new ServiceHealthChecker(options);
  }

  public installConsoleCapture(): void {
    this.logBuffer.installConsoleCapture();
  }

  public getSystemMetrics(): SystemMetricsSnapshot {
    return this.metricsCollector.collect();
  }

  public getServicesHealth(forceRefresh = false): Promise<ServicesHealthSnapshot> {
    return this.healthChecker.check(forceRefresh);
  }

  public getRecentLogs(limit = 200, minLevel?: ServerLogLevel): readonly ServerLogEntry[] {
    return this.logBuffer.getRecent(limit, minLevel);
  }

  public appendLog(entry: Omit<ServerLogEntry, "id" | "timestampMs"> & { timestampMs?: number }): ServerLogEntry {
    return this.logBuffer.append(entry);
  }

  public subscribeLogs(listener: ServerLogListener): () => void {
    return this.logBuffer.subscribe(listener);
  }
}
