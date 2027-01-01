package com.savecloud.monitor.feature.logs

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.savecloud.monitor.core.data.MonitorRepository
import com.savecloud.monitor.core.designsystem.CarbonCard
import com.savecloud.monitor.core.designsystem.LogLevelBadge
import com.savecloud.monitor.core.designsystem.SaveCloudTheme
import com.savecloud.monitor.core.model.ServerLogEntry
import com.savecloud.monitor.core.model.ServerLogLevel
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private enum class LogFilter(val label: String) {
    ALL("Todos"),
    INFO("INFO"),
    WARN("WARN"),
    ERROR("ERROR"),
}

@Composable
fun LogsScreen(
    repository: MonitorRepository,
    modifier: Modifier = Modifier,
) {
    val liveLogs by repository.logs.collectAsStateWithLifecycle()
    val colors = SaveCloudTheme.colors
    val clipboard = LocalClipboardManager.current

    var query by rememberSaveable { mutableStateOf("") }
    var selectedFilter by rememberSaveable { mutableStateOf(LogFilter.ALL) }
    var paused by rememberSaveable { mutableStateOf(false) }
    var frozenLogs by remember { mutableStateOf<List<ServerLogEntry>>(emptyList()) }
    var expandedId by remember { mutableStateOf<Long?>(null) }

    val sourceLogs = if (paused) frozenLogs else liveLogs
    val filteredLogs = remember(sourceLogs, query, selectedFilter) {
        sourceLogs.filter { entry ->
            val levelMatches = when (selectedFilter) {
                LogFilter.ALL -> true
                LogFilter.INFO -> entry.parsedLevel == ServerLogLevel.INFO
                LogFilter.WARN -> entry.parsedLevel == ServerLogLevel.WARN
                LogFilter.ERROR -> entry.parsedLevel == ServerLogLevel.ERROR
            }
            val queryMatches = query.isBlank() ||
                entry.message.contains(query, ignoreCase = true) ||
                entry.source.contains(query, ignoreCase = true)
            levelMatches && queryMatches
        }
    }

    val listState = rememberLazyListState()
    LaunchedEffect(filteredLogs.size, paused) {
        if (!paused && filteredLogs.isNotEmpty()) {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            val nearBottom = lastVisible >= (filteredLogs.size - 4).coerceAtLeast(0)
            if (nearBottom || listState.firstVisibleItemIndex == 0) {
                listState.scrollToItem(filteredLogs.lastIndex)
            }
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background)
            .padding(horizontal = 16.dp, vertical = 14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text(
                    text = "Logs",
                    style = MaterialTheme.typography.headlineSmall,
                    color = colors.foreground,
                )
                Text(
                    text = "${filteredLogs.size} eventos${if (paused) " · Pausado" else ""}",
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.muted,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                IconButton(
                    onClick = {
                        if (!paused) {
                            frozenLogs = liveLogs
                            paused = true
                        } else {
                            paused = false
                        }
                    },
                ) {
                    Icon(
                        imageVector = if (paused) Icons.Outlined.PlayArrow else Icons.Outlined.Pause,
                        contentDescription = if (paused) "Reanudar" else "Pausar",
                        tint = if (paused) colors.warning else colors.foreground,
                    )
                }
                IconButton(
                    onClick = {
                        repository.clearLogs()
                        frozenLogs = emptyList()
                    },
                ) {
                    Icon(
                        imageVector = Icons.Outlined.DeleteSweep,
                        contentDescription = "Limpiar",
                        tint = colors.muted,
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(10.dp))

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = {
                Text(
                    text = "Filtrar por mensaje o módulo...",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.muted,
                )
            },
            leadingIcon = {
                Icon(
                    imageVector = Icons.Outlined.Search,
                    contentDescription = null,
                    tint = colors.muted,
                    modifier = Modifier.size(18.dp),
                )
            },
            singleLine = true,
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = colors.foreground,
                unfocusedBorderColor = colors.border,
                focusedContainerColor = colors.surface,
                unfocusedContainerColor = colors.surface,
                focusedTextColor = colors.foreground,
                unfocusedTextColor = colors.foreground,
            ),
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(modifier = Modifier.height(10.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LogFilter.entries.forEach { filter ->
                val selected = filter == selectedFilter
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (selected) colors.accent else colors.surfaceSecondary,
                    border = BorderStroke(1.dp, if (selected) colors.accent else colors.divider),
                    modifier = Modifier.clickable { selectedFilter = filter },
                ) {
                    Text(
                        text = filter.label,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (selected) colors.accentForeground else colors.muted,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        if (filteredLogs.isEmpty()) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = "Sin logs que coincidan con el filtro actual.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.muted,
                )
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(
                    items = filteredLogs,
                    key = { it.id },
                    contentType = { "log_item" },
                ) { entry ->
                    val expanded = expandedId == entry.id
                    LogItemRow(
                        entry = entry,
                        expanded = expanded,
                        onToggleExpand = {
                            expandedId = if (expanded) null else entry.id
                        },
                        onCopy = {
                            val formatted = "[${formatTime(entry.timestampMs)}] [${entry.level.uppercase()}] [${entry.source}] ${entry.message}"
                            clipboard.setText(AnnotatedString(formatted))
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun LogItemRow(
    entry: ServerLogEntry,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onCopy: () -> Unit,
) {
    val colors = SaveCloudTheme.colors
    CarbonCard(
        padding = 10.dp,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onToggleExpand),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            LogLevelBadge(level = entry.level)
            Text(
                text = formatTime(entry.timestampMs),
                fontFamily = FontFamily.Monospace,
                fontSize = 11.sp,
                color = colors.muted,
            )
            Text(
                text = entry.source,
                fontFamily = FontFamily.Monospace,
                fontSize = 11.sp,
                color = colors.muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            IconButton(
                onClick = onCopy,
                modifier = Modifier.size(28.dp),
            ) {
                Icon(
                    imageVector = Icons.Outlined.ContentCopy,
                    contentDescription = "Copiar log",
                    tint = colors.muted,
                    modifier = Modifier.size(15.dp),
                )
            }
        }
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = entry.message,
            fontFamily = FontFamily.Monospace,
            fontSize = 12.sp,
            lineHeight = 17.sp,
            color = colors.foreground,
            maxLines = if (expanded) Int.MAX_VALUE else 3,
            overflow = TextOverflow.Ellipsis,
        )
        val metadata = entry.metadata
        if (expanded && !metadata.isNullOrEmpty()) {
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = metadata.entries.joinToString("\n") { (k, v) -> "$k: $v" },
                fontFamily = FontFamily.Monospace,
                fontSize = 11.sp,
                lineHeight = 15.sp,
                color = colors.muted,
            )
        }
    }
}

private val LOG_TIME_FORMATTER: DateTimeFormatter =
    DateTimeFormatter.ofPattern("HH:mm:ss.SSS").withZone(ZoneId.systemDefault())

private fun formatTime(tsMs: Long): String =
    LOG_TIME_FORMATTER.format(Instant.ofEpochMilli(tsMs))
