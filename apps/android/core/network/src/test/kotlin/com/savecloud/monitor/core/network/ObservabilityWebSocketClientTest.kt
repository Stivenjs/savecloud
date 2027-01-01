package com.savecloud.monitor.core.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ObservabilityWebSocketClientTest {

    private val client = ObservabilityWebSocketClient()

    @Test
    fun `toWebSocketUrl converts http and https cleanly`() {
        assertEquals(
            "wss://api.savecloud.dev/observability/stream",
            ObservabilityWebSocketClient.toWebSocketUrl("https://api.savecloud.dev/"),
        )
        assertEquals(
            "ws://127.0.0.1:3000/observability/stream",
            ObservabilityWebSocketClient.toWebSocketUrl("http://127.0.0.1:3000"),
        )
    }

    @Test
    fun `parseMessage decodes system metrics and log entries`() {
        val metricsJson = """
            {
              "type": "SYSTEM_METRICS",
              "data": {
                "timestampMs": 1700000000000,
                "hostname": "savecloud-prod",
                "platform": "linux 6.8",
                "arch": "x64",
                "uptimeSeconds": 7200,
                "processUptimeSeconds": 3600,
                "cpu": { "usagePercent": 34.5, "cores": 8, "model": "EPYC", "loadAvg1m": 1.2, "loadAvg5m": 0.9, "loadAvg15m": 0.8 },
                "memory": { "totalBytes": 16000000000, "usedBytes": 8000000000, "freeBytes": 8000000000, "usagePercent": 50.0, "processRssBytes": 120000000, "processHeapUsedBytes": 60000000, "processHeapTotalBytes": 90000000 },
                "disk": { "mountPath": "/", "totalBytes": 100000000000, "usedBytes": 40000000000, "freeBytes": 60000000000, "usagePercent": 40.0 }
              }
            }
        """.trimIndent()

        val parsed = client.parseMessage(metricsJson)
        assertTrue(parsed is ObservabilityStreamEvent.SystemMetrics)
        val snapshot = (parsed as ObservabilityStreamEvent.SystemMetrics).snapshot
        assertEquals("savecloud-prod", snapshot.hostname)
        assertEquals(34.5, snapshot.cpu.usagePercent, 0.01)

        val logJson = """
            {
              "type": "LOG_ENTRY",
              "entry": {
                "id": 42,
                "timestampMs": 1700000000500,
                "level": "error",
                "source": "http",
                "message": "GET /saves 500"
              }
            }
        """.trimIndent()

        val parsedLog = client.parseMessage(logJson)
        assertTrue(parsedLog is ObservabilityStreamEvent.LogEntry)
        assertEquals(42L, (parsedLog as ObservabilityStreamEvent.LogEntry).entry.id)
    }
}
