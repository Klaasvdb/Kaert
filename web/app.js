'use strict';
/* Kaert — klantenkaarten op je gsm. Werkt offline: de lijst staat ook in localStorage.
   Twee modi (config.js): 'server' = gedeelde lijst op je eigen server, 'lokaal' = alleen op dit toestel. */

const CONFIG = Object.assign({ modus: 'lokaal', loginUrl: '', titel: 'Kaert' }, window.KAERT || {});
const LOKAAL = CONFIG.modus !== 'server';
/** In de Android-app (map android/gsm) bestaat window.KaertApp: helderheid, scherm aan, bestand bewaren. */
const APP = window.KaertApp || null;

const $ = (id) => document.getElementById(id);
const CACHE = 'kaarten-cache';
const GEBRUIK = 'kaarten-gebruik';
const KLEUREN = ['#e30613', '#f28c00', '#f5c400', '#2e9e44', '#00843d', '#0077c8', '#003f8a', '#6b2c91', '#d6338a', '#5b4636', '#3b4250', '#111111'];
const TWEED = new Set(['qrcode', 'pdf417', 'azteccode', 'datamatrix']);
// Namen van BarcodeDetector en ZXing -> bwip-js
const FORMAAT = {
  ean_13: 'ean13', ean_8: 'ean8', upc_a: 'upca', upc_e: 'upce', code_128: 'code128',
  code_39: 'code39', code_93: 'code93', itf: 'itf', codabar: 'rationalizedCodabar',
  qr_code: 'qrcode', pdf417: 'pdf417', pdf_417: 'pdf417', aztec: 'azteccode', data_matrix: 'datamatrix',
};

let kaarten = [];
let ik = '';
let online = false;
let bewerk = null;      // kaart die we wijzigen (null = nieuw)
let vormKleur = KLEUREN[5];
let vormLogo = '';
let getoond = null;
let wakeLock = null;

/* ---------- opslag ---------- */
function laadCache() {
  try {
    const d = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (d && Array.isArray(d.kaarten)) { kaarten = d.kaarten; ik = d.ik || ''; }
  } catch (e) { /* leeg */ }
}
function bewaarCache() {
  try { localStorage.setItem(CACHE, JSON.stringify({ kaarten, ik, tijd: Date.now() })); } catch (e) { /* vol */ }
}
function gebruik() {
  try { return JSON.parse(localStorage.getItem(GEBRUIK) || '{}'); } catch (e) { return {}; }
}
function telGebruik(id) {
  const g = gebruik(); g[id] = (g[id] || 0) + 1;
  localStorage.setItem(GEBRUIK, JSON.stringify(g));
}

/* ---------- server ---------- */
class LoginNodig extends Error {}

async function api(pad, opties = {}) {
  if (LOKAAL) return lokaleApi(pad, opties);
  const o = Object.assign({ credentials: 'same-origin', redirect: 'manual', cache: 'no-store' }, opties);
  if (o.body && typeof o.body !== 'string') {
    o.body = JSON.stringify(o.body);
    o.headers = Object.assign({ 'Content-Type': 'application/json' }, o.headers || {});
  }
  let r;
  try { r = await fetch(pad, o); } catch (e) { throw new Error('offline'); }
  // Authelia stuurt een doorverwijzing (of 401) als de login verlopen is.
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 302 || r.redirected) throw new LoginNodig();
  const ct = r.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new LoginNodig();
  const d = await r.json();
  if (!r.ok) throw new Error(d.fout || ('fout ' + r.status));
  return d;
}

async function ververs(stil) {
  if (LOKAAL) { online = false; toonLijst(); return; }
  try {
    const d = await api('/api/kaarten');
    kaarten = d.kaarten; ik = d.ik || ''; online = true;
    bewaarCache(); toonLijst(); melding('');
    if (!stil) melding('Bijgewerkt: ' + kaarten.length + ' kaarten.', 2500);
  } catch (e) {
    online = false;
    if (e instanceof LoginNodig) {
      melding('Je bent afgemeld. De kaarten hieronder werken nog. <button id="aanmeld">Opnieuw aanmelden</button>');
      const b = $('aanmeld'); if (b) b.onclick = aanmelden;
    } else if (!stil || !kaarten.length) {
      melding('Geen verbinding met de server: je ziet de kaarten van de laatste keer.');
    }
  }
}

function aanmelden() {
  if (CONFIG.loginUrl) location.href = CONFIG.loginUrl + (CONFIG.loginUrl.includes('?') ? '&' : '?') + 'rd=' + encodeURIComponent(location.origin + '/');
  else location.reload();
}

/* ---------- lokale modus: dezelfde "API", maar alles in localStorage ---------- */
const TYPES = ['ean13', 'ean8', 'upca', 'upce', 'code128', 'code39', 'code93', 'interleaved2of5', 'itf14',
  'rationalizedCodabar', 'qrcode', 'pdf417', 'azteccode', 'datamatrix', 'geen'];
const SOORTEN = ['kaart', 'voucher', 'cadeaubon'];
const isBon = (k) => k.soort === 'voucher' || k.soort === 'cadeaubon';
/** Bedrag uit een invoerveld of JSON: getal met max. 2 decimalen, of null. */
function leesBedrag(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(parseFloat(String(v).replace(/\s|€/g, '').replace(',', '.')) * 100) / 100;
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
}
const EURO = new Intl.NumberFormat('nl-BE', { style: 'currency', currency: 'EUR' });
const euro = (n) => EURO.format(n || 0);
const bedragVeld = (n) => (n === null || n === undefined ? '' : n.toFixed(2).replace('.', ',').replace(',00', ''));
const vandaag = () => new Date().toISOString().slice(0, 10);
const datumTekst = (d) => new Date(d + 'T12:00:00').toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' });
function lokaleKaart(k, oud) {
  if (!k || !String(k.naam || '').trim()) throw new Error('naam ontbreekt');
  if (!String(k.nummer || '').trim()) throw new Error('nummer ontbreekt');
  if (!TYPES.includes(k.type)) throw new Error('onbekend type: ' + k.type);
  const nu = Math.floor(Date.now() / 1000);
  return Object.assign({}, oud || {}, {
    id: (oud && oud.id) || k.id || Math.random().toString(16).slice(2, 14),
    naam: String(k.naam).trim().slice(0, 60), nummer: String(k.nummer).trim(), type: k.type,
    kleur: /^#[0-9a-f]{6}$/i.test(k.kleur || '') ? k.kleur : '#3b6ea5',
    logo: /^data:image\/(png|jpeg|webp);base64,/.test(k.logo || '') ? k.logo : '',
    notitie: String(k.notitie || '').trim().slice(0, 500), gewijzigd: nu, gemaakt: (oud && oud.gemaakt) || nu,
    soort: SOORTEN.includes(k.soort) ? k.soort : 'kaart', bedrag: leesBedrag(k.bedrag), saldo: leesBedrag(k.saldo),
    vervalt: /^\d{4}-\d{2}-\d{2}$/.test(k.vervalt || '') ? k.vervalt : '', op: !!k.op,
  });
}
async function lokaleApi(pad, o) {
  const m = (o.method || 'GET').toUpperCase();
  const body = o.body;
  const lijst = kaarten.slice();
  const bewaar = (l) => { kaarten = l; bewaarCache(); };
  if (pad === '/api/kaarten' && m === 'GET') return { kaarten: lijst, ik: '' };
  if (pad === '/api/export') return { formaat: 'kaert/1', kaarten: lijst };
  if (pad === '/api/kaarten' && m === 'POST') { const k = lokaleKaart(body); bewaar(lijst.concat([k])); return k; }
  const id = decodeURIComponent((pad.match(/^\/api\/kaarten\/(.+)$/) || [])[1] || '');
  if (id && m === 'PUT') {
    const i = lijst.findIndex((x) => x.id === id); if (i < 0) throw new Error('kaart bestaat niet');
    lijst[i] = lokaleKaart(body, lijst[i]); bewaar(lijst); return lijst[i];
  }
  if (id && m === 'DELETE') { bewaar(lijst.filter((x) => x.id !== id)); return { ok: true }; }
  if (pad === '/api/import' && m === 'POST') {
    let l = body.modus === 'vervangen' ? [] : lijst; const fouten = []; let bij = 0, dubbel = 0;
    const gekend = new Set(l.map((x) => x.type + '|' + x.nummer));
    body.kaarten.forEach((x, i) => {
      try {
        const k = lokaleKaart(Object.assign({}, x, { id: undefined }));
        if (gekend.has(k.type + '|' + k.nummer)) { dubbel++; return; }
        gekend.add(k.type + '|' + k.nummer); l = l.concat([k]); bij++;
      } catch (e) { fouten.push('kaart ' + (i + 1) + ': ' + e.message); }
    });
    bewaar(l); return { toegevoegd: bij, overgeslagen: dubbel, fouten };
  }
  throw new Error('niet beschikbaar zonder server');
}

