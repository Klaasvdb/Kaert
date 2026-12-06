#!/usr/bin/env python3
"""Kaert: klantenkaarten van het gezin, centraal bewaard op je eigen server.

Alleen Python-standaardbibliotheek. Gegevens: $KAERT_DATA/kaarten.json (+ dagelijkse kopie in backup/).
Deze dienst heeft ZELF GEEN LOGIN: zet hem achter een reverse proxy met login (bv. Caddy + Authelia).
Uitzondering: de horloge-paden /api/wear/{koppel/start,koppel/status,kaarten} beveiligt de dienst zelf
met een koppelcode en een eigen sleutel per horloge (zie README).

Omgevingsvariabelen:
  KAERT_DATA       map voor de gegevens (standaard /data)
  KAERT_ORIGIN     toegelaten Origin(s) voor wijzigingen, komma-gescheiden (standaard: zelfde host)
  KAERT_TITEL      naam in de app (standaard Kaert)
  KAERT_LOGIN_URL  loginpagina van je proxy, voor de knop "Opnieuw aanmelden" (bv. https://auth.example.com/)
"""
import json, os, re, time, uuid, threading, mimetypes, datetime
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

def env(naam, standaard=""):
    return os.environ.get("KAERT_" + naam, os.environ.get("KAARTEN_" + naam, standaard))


DATA = env("DATA", "/data")
HIER = os.path.dirname(os.path.abspath(__file__))
STATIC = env("STATIC") or next((d for d in (os.path.join(HIER, "static"), os.path.join(HIER, "..", "web"))
                                if os.path.isdir(d)), os.path.join(HIER, "static"))
STATIC = os.path.abspath(STATIC)
BESTAND = os.path.join(DATA, "kaarten.json")
BACKUP = os.path.join(DATA, "backup")
OORSPRONG = [o.strip() for o in env("ORIGIN").split(",") if o.strip()]
TITEL = env("TITEL", "Kaert")
LOGIN_URL = env("LOGIN_URL")
HORLOGES = os.path.join(DATA, "horloges.json")
CODETEKENS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # geen 0/O, 1/I/L

TYPES = {"ean13", "ean8", "upca", "upce", "code128", "code39", "code93",
         "interleaved2of5", "itf14", "rationalizedCodabar", "qrcode",
         "pdf417", "azteccode", "datamatrix", "geen"}   # geen = alleen de code tonen (vouchers)
SOORTEN = {"kaart", "voucher", "cadeaubon"}
DATUM = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def bedrag(v):
    """Bedrag in euro (max. 2 decimalen) of None."""
    if v is None or v == "":
        return None
    try:
        n = round(float(str(v).replace(",", ".")), 2)
    except (TypeError, ValueError):
        return None
    return n if 0 <= n <= 100000 else None
KLEUR = re.compile(r"^#[0-9a-fA-F]{6}$")
LOGO = re.compile(r"^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$")

slot = threading.Lock()

