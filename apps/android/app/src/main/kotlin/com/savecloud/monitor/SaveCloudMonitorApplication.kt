package com.savecloud.monitor

import android.app.Application
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import com.savecloud.monitor.core.data.MonitorRepository
import com.savecloud.monitor.core.network.ObservabilityApiClient
import com.savecloud.monitor.core.network.ObservabilityWebSocketClient
import com.savecloud.monitor.core.network.SecureConfigStore

class AppContainer(application: Application) {
    private val httpClient = ObservabilityApiClient.defaultOkHttpClient()
    private val json = ObservabilityApiClient.defaultJson()
    private val configStore = SecureConfigStore(application)
    private val apiClient = ObservabilityApiClient(httpClient = httpClient, json = json)
    private val wsClient = ObservabilityWebSocketClient(httpClient = httpClient, json = json)

    val monitorRepository: MonitorRepository = MonitorRepository(
        configStore = configStore,
        apiClient = apiClient,
        wsClient = wsClient,
    )
}

class SaveCloudMonitorApplication : Application() {
    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)

        ProcessLifecycleOwner.get().lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onStart(owner: LifecycleOwner) {
                    container.monitorRepository.setForegroundActive(true)
                }

                override fun onStop(owner: LifecycleOwner) {
                    container.monitorRepository.setForegroundActive(false)
                }
            },
        )
    }
}