let meldTimer;
function melding(html, ms) {
  const m = $('melding');
  clearTimeout(meldTimer);
  if (!html) { m.hidden = true; m.innerHTML = ''; return; }
  m.innerHTML = html; m.hidden = false;
  if (ms) meldTimer = setTimeout(() => { m.hidden = true; }, ms);
}

/* ---------- lijst ---------- */
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function tekstKleur(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#111' : '#fff';
}

/* Sorteren: standaard meest gebruikt (per toestel geteld), anders alfabetisch of in volgorde van toevoegen. */
const SORTERING = 'kaarten-sortering';
let sortering = localStorage.getItem(SORTERING) || 'gebruik';
let g = {};
const opNaam = (a, b) => a.naam.localeCompare(b.naam, 'nl', { sensitivity: 'base' });
const SORTEER = {
  gebruik: (a, b) => (g[b.id] || 0) - (g[a.id] || 0) || opNaam(a, b),
  naam: opNaam,
  toegevoegd: (a, b) => (a.gemaakt || 0) - (b.gemaakt || 0) || kaarten.indexOf(a) - kaarten.indexOf(b),
};
function toonSortering() {
  document.querySelectorAll('#sorteer button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.sort === sortering)));
}
$('sorteer').addEventListener('click', (e) => {
  const s = e.target.dataset && e.target.dataset.sort;
  if (!s) return;
  sortering = s; localStorage.setItem(SORTERING, s); toonSortering(); toonLijst();
});

/* Tabbladen: klantenkaarten / vouchers en cadeaubonnen */
const TAB = 'kaarten-tab';
let tab = localStorage.getItem(TAB) === 'voucher' ? 'voucher' : 'kaart';
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  tab = b.dataset.tab; localStorage.setItem(TAB, tab); toonLijst();
});