# ---- Automatisch logo -------------------------------------------------------
# De SERVER haalt één keer het icoon van de website van de winkel op (apple-touch-icon of favicon)
# en bewaart het in /data/logos. De gsm's praten nooit met een externe site.
WINKELS = {
    "colruyt": "colruyt.be", "okay": "okay.be", "bioplanet": "bioplanet.be", "spar": "spar.be",
    "delhaize": "delhaize.be", "aldi": "aldi.be", "lidl": "lidl.be", "carrefour": "carrefour.be",
    "albertheijn": "ah.be", "ah": "ah.be", "jumbo": "jumbo.com", "intermarche": "intermarche.be",
    "smatch": "smatch.be", "match": "smatch.be", "makro": "makro.be", "louisdelhaize": "louisdelhaize.be",
    "kruidvat": "kruidvat.be", "di": "di.be", "iciparisxl": "iciparisxl.be",
    "planetparfum": "planetparfum.com", "action": "action.com", "hema": "hema.com", "zeeman": "zeeman.com",
    "blokker": "blokker.be", "trafic": "trafic.be", "brico": "brico.be", "gamma": "gamma.be",
    "hubo": "hubo.be", "praxis": "praxis.be", "ikea": "ikea.com", "decathlon": "decathlon.be",
    "torfs": "torfs.be", "jbc": "jbc.be", "ca": "c-and-a.com", "c&a": "c-and-a.com", "hm": "hm.com",
    "h&m": "hm.com", "zara": "zara.com", "primark": "primark.com", "mediamarkt": "mediamarkt.be",
    "vandenborre": "vandenborre.be", "krefel": "krefel.be", "fnac": "fnac.be", "coolblue": "coolblue.be",
    "standaardboekhandel": "standaardboekhandel.be", "club": "club.be", "dreamland": "dreamland.be",
    "ava": "ava.be", "maxizoo": "maxizoo.be", "tomco": "tomandco.be", "tom&co": "tomandco.be",
    "aveve": "aveve.be", "bristol": "bristol.be", "brantano": "brantano.be", "kinepolis": "kinepolis.be",
    "q8": "q8.be", "totalenergies": "totalenergies.be", "total": "totalenergies.be", "shell": "shell.be",
    "pearle": "pearle.be", "hansanders": "hansanders.be", "fielmann": "fielmann.be", "leenbakker": "leenbakker.be",
    "casa": "casashops.com", "xenos": "xenos.be", "nmbs": "belgiantrain.be",
    "sncb": "belgiantrain.be", "pointcarre": "pointcarre.be", "esprit": "esprit.be",
    "lunchgarden": "lunchgarden.be", "panos": "panos.be", "exki": "exki.com",
    "bel&bo": "belenbo.be", "belbo": "belenbo.be", "e5": "e5.be", "ollies": "ollies.be", "x2o": "x2o.be",
    "intersport": "intersport.be", "asadventure": "asadventure.com",
}
LOGOS = os.path.join(DATA, "logos")
DOMEIN = re.compile(r"^(?=.{4,100}$)([a-z0-9-]+\.)+[a-z]{2,}$")


def sleutel(naam):
    import unicodedata
    s = unicodedata.normalize("NFKD", naam.lower())
    return "".join(c for c in s if c.isalnum() or c == "&")


def zoek_domein(naam):
    n = naam.strip().lower()
    if DOMEIN.match(n.removeprefix("www.")):
        return n.removeprefix("www.")
    k = sleutel(naam)
    if k in WINKELS:
        return WINKELS[k]
    # "Colruyt Xtra kaart" -> eerste woord dat we kennen
    for w in re.split(r"[\s\-/]+", naam.lower()):
        if sleutel(w) in WINKELS:
            return WINKELS[sleutel(w)]
    return None


def publiek_adres(host):
    import socket, ipaddress
    try:
        for a in socket.getaddrinfo(host, 443):
            ip = ipaddress.ip_address(a[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        return True
    except Exception:
        return False


def haal(url, max_bytes, ook_fout=False):
    """Haalt een publiek https-adres op. ook_fout: ook de inhoud van een 4xx-pagina teruggeven
    (sommige winkels antwoorden 403/405 aan niet-browsers, maar sturen de pagina wel mee)."""
    import urllib.request, urllib.error

    class Veilig(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            if urlparse(newurl).scheme != "https" or not publiek_adres(urlparse(newurl).hostname or ""):
                raise ValueError("doorverwijzing naar niet-publiek adres")
            return super().redirect_request(req, fp, code, msg, headers, newurl)

    if urlparse(url).scheme != "https" or not publiek_adres(urlparse(url).hostname or ""):
        raise ValueError("geen publiek https-adres")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Linux; Android 14) Kaarten/1.0",
                                               "Accept": "text/html,image/*;q=0.9,*/*;q=0.5"})
    try:
        r = urllib.request.build_opener(Veilig).open(req, timeout=7)
    except urllib.error.HTTPError as e:
        if not ook_fout:
            raise
        r = e
    with r:
        data = r.read(max_bytes + 1)
        if len(data) > max_bytes:
            raise ValueError("te groot")
        return data, (r.headers.get("Content-Type") or "").split(";")[0].strip().lower(), r.geturl()


