package io.github.klaasvdb.kaert

import android.app.Activity
import android.app.RemoteInput
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.ListHeader
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import androidx.wear.compose.navigation.SwipeDismissableNavHost
import androidx.wear.compose.navigation.composable
import androidx.wear.compose.navigation.rememberSwipeDismissableNavController
import androidx.wear.input.RemoteInputIntentHelper
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

class MainActivity : ComponentActivity() {
    /** Kaart die de tegel vroeg te openen (extra [KAART]). */
    private val teOpenen = mutableStateOf<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val opslag = Opslag(this)
        if (savedInstanceState == null) teOpenen.value = intent?.getStringExtra(KAART)
        setContent { MaterialTheme { App(opslag, teOpenen) } }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        teOpenen.value = intent.getStringExtra(KAART)
    }

    companion object { const val KAART = "kaart" }
}

@Composable
fun App(opslag: Opslag, teOpenen: androidx.compose.runtime.MutableState<String?>) {
    val nav = rememberSwipeDismissableNavController()
    val begin = if (opslag.sleutel == null) "koppel" else "lijst"
    // Vanaf de tegel: meteen de barcode (terugvegen = de lijst).
    LaunchedEffect(teOpenen.value) {
        val id = teOpenen.value ?: return@LaunchedEffect
        teOpenen.value = null
        if (opslag.sleutel != null && opslag.kaarten().any { it.id == id }) {
            opslag.telGebruik(id)
            nav.navigate("kaart/$id") { popUpTo("lijst") }
        }
    }
    SwipeDismissableNavHost(navController = nav, startDestination = begin) {
        composable("koppel") {
            KoppelScherm(opslag) { nav.navigate("lijst") { popUpTo("koppel") { inclusive = true } } }
        }
        composable("lijst") {
            LijstScherm(opslag,
                open = { nav.navigate("kaart/$it") },
                instellingen = { nav.navigate("instellingen") },
                ontkoppeld = { nav.navigate("koppel") { popUpTo("lijst") { inclusive = true } } })
        }
        composable("kaart/{id}") { e ->
            val id = e.arguments?.getString("id") ?: ""
            opslag.kaarten().firstOrNull { it.id == id }?.let { KaartScherm(it) }
        }
        composable("instellingen") {
            InstellingenScherm(opslag) { nav.navigate("koppel") { popUpTo(0) } }
        }
    }
}

/** Tekstinvoer op het horloge (toetsenbord of spraak). */
@Composable
fun tekstInvoer(label: String, klaar: (String) -> Unit): () -> Unit {
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        r.data?.let { RemoteInput.getResultsFromIntent(it)?.getCharSequence("invoer")?.toString()?.let(klaar) }
    }
    return {
        val intent = RemoteInputIntentHelper.createActionRemoteInputIntent()
        RemoteInputIntentHelper.putRemoteInputsExtra(intent, listOf(RemoteInput.Builder("invoer").setLabel(label).build()))
        launcher.launch(intent)
    }
}

@Composable
fun Lijst(content: androidx.wear.compose.foundation.lazy.ScalingLazyListScope.() -> Unit) {
    val staat = rememberScalingLazyListState()
    Scaffold(timeText = { TimeText() }, positionIndicator = { PositionIndicator(staat) }) {
        ScalingLazyColumn(Modifier.fillMaxSize(), state = staat, content = content)
    }
}

