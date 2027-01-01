package com.savecloud.monitor.core.network

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.savecloud.monitor.core.model.ServerConfig
import com.savecloud.monitor.core.model.ThemeMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Stores server URL, API Key, and theme preference encrypted via Android Keystore.
 */
class SecureConfigStore(context: Context) {

    private val prefs: SharedPreferences = createEncryptedPrefs(context.applicationContext)
    private val _config = MutableStateFlow(readConfig())
    val config: StateFlow<ServerConfig> = _config.asStateFlow()

    fun saveConnection(baseUrl: String, apiKey: String) {
        val normalizedUrl = baseUrl.trim().trimEnd('/')
        val trimmedKey = apiKey.trim()
        prefs.edit()
            .putString(KEY_BASE_URL, normalizedUrl)
            .putString(KEY_API_KEY, trimmedKey)
            .apply()
        _config.value = _config.value.copy(
            baseUrl = normalizedUrl,
            apiKey = trimmedKey,
        )
    }

    fun saveThemeMode(themeMode: ThemeMode) {
        prefs.edit()
            .putString(KEY_THEME_MODE, themeMode.name)
            .apply()
        _config.value = _config.value.copy(themeMode = themeMode)
    }

    private fun readConfig(): ServerConfig {
        val baseUrl = prefs.getString(KEY_BASE_URL, "") ?: ""
        val apiKey = prefs.getString(KEY_API_KEY, "") ?: ""
        val themeRaw = prefs.getString(KEY_THEME_MODE, ThemeMode.DARK.name) ?: ThemeMode.DARK.name
        val themeMode = runCatching { ThemeMode.valueOf(themeRaw) }.getOrDefault(ThemeMode.DARK)
        return ServerConfig(baseUrl = baseUrl, apiKey = apiKey, themeMode = themeMode)
    }

    companion object {
        private const val PREFS_FILE = "savecloud_monitor_secure_prefs"
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_API_KEY = "api_key"
        private const val KEY_THEME_MODE = "theme_mode"

        private fun createEncryptedPrefs(context: Context): SharedPreferences = runCatching {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                context,
                PREFS_FILE,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        }.getOrElse {
            context.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)
        }
    }
}
