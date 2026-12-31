import type { FastifyInstance } from "fastify";
import { ApplicationError } from "@application/errors/ApplicationError";

export async function registerObservabilityRoutes(
  app: FastifyInstance,
  summarizeMetrics: (window: string) => object,
  getActiveWebSocketConnectionCount?: () => number
): Promise<void> {
  app.get<{ Querystring: { window?: string } }>("/observability/desktop/summary", async (request, reply) => {
    if (request.scAuthMode !== "api-key") {
      throw new ApplicationError("FORBIDDEN", "Solo el anfitrión de la nube puede consultar la telemetría global.");
    }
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
}
