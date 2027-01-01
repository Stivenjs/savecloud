package com.savecloud.monitor.feature.dashboard

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.savecloud.monitor.core.data.MonitorRepository
import com.savecloud.monitor.core.designsystem.CarbonCard
import com.savecloud.monitor.core.designsystem.LiveSparklineChart
import com.savecloud.monitor.core.designsystem.MetricStatCard
import com.savecloud.monitor.core.designsystem.SaveCloudTheme
import com.savecloud.monitor.core.designsystem.SectionHeader
import com.savecloud.monitor.core.designsystem.StatusPill
import com.savecloud.monitor.core.designsystem.severityColorForPercent
import com.savecloud.monitor.core.model.ConnectionState
import com.savecloud.monitor.core.model.DashboardState
import com.savecloud.monitor.core.model.ServiceHealthItem
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DashboardScreen(
    repository: MonitorRepository,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val state by repository.dashboard.collectAsStateWithLifecycle()
    val config by repository.config.collectAsStateWithLifecycle()
    val colors = SaveCloudTheme.colors

    if (!config.isConfigured) {
        UnconfiguredEmptyState(
            onOpenSettings = onOpenSettings,
            modifier = modifier,
        )
        return
    }

    PullToRefreshBox(
        isRefreshing = state.isRefreshing,
        onRefresh = { repository.refreshSnapshot() },
        modifier = modifier
            .fillMaxSize()
            .background(colors.background),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "header") {
                DashboardHeader(
                    state = state,
                    onRefresh = { repository.refreshSnapshot() },
                )
            }

            if (state.connectionState is ConnectionState.Error) {
                item(key = "error-banner") {
                    val err = (state.connectionState as ConnectionState.Error).message
                    CarbonCard(padding = 12.dp) {
                        Text(
                            text = "Error de conexión",
                            style = MaterialTheme.typography.titleSmall,
                            color = colors.danger,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = err,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.muted,
                        )
                    }
                }
            }

            item(key = "system-grid") {
                SystemMetricsGrid(state = state)
            }

            item(key = "sparkline") {
                TelemetryHistoryCard(state = state)
            }

            item(key = "api-telemetry") {
                ApiTelemetryCard(state = state)
            }

            item(key = "services") {
                ServicesHealthCard(state = state)
            }

            item(key = "bottom-spacer") {
                Spacer(modifier = Modifier.height(12.dp))
            }
        }
    }
}

@Composable
private fun DashboardHeader(
    state: DashboardState,
    onRefresh: () -> Unit,
) {
    val colors = SaveCloudTheme.colors
    val sys = state.system
    val conn = state.connectionState

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (conn is ConnectionState.Connected) {
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .clip(CircleShape)
                            .background(colors.success),
                    )
                }
                Text(
                    text = sys?.hostname?.ifBlank { "Servidor" } ?: "Servidor",
                    style = MaterialTheme.typography.headlineSmall,
                    color = colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(modifier = Modifier.height(2.dp))
            val hostLine = if (sys != null) {
                "Uptime ${formatUptime(sys.uptimeSeconds)} · ${sys.platform}"
            } else {
                "Conectando..."
            }
            Text(
                text = hostLine,
                style = MaterialTheme.typography.bodySmall,
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            when (conn) {
                is ConnectionState.Connecting -> StatusPill(
                    label = "Conectando",
                    dotColor = colors.warning,
                    backgroundColor = colors.warningBg,
                )
                is ConnectionState.Reconnecting -> StatusPill(
                    label = "Reconectando #${conn.attempt}",
                    dotColor = colors.warning,
                    backgroundColor = colors.warningBg,
                )
                is ConnectionState.Error -> StatusPill(
                    label = "Sin conexión",
                    dotColor = colors.danger,
                    backgroundColor = colors.dangerBg,
                )
                is ConnectionState.Connected, ConnectionState.Idle -> Unit
            }
            IconButton(onClick = onRefresh) {
                Icon(
                    imageVector = Icons.Outlined.Refresh,
                    contentDescription = "Actualizar",
                    tint = colors.muted,
                )
            }
        }
    }
}

