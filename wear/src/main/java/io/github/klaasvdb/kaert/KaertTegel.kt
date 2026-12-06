package io.github.klaasvdb.kaert

import android.content.Context
import android.util.Base64
import androidx.concurrent.futures.CallbackToFutureAdapter
import androidx.core.graphics.ColorUtils
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.ColorBuilders.argb
import androidx.wear.protolayout.DeviceParametersBuilders.DeviceParameters
import androidx.wear.protolayout.DimensionBuilders.dp
import androidx.wear.protolayout.DimensionBuilders.expand
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ModifiersBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.material.ChipColors
import androidx.wear.protolayout.material.Colors
import androidx.wear.protolayout.material.CompactChip
import androidx.wear.protolayout.material.Text
import androidx.wear.protolayout.material.Typography
import androidx.wear.protolayout.material.layouts.PrimaryLayout
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture

/** Vraagt het systeem de tegel opnieuw op te bouwen (na vernieuwen, gebruik of ontkoppelen). */
fun werkTegelBij(context: Context) {
    try { TileService.getUpdater(context).requestUpdate(KaertTegel::class.java) } catch (_: Exception) { }
}

/**
 * Tegel: je meest gebruikte kaarten, met logo. Tik op een kaart en de barcode staat meteen op het scherm.
 * Werkt met de kaarten die op het horloge bewaard zijn, dus ook zonder verbinding.
 */
class KaertTegel : TileService() {

    /** De kaarten op de tegel (maximaal [aantal]), of leeg als het horloge niet gekoppeld is. */
    private fun getoond(aantal: Int = 3): List<Kaart> {
        val opslag = Opslag(this)
        return if (opslag.sleutel == null) emptyList() else opslag.kaarten().take(aantal)
    }

    /** Logo's zijn afbeeldingen ("resources"); hun versie verandert mee met de getoonde logo's. */
    private fun bronVersie(kaarten: List<Kaart>) =
        kaarten.joinToString("|") { it.id + ":" + it.logo.hashCode() }.hashCode().toString(16)

    private fun logoId(k: Kaart) = "logo_" + k.id.hashCode().toUInt().toString(16)

    private fun logoBytes(k: Kaart): ByteArray? = try {
        val komma = k.logo.indexOf(',')
        if (!k.logo.startsWith("data:image/") || komma < 0) null else Base64.decode(k.logo.substring(komma + 1), Base64.DEFAULT)
    } catch (_: Exception) { null }

    override fun onTileRequest(req: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> =
        CallbackToFutureAdapter.getFuture { c ->
            val dp = req.deviceConfiguration
            val kaarten = getoond(if (dp.screenHeightDp < 210) 2 else 3)
            c.set(
                TileBuilders.Tile.Builder()
                    .setResourcesVersion(bronVersie(kaarten))
                    .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(opbouw(dp, kaarten)))
                    .build()
            )
            "kaert-tegel"
        }

    override fun onTileResourcesRequest(req: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        CallbackToFutureAdapter.getFuture { c ->
            val kaarten = getoond()
            val r = ResourceBuilders.Resources.Builder().setVersion(req.version.ifEmpty { bronVersie(kaarten) })
            for (k in kaarten) {
                val bytes = logoBytes(k) ?: continue
                val bmp = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size) ?: continue
                r.addIdToImageMapping(
                    logoId(k),
                    ResourceBuilders.ImageResource.Builder().setInlineResource(
                        ResourceBuilders.InlineImageResource.Builder()
                            .setData(bytes).setWidthPx(bmp.width).setHeightPx(bmp.height)
                            .setFormat(ResourceBuilders.IMAGE_FORMAT_UNDEFINED)   // PNG zoals hij is
                            .build()
                    ).build()
                )
            }
            c.set(r.build())
            "kaert-bronnen"
        }

    /** Opent de app; met een kaart-id meteen op die kaart. */
    private fun openen(id: String?): ModifiersBuilders.Clickable {
        val activiteit = ActionBuilders.AndroidActivity.Builder()
            .setPackageName(packageName)
            .setClassName(MainActivity::class.java.name)
        if (id != null) activiteit.addKeyToExtraMapping(MainActivity.KAART, ActionBuilders.AndroidStringExtra.Builder().setValue(id).build())
        return ModifiersBuilders.Clickable.Builder()
            .setId(id?.let { "kaart:$it" } ?: "app")
            .setOnClick(ActionBuilders.LaunchAction.Builder().setAndroidActivity(activiteit.build()).build())
            .build()
    }

