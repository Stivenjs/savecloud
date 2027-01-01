package com.savecloud.monitor.core.designsystem

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun CarbonCard(
    modifier: Modifier = Modifier,
    padding: Dp = 14.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = SaveCloudTheme.colors
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        color = colors.surface,
        border = BorderStroke(1.dp, colors.divider),
        tonalElevation = 0.dp,
        shadowElevation = if (colors.isDark) 0.dp else 1.dp,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(padding),
            content = content,
        )
    }
}

@Composable
fun SectionHeader(
    title: String,
    subtitle: String? = null,
    modifier: Modifier = Modifier,
) {
    val colors = SaveCloudTheme.colors
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = colors.foreground,
        )
        if (subtitle != null) {
            Text(
                text = subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = colors.muted,
            )
        }
    }
}

@Composable
fun StatusPill(
    label: String,
    dotColor: Color,
    backgroundColor: Color,
    textColor: Color = dotColor,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(backgroundColor)
            .border(1.dp, dotColor.copy(alpha = 0.25f), RoundedCornerShape(999.dp))
            .padding(horizontal = 9.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(dotColor),
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = textColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun severityColorForPercent(percent: Double): Color {
    val colors = SaveCloudTheme.colors
    return when {
        percent >= 85.0 -> colors.danger
        percent >= 70.0 -> colors.warning
        else -> colors.success
    }
}

@Composable
fun MetricProgressBar(
    percent: Float,
    color: Color,
    modifier: Modifier = Modifier,
) {
    val colors = SaveCloudTheme.colors
    val animated by animateFloatAsState(
        targetValue = (percent / 100f).coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 380),
        label = "metricBar",
    )
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(5.dp)
            .clip(RoundedCornerShape(999.dp))
            .background(colors.surfaceTertiary),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(animated)
                .height(5.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(color),
        )
    }
}

@Composable
fun MetricStatCard(
    label: String,
    value: String,
    detail: String,
    percent: Double? = null,
    accentColor: Color = SaveCloudTheme.colors.foreground,
    modifier: Modifier = Modifier,
) {
    val colors = SaveCloudTheme.colors
    CarbonCard(modifier = modifier, padding = 14.dp) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = colors.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.displaySmall.copy(
                fontSize = 24.sp,
                lineHeight = 28.sp,
            ),
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = detail,
            style = MaterialTheme.typography.bodySmall,
            color = colors.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (percent != null) {
            Spacer(modifier = Modifier.height(10.dp))
            MetricProgressBar(percent = percent.toFloat(), color = accentColor)
        }
    }
}

@Composable
fun LiveSparklineChart(
    cpuPoints: List<Float>,
    ramPoints: List<Float>,
    modifier: Modifier = Modifier,
) {
    val colors = SaveCloudTheme.colors
    val cpuColor = colors.success
    val ramColor = colors.foreground.copy(alpha = 0.72f)
    val gridColor = colors.divider

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(112.dp),
    ) {
        val w = size.width
        val h = size.height
        if (w <= 0f || h <= 0f) return@Canvas

        // Subtle horizontal reference grid (25%, 50%, 75%)
        listOf(0.25f, 0.5f, 0.75f).forEach { fraction ->
            val y = h * fraction
            drawLine(
                color = gridColor,
                start = Offset(0f, y),
                end = Offset(w, y),
                strokeWidth = 1.dp.toPx(),
            )
        }

        fun drawSeries(points: List<Float>, strokeColor: Color, fillArea: Boolean) {
            if (points.size < 2) return
            val stepX = w / (points.size - 1).coerceAtLeast(1)
            val linePath = Path()
            val fillPath = Path()

            points.forEachIndexed { index, raw ->
                val clamped = raw.coerceIn(0f, 100f)
                val x = index * stepX
                val y = h - (clamped / 100f) * (h - 8.dp.toPx()) - 4.dp.toPx()
                if (index == 0) {
                    linePath.moveTo(x, y)
                    fillPath.moveTo(x, h)
                    fillPath.lineTo(x, y)
                } else {
                    linePath.lineTo(x, y)
                    fillPath.lineTo(x, y)
                }
            }

            if (fillArea) {
                fillPath.lineTo(w, h)
                fillPath.close()
                drawPath(
                    path = fillPath,
                    brush = Brush.verticalGradient(
                        colors = listOf(strokeColor.copy(alpha = 0.22f), Color.Transparent),
                        startY = 0f,
                        endY = h,
                    ),
                )
            }

            drawPath(
                path = linePath,
                color = strokeColor,
                style = Stroke(
                    width = 2.dp.toPx(),
                    cap = StrokeCap.Round,
                    join = StrokeJoin.Round,
                ),
            )
        }

        drawSeries(ramPoints, ramColor, fillArea = false)
        drawSeries(cpuPoints, cpuColor, fillArea = true)
    }
}

@Composable
fun LogLevelBadge(
    level: String,
    modifier: Modifier = Modifier,
) {
    val colors = SaveCloudTheme.colors
    val normalized = level.uppercase()
    val (fg, bg) = when (normalized) {
        "ERROR", "FATAL" -> colors.danger to colors.dangerBg
        "WARN", "WARNING" -> colors.warning to colors.warningBg
        "INFO" -> colors.success to colors.successBg
        else -> colors.muted to colors.surfaceSecondary
    }
    Box(
        modifier = modifier
            .width(46.dp)
            .clip(RoundedCornerShape(6.dp))
            .background(bg)
            .padding(vertical = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = normalized.take(5),
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.SemiBold,
            fontSize = 10.sp,
            color = fg,
            maxLines = 1,
        )
    }
}
