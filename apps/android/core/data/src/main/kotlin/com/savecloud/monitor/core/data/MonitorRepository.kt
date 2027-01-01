package com.savecloud.monitor.core.data

import com.savecloud.monitor.core.model.ConnectionState
import com.savecloud.monitor.core.model.DashboardState
import com.savecloud.monitor.core.model.ServerConfig
import com.savecloud.monitor.core.model.ServerLogEntry
import com.savecloud.monitor.core.model.TelemetryPoint
import com.savecloud.monitor.core.model.ThemeMode
import com.savecloud.monitor.core.network.ConnectionTestResult
import com.savecloud.monitor.core.network.ObservabilityApiClient
import com.savecloud.monitor.core.network.ObservabilityStreamEvent
import com.savecloud.monitor.core.network.ObservabilityWebSocketClient
import com.savecloud.monitor.core.network.SecureConfigStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

class MonitorRepository(
    private val configStore: SecureConfigStore,
    private val apiClient: ObservabilityApiClient,
    private val wsClient: ObservabilityWebSocketClient,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    val config: StateFlow<ServerConfig> = configStore.config

    private val _dashboard = MutableStateFlow(DashboardState())
    val dashboard: StateFlow<DashboardState> = _dashboard.asStateFlow()

    private val _logs = MutableStateFlow<List<ServerLogEntry>>(emptyList())
    val logs: StateFlow<List<ServerLogEntry>> = _logs.asStateFlow()

    private var streamJob: Job? = null
    private var foregroundActive = true

    init {
        scope.launch {
            config.collect { cfg ->
                restartStreamIfReady(cfg)
            }
        }
    }

    fun setForegroundActive(active: Boolean) {
        foregroundActive = active
        if (active) {
            restartStreamIfReady(config.value)
        } else {
            stopStream()
        }
    }

    fun saveConnection(baseUrl: String, apiKey: String) {
        _dashboard.value = DashboardState()
        _logs.value = emptyList()
        configStore.saveConnection(baseUrl, apiKey)
    }

    fun saveThemeMode(themeMode: ThemeMode) {
        configStore.saveThemeMode(themeMode)
    }

    suspend fun testConnection(baseUrl: String, apiKey: String): ConnectionTestResult =
        apiClient.testConnection(baseUrl, apiKey)

    fun clearLogs() {
        _logs.value = emptyList()
    }

    fun refreshSnapshot() {
        val cfg = config.value
        if (!cfg.isConfigured) return
        scope.launch {
            _dashboard.update { it.copy(isRefreshing = true) }
            runCatching {
                coroutineScope {
                    val sysDef = async { runCatching { apiClient.fetchSystemMetrics(cfg) }.getOrNull() }
                    val apiDef = async { runCatching { apiClient.fetchApiSummary(cfg) }.getOrNull() }
                    val svcDef = async { runCatching { apiClient.fetchServicesHealth(cfg, forceRefresh = true) }.getOrNull() }
                    val logsDef = async { runCatching { apiClient.fetchRecentLogs(cfg, limit = 150) }.getOrNull() }

                    val sys = sysDef.await()
                    val api = apiDef.await()
                    val svc = svcDef.await()
                    val recentLogs = logsDef.await()

                    _dashboard.update { current ->
                        val nextHistory = if (sys != null) {
                            appendHistory(
                                current.history,
                                TelemetryPoint(
                                    timestampMs = sys.timestampMs,
                                    cpuPercent = sys.cpu.usagePercent.toFloat(),
                                    ramPercent = sys.memory.usagePercent.toFloat(),
                                ),
                            )
                        } else {
                            current.history
                        }
                        current.copy(
                            system = sys ?: current.system,
                            apiSummary = api ?: current.apiSummary,
                            services = svc ?: current.services,
                            history = nextHistory,
                            isRefreshing = false,
                        )
                    }

                    if (recentLogs != null) {
                        mergeLogs(recentLogs)
                    }
                }
            }.onFailure {
                _dashboard.update { it.copy(isRefreshing = false) }
            }
        }
    }

    private fun restartStreamIfReady(cfg: ServerConfig) {
        stopStream()
        if (!foregroundActive || !cfg.isConfigured) {
            _dashboard.update { it.copy(connectionState = ConnectionState.Idle) }
            return
        }

        // Snapshot REST inmediato mientras conecta el WebSocket.
        refreshSnapshot()

        streamJob = scope.launch {
            wsClient.stream(cfg).collect { event ->
                val now = System.currentTimeMillis()
                when (event) {
                    is ObservabilityStreamEvent.Connecting -> {
                        _dashboard.update { it.copy(connectionState = ConnectionState.Connecting) }
                    }
                    is ObservabilityStreamEvent.Connected -> {
                        _dashboard.update { it.copy(connectionState = ConnectionState.Connected(now)) }
                    }
                    is ObservabilityStreamEvent.Reconnecting -> {
                        _dashboard.update {
                            it.copy(connectionState = ConnectionState.Reconnecting(event.attempt, event.reason))
                        }
                    }
                    is ObservabilityStreamEvent.FatalError -> {
                        _dashboard.update { it.copy(connectionState = ConnectionState.Error(event.message)) }
                    }
                    is ObservabilityStreamEvent.SystemMetrics -> {
                        _dashboard.update { current ->
                            current.copy(
                                system = event.snapshot,
                                history = appendHistory(
                                    current.history,
                                    TelemetryPoint(
                                        timestampMs = event.snapshot.timestampMs,
                                        cpuPercent = event.snapshot.cpu.usagePercent.toFloat(),
                                        ramPercent = event.snapshot.memory.usagePercent.toFloat(),
                                    ),
                                ),
                                connectionState = ConnectionState.Connected(now),
                            )
                        }
                    }
                    is ObservabilityStreamEvent.ApiSummary -> {
                        _dashboard.update { current ->
                            current.copy(
                                apiSummary = event.summary,
                                connectionState = ConnectionState.Connected(now),
                            )
                        }
                    }
                    is ObservabilityStreamEvent.ServiceHealth -> {
                        _dashboard.update { current ->
                            current.copy(
                                services = event.snapshot,
                                connectionState = ConnectionState.Connected(now),
                            )
                        }
                    }
                    is ObservabilityStreamEvent.LogBackfill -> {
                        mergeLogs(event.entries)
                    }
                    is ObservabilityStreamEvent.LogEntry -> {
                        appendLog(event.entry)
                    }
                }
            }
        }
    }

    private fun stopStream() {
        streamJob?.cancel()
        streamJob = null
    }

    private fun appendHistory(
        current: List<TelemetryPoint>,
        point: TelemetryPoint,
    ): List<TelemetryPoint> {
        val next = current + point
        return if (next.size > MAX_HISTORY_POINTS) next.takeLast(MAX_HISTORY_POINTS) else next
    }

    private fun mergeLogs(incoming: List<ServerLogEntry>) {
        if (incoming.isEmpty()) return
        _logs.update { existing ->
            val byId = LinkedHashMap<Long, ServerLogEntry>(existing.size + incoming.size)
            for (item in existing) byId[item.id] = item
            for (item in incoming) byId[item.id] = item
            val sorted = byId.values.sortedBy { it.id }
            if (sorted.size > MAX_LOG_ENTRIES) sorted.takeLast(MAX_LOG_ENTRIES) else sorted
        }
    }

    private fun appendLog(entry: ServerLogEntry) {
        _logs.update { existing ->
            if (existing.lastOrNull()?.id == entry.id) return@update existing
            val next = existing + entry
            if (next.size > MAX_LOG_ENTRIES) next.takeLast(MAX_LOG_ENTRIES) else next
        }
    }

    companion object {
        private const val MAX_HISTORY_POINTS = 60
        private const val MAX_LOG_ENTRIES = 500
    }
}