@Composable
private fun SystemMetricsGrid(state: DashboardState) {
    val sys = state.system
    val api = state.apiSummary
    val colors = SaveCloudTheme.colors

    val cpuPercent = sys?.cpu?.usagePercent ?: 0.0
    val ramPercent = sys?.memory?.usagePercent ?: 0.0
    val diskPercent = sys?.disk?.usagePercent ?: 0.0
    val wsCount = api?.websocket?.activeConnections

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            MetricStatCard(
                label = "CPU (${sys?.cpu?.cores ?: "--"} núcleos)",
                value = if (sys != null) String.format(Locale.US, "%.1f%%", cpuPercent) else "--",
                detail = if (sys != null) {
                    String.format(
                        Locale.US,
                        "Load %.2f / %.2f / %.2f",
                        sys.cpu.loadAvg1m,
                        sys.cpu.loadAvg5m,
                        sys.cpu.loadAvg15m,
                    )
                } else {
                    "Load --"
                },
                percent = if (sys != null) cpuPercent else null,
                accentColor = severityColorForPercent(cpuPercent),
                modifier = Modifier.weight(1f),
            )
            MetricStatCard(
                label = "Memoria RAM",
                value = if (sys != null) String.format(Locale.US, "%.1f%%", ramPercent) else "--",
                detail = if (sys != null) {
                    "${formatBytes(sys.memory.usedBytes)} / ${formatBytes(sys.memory.totalBytes)}"
                } else {
                    "-- / --"
                },
                percent = if (sys != null) ramPercent else null,
                accentColor = severityColorForPercent(ramPercent),
                modifier = Modifier.weight(1f),
            )
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            MetricStatCard(
                label = "Disco (${sys?.disk?.mountPath ?: "/"})",
                value = if (sys != null) String.format(Locale.US, "%.1f%%", diskPercent) else "--",
                detail = if (sys != null) {
                    "${formatBytes(sys.disk.freeBytes)} libres"
                } else {
                    "-- libres"
                },
                percent = if (sys != null) diskPercent else null,
                accentColor = severityColorForPercent(diskPercent),
                modifier = Modifier.weight(1f),
            )
            MetricStatCard(
                label = "WebSocket / Heap",
                value = wsCount?.toString() ?: "--",
                detail = if (sys != null) {
                    "RSS ${formatBytes(sys.memory.processRssBytes)}"
                } else {
                    "Clientes activos"
                },
                percent = null,
                accentColor = colors.foreground,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun TelemetryHistoryCard(state: DashboardState) {
    val colors = SaveCloudTheme.colors
    CarbonCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SectionHeader(
                title = "Historial",
                modifier = Modifier.weight(1f),
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                LegendDot(label = "CPU", color = colors.success)
                LegendDot(label = "RAM", color = colors.foreground.copy(alpha = 0.72f))
            }
        }
        Spacer(modifier = Modifier.height(10.dp))
        if (state.history.size < 2) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(112.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "Esperando muestras...",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.muted,
                )
            }
        } else {
            val cpuPoints = remember(state.history) { state.history.map { it.cpuPercent } }
            val ramPoints = remember(state.history) { state.history.map { it.ramPercent } }
            LiveSparklineChart(
                cpuPoints = cpuPoints,
                ramPoints = ramPoints,
            )
        }
    }
}

@Composable
private fun LegendDot(label: String, color: androidx.compose.ui.graphics.Color) {
    val colors = SaveCloudTheme.colors
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(CircleShape)
                .background(color),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = colors.muted,
        )
    }
}