@Composable
fun KoppelScherm(opslag: Opslag, gekoppeld: () -> Unit) {
    var server by remember { mutableStateOf(opslag.server) }
    var code by remember { mutableStateOf<String?>(null) }
    var poll by remember { mutableStateOf<String?>(null) }
    var bezig by remember { mutableStateOf(false) }
    var fout by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val wijzigServer = tekstInvoer("Adres van je Kaert-server") { t ->
        var s = t.trim().trimEnd('/')
        if (s.isNotEmpty() && !s.startsWith("http")) s = "https://$s"
        server = s; opslag.server = s
    }

    LaunchedEffect(poll) {
        val p = poll ?: return@LaunchedEffect
        repeat(200) {                      // max. 10 minuten
            delay(3000)
            try {
                val r = Api.koppelStatus(server, p)
                if (r != null) {
                    opslag.sleutel = r.first; opslag.titel = r.second
                    try { Api.ververs(opslag) } catch (_: Exception) { }
                    gekoppeld(); return@LaunchedEffect
                }
            } catch (e: Exception) { fout = e.message; code = null; poll = null; return@LaunchedEffect }
        }
        fout = "De code is verlopen."; code = null; poll = null
    }

    Lijst {
        item { ListHeader { Text("Kaert koppelen") } }
        if (code != null) {
            item {
                Text(code!!, fontSize = 34.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace,
                    letterSpacing = 3.sp, color = Color.White, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
            item {
                Text("Vul deze code in op je Kaert-site: Menu → Horloge koppelen.", textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.caption2, modifier = Modifier.padding(horizontal = 12.dp))
            }
            item { CircularProgressIndicator(Modifier.size(28.dp)) }
        } else {
            item {
                Chip(onClick = wijzigServer, modifier = Modifier.fillMaxWidth(),
                    label = { Text("Server") },
                    secondaryLabel = { Text(server.ifEmpty { "tik om in te stellen" }, maxLines = 2, overflow = TextOverflow.Ellipsis) },
                    colors = ChipDefaults.secondaryChipColors())
            }
            item {
                Chip(modifier = Modifier.fillMaxWidth(), enabled = server.startsWith("http") && !bezig,
                    label = { Text(if (bezig) "Even geduld…" else "Koppelen") },
                    onClick = {
                        fout = null; bezig = true
                        scope.launch {
                            try { Api.startKoppel(server).also { code = it.code; poll = it.poll } }
                            catch (e: Exception) { fout = e.message ?: "geen verbinding" }
                            bezig = false
                        }
                    })
            }
        }
        fout?.let { item { Text(it, color = Color(0xFFFFB4AD), textAlign = TextAlign.Center, style = MaterialTheme.typography.caption2) } }
    }
}

@Composable
fun LijstScherm(opslag: Opslag, open: (String) -> Unit, instellingen: () -> Unit, ontkoppeld: () -> Unit) {
    var kaarten by remember { mutableStateOf(opslag.kaarten()) }
    var status by remember { mutableStateOf("") }
    var bezig by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val ververs: () -> Unit = {
        bezig = true
        scope.launch {
            status = try { Api.ververs(opslag); kaarten = opslag.kaarten(); "" }
            catch (e: NietGekoppeld) { opslag.ontkoppel(); ontkoppeld(); "" }
            catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { android.util.Log.w("Kaert", "vernieuwen mislukt", e); "Offline: kaarten van de laatste keer" }
            bezig = false
        }
    }
    LaunchedEffect(Unit) { ververs() }     // bij openen stil bijwerken; de bewaarde kaarten staan er meteen

    Lijst {
        item { ListHeader { Text(opslag.titel) } }
        if (kaarten.isEmpty()) item { Text("Nog geen kaarten. Voeg ze toe op je gsm.", textAlign = TextAlign.Center) }
        items(kaarten, key = { it.id }) { k ->
            val achter = Color(k.kleur)
            val voor = if (achter.luminance() > 0.55f) Color(0xFF111111) else Color.White
            Chip(onClick = { opslag.telGebruik(k.id); open(k.id) }, modifier = Modifier.fillMaxWidth(),
                label = { Text(k.naam, maxLines = 2, overflow = TextOverflow.Ellipsis, fontWeight = FontWeight.SemiBold) },
                secondaryLabel = k.bonTekst()?.let { t -> { Text(t, maxLines = 1, overflow = TextOverflow.Ellipsis) } },
                icon = { Logo(k) },
                colors = ChipDefaults.chipColors(backgroundColor = achter, contentColor = voor))
        }
        item {
            Chip(onClick = ververs, enabled = !bezig, modifier = Modifier.fillMaxWidth(),
                label = { Text(if (bezig) "Bijwerken…" else "Vernieuwen") },
                secondaryLabel = {
                    Text(status.ifEmpty {
                        if (opslag.bijgewerkt > 0) "bijgewerkt " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(opslag.bijgewerkt)) else ""
                    }, maxLines = 2)
                },
                colors = ChipDefaults.secondaryChipColors())
        }
        item { Chip(onClick = instellingen, label = { Text("Instellingen") }, colors = ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth()) }
    }
}

@Composable
fun Logo(k: Kaart) {
    val bmp = remember(k.logo) { k.logoBitmap() }
    Box(Modifier.size(ChipDefaults.LargeIconSize).clip(RoundedCornerShape(8.dp)).background(Color.White), contentAlignment = Alignment.Center) {
        if (bmp != null) Image(bmp.asImageBitmap(), null, Modifier.size(ChipDefaults.LargeIconSize - 4.dp), contentScale = ContentScale.Fit)
        else Text(k.naam.take(1).uppercase(), color = Color(k.kleur), fontWeight = FontWeight.Bold)
    }
}

/** De barcode: wit scherm, maximale helderheid, scherm blijft aan. Veeg naar rechts om terug te gaan. */
@Composable
fun KaartScherm(k: Kaart) {
    val activity = LocalContext.current as Activity
    DisposableEffect(Unit) {
        val w = activity.window
        val lp = w.attributes
        val oud = lp.screenBrightness
        lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL
        w.attributes = lp
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose {
            w.attributes = w.attributes.also { it.screenBrightness = oud }
            w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }
    val cfg = LocalConfiguration.current
    val dichtheid = LocalDensity.current
    val breedtePx = with(dichtheid) { cfg.screenWidthDp.dp.roundToPx() }
    val tweeD = isTweeD(k.type)
    // Rond scherm: in het midden is het scherm het breedst.
    val bw = (breedtePx * (if (tweeD && k.type != "pdf417") 0.60f else 0.86f)).toInt()
    val bh = when { k.type == "pdf417" -> (breedtePx * 0.32f).toInt(); tweeD -> bw; else -> (breedtePx * 0.30f).toInt() }
    val bmp = remember(k.id, bw, bh) { maakBarcode(k, bw, bh) }

    Column(
        Modifier.fillMaxSize().background(Color.White),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Text(k.naam, color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1,
            overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 40.dp))
        Spacer(Modifier.height(6.dp))
        if (k.type == "geen") {
            // Voucher zonder barcode: de code groot
            Text(k.nummer, color = Color.Black, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold,
                fontSize = if (k.nummer.length > 12) 16.sp else 22.sp, textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 30.dp))
        } else if (bmp != null) {
            Image(bmp.asImageBitmap(), contentDescription = "barcode ${k.nummer}",
                modifier = Modifier.size(with(dichtheid) { bw.toDp() }, with(dichtheid) { bh.toDp() }),
                contentScale = ContentScale.FillBounds, filterQuality = FilterQuality.None)
        } else {
            Text("Barcode past niet bij dit type", color = Color.Red, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.height(6.dp))
        if (k.type != "geen") Text(mooiNummer(k.nummer), color = Color.Black, fontFamily = FontFamily.Monospace,
            fontSize = if (k.nummer.length > 16) 11.sp else 14.sp, textAlign = TextAlign.Center,
            modifier = Modifier.padding(horizontal = 34.dp))
        k.bonTekst()?.let {
            val verlopen = k.vervalt.length == 10 && k.vervalt < java.time.LocalDate.now().toString()
            Text(if (verlopen) "verlopen · $it" else it, color = if (verlopen) Color(0xFFB3261E) else Color(0xFF1E7A3A), fontWeight = FontWeight.Bold, fontSize = 13.sp, textAlign = TextAlign.Center,
                modifier = Modifier.padding(horizontal = 40.dp))
        }
    }
}

@Composable
fun InstellingenScherm(opslag: Opslag, ontkoppeld: () -> Unit) {
    var vraag by remember { mutableStateOf(false) }
    Lijst {
        item { ListHeader { Text("Instellingen") } }
        item {
            Chip(onClick = {}, modifier = Modifier.fillMaxWidth(), label = { Text("Server") },
                secondaryLabel = { Text(opslag.server, maxLines = 2, overflow = TextOverflow.Ellipsis) },
                colors = ChipDefaults.secondaryChipColors())
        }
        item {
            Chip(modifier = Modifier.fillMaxWidth(),
                label = { Text(if (vraag) "Zeker? Tik nog eens" else "Ontkoppelen") },
                secondaryLabel = { Text("Wist de kaarten op dit horloge") },
                colors = ChipDefaults.chipColors(backgroundColor = Color(0xFFB3261E)),
                onClick = { if (vraag) { opslag.ontkoppel(); ontkoppeld() } else vraag = true })
        }
        item {
            Text("Kaert ${BuildConfig.VERSION_NAME}\nTrek de toegang in op je gsm: Menu → Horloge koppelen.",
                style = MaterialTheme.typography.caption3, textAlign = TextAlign.Center, modifier = Modifier.padding(8.dp))
        }
    }
}
