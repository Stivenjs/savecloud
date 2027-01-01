package com.savecloud.monitor.core.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class CpuMetrics(
    val usagePercent: Double = 0.0,
    val cores: Int = 0,
    val model: String = "CPU",
    val loadAvg1m: Double = 0.0,
    val loadAvg5m: Double = 0.0,
    val loadAvg15m: Double = 0.0,
)

@Serializable
data class MemoryMetrics(
    val totalBytes: Long = 0L,
    val usedBytes: Long = 0L,
    val freeBytes: Long = 0L,
    val usagePercent: Double = 0.0,
    val processRssBytes: Long = 0L,
    val processHeapUsedBytes: Long = 0L,
    val processHeapTotalBytes: Long = 0L,
)

@Serializable
data class DiskMetrics(
    val mountPath: String = "/",
    val totalBytes: Long = 0L,
    val usedBytes: Long = 0L,
    val freeBytes: Long = 0L,
    val usagePercent: Double = 0.0,
)

@Serializable
data class SystemMetricsSnapshot(
    val timestampMs: Long = 0L,
    val hostname: String = "",
    val platform: String = "",
    val arch: String = "",
    val uptimeSeconds: Long = 0L,
    val processUptimeSeconds: Long = 0L,
    val cpu: CpuMetrics = CpuMetrics(),
    val memory: MemoryMetrics = MemoryMetrics(),
    val disk: DiskMetrics = DiskMetrics(),
)

@Serializable
data class ApiWebsocketSummary(
    val activeConnections: Int? = null,
    val scope: String? = null,
)

@Serializable
data class ApiTotalsSummary(
    val requests: Int = 0,
    val errors: Int = 0,
    val errorRate: Double = 0.0,
    val p50Ms: Double? = null,
    val p95Ms: Double? = null,
    val p99Ms: Double? = null,
    val rpsAvg: Double = 0.0,
)

@Serializable
data class ApiObservabilitySummary(
    val generatedAt: String? = null,
    val window: String? = "15m",
    val websocket: ApiWebsocketSummary? = null,
    val totals: ApiTotalsSummary? = null,
)

@Serializable
data class ServiceHealthItem(
    val name: String,
    val status: String,
    val latencyMs: Int? = null,
    val detail: String? = null,
    val checkedAtMs: Long = 0L,
)

@Serializable
data class ServicesHealthSnapshot(
    val checkedAtMs: Long = 0L,
    val services: List<ServiceHealthItem> = emptyList(),
)

@Serializable
enum class ServerLogLevel {
    DEBUG,
    INFO,
    WARN,
    ERROR;

    companion object {
        fun fromRaw(raw: String): ServerLogLevel = when (raw.lowercase()) {
            "debug" -> DEBUG
            "warn", "warning" -> WARN
            "error", "fatal" -> ERROR
            else -> INFO
        }
    }
}

@Serializable
data class ServerLogEntry(
    val id: Long = 0L,
    val timestampMs: Long = 0L,
    val level: String = "info",
    val source: String = "api",
    val message: String = "",
    val metadata: Map<String, JsonElement>? = null,
) {
    val parsedLevel: ServerLogLevel
        get() = ServerLogLevel.fromRaw(level)
}

@Serializable
data class LogsResponse(
    val entries: List<ServerLogEntry> = emptyList(),
)

enum class ThemeMode {
    DARK,
    LIGHT,
    SYSTEM,
}

data class ServerConfig(
    val baseUrl: String = "",
    val apiKey: String = "",
    val themeMode: ThemeMode = ThemeMode.DARK,
) {
    val isConfigured: Boolean
        get() = baseUrl.isNotBlank() && apiKey.isNotBlank()
}

sealed interface ConnectionState {
    data object Idle : ConnectionState
    data object Connecting : ConnectionState
    data class Connected(val lastMessageAtMs: Long) : ConnectionState
    data class Reconnecting(val attempt: Int, val reason: String?) : ConnectionState
    data class Error(val message: String) : ConnectionState
}

data class TelemetryPoint(
    val timestampMs: Long,
    val cpuPercent: Float,
    val ramPercent: Float,
)

data class DashboardState(
    val system: SystemMetricsSnapshot? = null,
    val apiSummary: ApiObservabilitySummary? = null,
    val services: ServicesHealthSnapshot? = null,
    val history: List<TelemetryPoint> = emptyList(),
    val connectionState: ConnectionState = ConnectionState.Idle,
    val isRefreshing: Boolean = false,
)
