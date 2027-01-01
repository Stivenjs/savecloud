import { describe, expect, test } from "bun:test";
import { buildApp } from "../apps/api/src/interfaces/http/app";
import { DefaultSystemTelemetryProvider } from "../apps/api/src/infrastructure/observability/serviceHealthChecker";
import type { SaveRepository } from "../apps/api/src/domain/ports/SaveRepository";

const noopSaveRepo = {} as SaveRepository;

describe("Observability system telemetry & logs endpoints", () => {
  test("rejects unauthenticated requests and returns system/logs/services for api-key", async () => {
    const previousApiKey = process.env.API_KEY;
    process.env.API_KEY = "test-observability-secret";

    try {
      const telemetry = new DefaultSystemTelemetryProvider({});
      telemetry.appendLog({ level: "info", source: "boot", message: "API iniciada" });
      telemetry.appendLog({ level: "warn", source: "http", message: "Latencia elevada" });
      telemetry.appendLog({ level: "error", source: "db", message: "Timeout puntual" });

      const app = await buildApp({
        saveRepository: noopSaveRepo,
        systemTelemetryProvider: telemetry,
        getActiveWebSocketConnectionCount: () => 2,
      });

      const unauth = await app.inject({
        method: "GET",
        url: "/observability/system",
      });
      expect(unauth.statusCode).toBe(401);

      const sysRes = await app.inject({
        method: "GET",
        url: "/observability/system",
        headers: { "x-api-key": "test-observability-secret" },
      });
      expect(sysRes.statusCode).toBe(200);
      const sysBody = sysRes.json() as {
        cpu: { cores: number; usagePercent: number };
        memory: { totalBytes: number; usagePercent: number };
        disk: { mountPath: string };
      };
      expect(sysBody.cpu.cores).toBeGreaterThan(0);
      expect(sysBody.memory.totalBytes).toBeGreaterThan(0);
      expect(sysBody.disk.mountPath.length).toBeGreaterThan(0);

      const logsRes = await app.inject({
        method: "GET",
        url: "/observability/logs?level=warn&limit=10",
        headers: { "x-api-key": "test-observability-secret" },
      });
      expect(logsRes.statusCode).toBe(200);
      const logsBody = logsRes.json() as { entries: Array<{ level: string; message: string }> };
      expect(logsBody.entries.length).toBeGreaterThanOrEqual(2);
      expect(logsBody.entries.every((entry) => entry.level === "warn" || entry.level === "error")).toBe(true);
      expect(logsBody.entries.some((entry) => entry.message === "Latencia elevada")).toBe(true);
      expect(logsBody.entries.some((entry) => entry.message === "Timeout puntual")).toBe(true);

      const servicesRes = await app.inject({
        method: "GET",
        url: "/observability/services",
        headers: { "x-api-key": "test-observability-secret" },
      });
      expect(servicesRes.statusCode).toBe(200);
      const servicesBody = servicesRes.json() as { services: Array<{ name: string; status: string }> };
      expect(servicesBody.services.map((s) => s.name)).toEqual(["postgres", "minio", "elasticmq"]);
      expect(servicesBody.services.every((s) => s.status === "unconfigured")).toBe(true);

      await app.close();
    } finally {
      if (previousApiKey === undefined) {
        delete process.env.API_KEY;
      } else {
        process.env.API_KEY = previousApiKey;
      }
    }
  });
});