function kaartTegel(k) {
  const kleur = k.kleur || '#3b6ea5';
  const letters = esc(k.naam.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
  const logo = k.logo ? `<span class="logo" style="background-image:url('${k.logo}')"></span>` : `<span class="letters">${letters}</span>`;
  let extra = '', badge = '';
  if (isBon(k)) {
    if (k.saldo !== null && k.saldo !== undefined) extra = `<span class="bon">${euro(k.saldo)}${k.bedrag ? ` <small>van ${euro(k.bedrag)}</small>` : ''}</span>`;
    if (k.op) badge = '<span class="badge">Op</span>';
    else if (k.vervalt && k.vervalt < vandaag()) badge = '<span class="badge">Verlopen</span>';
    else if (k.vervalt) extra += `<span class="bon"><small>tot ${esc(new Date(k.vervalt + 'T12:00:00').toLocaleDateString('nl-BE'))}</small></span>`;
  }
  return `<button class="kaart${k.op ? ' op' : ''}" data-id="${esc(k.id)}" style="background:${kleur};color:${tekstKleur(kleur)}">${badge}${logo}<span class="naam">${esc(k.naam)}</span>${extra}</button>`;
}

function toonLijst() {
  const z = $('zoek').value.trim().toLowerCase();
  g = gebruik();
  toonSortering();
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const bonnen = kaarten.filter(isBon);
  const actief = bonnen.filter((k) => !k.op).length;
  $('tabtel').textContent = actief ? '(' + actief + ')' : '';
  const inTab = tab === 'voucher' ? bonnen : kaarten.filter((k) => !isBon(k));
  const lijst = inTab
    .filter((k) => !z || k.naam.toLowerCase().includes(z) || (k.notitie || '').toLowerCase().includes(z))
    .sort(SORTEER[sortering] || SORTEER.gebruik);
  const el = $('lijst');
  if (!inTab.length) {
    el.innerHTML = tab === 'voucher'
      ? '<div class="leeg">Nog geen vouchers of cadeaubonnen.<br>Tik op <b>＋</b> om er een toe te voegen. Je kan het bedrag invullen en bijhouden hoeveel er nog op staat.</div>'
      : '<div class="leeg">Nog geen kaarten.<br>Tik op <b>＋</b> om je eerste klantenkaart toe te voegen.</div>';
    return;
  }
  if (!lijst.length) { el.innerHTML = '<div class="leeg">Niets gevonden.</div>'; return; }
  const nogGoed = lijst.filter((k) => !k.op), op = lijst.filter((k) => k.op);
  el.innerHTML = nogGoed.map(kaartTegel).join('')
    + (op.length ? `<h3 class="kop2">Opgebruikt (${op.length})</h3>` + op.map(kaartTegel).join('') : '');
}

/* ---------- barcode ---------- */
function codabarTekst(t) { return /^[A-Da-d].*[A-Da-d]$/.test(t) ? t : 'A' + t + 'A'; }

function barcodeSVG(type, nummer, groot) {
  const opt = { bcid: type, text: type === 'rationalizedCodabar' ? codabarTekst(nummer) : nummer, scale: 3, paddingwidth: 10, paddingheight: 6 };
  if (!TWEED.has(type)) opt.height = groot ? 28 : 16;
  if (type === 'pdf417') { opt.columns = 4; opt.rowmult = 3; }
  return bwipjs.toSVG(opt);
}

function toonKaart(id) {
  const k = kaarten.find((x) => x.id === id);
  if (!k) return;
  getoond = k;
  telGebruik(k.id);
  $('toonnaam').textContent = k.naam;
  $('toonnotitie').textContent = k.notitie || '';
  const nr = k.nummer;
  $('toonnummer').textContent = /^\d+$/.test(nr) && nr.length > 8 ? nr.replace(/(\d{4})(?=\d)/g, '$1 ') : nr;
  const bc = $('toonbarcode');
  bc.className = TWEED.has(k.type) ? 'tweed' : k.type === 'geen' ? 'geen' : '';
  if (k.type === 'geen') bc.textContent = k.nummer;
  else {
    try { bc.innerHTML = barcodeSVG(k.type, k.nummer, true); }
    catch (e) { bc.innerHTML = '<p>Barcode kan niet getekend worden: ' + esc(foutTekst(e)) + '</p>'; }
  }
  $('toonnummer').hidden = k.type === 'geen';
  toonSaldo(k);
  $('toon').hidden = false;
  $('toonhelder').hidden = !APP;
  $('toontip').hidden = !!APP;
  zetHelder(false);
  document.querySelector('meta[name=theme-color]').content = '#ffffff';
  houdWakker();
  history.pushState({ laag: 'toon' }, '');
}

/* Saldo, geldigheid en "is op" bij een voucher of cadeaubon */
function toonSaldo(k) {
  $('toonsaldo').hidden = !isBon(k);
  if (!isBon(k)) return;
  const heeftSaldo = k.saldo !== null && k.saldo !== undefined;
  $('toonbedrag').innerHTML = k.op ? '<span class="opbanner">Opgebruikt</span>'
    : heeftSaldo ? 'Nog ' + euro(k.saldo) + (k.bedrag ? ` <span class="klein">van ${euro(k.bedrag)}</span>` : '') : '';
  const verlopen = k.vervalt && k.vervalt < vandaag();
  $('toongeldig').textContent = k.vervalt ? (verlopen ? 'Verlopen op ' : 'Geldig tot ') + datumTekst(k.vervalt) : '';
  $('toongeldig').className = verlopen ? 'verlopen' : '';
  $('toonaanpas').hidden = k.op || k.soort !== 'cadeaubon' && !heeftSaldo;
  $('toonaanpas').parentElement.classList.toggle('een', $('toonaanpas').hidden);
  $('toonop').textContent = k.op ? '↩︎ Toch niet op' : '✓ Is op';
  $('toonop').className = 'knop ' + (k.op ? 'grijs donkertekst' : 'groen');
}
async function wijzigBon(veranderingen, bericht) {
  const k = getoond;
  if (!k) return;
  const nieuw = Object.assign({}, k, veranderingen);
  try {
    const r = await api('/api/kaarten/' + encodeURIComponent(k.id), { method: 'PUT', body: nieuw });
    await ververs(true);
    getoond = kaarten.find((x) => x.id === k.id) || r || nieuw;
    toonSaldo(getoond);
    if (bericht) melding(bericht, 2500);
  } catch (e) { alert(e instanceof LoginNodig ? 'Meld je opnieuw aan.' : e.message === 'offline' ? 'Geen verbinding.' : 'Bewaren mislukt: ' + e.message); }
}
$('toonaanpas').onclick = () => {
  const k = getoond; if (!k) return;
  const t = prompt('Hoeveel staat er nog op? (€)', bedragVeld(k.saldo));
  if (t === null) return;
  const n = leesBedrag(t);
  if (n === null) { alert('Dat is geen geldig bedrag.'); return; }
  if (n === 0) wijzigBon({ saldo: 0, op: true }, 'Saldo € 0: gemarkeerd als op.');
  else wijzigBon({ saldo: n }, 'Nog ' + euro(n));
};
$('toonop').onclick = () => {
  const k = getoond; if (!k) return;
  if (k.op) wijzigBon({ op: false }, 'Weer actief');
  else if (confirm('"' + k.naam + '" markeren als opgebruikt?')) wijzigBon({ op: true }, 'Gemarkeerd als op');
};

async function houdWakker() {
  if (APP) { try { APP.schermAan(true); } catch (e) { /* */ } return; }
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* niet erg */ }
}

/* Helderheid: alleen de app kan dat. Gaat terug bij sluiten, terug naar de lijst of de app verlaten. */
let helder = false;
function zetHelder(aan) {
  helder = !!(aan && APP);
  if (APP) { try { APP.helder(helder); } catch (e) { /* */ } }
  const b = $('toonhelder');
  b.textContent = helder ? '🔅 Normale helderheid' : '☀️ Helderste stand';
  b.classList.toggle('aan', helder);
}
window.kaertHelderUit = () => zetHelder(false);   // roept de app aan bij het verlaten

function sluitLagen() {
  ['toon', 'vorm', 'menu', 'deel'].forEach((l) => { $(l).hidden = true; });
  stopScan();
  stopDeelQr();
  zetHelder(false);
  if (APP) { try { APP.schermAan(false); } catch (e) { /* */ } }
  document.querySelector('meta[name=theme-color]').content = '#14181f';
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  toonLijst();
}
function terug() { if (history.state && history.state.laag) history.back(); else sluitLagen(); }
let negeerPop = false;  // na een geslaagde scan: alleen de camera sluiten, niet het formulier
window.addEventListener('popstate', () => {
  if (negeerPop) { negeerPop = false; return; }
  if (!$('scan').hidden) { stopScan(); return; }
  sluitLagen();
});