    /** Eén kaart: pil in de kleur van de kaart, logo (of beginletter) op wit, naam. */
    private fun kaartPil(k: Kaart): LayoutElementBuilders.LayoutElement {
        val voor = if (ColorUtils.calculateLuminance(k.kleur) > 0.55) 0xFF111111.toInt() else 0xFFFFFFFF.toInt()
        val logoVak = LayoutElementBuilders.Box.Builder()
            .setWidth(dp(28f)).setHeight(dp(28f))
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder().setBackground(
                    ModifiersBuilders.Background.Builder().setColor(argb(0xFFFFFFFF.toInt()))
                        .setCorner(ModifiersBuilders.Corner.Builder().setRadius(dp(8f)).build()).build()
                ).build()
            )
        if (logoBytes(k) != null) {
            logoVak.addContent(
                LayoutElementBuilders.Image.Builder().setResourceId(logoId(k))
                    .setWidth(dp(24f)).setHeight(dp(24f))
                    .setContentScaleMode(LayoutElementBuilders.CONTENT_SCALE_MODE_FIT).build()
            )
        } else {
            logoVak.addContent(
                Text.Builder(this, k.naam.take(1).uppercase()).setTypography(Typography.TYPOGRAPHY_BUTTON)
                    .setColor(argb(k.kleur or 0xFF000000.toInt())).build()
            )
        }
        val rij = LayoutElementBuilders.Row.Builder()
            .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
            .addContent(logoVak.build())
            .addContent(LayoutElementBuilders.Spacer.Builder().setWidth(dp(8f)).build())
            .addContent(
                Text.Builder(this, k.naam).setTypography(Typography.TYPOGRAPHY_BUTTON).setColor(argb(voor))
                    .setMaxLines(1).setOverflow(LayoutElementBuilders.TEXT_OVERFLOW_ELLIPSIZE_END).build()
            )
        return LayoutElementBuilders.Box.Builder()
            .setWidth(expand()).setHeight(dp(38f))
            .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_START)
            .setModifiers(
                ModifiersBuilders.Modifiers.Builder()
                    .setClickable(openen(k.id))
                    .setPadding(ModifiersBuilders.Padding.Builder().setStart(dp(5f)).setEnd(dp(12f)).build())
                    .setBackground(
                        ModifiersBuilders.Background.Builder().setColor(argb(k.kleur))
                            .setCorner(ModifiersBuilders.Corner.Builder().setRadius(dp(19f)).build()).build()
                    )
                    .setSemantics(ModifiersBuilders.Semantics.Builder().setContentDescription("${k.naam}, toon barcode").build())
                    .build()
            )
            .addContent(rij.build())
            .build()
    }

    private fun opbouw(dp: DeviceParameters, kaarten: List<Kaart>): LayoutElementBuilders.LayoutElement {
        val opslag = Opslag(this)
        val inhoud = LayoutElementBuilders.Column.Builder().setWidth(expand())
        when {
            opslag.sleutel == null -> inhoud.addContent(uitleg("Open Kaert om dit horloge te koppelen."))
            kaarten.isEmpty() -> inhoud.addContent(uitleg("Nog geen kaarten. Voeg ze toe op je gsm."))
            else -> kaarten.forEachIndexed { i, k ->
                if (i > 0) inhoud.addContent(LayoutElementBuilders.Spacer.Builder().setHeight(dp(4f)).build())
                inhoud.addContent(kaartPil(k))
            }
        }

        return PrimaryLayout.Builder(dp)
            .setResponsiveContentInsetEnabled(true)
            .setPrimaryLabelTextContent(
                Text.Builder(this, opslag.titel).setTypography(Typography.TYPOGRAPHY_CAPTION1)
                    .setColor(argb(Colors.DEFAULT.onSurface)).build()
            )
            .setContent(inhoud.build())
            .setPrimaryChipContent(
                CompactChip.Builder(this, if (opslag.sleutel == null) "Openen" else "Alle kaarten", openen(null), dp)
                    .setChipColors(ChipColors.primaryChipColors(Colors.DEFAULT))
                    .build()
            )
            .build()
    }

    private fun uitleg(tekst: String) =
        Text.Builder(this, tekst).setTypography(Typography.TYPOGRAPHY_CAPTION1).setMaxLines(3)
            .setColor(argb(Colors.DEFAULT.onSurface)).build()
}
