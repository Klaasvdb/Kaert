package io.github.klaasvdb.kaert.gsm

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

/**
 * Kaert op de gsm, zonder server: de web-app uit de map web/ (meegeleverd in de app) in een WebView.
 * Alles blijft op het toestel; de app heeft geen internettoegang.
 * Extra's die een website niet kan: scherm op de helderste stand, scherm aan houden, back-up bewaren.
 */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var bestandTerug: ValueCallback<Array<Uri>>? = null
    private var cameraVraag: PermissionRequest? = null
    private var teBewaren: String? = null

    private val kiesBestand = registerForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        bestandTerug?.onReceiveValue(uri?.let { arrayOf(it) })
        bestandTerug = null
    }
    private val maakBestand = registerForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        val tekst = teBewaren
        teBewaren = null
        if (uri == null || tekst == null) return@registerForActivityResult
        val ok = try {
            contentResolver.openOutputStream(uri)?.use { it.write(tekst.toByteArray()) } != null
        } catch (e: Exception) { false }
        Toast.makeText(this, if (ok) R.string.bewaard else R.string.niet_bewaard, Toast.LENGTH_SHORT).show()
    }
    private val vraagCamera = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        cameraVraag?.let { if (ok) it.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else it.deny() }
        cameraVraag = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val lader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        setContentView(web)
        web.setBackgroundColor(0xFF14181F.toInt())
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true          // de kaarten staan in localStorage
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false   // camerabeeld meteen tonen
        }
        web.addJavascriptInterface(Brug(), "KaertApp")

        web.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                lader.shouldInterceptRequest(request.url)

            /** Eigen pagina's in de app; links naar buiten (bv. de broncode) in de browser. */
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (_: ActivityNotFoundException) { }
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(r: PermissionRequest) {
                if (r.origin.host != HOST || PermissionRequest.RESOURCE_VIDEO_CAPTURE !in r.resources) { r.deny(); return }
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    r.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                } else {
                    cameraVraag?.deny()
                    cameraVraag = r
                    vraagCamera.launch(Manifest.permission.CAMERA)
                }
            }

            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                bestandTerug?.onReceiveValue(null)
                bestandTerug = cb
                // JSON-bestanden hebben op Android vaak geen nette bestandssoort: dan alles tonen.
                kiesBestand.launch(if (p.acceptTypes.any { it.startsWith("image/") }) "image/*" else "*/*")
                return true
            }
        }

        // Terugknop: eerst de lagen van de app sluiten (die zitten in de geschiedenis), dan de app.
        onBackPressedDispatcher.addCallback(this) { if (web.canGoBack()) web.goBack() else finish() }

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl("https://$HOST/index.html")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    /** App verlaten (of scherm uit): helderheid meteen terug naar normaal. */
    override fun onPause() {
        super.onPause()
        zetHelder(false)
        web.evaluateJavascript("window.kaertHelderUit && window.kaertHelderUit()", null)
    }

    override fun onDestroy() {
        bestandTerug?.onReceiveValue(null)
        cameraVraag?.deny()
        super.onDestroy()
    }

    private fun zetHelder(aan: Boolean) {
        window.attributes = window.attributes.apply {
            screenBrightness = if (aan) WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL else WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
        }
    }

    /** Wat app.js kan vragen (window.KaertApp). Alleen onze eigen pagina's draaien in deze WebView. */
    inner class Brug {
        @JavascriptInterface
        fun helder(aan: Boolean) = runOnUiThread { zetHelder(aan) }

        @JavascriptInterface
        fun schermAan(aan: Boolean) = runOnUiThread {
            if (aan) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }

        @JavascriptInterface
        fun bewaar(tekst: String, naam: String) = runOnUiThread {
            teBewaren = tekst
            maakBestand.launch(naam)
        }
    }

    companion object {
        private const val HOST = "appassets.androidplatform.net"
    }
}