def zoek_logo(domein):
    """Geeft (bytes, content-type) of None. Resultaat (ook 'niets') wordt bewaard."""
    from urllib.parse import urljoin
    os.makedirs(LOGOS, exist_ok=True)
    pad = os.path.join(LOGOS, domein)
    if os.path.exists(pad + ".geen") and time.time() - os.path.getmtime(pad + ".geen") < 7 * 86400:
        return None
    if os.path.exists(pad + ".bin"):
        with open(pad + ".bin", "rb") as f, open(pad + ".type") as t:
            return f.read(), t.read().strip()
    kandidaten = []
    for basis in ("https://www." + domein + "/", "https://" + domein + "/"):
        try:
            html, typ, echte = haal(basis, 4_000_000, ook_fout=True)
            tekst = html.decode("utf-8", "ignore")
            for m in re.finditer(r"<link\b[^>]*>", tekst, re.I):
                tag = m.group(0)
                rel = re.search(r'rel\s*=\s*["\']([^"\']+)["\']', tag, re.I)
                href = re.search(r'href\s*=\s*["\']([^"\']+)["\']', tag, re.I)
                if not rel or not href or "icon" not in rel.group(1).lower():
                    continue
                maat = re.search(r'sizes\s*=\s*["\'](\d+)x\d+', tag, re.I)
                score = int(maat.group(1)) if maat else (180 if "apple" in rel.group(1).lower() else 32)
                if score > 400:
                    score = 400 - score / 100  # liefst rond 180-256, niet gigantisch
                kandidaten.append((score, urljoin(echte, href.group(1).replace("&amp;", "&"))))
            kandidaten += [(150, urljoin(echte, "/apple-touch-icon.png")), (16, urljoin(echte, "/favicon.ico"))]
            break
        except Exception:
            continue
    if not kandidaten:  # startpagina onbereikbaar: de vaste plaatsen proberen
        kandidaten = [(150, "https://www." + domein + "/apple-touch-icon.png"), (16, "https://www." + domein + "/favicon.ico")]
    for _, url in sorted(kandidaten, key=lambda x: -x[0]):
        try:
            data, typ, _ = haal(url, 400_000)
        except Exception:
            continue
        if url.lower().split("?")[0].endswith(".svg"):
            typ = "image/svg+xml"
        if not typ.startswith("image/") or len(data) < 100:
            continue
        with open(pad + ".bin", "wb") as f:
            f.write(data)
        with open(pad + ".type", "w") as f:
            f.write(typ)
        return data, typ
    open(pad + ".geen", "w").close()
    return None


def lees():
    try:
        with open(BESTAND, encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, dict) and isinstance(d.get("kaarten"), list):
            return d
    except FileNotFoundError:
        pass
    return {"versie": 0, "kaarten": []}


