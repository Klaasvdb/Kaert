package io.github.klaasvdb.kaert

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class Kaart(
    val id: String,
    val naam: String,
    val nummer: String,
    val type: String,
    val kleur: Int,
    val logo: String,
    val notitie: String,
    val soort: String = "kaart",      // kaart, voucher of cadeaubon
    val saldo: Double? = null,        // wat er nog op een voucher/cadeaubon staat
    val vervalt: String = "",         // JJJJ-MM-DD of leeg
) {
    /** "nog € 12,50" (en/of "tot 31/12/2026") voor vouchers en cadeaubonnen, anders null. */
    fun bonTekst(): String? {
        if (soort == "kaart") return null
        val delen = mutableListOf<String>()
        saldo?.let { delen += "nog " + java.text.NumberFormat.getCurrencyInstance(java.util.Locale("nl", "BE")).format(it) }
        if (vervalt.length == 10) delen += "tot " + vervalt.substring(8, 10) + "/" + vervalt.substring(5, 7) + "/" + vervalt.substring(0, 4)
        return delen.joinToString(" · ").ifEmpty { if (soort == "cadeaubon") "cadeaubon" else "voucher" }
    }

    /** Logo als bitmap (data:image/png;base64,...), of null. */
    fun logoBitmap(): Bitmap? = try {
        val komma = logo.indexOf(',')
        if (!logo.startsWith("data:image/") || komma < 0) null
        else Base64.decode(logo.substring(komma + 1), Base64.DEFAULT).let { BitmapFactory.decodeByteArray(it, 0, it.size) }
    } catch (e: Exception) { null }
}

class NietGekoppeld : IOException("horloge niet (meer) gekoppeld")

/** Instellingen en de laatst opgehaalde kaarten, lokaal op het horloge (werkt dus ook offline). */
class Opslag(private val context: Context) {
    private val p = context.getSharedPreferences("kaert", Context.MODE_PRIVATE)

    var server: String
        get() = p.getString("server", null) ?: BuildConfig.STANDAARD_SERVER
        set(v) = p.edit().putString("server", v.trim().trimEnd('/')).apply()
    var sleutel: String?
        get() = p.getString("sleutel", null)
        set(v) = p.edit().putString("sleutel", v).apply()
    var titel: String
        get() = p.getString("titel", null) ?: "Kaert"
        set(v) = p.edit().putString("titel", v).apply()
    var kaartenJson: String
        get() = p.getString("kaarten", null) ?: "[]"
        set(v) = p.edit().putString("kaarten", v).apply()
    var bijgewerkt: Long
        get() = p.getLong("bijgewerkt", 0)
        set(v) = p.edit().putLong("bijgewerkt", v).apply()

    fun gebruik(id: String) = p.getInt("gebruik_$id", 0)
    fun telGebruik(id: String) { p.edit().putInt("gebruik_$id", gebruik(id) + 1).apply(); werkTegelBij(context) }

    fun kaarten(): List<Kaart> = leesKaarten(JSONArray(kaartenJson))
        .sortedWith(compareByDescending<Kaart> { gebruik(it.id) }.thenBy { it.naam.lowercase() })

    fun ontkoppel() { p.edit().remove("sleutel").remove("kaarten").remove("bijgewerkt").commit(); werkTegelBij(context) }

    /** Na een geslaagde verversing: tegel bijwerken. */
    fun tegelBijwerken() = werkTegelBij(context)
}

fun leesKaarten(a: JSONArray): List<Kaart> = (0 until a.length()).map { i ->
    val o = a.getJSONObject(i)
    Kaart(
        id = o.optString("id"), naam = o.optString("naam"), nummer = o.optString("nummer"),
        type = o.optString("type", "code128"),
        kleur = try { android.graphics.Color.parseColor(o.optString("kleur", "#3b6ea5")) } catch (e: Exception) { 0xFF3B6EA5.toInt() },
        logo = o.optString("logo"), notitie = o.optString("notitie"),
        soort = o.optString("soort", "kaart").ifEmpty { "kaart" },
        saldo = if (o.isNull("saldo") || !o.has("saldo")) null else o.optDouble("saldo").takeIf { !it.isNaN() },
        vervalt = o.optString("vervalt"),
    )
}

/** Gesprek met de Kaert-server (alleen de horloge-paden, zie README). */
object Api {
    /** Eén nieuwe poging bij een netwerkfout (bv. een verbinding die de server net sloot, of wisselende wifi/LTE). */
    private suspend fun vraag(url: String, methode: String = "GET", sleutel: String? = null): Pair<Int, JSONObject> =
        try { vraagEenmaal(url, methode, sleutel) } catch (e: IOException) {
            if (e.message?.startsWith("de server") == true || e.message?.startsWith("geen geldig") == true) throw e
            kotlinx.coroutines.delay(500)
            vraagEenmaal(url, methode, sleutel)
        }

    private suspend fun vraagEenmaal(url: String, methode: String, sleutel: String?): Pair<Int, JSONObject> =
        withContext(Dispatchers.IO) {
            val c = URL(url).openConnection() as HttpURLConnection
            c.setRequestProperty("Connection", "close")   // geen hergebruikte (mogelijk al gesloten) verbinding
            try {
                c.requestMethod = methode
                c.connectTimeout = 10_000
                c.readTimeout = 15_000
                c.instanceFollowRedirects = false   // een doorverwijzing = login van de proxy = verkeerd ingesteld
                c.setRequestProperty("Accept", "application/json")
                sleutel?.let { c.setRequestProperty("Authorization", "Bearer $it") }
                if (methode == "POST") {
                    c.doOutput = true
                    c.setRequestProperty("Content-Type", "application/json")
                    c.outputStream.use { it.write("{}".toByteArray()) }
                }
                val code = c.responseCode
                val tekst = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
                val json = try { JSONObject(tekst) } catch (e: Exception) {
                    if (code in 300..399) throw IOException("de server verwijst door naar een loginpagina (zie README: Authelia-uitzondering)")
                    throw IOException("geen geldig antwoord van de server ($code)")
                }
                code to json
            } finally { c.disconnect() }
        }

    data class Koppeling(val code: String, val poll: String)

    suspend fun startKoppel(server: String): Koppeling {
        val (code, j) = vraag("$server/api/wear/koppel/start", "POST")
        if (code != 200) throw IOException(j.optString("fout", "fout $code"))
        return Koppeling(j.getString("code"), j.getString("poll"))
    }

    /** null = nog wachten; anders (sleutel, titel). */
    suspend fun koppelStatus(server: String, poll: String): Pair<String, String>? {
        val (code, j) = vraag("$server/api/wear/koppel/status?poll=$poll")
        if (code == 404) throw IOException("de code is verlopen, probeer opnieuw")
        if (code != 200) throw IOException(j.optString("fout", "fout $code"))
        return if (j.has("token")) j.getString("token") to j.optString("titel", "Kaert") else null
    }

    /** Haalt de kaarten op en bewaart ze op het horloge. */
    suspend fun ververs(opslag: Opslag) {
        val sleutel = opslag.sleutel ?: throw NietGekoppeld()
        val (code, j) = vraag("${opslag.server}/api/wear/kaarten", sleutel = sleutel)
        if (code == 401) throw NietGekoppeld()
        if (code != 200) throw IOException(j.optString("fout", "fout $code"))
        opslag.kaartenJson = j.getJSONArray("kaarten").toString()
        opslag.titel = j.optString("titel", "Kaert")
        opslag.bijgewerkt = System.currentTimeMillis()
        opslag.tegelBijwerken()
    }
}