@Composable
private fun ApiTelemetryCard(state: DashboardState) {
    val colors = SaveCloudTheme.colors
    val totals = state.apiSummary?.totals
    val window = state.apiSummary?.window ?: "15m"

    CarbonCard {
        SectionHeader(
            title = "Telemetría API SaveCloud",
            subtitle = "Ventana $window",
        )
        Spacer(modifier = Modifier.height(12.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            InlineMetric("Requests", totals?.requests?.toString() ?: "--")
            InlineMetric(
                "RPS",
                totals?.let { String.format(Locale.US, "%.2f", it.rpsAvg) } ?: "--",
            )
            InlineMetric(
                "p50 / p95",
                if (totals?.p50Ms != null || totals?.p95Ms != null) {
                    "${totals.p50Ms?.toInt() ?: "-"} / ${totals.p95Ms?.toInt() ?: "-"} ms"
                } else {
                    "--"
                },
            )
            InlineMetric(
                "Errores",
                totals?.let {
                    String.format(Locale.US, "%d (%.1f%%)", it.errors, it.errorRate * 100.0)
                } ?: "--",
                valueColor = if ((totals?.errors ?: 0) > 0) colors.danger else colors.foreground,
            )
        }
    }
}

@Composable
private fun InlineMetric(
    label: String,
    value: String,
    valueColor: androidx.compose.ui.graphics.Color = SaveCloudTheme.colors.foreground,
) {
    val colors = SaveCloudTheme.colors
    Column {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = colors.muted,
        )
        Spacer(modifier = Modifier.height(3.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.titleSmall.copy(
                fontFamily = FontFamily.Monospace,
                fontWeight = FontWeight.SemiBold,
            ),
            color = valueColor,
        )
    }
}

@Composable
private fun ServicesHealthCard(state: DashboardState) {
    val colors = SaveCloudTheme.colors
    val services = state.services?.services.orEmpty()

    CarbonCard {
        SectionHeader(
            title = "Servicios del servidor",
            subtitle = if (services.isNotEmpty()) "${services.count { it.status == "up" }}/${services.size} activos" else null,
        )
        Spacer(modifier = Modifier.height(10.dp))
        if (services.isEmpty()) {
            Text(
                text = "Sin sondeo de servicios disponible todavía.",
                style = MaterialTheme.typography.bodySmall,
                color = colors.muted,
            )
        } else {
            services.forEachIndexed { index, item ->
                if (index > 0) {
                    HorizontalDivider(
                        modifier = Modifier.padding(vertical = 8.dp),
                        thickness = 1.dp,
                        color = colors.divider,
                    )
                }
                ServiceHealthRow(item = item)
            }
        }
    }
}

@Composable
private fun ServiceHealthRow(item: ServiceHealthItem) {
    val colors = SaveCloudTheme.colors
    val displayName = when (item.name.lowercase()) {
        "postgres" -> "PostgreSQL"
        "minio" -> "MinIO / S3"
        "elasticmq" -> "ElasticMQ (SQS)"
        else -> item.name
    }
    val (label, dot, bg) = when (item.status.lowercase()) {
        "up" -> Triple("UP", colors.success, colors.successBg)
        "down" -> Triple("DOWN", colors.danger, colors.dangerBg)
        else -> Triple("N/A", colors.muted, colors.surfaceSecondary)
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = displayName,
                style = MaterialTheme.typography.titleSmall,
                color = colors.foreground,
            )
            if (!item.detail.isNullOrBlank()) {
                Text(
                    text = item.detail!!,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.muted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (item.latencyMs != null) {
                Text(
                    text = "${item.latencyMs} ms",
                    style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                    color = colors.muted,
                )
            }
            StatusPill(label = label, dotColor = dot, backgroundColor = bg)
        }
    }
}

@Composable
private fun UnconfiguredEmptyState(
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = SaveCloudTheme.colors
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        CarbonCard(padding = 20.dp) {
            Text(
                text = "Conecta tu servidor SaveCloud",
                style = MaterialTheme.typography.headlineSmall,
                color = colors.foreground,
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = "Configura la URL de tu API y tu API Key de anfitrión para monitorear CPU, RAM, disco, servicios y logs en vivo.",
                style = MaterialTheme.typography.bodyMedium,
                color = colors.muted,
            )
            Spacer(modifier = Modifier.height(16.dp))
            Button(
                onClick = onOpenSettings,
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = colors.accent,
                    contentColor = colors.accentForeground,
                ),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Settings,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.size(8.dp))
                Text("Configurar servidor")
            }
        }
    }
}

private fun formatBytes(bytes: Long): String {
    if (bytes <= 0L) return "0 B"
    val units = arrayOf("B", "KB", "MB", "GB", "TB")
    var value = bytes.toDouble()
    var unitIdx = 0
    while (value >= 1024.0 && unitIdx < units.lastIndex) {
        value /= 1024.0
        unitIdx += 1
    }
    return String.format(Locale.US, "%.1f %s", value, units[unitIdx])
}

private fun formatUptime(seconds: Long): String {
    val days = seconds / 86_400
    val hours = (seconds % 86_400) / 3_600
    val minutes = (seconds % 3_600) / 60
    return when {
        days > 0 -> "${days}d ${hours}h"
        hours > 0 -> "${hours}h ${minutes}m"
        else -> "${minutes}m"
    }
}
