package com.savecloud.monitor

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.MonitorHeart
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.Terminal
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.savecloud.monitor.core.data.MonitorRepository
import com.savecloud.monitor.core.designsystem.SaveCloudMonitorTheme
import com.savecloud.monitor.core.designsystem.SaveCloudTheme
import com.savecloud.monitor.core.model.ThemeMode
import com.savecloud.monitor.feature.dashboard.DashboardScreen
import com.savecloud.monitor.feature.logs.LogsScreen
import com.savecloud.monitor.feature.settings.SettingsScreen

private enum class MonitorTab(val label: String, val icon: ImageVector) {
    DASHBOARD("Monitor", Icons.Outlined.MonitorHeart),
    LOGS("Logs", Icons.Outlined.Terminal),
    SETTINGS("Ajustes", Icons.Outlined.Settings),
}

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val repository = (application as SaveCloudMonitorApplication).container.monitorRepository

        setContent {
            val config by repository.config.collectAsStateWithLifecycle()
            val darkTheme = when (config.themeMode) {
                ThemeMode.DARK -> true
                ThemeMode.LIGHT -> false
                ThemeMode.SYSTEM -> isSystemInDarkTheme()
            }

            SideEffect {
                val barStyle = if (darkTheme) {
                    SystemBarStyle.dark(Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                }
                enableEdgeToEdge(statusBarStyle = barStyle, navigationBarStyle = barStyle)
            }

            SaveCloudMonitorTheme(darkTheme = darkTheme) {
                SaveCloudMonitorRoot(
                    repository = repository,
                    initiallyConfigured = config.isConfigured,
                )
            }
        }
    }
}

@Composable
private fun SaveCloudMonitorRoot(
    repository: MonitorRepository,
    initiallyConfigured: Boolean,
) {
    var selectedTab by rememberSaveable {
        mutableStateOf(if (initiallyConfigured) MonitorTab.DASHBOARD else MonitorTab.SETTINGS)
    }
    val colors = SaveCloudTheme.colors

    Scaffold(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.background),
        containerColor = colors.background,
        contentWindowInsets = WindowInsets(0, 0, 0, 0),
        bottomBar = {
            androidx.compose.foundation.layout.Column(
                modifier = Modifier
                    .background(colors.surface)
                    .navigationBarsPadding(),
            ) {
                HorizontalDivider(thickness = 1.dp, color = colors.divider)
                NavigationBar(
                    containerColor = colors.surface,
                    tonalElevation = 0.dp,
                ) {
                    MonitorTab.entries.forEach { tab ->
                        val isSelected = selectedTab == tab
                        NavigationBarItem(
                            selected = isSelected,
                            onClick = { selectedTab = tab },
                            icon = {
                                Icon(
                                    imageVector = tab.icon,
                                    contentDescription = tab.label,
                                )
                            },
                            label = { Text(tab.label) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = colors.foreground,
                                selectedTextColor = colors.foreground,
                                indicatorColor = colors.surfaceSecondary,
                                unselectedIconColor = colors.muted,
                                unselectedTextColor = colors.muted,
                            ),
                        )
                    }
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(innerPadding),
        ) {
            when (selectedTab) {
                MonitorTab.DASHBOARD -> DashboardScreen(
                    repository = repository,
                    onOpenSettings = { selectedTab = MonitorTab.SETTINGS },
                )
                MonitorTab.LOGS -> LogsScreen(repository = repository)
                MonitorTab.SETTINGS -> SettingsScreen(
                    repository = repository,
                    onSaved = { selectedTab = MonitorTab.DASHBOARD },
                )
            }
        }
    }
}
