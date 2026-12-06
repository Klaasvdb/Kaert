package io.github.klaasvdb.kaert

import android.graphics.Bitmap
import android.graphics.Color
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.MultiFormatWriter

/** De types van de web-app (bwip-js-namen) -> ZXing. */
private val FORMATEN = mapOf(
    "ean13" to BarcodeFormat.EAN_13, "ean8" to BarcodeFormat.EAN_8, "upca" to BarcodeFormat.UPC_A,
    "upce" to BarcodeFormat.UPC_E, "code128" to BarcodeFormat.CODE_128, "code39" to BarcodeFormat.CODE_39,
    "code93" to BarcodeFormat.CODE_93, "interleaved2of5" to BarcodeFormat.ITF, "itf14" to BarcodeFormat.ITF,
    "rationalizedCodabar" to BarcodeFormat.CODABAR, "qrcode" to BarcodeFormat.QR_CODE,
    "pdf417" to BarcodeFormat.PDF_417, "azteccode" to BarcodeFormat.AZTEC, "datamatrix" to BarcodeFormat.DATA_MATRIX,
)

fun isTweeD(type: String) = type in setOf("qrcode", "pdf417", "azteccode", "datamatrix")

/**
 * Tekent de barcode als zwart-wit bitmap van (ongeveer) breedte x hoogte pixels.
 * Geeft null als het nummer niet bij het type past.
 */
fun maakBarcode(kaart: Kaart, breedte: Int, hoogte: Int): Bitmap? = if (kaart.type == "geen") null else try {
    val formaat = FORMATEN[kaart.type] ?: BarcodeFormat.CODE_128
    var tekst = kaart.nummer
    if (formaat == BarcodeFormat.CODABAR && !Regex("^[A-Da-d].*[A-Da-d]$").matches(tekst)) tekst = "A${tekst}A"
    val hints = mapOf(EncodeHintType.MARGIN to (if (isTweeD(kaart.type)) 1 else 6), EncodeHintType.CHARACTER_SET to "UTF-8")
    val m = MultiFormatWriter().encode(tekst, formaat, breedte, hoogte, hints)
    val px = IntArray(m.width * m.height)
    for (y in 0 until m.height) {
        val r = y * m.width
        for (x in 0 until m.width) px[r + x] = if (m.get(x, y)) Color.BLACK else Color.WHITE
    }
    Bitmap.createBitmap(px, m.width, m.height, Bitmap.Config.ARGB_8888)
} catch (e: Exception) { null }

/** Leesbaar nummer: lange cijferreeksen in groepjes van 4. */
fun mooiNummer(n: String) = if (n.length > 8 && n.all { it.isDigit() }) n.chunked(4).joinToString(" ") else n