def schrijf(d):
    os.makedirs(BACKUP, exist_ok=True)
    d["versie"] = int(d.get("versie", 0)) + 1
    d["gewijzigd"] = int(time.time())
    tmp = BESTAND + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, BESTAND)
    # Eén kopie per dag, 60 dagen bewaren.
    dag = os.path.join(BACKUP, "kaarten-%s.json" % datetime.date.today().strftime("%Y%m%d"))
    with open(dag, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    oud = sorted(x for x in os.listdir(BACKUP) if x.startswith("kaarten-"))
    for x in oud[:-60]:
        os.remove(os.path.join(BACKUP, x))


def schoon(k, wie, bestaand=None):
    """Controleer en normaliseer één kaart. Geeft (kaart, fout)."""
    if not isinstance(k, dict):
        return None, "geen kaart"
    naam = str(k.get("naam", "")).strip()[:60]
    nummer = str(k.get("nummer", "")).strip()
    typ = str(k.get("type", "code128")).strip()
    if not naam:
        return None, "naam ontbreekt"
    if not nummer or len(nummer) > 1000:
        return None, "nummer ontbreekt of is te lang"
    if typ not in TYPES:
        return None, "onbekend type: %s" % typ
    kleur = str(k.get("kleur") or "#3b6ea5")
    if not KLEUR.match(kleur):
        kleur = "#3b6ea5"
    logo = k.get("logo") or ""
    if logo and (len(logo) > 80000 or not LOGO.match(logo)):
        return None, "logo is te groot of geen afbeelding"
    nu = int(time.time())
    uit = dict(bestaand or {})
    uit.update({
        "id": (bestaand or {}).get("id") or str(k.get("id") or "")[:40] or uuid.uuid4().hex[:12],
        "naam": naam, "nummer": nummer, "type": typ, "kleur": kleur, "logo": logo,
        "notitie": str(k.get("notitie", "")).strip()[:500],
        "gewijzigd": nu, "door": wie,
        # vouchers en cadeaubonnen
        "soort": k.get("soort") if k.get("soort") in SOORTEN else "kaart",
        "bedrag": bedrag(k.get("bedrag")), "saldo": bedrag(k.get("saldo")),
        "vervalt": str(k.get("vervalt") or "") if DATUM.match(str(k.get("vervalt") or "")) else "",
        "op": bool(k.get("op")),
    })
    uit.setdefault("gemaakt", nu)
    return uit, None


# ---- Horloges (Wear OS) ----------------------------------------------------
import hashlib, secrets
koppels = {}  # poll-id -> {"code", "tijd", "token"}  (alleen in het geheugen, 10 minuten geldig)


def lees_horloges():
    try:
        with open(HORLOGES, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {"horloges": []}


def schrijf_horloges(d):
    tmp = HORLOGES + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, HORLOGES)


def hash_token(t):
    return hashlib.sha256(t.encode()).hexdigest()


def opruimen_koppels():
    nu = time.time()
    for k in [k for k, v in koppels.items() if nu - v["tijd"] > 600]:
        del koppels[k]


class H(BaseHTTPRequestHandler):
    server_version = "kaarten"
    sys_version = ""

    def log_message(self, fmt, *a):
        if not self.path.startswith("/gezond"):
            print("%s %s" % (self.headers.get("Remote-User", "-"), fmt % a), flush=True)

    def wie(self):
        return (self.headers.get("Remote-User") or "onbekend")[:40]

    def stuur(self, code, body, typ="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store" if typ.startswith("application/json") else "no-cache")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json_in(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 5_000_000:
            raise ValueError("te groot")
        return json.loads(self.rfile.read(n) or b"null")

    def oorsprong_ok(self):
        o = self.headers.get("Origin")
        if not o:
            return True
        if OORSPRONG:
            return o in OORSPRONG
        host = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or ""
        return urlparse(o).netloc == host

    def veilig(self):
        """Wijzigingen alleen vanaf de eigen pagina (tegen CSRF)."""
        if not self.oorsprong_ok():
            self.stuur(403, {"fout": "verkeerde oorsprong"})
            return False
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            self.stuur(415, {"fout": "JSON verwacht"})
            return False
        return True

    # ---- GET
    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/gezond":
            return self.stuur(200, "ok", "text/plain")
        if p == "/api/kaarten":
            with slot:
                d = lees()
            return self.stuur(200, {"versie": d["versie"], "kaarten": d["kaarten"], "ik": self.wie()})
        if p == "/config.js":
            cfg = {"modus": "server", "titel": TITEL, "loginUrl": LOGIN_URL}
            return self.stuur(200, "window.KAERT = %s;\n" % json.dumps(cfg, ensure_ascii=False),
                              "text/javascript; charset=utf-8")
        if p == "/api/wear/koppel/status":
            from urllib.parse import parse_qs
            poll = (parse_qs(urlparse(self.path).query).get("poll") or [""])[0]
            with slot:
                opruimen_koppels()
                k = koppels.get(poll)
                if not k:
                    return self.stuur(404, {"fout": "verlopen"})
                if k.get("token"):
                    del koppels[poll]
                    return self.stuur(200, {"token": k["token"], "titel": TITEL})
            return self.stuur(200, {"wacht": True})
        if p == "/api/wear/kaarten":
            auth = self.headers.get("Authorization") or ""
            if not auth.startswith("Bearer "):
                return self.stuur(401, {"fout": "sleutel ontbreekt"})
            hsh = hash_token(auth[7:].strip())
            with slot:
                hd = lees_horloges()
                hor = next((x for x in hd["horloges"] if secrets.compare_digest(x["hash"], hsh)), None)
                if not hor:
                    return self.stuur(401, {"fout": "horloge niet (meer) gekoppeld"})
                if time.time() - hor.get("laatst", 0) > 3600:
                    hor["laatst"] = int(time.time())
                    schrijf_horloges(hd)
                d = lees()
            return self.stuur(200, {"titel": TITEL, "versie": d["versie"], "kaarten": [
                dict({k: x.get(k, "") for k in ("id", "naam", "nummer", "type", "kleur", "logo", "notitie", "vervalt")},
                     soort=x.get("soort") or "kaart", saldo=x.get("saldo"))
                for x in d["kaarten"] if not x.get("op")]})   # opgebruikte vouchers niet op het horloge
        if p == "/api/wear/horloges":
            with slot:
                hd = lees_horloges()
            return self.stuur(200, {"horloges": [{k: x.get(k) for k in ("id", "naam", "door", "gemaakt", "laatst")}
                                                 for x in hd["horloges"]]})
        if p == "/api/tegel":
            with slot:
                d = lees()
            return self.stuur(200, {"aantal": len(d["kaarten"])})
        if p == "/api/logo":
            from urllib.parse import parse_qs
            q = parse_qs(urlparse(self.path).query)
            domein = (q.get("domein") or [""])[0].strip().lower().removeprefix("https://").removeprefix("http://")
            domein = domein.split("/")[0].removeprefix("www.")
            if not domein:
                domein = zoek_domein((q.get("naam") or [""])[0]) or ""
            if not DOMEIN.match(domein):
                return self.stuur(404, {"fout": "winkel niet gekend", "domein": None})
            try:
                r = zoek_logo(domein)
            except Exception as e:
                print("logo %s: %s" % (domein, e), flush=True)
                r = None
            if not r:
                return self.stuur(404, {"fout": "geen logo gevonden", "domein": domein})
            return self.stuur(200, r[0], r[1], {"X-Domein": domein, "Content-Security-Policy": "sandbox"})
        if p == "/api/export":
            with slot:
                d = lees()
            naam = "kaarten-%s.json" % datetime.date.today().isoformat()
            body = json.dumps({"formaat": "kaert/1", "kaarten": d["kaarten"]},
                              ensure_ascii=False, indent=1)
            return self.stuur(200, body, "application/json; charset=utf-8",
                              {"Content-Disposition": 'attachment; filename="%s"' % naam})
        return self.bestand(p)

    def bestand(self, p):
        if p == "/":
            p = "/index.html"
        pad = os.path.normpath(os.path.join(STATIC, p.lstrip("/")))
        if not pad.startswith(STATIC + os.sep) or not os.path.isfile(pad):
            return self.stuur(404, "niet gevonden", "text/plain")
        typ = mimetypes.guess_type(pad)[0] or "application/octet-stream"
        if pad.endswith(".webmanifest"):
            typ = "application/manifest+json"
        if typ.startswith("text/") or typ.endswith(("javascript", "json")):
            typ += "; charset=utf-8"
        with open(pad, "rb") as f:
            body = f.read()
        extra = {}
        if p == "/sw.js":
            extra["Service-Worker-Allowed"] = "/"
        self.send_response(200)
        self.send_header("Content-Type", typ)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        for k, v in extra.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    # ---- schrijven
    def do_POST(self):
        p = urlparse(self.path).path
        if not self.veilig():
            return
        try:
            data = self.json_in()
        except Exception:
            return self.stuur(400, {"fout": "ongeldige JSON"})
        if p == "/api/kaarten":
            k, fout = schoon(data, self.wie())
            if fout:
                return self.stuur(400, {"fout": fout})
            with slot:
                d = lees()
                if any(x["id"] == k["id"] for x in d["kaarten"]):
                    k["id"] = uuid.uuid4().hex[:12]
                d["kaarten"].append(k)
                schrijf(d)
            return self.stuur(201, k)
        if p == "/api/wear/koppel/start":
            with slot:
                opruimen_koppels()
                if len(koppels) >= 20:
                    return self.stuur(429, {"fout": "te veel koppelpogingen, probeer later"})
                code = "".join(secrets.choice(CODETEKENS) for _ in range(6))
                poll = secrets.token_urlsafe(24)
                koppels[poll] = {"code": code, "tijd": time.time(), "token": None}
            return self.stuur(200, {"code": code, "poll": poll, "geldig": 600})
        if p == "/api/wear/bevestig":
            code = str(data.get("code", "")).strip().upper() if isinstance(data, dict) else ""
            naam = (str(data.get("naam", "")).strip() or "Horloge")[:40] if isinstance(data, dict) else "Horloge"
            with slot:
                opruimen_koppels()
                k = next((v for v in koppels.values() if v["code"] == code and not v["token"]), None)
                if not k:
                    return self.stuur(404, {"fout": "code onbekend of verlopen (10 minuten geldig)"})
                token = secrets.token_urlsafe(32)
                k["token"] = token
                hd = lees_horloges()
                hd["horloges"].append({"id": secrets.token_hex(6), "naam": naam, "door": self.wie(),
                                       "hash": hash_token(token), "gemaakt": int(time.time()), "laatst": 0})
                schrijf_horloges(hd)
            return self.stuur(200, {"ok": True})
        if p == "/api/import":
            lijst = data.get("kaarten") if isinstance(data, dict) else data
            modus = data.get("modus", "toevoegen") if isinstance(data, dict) else "toevoegen"
            if not isinstance(lijst, list):
                return self.stuur(400, {"fout": "geen lijst met kaarten"})
            nieuw, fouten = [], []
            for i, x in enumerate(lijst):
                k, fout = schoon(x, self.wie())
                (fouten.append("kaart %d: %s" % (i + 1, fout)) if fout else nieuw.append(k))
            with slot:
                d = lees()
                if modus == "vervangen":
                    d["kaarten"] = []
                gekend = {(x["nummer"], x["type"]) for x in d["kaarten"]}
                ids = {x["id"] for x in d["kaarten"]}
                bij = 0
                for k in nieuw:
                    if (k["nummer"], k["type"]) in gekend:
                        continue  # dubbele kaart overslaan
                    if k["id"] in ids:
                        k["id"] = uuid.uuid4().hex[:12]
                    d["kaarten"].append(k)
                    gekend.add((k["nummer"], k["type"]))
                    ids.add(k["id"])
                    bij += 1
                schrijf(d)
            return self.stuur(200, {"toegevoegd": bij, "overgeslagen": len(nieuw) - bij, "fouten": fouten})
        return self.stuur(404, {"fout": "niet gevonden"})

    def do_PUT(self):
        p = urlparse(self.path).path
        m = re.match(r"^/api/kaarten/([A-Za-z0-9_-]{1,40})$", p)
        if not m:
            return self.stuur(404, {"fout": "niet gevonden"})
        if not self.veilig():
            return
        try:
            data = self.json_in()
        except Exception:
            return self.stuur(400, {"fout": "ongeldige JSON"})
        with slot:
            d = lees()
            for i, x in enumerate(d["kaarten"]):
                if x["id"] == m.group(1):
                    k, fout = schoon(data, self.wie(), x)
                    if fout:
                        return self.stuur(400, {"fout": fout})
                    d["kaarten"][i] = k
                    schrijf(d)
                    return self.stuur(200, k)
        return self.stuur(404, {"fout": "kaart bestaat niet (meer)"})

    def do_DELETE(self):
        p = urlparse(self.path).path
        m = re.match(r"^/api/kaarten/([A-Za-z0-9_-]{1,40})$", p)
        if not m and not p.startswith("/api/wear/horloges/"):
            return self.stuur(404, {"fout": "niet gevonden"})
        if not self.oorsprong_ok():
            return self.stuur(403, {"fout": "verkeerde oorsprong"})
        h = re.match(r"^/api/wear/horloges/([a-f0-9]{1,16})$", p)
        if h:
            with slot:
                d = lees_horloges()
                d["horloges"] = [x for x in d["horloges"] if x["id"] != h.group(1)]
                schrijf_horloges(d)
            return self.stuur(200, {"ok": True})
        with slot:
            d = lees()
            voor = len(d["kaarten"])
            d["kaarten"] = [x for x in d["kaarten"] if x["id"] != m.group(1)]
            if len(d["kaarten"]) == voor:
                return self.stuur(404, {"fout": "kaart bestaat niet (meer)"})
            schrijf(d)
        return self.stuur(200, {"ok": True})


if __name__ == "__main__":
    os.makedirs(DATA, exist_ok=True)
    print("kaarten luistert op :8000", flush=True)
    ThreadingHTTPServer(("", 8000), H).serve_forever()