function foutTekst(e) { return String((e && e.message) || e).replace(/^bwipp\.\w+#\d+:\s*/, '').slice(0, 160); }

/* ---------- formulier ---------- */
function openVorm(k) {
  bewerk = k || null;
  const soort = k ? (k.soort || 'kaart') : tab === 'voucher' ? 'voucher' : 'kaart';
  $('v_soort').value = soort;
  $('v_bedrag').value = k ? bedragVeld(k.bedrag) : '';
  $('v_saldo').value = k ? bedragVeld(k.saldo) : '';
  $('v_vervalt').value = k ? (k.vervalt || '') : '';
  $('iconen').hidden = true;
  toonSoort();
  $('vormtitel').textContent = k ? 'Wijzigen' : soort === 'kaart' ? 'Nieuwe kaart' : 'Nieuwe voucher of bon';
  $('v_naam').value = k ? k.naam : '';
  $('v_nummer').value = k ? k.nummer : '';
  $('v_type').value = k ? k.type : 'ean13';
  $('v_notitie').value = k ? (k.notitie || '') : '';
  vormKleur = k ? k.kleur : KLEUREN[5];
  vormLogo = k ? (k.logo || '') : '';
  logoAuto = false; kleurGekozen = !!k; laatsteZoek = k ? k.naam : '';
  $('vormwis').hidden = !k;
  tekenKleuren(); tekenLogo(); voorbeeld();
  $('toon').hidden = true;
  $('vorm').hidden = false;
  $('vorm').scrollTop = 0;
  if (!(history.state && history.state.laag)) history.pushState({ laag: 'vorm' }, '');
}

function toonSoort() {
  $('v_bon').hidden = $('v_soort').value === 'kaart';
}
$('v_soort').addEventListener('change', toonSoort);

function tekenKleuren() {
  const el = $('kleuren');
  el.innerHTML = KLEUREN.map((c) => `<button type="button" data-kleur="${c}" class="${c === vormKleur ? 'aan' : ''}" style="background:${c}" aria-label="kleur ${c}"></button>`).join('')
    + `<input type="color" id="eigenkleur" value="${vormKleur}" aria-label="eigen kleur">`;
  $('eigenkleur').oninput = (e) => { vormKleur = e.target.value; kleurGekozen = true; tekenKleuren(); };
}
$('kleuren').addEventListener('click', (e) => {
  const c = e.target.dataset && e.target.dataset.kleur;
  if (c) { vormKleur = c; kleurGekozen = true; tekenKleuren(); }
});
function tekenLogo() {
  $('logoweg').hidden = !vormLogo;
  $('logotoon').style.backgroundImage = vormLogo ? "url('" + vormLogo + "')" : '';
}

function voorbeeld() {
  const el = $('voorbeeld');
  const nr = $('v_nummer').value.trim();
  const type = $('v_type').value;
  el.classList.remove('fout');
  if (!nr) { el.textContent = type === 'geen' ? 'De code wordt groot getoond, zonder barcode.' : 'Voorbeeld van de barcode verschijnt hier.'; return true; }
  if (type === 'geen') { el.textContent = nr; return true; }
  try { el.innerHTML = barcodeSVG(type, nr, false); return true; }
  catch (e) { el.classList.add('fout'); el.textContent = 'Past niet bij dit type: ' + foutTekst(e); return false; }
}
$('v_nummer').addEventListener('input', voorbeeld);
$('v_type').addEventListener('change', voorbeeld);

async function bewaar() {
  const kaart = {
    naam: $('v_naam').value.trim(), nummer: $('v_nummer').value.trim(), type: $('v_type').value,
    kleur: vormKleur, logo: vormLogo, notitie: $('v_notitie').value.trim(),
    soort: $('v_soort').value, bedrag: null, saldo: null, vervalt: '', op: bewerk ? !!bewerk.op : false,
  };
  if (isBon(kaart)) {
    for (const [veld, id] of [['bedrag', 'v_bedrag'], ['saldo', 'v_saldo']]) {
      const t = $(id).value.trim();
      kaart[veld] = leesBedrag(t);
      if (t && kaart[veld] === null) { alert('Vul een geldig bedrag in, bv. 25 of 12,50.'); $(id).focus(); return; }
    }
    if (kaart.saldo === null && kaart.bedrag !== null) kaart.saldo = kaart.bedrag;   // nieuw: alles staat er nog op
    kaart.vervalt = $('v_vervalt').value || '';
  }
  if (!kaart.naam) { alert('Geef de kaart een naam.'); $('v_naam').focus(); return; }
  if (!kaart.nummer) { alert(kaart.type === 'geen' ? 'Vul de code in.' : 'Vul het nummer in of scan de barcode.'); return; }
  if (!voorbeeld()) { alert('Dit nummer past niet bij het gekozen type barcode. Kies een ander type.'); return; }
  $('vormbewaar').disabled = true;
  try {
    if (bewerk) await api('/api/kaarten/' + encodeURIComponent(bewerk.id), { method: 'PUT', body: kaart });
    else await api('/api/kaarten', { method: 'POST', body: kaart });
    await ververs(true);
    terug();
    melding('Bewaard: ' + esc(kaart.naam), 2500);
  } catch (e) {
    alert(e instanceof LoginNodig ? 'Je bent afgemeld. Meld opnieuw aan en probeer nog eens.' :
      e.message === 'offline' ? 'Geen verbinding. Bewaren lukt alleen met internet.' : 'Bewaren mislukt: ' + e.message);
    return;
  } finally { $('vormbewaar').disabled = false; }
}

async function wis() {
  if (!bewerk || !confirm('"' + bewerk.naam + '" verwijderen' + (LOKAAL ? '?' : ' voor iedereen?'))) return;
  try {
    await api('/api/kaarten/' + encodeURIComponent(bewerk.id), { method: 'DELETE' });
    await ververs(true);
    terug();
  } catch (e) { alert(e.message === 'offline' ? 'Geen verbinding.' : 'Verwijderen mislukt: ' + (e.message || 'aanmelden nodig')); }
}

/* Logo: verkleinen tot max. 160 px, als PNG of JPEG in de kaart zelf */
function leesAfbeelding(bestand) {
  return new Promise((ok, nok) => {
    const url = URL.createObjectURL(bestand);
    const img = new Image();
    img.onload = () => ok({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); nok(new Error('geen afbeelding')); };
    img.src = url;
  });
}
/* Afbeelding -> { logo: data-URL (max. 160 px), kleur: hoofdkleur of null } */
function maakLogo(img) {
  const w = img.naturalWidth || img.width || 160, h = img.naturalHeight || img.height || 160;
  const s = Math.min(160 / Math.max(w, h), 8);  // kleine favicons mogen groeien tot 160 px
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  let d = c.toDataURL('image/png');
  if (d.length > 60000) d = c.toDataURL('image/jpeg', 0.85);
  return { logo: d, kleur: hoofdkleur(g, c.width, c.height) };
}

// Meest voorkomende "echte" kleur (geen wit, geen doorzichtig; verzadigde kleuren wegen zwaarder).
function hoofdkleur(g, w, h) {
  let px;
  try { px = g.getImageData(0, 0, w, h).data; } catch (e) { return null; }
  const bak = new Map();
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], gr = px[i + 1], b = px[i + 2], a = px[i + 3];
    if (a < 160) continue;
    const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
    if (min > 225) continue;  // (bijna) wit
    const verz = max ? (max - min) / max : 0;
    const k = (r >> 5) << 6 | (gr >> 5) << 3 | (b >> 5);
    const x = bak.get(k) || { n: 0, r: 0, g: 0, b: 0 };
    const gew = 1 + verz * 4;
    x.n += gew; x.r += r * gew; x.g += gr * gew; x.b += b * gew;
    bak.set(k, x);
  }
  let best = null;
  for (const x of bak.values()) if (!best || x.n > best.n) best = x;
  if (!best) return null;
  const hex = (v) => Math.round(v / best.n).toString(16).padStart(2, '0');
  return '#' + hex(best.r) + hex(best.g) + hex(best.b);
}

