/**
 * @file Contratos puros de dominio para la telemetría del servidor, salud de
 * servicios dependientes y buffer de logs en tiempo real.
 */

export type ServerLogLevel = "debug" | "info" | "warn" | "error";

export interface CpuMetricsSnapshot {
  readonly usagePercent: number;
  readonly cores: number;
  readonly model: string;
  readonly loadAvg1m: number;
  readonly loadAvg5m: number;
  readonly loadAvg15m: number;
}

export interface MemoryMetricsSnapshot {
  readonly totalBytes: number;
  readonly usedBytes: number;
  readonly freeBytes: number;
  readonly usagePercent: number;
  readonly processRssBytes: number;
  readonly processHeapUsedBytes: number;
  readonly processHeapTotalBytes: number;
}

export interface DiskMetricsSnapshot {
  readonly mountPath: string;
  readonly totalBytes: number;
  readonly usedBytes: number;
  readonly freeBytes: number;
  readonly usagePercent: number;
}

export interface SystemMetricsSnapshot {
  readonly timestampMs: number;
  readonly hostname: string;
  readonly platform: string;
  readonly arch: string;
  readonly uptimeSeconds: number;
  readonly processUptimeSeconds: number;
  readonly cpu: CpuMetricsSnapshot;
  readonly memory: MemoryMetricsSnapshot;
  readonly disk: DiskMetricsSnapshot;
}

export type DependentServiceName = "postgres" | "minio" | "elasticmq";
export type DependentServiceStatus = "up" | "down" | "unconfigured";

export interface ServiceHealthItem {
  readonly name: DependentServiceName;
  readonly status: DependentServiceStatus;
  readonly latencyMs: number | null;
  readonly detail?: string;
  readonly checkedAtMs: number;
}

export interface ServicesHealthSnapshot {
  readonly checkedAtMs: number;
  readonly services: readonly ServiceHealthItem[];
}

export interface ServerLogEntry {
  readonly id: number;
  readonly timestampMs: number;
  readonly level: ServerLogLevel;
  readonly source: string;
  readonly message: string;
  readonly metadata?: Record<string, unknown>;
}

export type ServerLogListener = (entry: ServerLogEntry) => void;

export interface SystemTelemetryProvider {
  getSystemMetrics(): SystemMetricsSnapshot;
  getServicesHealth(forceRefresh?: boolean): Promise<ServicesHealthSnapshot>;
  getRecentLogs(limit?: number, minLevel?: ServerLogLevel): readonly ServerLogEntry[];
  appendLog(entry: Omit<ServerLogEntry, "id" | "timestampMs"> & { timestampMs?: number }): ServerLogEntry;
  subscribeLogs(listener: ServerLogListener): () => void;
}
