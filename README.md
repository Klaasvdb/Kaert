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

> 🇬🇧 *English summary:* Kaert is a self-hosted, privacy-friendly loyalty card wallet. It is an installable PWA (works offline), with an optional tiny Python server so a family shares one list, and a Wear OS app. Barcodes are rendered on-device (bwip-js); scanning uses the camera (BarcodeDetector/ZXing). There is no tracking and no cloud service. Without a server it runs in a "local" mode (cards stay on the phone). The UI is in Dutch.

---

## Drie manieren om Kaert te gebruiken

| | **1. Alleen op je gsm** | **2. Met eigen server** (gezin) | **3. Op je horloge** (Wear OS) |
|---|---|---|---|
| Wat | De map `web/` op een eigen https-webadres, geïnstalleerd op je startscherm | Dezelfde app op je eigen server, achter een login | Een Wear OS-app die de kaarten van je server haalt |
| Kaarten staan | Alleen op dat ene toestel | Op je server, en elk toestel houdt een kopie voor offline | Op het horloge (kopie), bijgewerkt van je server |
| Delen met gezin | Nee (wel via export/import) | Ja, iedereen ziet dezelfde lijst | Ja |
| Automatisch winkellogo | Nee (zelf een foto kiezen) | Ja | Ja (van de server) |
| Nodig | Een plek voor een paar statische bestanden (https) | Docker + een reverse proxy met login | Optie 2 + een Wear OS 3+ horloge |

### Wat de app kan

| Lijst (meest gebruikt / A–Z / toegevoegd) | Barcode of QR aan de kassa | Kaart toevoegen | Menu |
|:---:|:---:|:---:|:---:|
| <img src="docs/img/gsm-az.png" width="190" alt="Lijst A–Z"> | <img src="docs/img/gsm-qr.png" width="190" alt="QR-code"> | <img src="docs/img/gsm-nieuw.png" width="190" alt="Nieuwe kaart met automatisch logo"> | <img src="docs/img/gsm-menu.png" width="190" alt="Menu met horloge koppelen"> |

- **Lijst** van kaarten met kleur en logo. Sorteren op *meest gebruikt* (standaard), *A–Z* of *volgorde van toevoegen*, en zoeken op naam.
- **Tik op een kaart:** de barcode verschijnt groot op een wit scherm, het scherm blijft aan, en het nummer staat eronder (tik erop om het te kopiëren).
- **Toevoegen:** scan de barcode met de camera, lees hem uit een **screenshot**, of typ het nummer in en kies het type.
- **Types:** EAN-13, EAN-8, UPC-A/E, Code 128, Code 39, Code 93, ITF, ITF-14, Codabar, QR, PDF417, Aztec en Data Matrix.
- **Offline:** de app en je kaarten blijven werken zonder internet, ook in de winkel.
- **Export/import** als JSON.

---

## 1. Alleen op je gsm (geen server)

De map [`web/`](web/) is een volledige app. Zonder server draait hij in **lokale modus**: de kaarten staan alleen op het toestel, in de opslag van de browser. Er gaat niets naar een server.

1. Zet de inhoud van `web/` op een webadres met **https** (nodig voor de camera en om offline te werken). Dat kan op je eigen webserver, een NAS of een gratis statische host. `config.js` staat al op `modus: 'lokaal'`.
2. Open dat adres op je gsm en zet de app op je startscherm:
   - **Android/Chrome:** ⋮ → *App installeren*;
   - **iPhone/Safari:** Deel-knop → *Zet op beginscherm*.
3. Voeg je kaarten toe met **＋**.

Maak af en toe een **export** (☰ → Exporteer) als back-up: als je de app verwijdert of de browsergegevens wist, zijn de kaarten weg.

---

## 2. Eigen server (gedeelde lijst voor het gezin)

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

## 3. Wear OS-app (horloge)

| Koppelen met een code | Je kaarten | Barcode op volle helderheid |
|:---:|:---:|:---:|
| <img src="docs/img/horloge-koppelen.png" width="200" alt="Koppelcode op het horloge"> | <img src="docs/img/horloge-lijst.png" width="200" alt="Lijst op het horloge"> | <img src="docs/img/horloge-qr.png" width="200" alt="QR-code op het horloge"> |

De app toont je kaarten als lijst. Tik erop en de barcode verschijnt op een wit scherm, op **maximale helderheid**. Veeg naar rechts om terug te gaan. De kaarten blijven op het horloge staan, dus het werkt ook zonder verbinding. De app heeft geen app op de gsm nodig: hij haalt de kaarten rechtstreeks bij je server, via wifi, LTE of de verbinding van je gsm.

Getest in de emulator (rond, 466×466, Wear OS 5). Bedoeld voor Wear OS 3 of nieuwer (Galaxy Watch 4+, Pixel Watch, OnePlus Watch 3, …).

### Koppelen
1. Open **Kaert** op het horloge. Vul bij *Server* het adres van je Kaert-server in (bv. `https://kaarten.example.com`).
2. Tik op **Koppelen**. Het horloge toont een code van 6 tekens.
3. Op je gsm in Kaert: ☰ → **⌚ Horloge koppelen**, vul de code in en tik op *Koppelen*.
4. Het horloge haalt de kaarten op. Intrekken kan in hetzelfde menu.

### Installeren
Download `kaert-wear-*.apk` bij de [Releases](https://github.com/Klaasvdb/Kaert/releases) en installeer het met ADB:
1. Op het horloge: Instellingen → Systeem → Info → tik 7× op *Buildnummer*. Daarna Instellingen → Ontwikkelaarsopties → zet **ADB-foutopsporing** en **Draadloze foutopsporing** aan.
2. Tik op *Draadloze foutopsporing* → **Nieuw apparaat koppelen**. Je ziet een IP-adres:poort en een koppelcode.
3. Op de pc (met [Android platform-tools](https://developer.android.com/tools/releases/platform-tools)):
   ```bash
   adb pair 192.168.1.50:41234        # adres en code van het koppelscherm
   adb connect 192.168.1.50:5555      # adres van het hoofdscherm "Draadloze foutopsporing"
   adb install kaert-wear-0.1.0.apk
   ```

### Zelf bouwen
JDK 17 en de Android SDK zijn nodig.
```bash
echo "kaert.server=https://kaarten.example.com" >> local.properties   # optioneel: standaardadres
./gradlew :wear:assembleRelease
```
Zonder `keystore.properties` wordt de release met de debug-sleutel ondertekend (prima om zelf te installeren). Voor een eigen sleutel: maak een `keystore.properties` met `storeFile`, `storePassword`, `keyAlias` en `keyPassword`. Dat bestand staat in `.gitignore`.

---

## Privacy
- Geen trackers, geen analytics, geen externe lettertypes of CDN's. Alle code en bibliotheken zitten in de repo.
- De barcodes worden op het toestel zelf getekend.
- De enige uitgaande verbinding is die van **je eigen server**, die één keer het icoon van de website van een winkel ophaalt (alleen publieke https-adressen).

## Structuur
| Map | Inhoud |
|---|---|
| `web/` | De app (HTML/CSS/JS), service worker, manifest, `lib/` met bwip-js en ZXing |
| `docs/img/` | Schermafbeeldingen (met verzonnen kaartnummers) |
| `server/kaert.py` | De server (Python-standaardbibliotheek) |
| `wear/` | De Wear OS-app (Kotlin, Jetpack Compose for Wear OS, ZXing) |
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