// Logo van de server vragen (de server haalt het één keer bij de website van de winkel).
async function haalLogo(naam, domein) {
  if (LOKAAL) return null;
  const q = domein ? 'domein=' + encodeURIComponent(domein) : 'naam=' + encodeURIComponent(naam);
  let r;
  try { r = await fetch('/api/logo?' + q, { credentials: 'same-origin', redirect: 'manual' }); } catch (e) { return null; }
  const ct = r.headers.get('content-type') || '';
  if (!r.ok || !ct.startsWith('image/')) {
    let d = null; try { d = ct.includes('json') ? await r.json() : null; } catch (e) { /* */ }
    return { fout: true, domein: d && d.domein };
  }
  const url = URL.createObjectURL(await r.blob());
  try {
    const img = new Image(); img.src = url; await img.decode();
    return Object.assign(maakLogo(img), { domein: r.headers.get('X-Domein') });
  } catch (e) { return { fout: true }; } finally { URL.revokeObjectURL(url); }
}

let logoAuto = false, kleurGekozen = false, logoTimer = null, laatsteZoek = '';
async function autoLogo() {
  const naam = $('v_naam').value.trim();
  if (naam.length < 2 || naam === laatsteZoek || (vormLogo && !logoAuto)) return;
  laatsteZoek = naam;
  const r = await haalLogo(naam);
  if (!r || r.fout || $('v_naam').value.trim() !== naam || (vormLogo && !logoAuto)) return;
  vormLogo = r.logo; logoAuto = true;
  if (r.kleur && !kleurGekozen) vormKleur = r.kleur;
  tekenKleuren(); tekenLogo();
}
$('v_naam').addEventListener('input', () => { clearTimeout(logoTimer); logoTimer = setTimeout(autoLogo, 700); });
$('v_naam').addEventListener('change', autoLogo);

$('logozoek').onclick = async () => {
  const naam = $('v_naam').value.trim();
  const gok = naam ? naam.toLowerCase().normalize('NFKD').replace(/[^a-z0-9.-]/g, '') + (naam.includes('.') ? '' : '.be') : '';
  const domein = prompt('Website van de winkel (bv. colruyt.be):', gok);
  if (!domein) return;
  $('logozoek').disabled = true;
  const r = await haalLogo(naam, domein.trim());
  $('logozoek').disabled = false;
  if (!r || r.fout) { alert('Geen logo gevonden op ' + domein + '. Kies eventueel zelf een afbeelding.'); return; }
  vormLogo = r.logo; logoAuto = true;
  if (r.kleur && !kleurGekozen) vormKleur = r.kleur;
  tekenKleuren(); tekenLogo();
};
/* Standaard icoontjes: een emoji, op het toestel getekend als PNG (geen download, geen externe bron) */
const ICOONTJES = ['☕', '📚', '🛒', '🍞', '🥩', '🧀', '🍷', '🍺', '🍔', '🍕', '🍦', '🍰', '🥗', '💊', '🏥', '👓',
  '👕', '👟', '👜', '💄', '🧴', '✂️', '💈', '🧸', '🎮', '🎬', '🎵', '🎭', '🏋️', '⚽', '🚲', '🚗', '⛽', '🅿️',
  '✈️', '🏨', '🐾', '🌸', '🪴', '🔧', '🏠', '🛋️', '💡', '📱', '💻', '📷', '🎁', '🎟️', '💳', '⭐', '❤️', '🏷️'];
function tekenIcoon(emoji) {
  const c = document.createElement('canvas'); c.width = c.height = 160;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '120px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  g.fillText(emoji, 80, 88);
  return { logo: c.toDataURL('image/png'), kleur: hoofdkleur(g, 160, 160) };
}
$('icoonknop').onclick = () => {
  const el = $('iconen');
  if (!el.innerHTML) el.innerHTML = ICOONTJES.map((e) => `<button type="button" data-icoon="${e}" aria-label="icoon ${e}">${e}</button>`).join('');
  el.hidden = !el.hidden;
};
$('iconen').addEventListener('click', (e) => {
  const b = e.target.closest('[data-icoon]');
  if (!b) return;
  const r = tekenIcoon(b.dataset.icoon);
  vormLogo = r.logo; logoAuto = false;
  if (r.kleur && !kleurGekozen) vormKleur = r.kleur;
  $('iconen').hidden = true;
  tekenKleuren(); tekenLogo();
});
$('logoknop').onclick = () => $('logobestand').click();
$('logoweg').onclick = () => { vormLogo = ''; logoAuto = false; laatsteZoek = $('v_naam').value.trim(); tekenLogo(); };
$('logobestand').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const { img, url } = await leesAfbeelding(f);
    const r = maakLogo(img);
    URL.revokeObjectURL(url);
    vormLogo = r.logo; logoAuto = false;
    if (r.kleur && !kleurGekozen) vormKleur = r.kleur;
    tekenKleuren(); tekenLogo();
  } catch (err) { alert('Deze afbeelding kan niet gelezen worden.'); }
};

// Menu: logo's zoeken voor alle kaarten zonder logo (handig na de import uit Klarna).
async function logosVoorAlle() {
  const zonder = kaarten.filter((k) => !k.logo);
  if (!zonder.length) { alert('Alle kaarten hebben al een logo.'); return; }
  const kleurOok = confirm(zonder.length + ' kaarten zonder logo.\n\nOK = logo zoeken én de kleur aanpassen aan het logo\nAnnuleren = alleen het logo');
  let ok = 0; const niet = [];
  for (const [i, k] of zonder.entries()) {
    $('m_status').textContent = 'Logo zoeken ' + (i + 1) + '/' + zonder.length + ': ' + k.naam + '…';
    const r = await haalLogo(k.naam);
    if (!r || r.fout) { niet.push(k.naam); continue; }
    const nieuw = Object.assign({}, k, { logo: r.logo });
    if (kleurOok && r.kleur) nieuw.kleur = r.kleur;
    try { await api('/api/kaarten/' + encodeURIComponent(k.id), { method: 'PUT', body: nieuw }); ok++; }
    catch (e) { niet.push(k.naam); }
  }
  await ververs(true);
  $('m_status').textContent = ok + ' logo\'s toegevoegd.';
  alert(ok + ' logo\'s toegevoegd.' + (niet.length ? '\n\nNiet gevonden (zelf kiezen via Wijzig → Logo):\n' + niet.join(', ') : ''));
}

/* ---------- scannen ---------- */
let stroom = null, lus = null, zxLezer = null;
let opVondst = null;   // null = formulier invullen; anders functie(tekst, formaat) -> 'verder' om door te scannen

function vondst(tekst, formaat) {
  if (!stroom) return;
  if (!opVondst) { stopScan(true); gevonden(tekst, formaat); return; }
  if (opVondst(tekst, formaat) !== 'verder') stopScan(true);
}

function laadZxing() {
  if (window.ZXing) return Promise.resolve();
  return new Promise((ok, nok) => {
    const s = document.createElement('script');
    s.src = 'lib/zxing.min.js'; s.onload = ok; s.onerror = () => nok(new Error('scanbibliotheek niet geladen'));
    document.head.appendChild(s);
  });
}

async function detector() {
  if (!('BarcodeDetector' in window)) return null;
  try {
    const f = (await BarcodeDetector.getSupportedFormats()).filter((x) => FORMAAT[x]);
    return f.length ? new BarcodeDetector({ formats: f }) : null;
  } catch (e) { return null; }
}

