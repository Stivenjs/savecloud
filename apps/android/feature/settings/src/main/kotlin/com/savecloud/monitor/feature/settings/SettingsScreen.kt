package com.savecloud.monitor.feature.settings

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BrightnessAuto
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.savecloud.monitor.core.data.MonitorRepository
import com.savecloud.monitor.core.designsystem.CarbonCard
import com.savecloud.monitor.core.designsystem.SaveCloudTheme
import com.savecloud.monitor.core.designsystem.SectionHeader
import com.savecloud.monitor.core.model.ThemeMode
import com.savecloud.monitor.core.network.ConnectionTestResult
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    repository: MonitorRepository,
    onSaved: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val config by repository.config.collectAsStateWithLifecycle()
    val colors = SaveCloudTheme.colors
    val scope = rememberCoroutineScope()

    var baseUrl by remember { mutableStateOf(config.baseUrl) }
    var apiKey by remember { mutableStateOf(config.apiKey) }
    var showKey by remember { mutableStateOf(false) }
    var isTesting by remember { mutableStateOf(false) }
    var testResult by remember { mutableStateOf<ConnectionTestResult?>(null) }
    var themeMenuExpanded by remember { mutableStateOf(false) }

    LaunchedEffect(config.baseUrl, config.apiKey) {
        if (baseUrl.isBlank() && config.baseUrl.isNotBlank()) baseUrl = config.baseUrl
        if (apiKey.isBlank() && config.apiKey.isNotBlank()) apiKey = config.apiKey
    }

    val themeIcon = when (config.themeMode) {
        ThemeMode.DARK -> Icons.Outlined.DarkMode
        ThemeMode.LIGHT -> Icons.Outlined.LightMode
        ThemeMode.SYSTEM -> Icons.Outlined.BrightnessAuto
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Ajustes",
                style = MaterialTheme.typography.headlineSmall,
                color = colors.foreground,
            )
            Box {
                IconButton(onClick = { themeMenuExpanded = true }) {
                    Icon(
                        imageVector = themeIcon,
                        contentDescription = "Cambiar tema",
                        tint = colors.muted,
                        modifier = Modifier.size(20.dp),
                    )
                }
                DropdownMenu(
                    expanded = themeMenuExpanded,
                    onDismissRequest = { themeMenuExpanded = false },
                    containerColor = colors.surface,
                    border = BorderStroke(1.dp, colors.divider),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    listOf(
                        Triple(ThemeMode.DARK, "Oscuro", Icons.Outlined.DarkMode),
                        Triple(ThemeMode.LIGHT, "Claro", Icons.Outlined.LightMode),
                        Triple(ThemeMode.SYSTEM, "Sistema", Icons.Outlined.BrightnessAuto),
                    ).forEach { (mode, label, icon) ->
                        val selected = config.themeMode == mode
                        DropdownMenuItem(
                            text = {
                                Text(
                                    text = label,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (selected) colors.foreground else colors.muted,
                                )
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    tint = if (selected) colors.foreground else colors.muted,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                            trailingIcon = if (selected) {
                                {
                                    Icon(
                                        imageVector = Icons.Outlined.Check,
                                        contentDescription = null,
                                        tint = colors.success,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            } else {
                                null
                            },
                            onClick = {
                                repository.saveThemeMode(mode)
                                themeMenuExpanded = false
                            },
                        )
                    }
                }
            }
        }

        CarbonCard(padding = 16.dp) {
            SectionHeader(title = "Conexión al servidor")
            Spacer(modifier = Modifier.height(12.dp))

            Text(
                text = "URL de la API",
                style = MaterialTheme.typography.labelMedium,
                color = colors.muted,
            )
            Spacer(modifier = Modifier.height(6.dp))
            OutlinedTextField(
                value = baseUrl,
                onValueChange = { baseUrl = it },
                placeholder = {
                    Text(
                        text = "https://tu-servidor.com o http://127.0.0.1:3000",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                },
                singleLine = true,
                shape = RoundedCornerShape(10.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = colors.foreground,
                    unfocusedBorderColor = colors.border,
                    focusedContainerColor = colors.surfaceSecondary,
                    unfocusedContainerColor = colors.surfaceSecondary,
                    focusedTextColor = colors.foreground,
                    unfocusedTextColor = colors.foreground,
                ),
                modifier = Modifier.fillMaxWidth(),
            )

            Spacer(modifier = Modifier.height(12.dp))

            Text(
                text = "API Key de anfitrión (x-api-key)",
                style = MaterialTheme.typography.labelMedium,
                color = colors.muted,
            )
            Spacer(modifier = Modifier.height(6.dp))
            OutlinedTextField(
                value = apiKey,
                onValueChange = { apiKey = it },
                placeholder = {
                    Text(
                        text = "SYNC_GAMES_API_KEY",
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.muted,
                    )
                },
                singleLine = true,
                visualTransformation = if (showKey) VisualTransformation.None else PasswordVisualTransformation(),
                trailingIcon = {
                    IconButton(onClick = { showKey = !showKey }) {
                        Icon(
                            imageVector = if (showKey) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                            contentDescription = "Mostrar/ocultar",
                            tint = colors.muted,
                        )
                    }
                },
                shape = RoundedCornerShape(10.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = colors.foreground,
                    unfocusedBorderColor = colors.border,
                    focusedContainerColor = colors.surfaceSecondary,
                    unfocusedContainerColor = colors.surfaceSecondary,
                    focusedTextColor = colors.foreground,
                    unfocusedTextColor = colors.foreground,
                ),
                modifier = Modifier.fillMaxWidth(),
            )

            if (testResult != null) {
                val res = testResult!!
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = res.message,
                    style = MaterialTheme.typography.bodySmall,
                    color = if (res.success) colors.success else colors.danger,
                )
            }

            Spacer(modifier = Modifier.height(16.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            isTesting = true
                            testResult = repository.testConnection(baseUrl, apiKey)
                            isTesting = false
                        }
                    },
                    enabled = !isTesting,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, colors.border),
                    modifier = Modifier.weight(1f),
                ) {
                    if (isTesting) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp,
                            color = colors.foreground,
                        )
                    } else {
                        Text("Probar", color = colors.foreground)
                    }
                }

                Button(
                    onClick = {
                        repository.saveConnection(baseUrl, apiKey)
                        onSaved()
                    },
                    enabled = baseUrl.isNotBlank() && apiKey.isNotBlank(),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = colors.accent,
                        contentColor = colors.accentForeground,
                    ),
                    modifier = Modifier.weight(1f),
                ) {
                    Text("Guardar")
                }
            }
        }
    }
}
