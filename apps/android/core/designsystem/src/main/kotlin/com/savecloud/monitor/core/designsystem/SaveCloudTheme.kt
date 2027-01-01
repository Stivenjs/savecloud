package com.savecloud.monitor.core.designsystem

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * SaveCloud "Neutral Carbon" Theme — exact 1:1 token parity with apps/desktop/src/styles/index.css.
 * Pure achromatic surfaces (zero blue/purple tint) + high-contrast monochrome accent.
 */
@Immutable
data class SaveCloudColors(
    val isDark: Boolean,
    val background: Color,
    val surface: Color,
    val surfaceSecondary: Color,
    val surfaceTertiary: Color,
    val foreground: Color,
    val muted: Color,
    val divider: Color,
    val border: Color,
    val accent: Color,
    val accentForeground: Color,
    val success: Color,
    val successBg: Color,
    val warning: Color,
    val warningBg: Color,
    val danger: Color,
    val dangerBg: Color,
    val topHighlight: Color,
)

private val DarkSaveCloudColors = SaveCloudColors(
    isDark = true,
    background = Color(0xFF111111),       // --sc-content1
    surface = Color(0xFF191919),          // --sc-content2
    surfaceSecondary = Color(0xFF222222), // --sc-content3
    surfaceTertiary = Color(0xFF2E2E2E),  // --sc-content4
    foreground = Color(0xFFF5F5F5),       // --sc-primary / --foreground
    muted = Color(0xFF999999),            // --sc-default-500 / --muted
    divider = Color(0x11FFFFFF),          // rgba(255, 255, 255, 0.065)
    border = Color(0xFF2A2A2A),           // --border
    accent = Color(0xFFF5F5F5),           // --accent
    accentForeground = Color(0xFF0A0A0A), // --accent-foreground
    success = Color(0xFF5CD0C2),          // --sc-success-500
    successBg = Color(0xFF0A2422),        // --sc-success-50
    warning = Color(0xFFFACC15),          // --sc-warning-500
    warningBg = Color(0xFF2E2005),        // --sc-warning-50
    danger = Color(0xFFF87171),           // --sc-danger-500
    dangerBg = Color(0xFF2E0808),         // --sc-danger-50
    topHighlight = Color(0x0EFFFFFF),     // subtle top-edge refraction
)

private val LightSaveCloudColors = SaveCloudColors(
    isDark = false,
    background = Color(0xFFFAFAFA),       // --sc-default-50 / --background
    surface = Color(0xFFFFFFFF),          // --sc-content1 / --surface
    surfaceSecondary = Color(0xFFF5F5F5), // --sc-content2
    surfaceTertiary = Color(0xFFE5E5E5),  // --sc-content3
    foreground = Color(0xFF171717),       // --sc-default-900
    muted = Color(0xFF737373),            // --sc-default-500
    divider = Color(0x12000000),          // rgba(0, 0, 0, 0.07)
    border = Color(0xFFE5E5E5),           // --border
    accent = Color(0xFF171717),           // --accent
    accentForeground = Color(0xFFFFFFFF), // --accent-foreground
    success = Color(0xFF0D9488),          // --sc-success-600
    successBg = Color(0xFFF0FDFA),        // --sc-success-50
    warning = Color(0xFFCA8A04),          // --sc-warning-600
    warningBg = Color(0xFFFEFCE8),        // --sc-warning-50
    danger = Color(0xFFDC2626),           // --sc-danger-600
    dangerBg = Color(0xFFFEF2F2),         // --sc-danger-50
    topHighlight = Color(0x00FFFFFF),
)

val LocalSaveCloudColors = staticCompositionLocalOf { DarkSaveCloudColors }

val PlusJakartaSansFontFamily = FontFamily(
    Font(R.font.plus_jakarta_sans_regular, FontWeight.Normal),
    Font(R.font.plus_jakarta_sans_medium, FontWeight.Medium),
    Font(R.font.plus_jakarta_sans_semibold, FontWeight.SemiBold),
    Font(R.font.plus_jakarta_sans_bold, FontWeight.Bold),
)

val SaveCloudTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.5).sp,
        fontFeatureSettings = "tnum",
    ),
    headlineSmall = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
        letterSpacing = (-0.3).sp,
    ),
    titleMedium = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
    ),
    titleSmall = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 13.sp,
        lineHeight = 18.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = PlusJakartaSansFontFamily,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        letterSpacing = 0.2.sp,
    ),
)

val SaveCloudShapes = Shapes(
    small = RoundedCornerShape(8.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(14.dp),
)

object SaveCloudTheme {
    val colors: SaveCloudColors
        @Composable get() = LocalSaveCloudColors.current
}

@Composable
fun SaveCloudMonitorTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val scColors = if (darkTheme) DarkSaveCloudColors else LightSaveCloudColors
    val materialColors = if (darkTheme) {
        darkColorScheme(
            primary = scColors.accent,
            onPrimary = scColors.accentForeground,
            secondary = scColors.muted,
            onSecondary = scColors.accentForeground,
            background = scColors.background,
            onBackground = scColors.foreground,
            surface = scColors.surface,
            onSurface = scColors.foreground,
            surfaceVariant = scColors.surfaceSecondary,
            onSurfaceVariant = scColors.muted,
            outline = scColors.border,
            outlineVariant = scColors.divider,
            error = scColors.danger,
            onError = Color(0xFFFFFFFF),
        )
    } else {
        lightColorScheme(
            primary = scColors.accent,
            onPrimary = scColors.accentForeground,
            secondary = scColors.muted,
            onSecondary = scColors.accentForeground,
            background = scColors.background,
            onBackground = scColors.foreground,
            surface = scColors.surface,
            onSurface = scColors.foreground,
            surfaceVariant = scColors.surfaceSecondary,
            onSurfaceVariant = scColors.muted,
            outline = scColors.border,
            outlineVariant = scColors.divider,
            error = scColors.danger,
            onError = Color(0xFFFFFFFF),
        )
    }

    CompositionLocalProvider(LocalSaveCloudColors provides scColors) {
        MaterialTheme(
            colorScheme = materialColors,
            typography = SaveCloudTypography,
            shapes = SaveCloudShapes,
            content = content,
        )
    }
}
