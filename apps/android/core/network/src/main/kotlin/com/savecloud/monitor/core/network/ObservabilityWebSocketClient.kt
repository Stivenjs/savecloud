package com.savecloud.monitor.core.network

import com.savecloud.monitor.core.model.ApiObservabilitySummary
import com.savecloud.monitor.core.model.ServerConfig
import com.savecloud.monitor.core.model.ServerLogEntry
import com.savecloud.monitor.core.model.ServicesHealthSnapshot
import com.savecloud.monitor.core.model.SystemMetricsSnapshot
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import kotlin.math.min

sealed interface ObservabilityStreamEvent {
    data object Connecting : ObservabilityStreamEvent
    data object Connected : ObservabilityStreamEvent
    data class Reconnecting(val attempt: Int, val reason: String?) : ObservabilityStreamEvent
    data class SystemMetrics(val snapshot: SystemMetricsSnapshot) : ObservabilityStreamEvent
    data class ApiSummary(val summary: ApiObservabilitySummary) : ObservabilityStreamEvent
    data class ServiceHealth(val snapshot: ServicesHealthSnapshot) : ObservabilityStreamEvent
    data class LogBackfill(val entries: List<ServerLogEntry>) : ObservabilityStreamEvent
    data class LogEntry(val entry: ServerLogEntry) : ObservabilityStreamEvent
    data class FatalError(val message: String) : ObservabilityStreamEvent
}

class ObservabilityWebSocketClient(
    private val httpClient: OkHttpClient = ObservabilityApiClient.defaultOkHttpClient(),
    private val json: Json = ObservabilityApiClient.defaultJson(),
) {

    fun stream(config: ServerConfig): Flow<ObservabilityStreamEvent> = callbackFlow {
        val wsUrl = toWebSocketUrl(config.baseUrl)
        if (wsUrl == null || config.apiKey.isBlank()) {
            trySend(ObservabilityStreamEvent.FatalError("Configura la URL y API Key del servidor."))
            close()
            return@callbackFlow
        }

        var activeSocket: WebSocket? = null
        var attempt = 0
        var stopped = false

        fun connect() {
            if (stopped || !isActive) return
            trySend(
                if (attempt == 0) ObservabilityStreamEvent.Connecting
                else ObservabilityStreamEvent.Reconnecting(attempt, null)
            )

            val request = Request.Builder()
                .url(wsUrl)
                .header("x-api-key", config.apiKey)
                .build()

            activeSocket = httpClient.newWebSocket(
                request,
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        attempt = 0
                        trySend(ObservabilityStreamEvent.Connected)
                    }

                    override fun onMessage(webSocket: WebSocket, text: String) {
                        parseMessage(text)?.let { trySend(it) }
                    }

                    override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                        if (!stopped) scheduleReconnect("Cerrado ($code)")
                    }

                    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                        val code = response?.code
                        if (code == 401 || code == 403) {
                            stopped = true
                            trySend(
                                ObservabilityStreamEvent.FatalError(
                                    "Autenticación rechazada (HTTP $code). Verifica tu API Key."
                                )
                            )
                            close()
                            return
                        }
                        if (!stopped) {
                            scheduleReconnect(t.message ?: "Sin conexión")
                        }
                    }

                    private fun scheduleReconnect(reason: String?) {
                        attempt += 1
                        val backoffMs = min(15_000L, 1_000L * (1L shl min(attempt - 1, 4)))
                        trySend(ObservabilityStreamEvent.Reconnecting(attempt, reason))
                        launch {
                            delay(backoffMs)
                            if (!stopped && isActive) connect()
                        }
                    }
                },
            )
        }

        connect()

        awaitClose {
            stopped = true
            activeSocket?.close(1000, "App paused or closed")
            activeSocket = null
        }
    }

    internal fun parseMessage(text: String): ObservabilityStreamEvent? = runCatching {
        val obj = json.decodeFromString<JsonObject>(text)
        val type = obj["type"]?.jsonPrimitive?.content ?: return null
        when (type) {
            "SYSTEM_METRICS" -> {
                val data = obj["data"] ?: return null
                ObservabilityStreamEvent.SystemMetrics(json.decodeFromJsonElement(data))
            }
            "API_SUMMARY" -> {
                val data = obj["data"] ?: return null
                ObservabilityStreamEvent.ApiSummary(json.decodeFromJsonElement(data))
            }
            "SERVICE_HEALTH" -> {
                val data = obj["data"] ?: return null
                ObservabilityStreamEvent.ServiceHealth(json.decodeFromJsonElement(data))
            }
            "LOG_BACKFILL" -> {
                val entries = obj["entries"] ?: return null
                ObservabilityStreamEvent.LogBackfill(json.decodeFromJsonElement(entries))
            }
            "LOG_ENTRY" -> {
                val entry = obj["entry"] ?: return null
                ObservabilityStreamEvent.LogEntry(json.decodeFromJsonElement(entry))
            }
            else -> null
        }
    }.getOrNull()

    companion object {
        fun toWebSocketUrl(baseUrl: String): String? {
            val trimmed = baseUrl.trim().trimEnd('/')
            if (trimmed.isBlank()) return null
            val wsBase = when {
                trimmed.startsWith("https://", ignoreCase = true) -> "wss://${trimmed.substring(8)}"
                trimmed.startsWith("http://", ignoreCase = true) -> "ws://${trimmed.substring(7)}"
                trimmed.startsWith("wss://", ignoreCase = true) || trimmed.startsWith("ws://", ignoreCase = true) -> trimmed
                else -> "http://$trimmed".replaceFirst("http://", "ws://")
            }
            return "$wsBase/observability/stream"
        }
    }
}