function zxHints() {
  const h = new Map();
  h.set(ZXing.DecodeHintType.TRY_HARDER, true);
  return h;
}

function gevonden(tekst, formaat) {
  let type = FORMAAT[formaat] || 'code128';
  if (type === 'itf') type = tekst.length === 14 ? 'itf14' : 'interleaved2of5';
  if (type === 'upca' && tekst.length === 12) { type = 'ean13'; tekst = '0' + tekst; }
  $('v_nummer').value = tekst;
  $('v_type').value = type;
  voorbeeld();
  if (navigator.vibrate) navigator.vibrate(80);
  melding('Gescand: ' + esc(tekst) + ' (' + esc(type) + ')' + ($('v_naam').value ? '' : '. Geef de kaart nog een naam.'), 3500);
  if (!$('v_naam').value) setTimeout(() => $('v_naam').focus(), 300);
}

async function startScan(cb) {
  opVondst = typeof cb === 'function' ? cb : null;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { alert('Deze browser kan de camera niet gebruiken. Kies "Uit screenshot" of typ het nummer.'); return; }
  $('scan').hidden = false;
  $('scantekst').textContent = 'Camera starten…';
  history.pushState({ laag: 'scan' }, '');
  try {
    stroom = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) {
    $('scantekst').textContent = 'Geen toegang tot de camera. Sta de camera toe in de browserinstellingen.';
    return;
  }
  const v = $('video');
  v.srcObject = stroom;
  try { await v.play(); } catch (e) { /* iOS start soms pas na tik */ }
  $('scantekst').textContent = opVondst ? 'Richt de camera op de QR-code van de andere gsm' : 'Richt de camera op de barcode';
  const det = await detector();
  if (det) {
    const stap = async () => {
      if (!stroom) return;
      try {
        const r = await det.detect(v);
        if (r.length) { vondst(r[0].rawValue, r[0].format); if (!stroom) return; }
      } catch (e) { /* volgende beeld */ }
      lus = setTimeout(stap, 120);
    };
    stap();
  } else {
    try {
      await laadZxing();
      zxLezer = new ZXing.BrowserMultiFormatReader(zxHints(), 150);
      zxLezer.decodeFromStream(stroom, v, (res) => {
        if (res && stroom) {
          vondst(res.getText(), ZXing.BarcodeFormat[res.getBarcodeFormat()].toLowerCase());
        }
      });
    } catch (e) { $('scantekst').textContent = 'Scannen lukt niet: ' + e.message; }
  }
}

function stopScan(gelukt) {
  clearTimeout(lus); lus = null;
  if (zxLezer) { try { zxLezer.reset(); } catch (e) { /* */ } zxLezer = null; }
  if (stroom) { stroom.getTracks().forEach((t) => t.stop()); stroom = null; }
  if (!$('scan').hidden) {
    $('scan').hidden = true;
    if (gelukt && history.state && history.state.laag === 'scan') { negeerPop = true; history.back(); }
  }
}

async function scanAfbeelding(bestand) {
  try {
    const { img, url } = await leesAfbeelding(bestand);
    let res = null;
    const det = await detector();
    if (det) {
      const r = await det.detect(img).catch(() => []);
      if (r.length) res = { t: r[0].rawValue, f: r[0].format };
    }
    if (!res) {
      await laadZxing();
      const lezer = new ZXing.BrowserMultiFormatReader(zxHints());
      try {
        const r = await lezer.decodeFromImageUrl(url);
        res = { t: r.getText(), f: ZXing.BarcodeFormat[r.getBarcodeFormat()].toLowerCase() };
      } catch (e) { /* niets gevonden */ }
    }
    URL.revokeObjectURL(url);
    if (res) gevonden(res.t, res.f);
    else alert('Geen barcode gevonden in deze afbeelding. Snij de screenshot bij of typ het nummer over.');
  } catch (e) { alert('Deze afbeelding kan niet gelezen worden.'); }
}

/* ---------- export / import ---------- */
async function exporteer() {
  let data = { formaat: 'kaert/1', kaarten };
  try { data = await api('/api/export'); } catch (e) { /* offline: de lokale kopie */ }
  const naam = 'kaarten-' + new Date().toISOString().slice(0, 10) + '.json';
  if (APP) { APP.bewaar(JSON.stringify(data, null, 1), naam); return; }
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = naam;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function importeer(bestand) {
  let d;
  try { d = JSON.parse(await bestand.text()); } catch (e) { alert('Dit is geen geldig JSON-bestand.'); return; }
  const lijst = Array.isArray(d) ? d : d.kaarten;
  if (!Array.isArray(lijst)) { alert('Geen lijst met kaarten gevonden in dit bestand.'); return; }
  const vervang = kaarten.length && confirm(lijst.length + ' kaarten gevonden.\n\nOK = de huidige ' + kaarten.length + ' kaarten VERVANGEN\nAnnuleren = toevoegen (dubbele worden overgeslagen)');
  try {
    const r = await api('/api/import', { method: 'POST', body: { kaarten: lijst, modus: vervang ? 'vervangen' : 'toevoegen' } });
    await ververs(true);
    alert(r.toegevoegd + ' toegevoegd, ' + r.overgeslagen + ' dubbel overgeslagen.' + (r.fouten.length ? '\n\nNiet ingelezen:\n' + r.fouten.slice(0, 10).join('\n') : ''));
  } catch (e) { alert(e.message === 'offline' ? 'Geen verbinding.' : 'Importeren mislukt: ' + (e.message || 'aanmelden nodig')); }
}

/* ---------- knoppen ---------- */
$('lijst').addEventListener('click', (e) => { const b = e.target.closest('.kaart'); if (b) toonKaart(b.dataset.id); });
$('zoek').addEventListener('input', toonLijst);
$('nieuw').onclick = () => openVorm(null);
$('toonsluit').onclick = terug;
$('toonwijzig').onclick = () => openVorm(getoond);
$('toonnummer').onclick = () => { if (navigator.clipboard && getoond) navigator.clipboard.writeText(getoond.nummer).then(() => melding('Nummer gekopieerd', 1500)).catch(() => {}); };
$('vormsluit').onclick = terug;
$('vormbewaar').onclick = bewaar;
$('vormwis').onclick = wis;
$('scanknop').onclick = () => startScan();
$('toonhelder').onclick = () => zetHelder(!helder);
$('scansluit').onclick = () => terug();
$('fotoknop').onclick = () => $('fotobestand').click();
$('fotobestand').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) scanAfbeelding(f); };
$('menuknop').onclick = () => {
  $('m_status').textContent = (LOKAAL ? 'Alleen op dit toestel' : online ? 'Verbonden' : 'Offline') + ' · ' + kaarten.length + (kaarten.length === 1 ? ' kaart' : ' kaarten') + (ik ? ' · aangemeld als ' + ik : '');
  $('menu').hidden = false; history.pushState({ laag: 'menu' }, '');
};
$('menusluit').onclick = terug;
$('m_export').onclick = exporteer;
$('m_import').onclick = () => $('importbestand').click();
$('importbestand').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importeer(f); };
$('m_ververs').onclick = () => ververs(false);
$('m_logos').onclick = logosVoorAlle;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { ververs(true); if (!$('toon').hidden) houdWakker(); }
  else zetHelder(false);
});

