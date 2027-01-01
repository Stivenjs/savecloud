/**
 * @file Recolector de métricas del sistema (CPU, RAM, Disco, Uptime) compatible
 * con contenedores Linux/Docker y desarrollo local en Windows/macOS.
 */

import os from "node:os";
import { statfsSync } from "node:fs";
import type { DiskMetricsSnapshot, SystemMetricsSnapshot } from "@domain/ports/SystemTelemetryProvider";

interface CpuTimesTotals {
  readonly idle: number;
  readonly total: number;
}

function readCpuTotals(): CpuTimesTotals {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total };
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(Math.max(0, Math.min(100, value)).toFixed(1));
}

function readDiskMetrics(): DiskMetricsSnapshot {
  const mountPath = process.platform === "win32" ? process.cwd().slice(0, 3) || "C:\\" : "/";
  try {
    const stats = statfsSync(mountPath);
    const blockSize = Number(stats.bsize) || 4096;
    const totalBytes = Number(stats.blocks) * blockSize;
    const freeBytes = Number(stats.bavail) * blockSize;
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    const usagePercent = totalBytes > 0 ? clampPercent((usedBytes / totalBytes) * 100) : 0;
    return {
      mountPath,
      totalBytes,
      usedBytes,
      freeBytes,
      usagePercent,
    };
  } catch {
    return {
      mountPath,
      totalBytes: 0,
      usedBytes: 0,
      freeBytes: 0,
      usagePercent: 0,
    };
  }
}

export class SystemMetricsCollector {
  private lastCpuTotals: CpuTimesTotals = readCpuTotals();
  private lastCpuUsagePercent = 0;
  private lastSampleAtMs = Date.now();

  public collect(): SystemMetricsSnapshot {
    const now = Date.now();
    const cpus = os.cpus();
    const currentTotals = readCpuTotals();

    const totalDelta = currentTotals.total - this.lastCpuTotals.total;
    const idleDelta = currentTotals.idle - this.lastCpuTotals.idle;

    // Solo recalculamos delta si pasaron al menos 200ms para evitar ruido por llamadas contiguas.
    if (totalDelta > 0 && now - this.lastSampleAtMs >= 200) {
      const busyDelta = Math.max(0, totalDelta - idleDelta);
      this.lastCpuUsagePercent = clampPercent((busyDelta / totalDelta) * 100);
      this.lastCpuTotals = currentTotals;
      this.lastSampleAtMs = now;
    }

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const memPercent = totalMem > 0 ? clampPercent((usedMem / totalMem) * 100) : 0;
    const processMem = process.memoryUsage();
    const [load1, load5, load15] = os.loadavg();

    return {
      timestampMs: now,
      hostname: os.hostname(),
      platform: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      uptimeSeconds: Math.floor(os.uptime()),
      processUptimeSeconds: Math.floor(process.uptime()),
      cpu: {
        usagePercent: this.lastCpuUsagePercent,
        cores: cpus.length,
        model: cpus[0]?.model?.trim() || "CPU",
        loadAvg1m: Number((load1 ?? 0).toFixed(2)),
        loadAvg5m: Number((load5 ?? 0).toFixed(2)),
        loadAvg15m: Number((load15 ?? 0).toFixed(2)),
      },
      memory: {
        totalBytes: totalMem,
        usedBytes: usedMem,
        freeBytes: freeMem,
        usagePercent: memPercent,
        processRssBytes: processMem.rss,
        processHeapUsedBytes: processMem.heapUsed,
        processHeapTotalBytes: processMem.heapTotal,
      },
      disk: readDiskMetrics(),
    };
  }
}
