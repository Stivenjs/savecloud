/**
 * @file Ring-buffer en memoria para logs del servidor con suscripción pub/sub
 * para clientes WebSocket de observabilidad.
 */

import type { ServerLogEntry, ServerLogLevel, ServerLogListener } from "@domain/ports/SystemTelemetryProvider";

const LEVEL_WEIGHT: Record<ServerLogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const DEFAULT_CAPACITY = 1000;
const MAX_MESSAGE_LENGTH = 1200;

function truncateMessage(message: string): string {
  const normalized = message.replace(/\r\n/g, "\n").trim();
  if (normalized.length <= MAX_MESSAGE_LENGTH) return normalized;
  return `${normalized.slice(0, MAX_MESSAGE_LENGTH - 3)}...`;
}

export class ServerLogBuffer {
  private readonly capacity: number;
  private readonly entries: ServerLogEntry[] = [];
  private readonly listeners = new Set<ServerLogListener>();
  private nextId = 1;
  private consoleHooked = false;

  public constructor(capacity = DEFAULT_CAPACITY) {
    this.capacity = Math.max(50, capacity);
  }

  public append(input: Omit<ServerLogEntry, "id" | "timestampMs"> & { timestampMs?: number }): ServerLogEntry {
    const entry: ServerLogEntry = {
      id: this.nextId++,
      timestampMs: input.timestampMs ?? Date.now(),
      level: input.level,
      source: input.source.trim() || "api",
      message: truncateMessage(input.message),
      metadata: input.metadata,
    };

    this.entries.push(entry);
    if (this.entries.length > this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity);
    }

    for (const listener of this.listeners) {
      try {
        listener(entry);
      } catch {
        // Un listener con error no debe interrumpir el flujo de logging.
      }
    }

    return entry;
  }

  public getRecent(limit = 200, minLevel?: ServerLogLevel): readonly ServerLogEntry[] {
    const safeLimit = Math.max(1, Math.min(limit, this.capacity));
    const minWeight = minLevel ? LEVEL_WEIGHT[minLevel] : 0;
    const filtered =
      minWeight > 0 ? this.entries.filter((entry) => LEVEL_WEIGHT[entry.level] >= minWeight) : this.entries;
    if (filtered.length <= safeLimit) return [...filtered];
    return filtered.slice(filtered.length - safeLimit);
  }

  public subscribe(listener: ServerLogListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Intercepta console.info/log/warn/error sin alterar la salida estándar del proceso
   * para reflejar eventos de bootstrap, workers y errores globales en el visor en vivo.
   */
  public installConsoleCapture(): void {
    if (this.consoleHooked) return;
    this.consoleHooked = true;

    const wrap = (method: "log" | "info" | "warn" | "error", level: ServerLogLevel): void => {
      const original = console[method].bind(console);
      console[method] = (...args: unknown[]) => {
        original(...args);
        const formatted = args
          .map((arg) => {
            if (typeof arg === "string") return arg;
            if (arg instanceof Error) return arg.stack ?? arg.message;
            try {
              return JSON.stringify(arg);
            } catch {
              return String(arg);
            }
          })
          .join(" ");
        if (!formatted.trim()) return;
        this.append({
          level,
          source: "console",
          message: formatted,
        });
      };
    };

    wrap("log", "info");
    wrap("info", "info");
    wrap("warn", "warn");
    wrap("error", "error");
  }
}