/* ---------- kaarten delen: QR-code van gsm naar gsm, niets over het internet ----------
   Formaat per QR: KAERT1:<id>:<deel>/<aantal>:<z|j>:<base64url>
   (z = deflate-raw, j = gewone JSON) van [[naam, nummer, type, kleur, notitie], ...]. Logo's gaan niet mee. */
const DEEL_STUK = 900;
const deelSleutel = (k) => k.type + '|' + String(k.nummer).trim();
let deelDelen = [], deelI = 0, deelTimer = null, ontvang = null, ontvangen = [];

function b64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function vanB64url(t) {
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return b;
}
async function stroomOm(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

async function inpakken(lijst) {
  const ruw = new TextEncoder().encode(JSON.stringify(lijst.map((k) => (isBon(k)
    ? [k.naam, k.nummer, k.type, k.kleur, k.notitie || '', k.soort, k.bedrag, k.saldo, k.vervalt || '']
    : [k.naam, k.nummer, k.type, k.kleur, k.notitie || '']))));
  let data = ruw, z = 'j';
  if ('CompressionStream' in window) { try { data = await stroomOm(ruw, new CompressionStream('deflate-raw')); z = 'z'; } catch (e) { /* zonder */ } }
  const t = b64url(data);
  const n = Math.max(1, Math.ceil(t.length / DEEL_STUK));
  const id = Math.random().toString(36).slice(2, 6);
  return Array.from({ length: n }, (_, i) => `KAERT1:${id}:${i + 1}/${n}:${z}:${t.slice(i * DEEL_STUK, (i + 1) * DEEL_STUK)}`);
}
async function uitpakken(z, t) {
  let b = vanB64url(t);
  if (z === 'z') b = await stroomOm(b, new DecompressionStream('deflate-raw'));
  const l = JSON.parse(new TextDecoder().decode(b));
  if (!Array.isArray(l)) throw new Error('geen lijst');
  return l.slice(0, 500).map((x) => ({
    naam: String(x[0] || '').slice(0, 60), nummer: String(x[1] || ''), type: TYPES.includes(x[2]) ? x[2] : 'code128',
    kleur: /^#[0-9a-f]{6}$/i.test(x[3] || '') ? x[3] : '#3b6ea5', notitie: String(x[4] || '').slice(0, 500),
    soort: SOORTEN.includes(x[5]) ? x[5] : 'kaart', bedrag: leesBedrag(x[6]), saldo: leesBedrag(x[7]),
    vervalt: /^\d{4}-\d{2}-\d{2}$/.test(x[8] || '') ? x[8] : '',
  })).filter((k) => k.naam && k.nummer);
}

function deelStap(stap) { ['d_start', 'd_kies', 'd_qr', 'd_ontvangen'].forEach((x) => { $(x).hidden = x !== stap; }); }
function openDelen() {
  const vanuitMenu = history.state && history.state.laag === 'menu';
  sluitLagen();
  $('deel').hidden = false; deelStap('d_start');
  if (vanuitMenu) history.replaceState({ laag: 'deel' }, ''); else history.pushState({ laag: 'deel' }, '');
}
function stip(kleur) { return `<span class="stip" style="background:${esc(kleur)}"></span>`; }

function kiesTeDelen(voorkeur) {
  stopDeelQr(); zetHelder(false);
  const kies = voorkeur ? new Set(voorkeur.map((k) => k.id)) : null;
  $('d_kieslijst').innerHTML = kaarten.slice().sort(opNaam).map((k) => `<li><label><input type="checkbox" value="${esc(k.id)}"${(!kies && !k.op) || (kies && kies.has(k.id)) ? ' checked' : ''}>${stip(k.kleur)}<span class="wat">${esc(k.naam)}<span class="sub">${isBon(k) ? (k.soort === 'cadeaubon' ? 'Cadeaubon' : 'Voucher') + (k.saldo !== null && k.saldo !== undefined ? ' · ' + euro(k.saldo) : '') + (k.op ? ' · op' : '') + ' · ' : ''}${esc(k.nummer)}</span></span></label></li>`).join('')
    || '<li class="klein">Je hebt nog geen kaarten om te delen.</li>';
  deelStap('d_kies');
}
async function toonDeelQr() {
  const ids = new Set([...$('d_kieslijst').querySelectorAll('input:checked')].map((x) => x.value));
  const lijst = kaarten.filter((k) => ids.has(k.id));
  if (!lijst.length) { alert('Kies minstens één kaart.'); return; }
  deelDelen = await inpakken(lijst); deelI = 0;
  deelStap('d_qr');
  zetHelder(true);   // in de app: scherm fel, dan scant de andere gsm makkelijker
  const teken = () => {
    $('d_qrtekst').textContent = lijst.length + (lijst.length === 1 ? ' kaart' : ' kaarten') + (deelDelen.length > 1 ? ` · code ${deelI + 1} van ${deelDelen.length} (wisselt vanzelf)` : '');
    $('d_qrbeeld').innerHTML = bwipjs.toSVG({ bcid: 'qrcode', text: deelDelen[deelI], eclevel: 'L', scale: 4, paddingwidth: 2, paddingheight: 2 });
  };
  teken();
  if (deelDelen.length > 1) deelTimer = setInterval(() => { deelI = (deelI + 1) % deelDelen.length; teken(); }, 1600);
}
function stopDeelQr() { clearInterval(deelTimer); deelTimer = null; }

function ontvangScan() {
  ontvang = null;
  startScan((tekst) => {
    const m = /^KAERT1:([a-z0-9]+):(\d+)\/(\d+):([zj]):([A-Za-z0-9_-]*)$/.exec(String(tekst).trim());
    if (!m) { $('scantekst').textContent = 'Dit is geen deelcode van Kaert. Richt op de QR-code van de andere gsm.'; return 'verder'; }
    const [, id, i, n, z, stuk] = m;
    if (!ontvang || ontvang.id !== id) ontvang = { id, n: +n, z, stukken: new Map() };
    if (ontvang.stukken.has(+i)) return 'verder';   // dit stuk al gelezen
    ontvang.stukken.set(+i, stuk);
    if (navigator.vibrate) navigator.vibrate(40);
    if (ontvang.stukken.size < ontvang.n) { $('scantekst').textContent = `Code ${ontvang.stukken.size} van ${ontvang.n} gelezen. Blijf richten…`; return 'verder'; }
    const t = Array.from({ length: ontvang.n }, (_, k) => ontvang.stukken.get(k + 1)).join('');
    uitpakken(ontvang.z, t).then(toonOntvangen).catch(() => alert('De code kon niet gelezen worden. Probeer opnieuw.'));
    return 'klaar';
  });
}

function toonOntvangen(lijst) {
  ontvangen = lijst;
  const mijn = new Set(kaarten.map(deelSleutel));
  const mijnNamen = new Set(kaarten.map((k) => k.naam.trim().toLowerCase()));
  let nieuw = 0, heb = 0, ander = 0;
  const status = (k) => (mijn.has(deelSleutel(k)) ? 'heb' : mijnNamen.has(k.naam.trim().toLowerCase()) ? 'ander' : 'nieuw');
  const volgorde = { nieuw: 0, ander: 1, heb: 2 };
  const rijen = lijst.map((k, i) => ({ k, i, st: status(k) })).sort((x, y) => volgorde[x.st] - volgorde[y.st] || opNaam(x.k, y.k));
  $('d_ontvlijst').innerHTML = rijen.map(({ k, i, st }) => {
    if (st === 'heb') heb++; else if (st === 'ander') ander++; else nieuw++;
    const etiket = { nieuw: 'Nieuw', heb: 'Heb je al', ander: 'Ander nummer' }[st];
    return `<li><label class="${st}"><input type="checkbox" value="${i}"${st === 'nieuw' ? ' checked' : ''}${st === 'heb' ? ' disabled' : ''}>${stip(k.kleur)}<span class="wat">${esc(k.naam)}<span class="sub">${esc(k.nummer)}${st === 'ander' ? ' · jij hebt een andere ' + esc(k.naam) + '-kaart' : ''}</span></span><span class="etiket ${st}">${etiket}</span></label></li>`;
  }).join('');
  $('d_samenvatting').innerHTML = `<b>${lijst.length} ${lijst.length === 1 ? 'kaart' : 'kaarten'} ontvangen:</b> ${nieuw} nieuw, ${heb} heb je al${ander ? ', ' + ander + ' met een ander nummer (bv. de kaart van iemand anders)' : ''}.`;
  // Wat de ander nog niet heeft (volgens wat die deelde)
  const hun = new Set(lijst.map(deelSleutel));
  const ontbreekt = kaarten.filter((k) => !hun.has(deelSleutel(k)));
  const b = $('d_terugdelen');
  b.hidden = !ontbreekt.length;
  b.textContent = `📤 Jij hebt ${ontbreekt.length} ${ontbreekt.length === 1 ? 'kaart' : 'kaarten'} die niet bij hen staan: deel terug`;
  b.onclick = () => kiesTeDelen(ontbreekt);
  werkToevoegKnop();
  deelStap('d_ontvangen');
}
function werkToevoegKnop() {
  const n = $('d_ontvlijst').querySelectorAll('input:checked').length;
  $('d_voegtoe').textContent = n ? `Voeg ${n} ${n === 1 ? 'kaart' : 'kaarten'} toe` : 'Niets gekozen';
  $('d_voegtoe').disabled = !n;
}
async function voegOntvangenToe() {
  const gekozen = [...$('d_ontvlijst').querySelectorAll('input:checked')].map((x) => ontvangen[+x.value]);
  if (!gekozen.length) return;
  try {
    const r = await api('/api/import', { method: 'POST', body: { kaarten: gekozen, modus: 'toevoegen' } });
    await ververs(true);
    terug();
    melding(r.toegevoegd + (r.toegevoegd === 1 ? ' kaart' : ' kaarten') + ' toegevoegd.', 3500);
  } catch (e) { alert(e instanceof LoginNodig ? 'Meld je opnieuw aan.' : 'Toevoegen mislukt: ' + e.message); }
}

$('m_deel').onclick = openDelen;
$('deelsluit').onclick = terug;
$('d_toon').onclick = () => kiesTeDelen(null);
$('d_scan').onclick = ontvangScan;
$('d_alles').onclick = () => $('d_kieslijst').querySelectorAll('input').forEach((x) => { x.checked = true; });
$('d_niets').onclick = () => $('d_kieslijst').querySelectorAll('input').forEach((x) => { x.checked = false; });
$('d_maakqr').onclick = toonDeelQr;
$('d_ontvlijst').addEventListener('change', werkToevoegKnop);
$('d_voegtoe').onclick = voegOntvangenToe;

/* ---------- horloge koppelen (alleen servermodus) ---------- */
async function toonHorloges() {
  const el = $('h_lijst');
  try {
    const d = await api('/api/wear/horloges');
    el.innerHTML = d.horloges.length ? d.horloges.map((h) => `<li>${esc(h.naam)} <span class="klein">(${esc(h.door)}, ${h.laatst ? 'laatst ' + new Date(h.laatst * 1000).toLocaleDateString('nl-BE') : 'nog niet gebruikt'})</span> <button class="tekstknop" data-weg="${esc(h.id)}">Intrekken</button></li>`).join('') : '<li class="klein">Nog geen horloges gekoppeld.</li>';
  } catch (e) { el.innerHTML = '<li class="klein">Niet beschikbaar (offline?).</li>'; }
}
async function koppelHorloge() {
  const code = $('h_code').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const naam = $('h_naam').value.trim() || 'Horloge';
  if (code.length !== 6) { alert('De code op het horloge heeft 6 tekens.'); return; }
  try {
    await api('/api/wear/bevestig', { method: 'POST', body: { code, naam } });
    $('h_code').value = ''; melding('Horloge gekoppeld. Het haalt nu de kaarten op.', 4000); toonHorloges();
  } catch (e) { alert(e instanceof LoginNodig ? 'Meld je opnieuw aan.' : 'Koppelen mislukt: ' + e.message); }
}
$('h_koppel').onclick = koppelHorloge;
$('h_lijst').addEventListener('click', async (e) => {
  const id = e.target.dataset && e.target.dataset.weg;
  if (!id || !confirm('Dit horloge loskoppelen? Het kan de kaarten dan niet meer bijwerken.')) return;
  try { await api('/api/wear/horloges/' + encodeURIComponent(id), { method: 'DELETE' }); toonHorloges(); }
  catch (err) { alert('Mislukt: ' + err.message); }
});
$('h_details').addEventListener('toggle', () => { if ($('h_details').open) toonHorloges(); });

/* ---------- start ---------- */
document.title = CONFIG.titel;
$('titel').textContent = CONFIG.titel;
document.body.classList.toggle('lokaal', LOKAAL);
if (LOKAAL && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
laadCache();
toonLijst();
ververs(true);
if ('serviceWorker' in navigator && !APP) {
  // De app opent uit de cache (ook offline). Staat er een nieuwe versie klaar, dan neemt die het over:
  // meteen herladen, of, als er net een kaart open staat, eerst een melding (niet storen aan de kassa).
  const hadVersie = !!navigator.serviceWorker.controller;
  let herladen = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersie || herladen) return;
    const bezig = ['toon', 'vorm', 'scan', 'deel'].some((l) => !$(l).hidden);
    if (!bezig) { herladen = true; location.reload(); return; }
    melding('Er is een nieuwe versie van Kaert. <button onclick="location.reload()">Nu vernieuwen</button>', 15000);
  });
  navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
}
