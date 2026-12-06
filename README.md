# Kaert

**Je klantenkaarten op je gsm en je horloge: zonder account bij een bedrijf, zonder trackers.**

Kaert is een kleine app om klantenkaarten (getrouwheidskaarten) te bewaren. Je tikt op een kaart en de barcode verschijnt groot op een wit scherm, met het nummer eronder. Dat laat je scannen aan de kassa. Gemaakt als vervanger voor de kaarten in Klarna (vroeger Stocard).

<p align="center">
  <img src="docs/img/gsm-lijst.png" width="220" alt="Lijst met klantenkaarten">
  &nbsp;
  <img src="docs/img/gsm-barcode.png" width="220" alt="Barcode groot op het scherm">
  &nbsp;
  <img src="docs/img/horloge-barcode.png" width="220" alt="Barcode op een Wear OS-horloge">
</p>

> 🇬🇧 *English summary:* Kaert is a privacy-friendly loyalty card wallet: an offline Android app (no internet permission, [download the APK](https://github.com/Klaasvdb/Kaert/releases/latest/download/kaert-gsm.apk)), an installable PWA, an optional tiny Python server so a family shares one list, and a Wear OS app. Barcodes are rendered on-device (bwip-js); scanning uses the camera (BarcodeDetector/ZXing). Family members share cards phone-to-phone with a QR code. There is no tracking and no cloud service. Without a server it runs in a "local" mode (cards stay on the phone). The UI is in Dutch.

---

## 📱 Kaert op je Android-gsm zetten

Gewoon een app, zonder account en zonder server. Je kaarten blijven op je gsm. De app heeft zelfs **geen toegang tot het internet**.

### ⬇️ [Download Kaert voor Android](https://github.com/Klaasvdb/Kaert/releases/latest/download/kaert-gsm.apk)

**Zo installeer je hem** (± 2 minuten):

1. Open de link hierboven **op je gsm**. Het bestand `kaert-gsm.apk` wordt gedownload.
2. Tik op de melding *Download voltooid* (of open het bestand via de app *Bestanden* → *Downloads*).
3. Vraagt je gsm *"Je gsm mag geen onbekende apps van deze bron installeren"*? Tik op **Instellingen** en zet **Toestaan van deze bron** aan. Ga terug.
4. Tik op **Installeren**.
5. Zie je een waarschuwing van **Play Protect**? Dat komt omdat de app niet uit de Play Store komt. Tik op **Meer details** → **Toch installeren**.
6. Open **Kaert** en tik op **＋** om je eerste kaart toe te voegen.

Een nieuwe versie installeer je op dezelfde manier: je kaarten blijven staan.

> **Belangrijk:** je kaarten staan alleen op je gsm. Maak af en toe een back-up: ☰ → **Exporteer (back-up)**. Op een nieuwe gsm zet je ze terug met ☰ → **Importeer (back-up)**.

**iPhone?** Daar kan geen APK op. Gebruik dan de webversie (zie [Zelf hosten](#zelf-hosten-ook-voor-iphone)).

> **Komt er een iOS-app?** Nee, en dat blijft zo. Apple laat niet toe dat je een app vrij verspreidt als download, zoals deze APK: een iPhone-app kan alleen via de App Store, met een betaald ontwikkelaarsaccount en Apples goedkeuring. Dat past niet bij een vrij, open-source project. Op een iPhone werkt de webversie wel gewoon.

### Wat de app kan

| Lijst (meest gebruikt / A–Z / toegevoegd) | Barcode of QR aan de kassa | Kaart toevoegen | Delen met je gezin |
|:---:|:---:|:---:|:---:|
| <img src="docs/img/gsm-az.png" width="190" alt="Lijst A–Z"> | <img src="docs/img/gsm-qr.png" width="190" alt="QR-code"> | <img src="docs/img/gsm-nieuw.png" width="190" alt="Nieuwe kaart"> | <img src="docs/img/gsm-delen.png" width="190" alt="Kaarten ontvangen: nieuw, heb je al, ander nummer"> |

| Vouchers en cadeaubonnen | Saldo bijhouden | Icoontje als logo |
|:---:|:---:|:---:|
| <img src="docs/img/gsm-vouchers.png" width="190" alt="Tabblad vouchers met saldo, verlopen en opgebruikt"> | <img src="docs/img/gsm-voucher.png" width="190" alt="Cadeaubon met nog 12,40 van 25 euro"> | <img src="docs/img/gsm-iconen.png" width="190" alt="Keuze uit standaard icoontjes"> |

- **Lijst** van kaarten met kleur en logo. Sorteren op *meest gebruikt* (standaard), *A–Z* of *volgorde van toevoegen*, en zoeken op naam.
- **Tik op een kaart:** de barcode verschijnt groot op een wit scherm, het scherm blijft aan, en het nummer staat eronder (tik erop om het te kopiëren).
- **☀️ Helderste stand:** één knop zet je scherm op de felste stand, zodat de kassa de code makkelijk leest. Sluit je de kaart of de app, dan gaat de helderheid vanzelf terug.
- **🎟️ Vouchers en cadeaubonnen** in een eigen tabblad. Vul het bedrag in en hoeveel er nog op staat (*Saldo aanpassen*), en eventueel tot wanneer hij geldig is. Is hij op? Tik op **✓ Is op**: hij verhuist naar *Opgebruikt* (en kan terug). Verlopen bonnen krijgen een rood label. Een voucher zonder barcode kan ook: dan staat de code groot op het scherm.
- **🙂 Icoontjes:** geen logo? Kies een icoontje (koffietas, boek, winkelkar, pizza, …). Het wordt op je gsm zelf getekend, er wordt niets gedownload.
- **Toevoegen:** scan de barcode met de camera, lees hem uit een **screenshot**, of typ het nummer in en kies het type.
- **🤝 Delen met je gezin:** ☰ → *Kaarten delen*. De ene gsm toont een QR-code, de andere scant ze. Je ziet meteen welke kaarten **nieuw** zijn, welke je **al hebt** en welke een **ander nummer** hebben (bv. de kaart van je partner), en je kiest zelf wat je toevoegt. Met één tik deel je daarna terug wat de ander nog niet had. Er gaat niets over het internet: alleen wie je scherm ziet, kan de code lezen.
- **Types:** EAN-13, EAN-8, UPC-A/E, Code 128, Code 39, Code 93, ITF, ITF-14, Codabar, QR, PDF417, Aztec en Data Matrix.
- **Offline:** alles werkt zonder internet, ook in de winkel.

---

## Andere manieren om Kaert te gebruiken

| | **Android-app** (hierboven) | **Eigen server** (gezin) | **Horloge** (Wear OS) | **Zelf hosten** (webversie) |
|---|---|---|---|---|
| Voor wie | Iedereen met Android | Wie een thuisserver heeft | Wear OS 3+ horloge | iPhone, of zonder installeren |
| Kaarten staan | Op je gsm | Op je server, elk toestel houdt een kopie | Op het horloge (kopie van de server) | In de browser van je gsm |
| Delen met gezin | QR-code, gsm naar gsm | Iedereen ziet dezelfde lijst | Ja (van de server) | QR-code, gsm naar gsm |
| Automatisch winkellogo | Nee (zelf een foto kiezen) | Ja | Ja | Nee |
| Helderste-stand-knop | Ja | Nee (browser) | Altijd fel | Nee (browser) |

### Zelf hosten (ook voor iPhone)

De map [`web/`](web/) is een volledige app. Zonder server draait hij in **lokale modus**: de kaarten staan alleen op het toestel, in de opslag van de browser. Er gaat niets naar een server.

1. Zet de inhoud van `web/` op een webadres met **https** (nodig voor de camera en om offline te werken). Dat kan op je eigen webserver, een NAS of een gratis statische host. `config.js` staat al op `modus: 'lokaal'`.
2. Open dat adres op je gsm en zet de app op je startscherm:
   - **Android/Chrome:** ⋮ → *App installeren*;
   - **iPhone/Safari:** Deel-knop → *Zet op beginscherm*.
3. Voeg je kaarten toe met **＋**.

Maak af en toe een **export** (☰ → Exporteer) als back-up: als je de browsergegevens wist, zijn de kaarten weg.

---

## Eigen server (gedeelde lijst voor het gezin)

De server is één Python-bestand zonder extra pakketten, in een container van ±120 MB die ±25 MB geheugen gebruikt. De kaarten staan in één JSON-bestand, met elke dag een kopie.

> ⚠️ **De server heeft zelf geen login.** Zet hem altijd achter een reverse proxy met login, zoals [Authelia](https://www.authelia.com/), Authentik, oauth2-proxy of minstens basic auth. Wie de pagina kan openen, kan de kaarten lezen en wijzigen.

### Starten met Docker
```bash
git clone https://github.com/Klaasvdb/Kaert.git && cd Kaert
docker build -t kaert .
mkdir -p data && sudo chown 1000:1000 data
docker run -d --name kaert --restart unless-stopped -p 127.0.0.1:8000:8000 \
  -v "$PWD/data:/data" \
  -e KAERT_LOGIN_URL=https://auth.example.com/ \
  kaert
```
Of gebruik [`voorbeelden/docker-compose.yml`](voorbeelden/docker-compose.yml).

### Instellingen (omgevingsvariabelen)
| Variabele | Standaard | Betekenis |
|---|---|---|
| `KAERT_DATA` | `/data` | Map voor `kaarten.json`, `backup/`, `logos/` en `horloges.json`. |
| `KAERT_TITEL` | `Kaert` | Naam bovenaan in de app. |
| `KAERT_LOGIN_URL` | (leeg) | Loginpagina van je proxy, voor de knop *Opnieuw aanmelden* als de sessie verlopen is. Kaert voegt daar `?rd=<adres van de app>` aan toe (zoals Authelia het verwacht). |
| `KAERT_ORIGIN` | zelfde host | Toegelaten `Origin` voor wijzigingen (bescherming tegen CSRF), bv. `https://kaarten.example.com`. |

### Reverse proxy en login
Voorbeelden: [`voorbeelden/Caddyfile`](voorbeelden/Caddyfile) en [`voorbeelden/authelia.yml`](voorbeelden/authelia.yml). Twee dingen zijn belangrijk:

1. **Installeren als app:** de browser haalt `manifest.webmanifest` en de iconen op **zonder cookies**. Laat die paar bestanden zonder login door, anders kun je de app niet op je startscherm zetten.
2. **Horloge:** de paden `/api/wear/koppel/start`, `/api/wear/koppel/status` en `/api/wear/kaarten` moeten **zonder login** bereikbaar zijn. Kaert beveiligt ze zelf: er is een koppelcode nodig die iemand bevestigt die wél aangemeld is, en elk horloge krijgt een eigen sleutel die je kunt intrekken. Alle andere paden blijven achter de login.

Tip: met de *Onthoud mij*-optie van je login (bv. Authelia `remember_me`) hoef je in de winkel niet opnieuw aan te melden. Ook als de sessie verlopen is, opent de app nog met de bewaarde kaarten.

### Automatisch winkellogo
Typ je de naam van een gekende winkel (±75 vooral Belgische winkels: Colruyt, Delhaize, Aldi, Lidl, Kruidvat, IKEA …), dan vraagt de app het logo aan **je eigen server**. De server haalt één keer het icoon van de website van de winkel (apple-touch-icon of favicon) en bewaart het in `data/logos/`. De gsm's maken zelf nooit contact met die websites. Een andere winkel: knop *Zoek logo* en vul de website in. De kaartkleur wordt uit het logo gehaald. De lijst met winkels staat in `WINKELS` in [`server/kaert.py`](server/kaert.py): voeg gerust winkels toe.

### Overzetten uit Klarna / Stocard
Klarna heeft geen export. Het snelst gaat het zo:
- **Twee toestellen:** open in Klarna een kaart zodat de barcode groot staat, en scan die met Kaert (**＋ → Scan barcode**) op een tweede toestel.
- **Eén gsm:** maak in Klarna een screenshot van elke kaart, en kies in Kaert **＋ → Uit screenshot**.
- Daarna: ☰ → **Logo's zoeken voor kaarten zonder logo**.

---

## Wear OS-app (horloge)

| Tegel naast de wijzerplaat | Koppelen met een code | Je kaarten | Barcode op volle helderheid |
|:---:|:---:|:---:|:---:|
| <img src="docs/img/horloge-tegel.png" width="190" alt="Kaert-tegel met de meest gebruikte kaarten"> | <img src="docs/img/horloge-koppelen.png" width="190" alt="Koppelcode op het horloge"> | <img src="docs/img/horloge-lijst.png" width="190" alt="Lijst op het horloge"> | <img src="docs/img/horloge-qr.png" width="190" alt="QR-code op het horloge"> |

De app toont je kaarten en vouchers als lijst; bij een voucher of cadeaubon staat hoeveel er nog op staat en tot wanneer. Opgebruikte vouchers komen niet op het horloge. Tik erop en de barcode verschijnt op een wit scherm, op **maximale helderheid**. Veeg naar rechts om terug te gaan. De kaarten blijven op het horloge staan, dus het werkt ook zonder verbinding. De app heeft geen app op de gsm nodig: hij haalt de kaarten rechtstreeks bij je server, via wifi, LTE of de verbinding van je gsm.

**Tegel:** de tegel *Klantenkaarten* toont je 3 meest gebruikte kaarten, met logo. Tik op een kaart en de barcode staat meteen op het scherm, zonder eerst de app te openen. Toevoegen: houd de wijzerplaat of een tegel ingedrukt, veeg naar het einde → **+** → *Klantenkaarten*. Sleep hem naar de eerste plaats om hem met één veeg te openen. (Of via ADB: `adb shell am broadcast -a com.google.android.wearable.app.DEBUG_SURFACE --es operation add-tile --ecn component io.github.klaasvdb.kaert/.KaertTegel`.)

Getest in de emulator (rond, 466×466, Wear OS 5) en op een OnePlus Watch 3. Op een OnePlus staan de tegels links van de wijzerplaat. Bedoeld voor Wear OS 3 of nieuwer (Galaxy Watch 4+, Pixel Watch, OnePlus Watch 3, …).

### Koppelen
1. Open **Kaert** op het horloge. Vul bij *Server* het adres van je Kaert-server in (bv. `https://kaarten.example.com`).
2. Tik op **Koppelen**. Het horloge toont een code van 6 tekens.
3. Op je gsm in Kaert: ☰ → **⌚ Horloge koppelen**, vul de code in en tik op *Koppelen*.
4. Het horloge haalt de kaarten op. Intrekken kan in hetzelfde menu.

### Installeren
Download [`kaert-wear.apk`](https://github.com/Klaasvdb/Kaert/releases/latest/download/kaert-wear.apk) en installeer het met ADB:
1. Op het horloge: Instellingen → Systeem → Info → tik 7× op *Buildnummer*. Daarna Instellingen → Ontwikkelaarsopties → zet **ADB-foutopsporing** en **Draadloze foutopsporing** aan.
2. Tik op *Draadloze foutopsporing* → **Nieuw apparaat koppelen**. Je ziet een IP-adres:poort en een koppelcode.
3. Op de pc (met [Android platform-tools](https://developer.android.com/tools/releases/platform-tools)):
   ```bash
   adb pair 192.168.1.50:41234        # adres en code van het koppelscherm
   adb connect 192.168.1.50:5555      # adres van het hoofdscherm "Draadloze foutopsporing"
   adb install kaert-wear.apk
   ```

### Zelf bouwen (gsm en horloge)
JDK 17 en de Android SDK zijn nodig.
```bash
echo "kaert.server=https://kaarten.example.com" >> local.properties   # optioneel: standaardadres
./gradlew :gsm:assembleRelease    # gsm-app  -> gsm/…/gsm-release.apk
./gradlew :wear:assembleRelease   # horloge  -> wear/…/wear-release.apk
```
De gsm-app (`gsm/`) is een klein Android-omhulsel rond dezelfde map `web/`, die ongewijzigd meegaat in de app. Ze voegt toe wat een website niet kan: de helderste stand, het scherm aan houden en een back-up als bestand bewaren.
Zonder `keystore.properties` wordt de release met de debug-sleutel ondertekend (prima om zelf te installeren). Voor een eigen sleutel: maak een `keystore.properties` met `storeFile`, `storePassword`, `keyAlias` en `keyPassword`. Dat bestand staat in `.gitignore`.

---

## Privacy
- Geen trackers, geen analytics, geen externe lettertypes of CDN's. Alle code en bibliotheken zitten in de repo.
- De barcodes worden op het toestel zelf getekend.
- De **Android-app** vraagt alleen de camera (om te scannen) en heeft **geen internettoegang**. Delen gebeurt met een QR-code op het scherm, van gsm naar gsm.
- De enige uitgaande verbinding is die van **je eigen server**, die één keer het icoon van de website van een winkel ophaalt (alleen publieke https-adressen).

## Structuur
| Map | Inhoud |
|---|---|
| `web/` | De app (HTML/CSS/JS), service worker, manifest, `lib/` met bwip-js en ZXing |
| `docs/img/` | Schermafbeeldingen (met verzonnen kaartnummers) |
| `server/kaert.py` | De server (Python-standaardbibliotheek) |
| `gsm/` | De Android-app voor de gsm (Kotlin, WebView met `web/` erin, zonder internettoegang) |
| `wear/` | De Wear OS-app en -tegel (Kotlin, Jetpack Compose for Wear OS, Tiles, ZXing) |
| `voorbeelden/` | docker-compose, Caddy, Authelia |
| `tools/` | Script om de iconen te maken |

### API (kort)
| Methode en pad | Wat |
|---|---|
| `GET /api/kaarten` | Alle kaarten |
| `POST /api/kaarten` | Kaart toevoegen `{naam, nummer, type, kleur, logo, notitie}` |
| `PUT` / `DELETE /api/kaarten/<id>` | Kaart wijzigen of verwijderen |
| `POST /api/import` | `{kaarten: [...], modus: "toevoegen" \| "vervangen"}` |
| `GET /api/export` | Alle kaarten als JSON-bestand |
| `GET /api/logo?naam=…` of `?domein=…` | Winkelicoon (via de server) |
| `POST /api/wear/koppel/start`, `GET /api/wear/koppel/status?poll=…` | Horloge koppelen (zonder login) |
| `POST /api/wear/bevestig` | Koppelcode bevestigen (achter de login) |
| `GET /api/wear/kaarten` | Kaarten voor het horloge (`Authorization: Bearer <sleutel>`) |
| `GET`/`DELETE /api/wear/horloges[/<id>]` | Gekoppelde horloges bekijken of intrekken |

## Licentie
[MIT](LICENSE) © 2026 Klaasvdb. Meegeleverde bibliotheken: zie [THIRD-PARTY.md](THIRD-PARTY.md). Winkelnamen en -logo's zijn eigendom van de winkels. Kaert is niet verbonden aan Klarna, Stocard of welke winkel ook.
