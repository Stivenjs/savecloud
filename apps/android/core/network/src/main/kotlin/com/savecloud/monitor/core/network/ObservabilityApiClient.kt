package com.savecloud.monitor.core.network

import com.savecloud.monitor.core.model.ApiObservabilitySummary
import com.savecloud.monitor.core.model.LogsResponse
import com.savecloud.monitor.core.model.ServerConfig
import com.savecloud.monitor.core.model.ServerLogEntry
import com.savecloud.monitor.core.model.ServicesHealthSnapshot
import com.savecloud.monitor.core.model.SystemMetricsSnapshot
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.TimeUnit

data class ConnectionTestResult(
    val success: Boolean,
    val latencyMs: Long,
    val message: String,
    val hostname: String? = null,
)

class ObservabilityApiClient(
    private val httpClient: OkHttpClient = defaultOkHttpClient(),
    private val json: Json = defaultJson(),
    private val ioDispatcher: CoroutineDispatcher = Dispatchers.IO,
) {

    suspend fun fetchSystemMetrics(config: ServerConfig): SystemMetricsSnapshot =
        getJson(config, "/observability/system")

    suspend fun fetchApiSummary(config: ServerConfig, window: String = "15m"): ApiObservabilitySummary =
        getJson(config, "/observability/desktop/summary?window=$window")

    suspend fun fetchServicesHealth(config: ServerConfig, forceRefresh: Boolean = false): ServicesHealthSnapshot {
        val suffix = if (forceRefresh) "?refresh=true" else ""
        return getJson(config, "/observability/services$suffix")
    }

    suspend fun fetchRecentLogs(config: ServerConfig, limit: Int = 200): List<ServerLogEntry> {
        val response: LogsResponse = getJson(config, "/observability/logs?limit=$limit")
        return response.entries
    }

    suspend fun testConnection(baseUrl: String, apiKey: String): ConnectionTestResult =
        withContext(ioDispatcher) {
            val normalizedUrl = baseUrl.trim().trimEnd('/')
            val trimmedKey = apiKey.trim()
            if (normalizedUrl.isBlank() || trimmedKey.isBlank()) {
                return@withContext ConnectionTestResult(
                    success = false,
                    latencyMs = 0L,
                    message = "Ingresa la URL del servidor y la API Key.",
                )
            }
            val start = System.currentTimeMillis()
            try {
                val snapshot = fetchSystemMetrics(ServerConfig(baseUrl = normalizedUrl, apiKey = trimmedKey))
                val latency = (System.currentTimeMillis() - start).coerceAtLeast(1L)
                ConnectionTestResult(
                    success = true,
                    latencyMs = latency,
                    message = "Conectado a ${snapshot.hostname.ifBlank { "servidor" }} (${latency} ms)",
                    hostname = snapshot.hostname,
                )
            } catch (e: Exception) {
                val latency = (System.currentTimeMillis() - start).coerceAtLeast(1L)
                ConnectionTestResult(
                    success = false,
                    latencyMs = latency,
                    message = e.message ?: "Error al conectar con el servidor.",
                )
            }
        }

    private suspend inline fun <reified T> getJson(config: ServerConfig, path: String): T =
        withContext(ioDispatcher) {
            val base = config.baseUrl.trim().trimEnd('/')
            if (base.isBlank()) throw IOException("URL del servidor no configurada.")
            val request = Request.Builder()
                .url("$base$path")
                .header("x-api-key", config.apiKey)
                .header("Accept", "application/json")
                .get()
                .build()

            httpClient.newCall(request).execute().use { response ->
                val body = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val hint = when (response.code) {
                        401 -> "API Key inválida o ausente (401)."
                        403 -> "Acceso denegado: se requiere API Key de anfitrión (403)."
                        404 -> "Endpoint no encontrado (404). Actualiza apps/api."
                        else -> "HTTP ${response.code}"
                    }
                    throw IOException(hint)
                }
                json.decodeFromString<T>(body)
            }
        }

    companion object {
        fun defaultJson(): Json = Json {
            ignoreUnknownKeys = true
            isLenient = true
            coerceInputValues = true
        }

        fun defaultOkHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(12, TimeUnit.SECONDS)
            .writeTimeout(8, TimeUnit.SECONDS)
            .pingInterval(20, TimeUnit.SECONDS)
            .build()
    }
}
