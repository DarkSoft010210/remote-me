package app.remoteme.originpolicy

import android.os.Handler
import android.os.Looper
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewFeature
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.URI
import java.util.concurrent.Executor

class OriginPolicyModule : Module() {
    override fun definition() = ModuleDefinition {
        Name("RemoteMeOriginPolicy")

        AsyncFunction("restrictToOrigin") { origin: String, promise: Promise ->
            try {
                check(WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE))
                val uri = URI(origin)
                val host = requireNotNull(uri.host)
                val port = if (uri.port == -1) 443 else uri.port
                require(uri.scheme == "https" && uri.rawUserInfo == null && uri.rawPath.isEmpty())
                require(uri.rawQuery == null && uri.rawFragment == null && port in 1..65535)

                // Android's navigation callback skips POST. Only the exact gateway can
                // connect directly. All other WebView network traffic reaches a local
                // listener that closes every connection without forwarding anything.
                val config = ProxyConfig.Builder()
                    .addProxyRule("http://127.0.0.1:${RejectingProxy.port}")
                    .removeImplicitRules()
                    .addBypassRule("https://$host:$port")
                    .addBypassRule("wss://$host:$port")
                    .build()

                val mainHandler = Handler(Looper.getMainLooper())
                val mainExecutor = Executor { command -> mainHandler.post(command) }
                mainExecutor.execute {
                    try {
                        ProxyController.getInstance().setProxyOverride(config, mainExecutor) {
                            promise.resolve()
                        }
                    } catch (error: Exception) {
                        promise.reject("ERR_ORIGIN_POLICY", "Could not apply WebView network policy", error)
                    }
                }
            } catch (error: Exception) {
                promise.reject("ERR_ORIGIN_POLICY", "Could not prepare WebView network policy", error)
            }
        }
    }
}

private object RejectingProxy {
    private val listener = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))

    init {
        Thread({
            while (!listener.isClosed) {
                val client = try {
                    listener.accept()
                } catch (_: IOException) {
                    break
                }
                runCatching { client.close() }
            }
        }, "RemoteMeRejectingProxy").apply {
            isDaemon = true
            start()
        }
    }

    val port: Int get() = listener.localPort
}
