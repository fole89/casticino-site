// Area riservata: parti usate da worker.js, materiale.js, rimborsi.js e redazione.js (ruoli, e-mail, modelli HTML, pagina, utilità).

// ruoli oltre a quello di capogita semplice
export const RUOLI = { amministrazione: "Amministrazione", materiale: "Gestione materiale", rimborsi: "Rimborsi formazione", redazione: "Redattore del sito" };

// messaggi dopo un'azione riuscita (?ok=…): testi fissi, mai presi dall'indirizzo
const FATTO = {
  aggiunta: "Persona aggiunta.", salvata: "Modifiche salvate.", eliminata: "Persona eliminata.",
  caricato: "Documento caricato.", modificato: "Documento aggiornato.", tolto: "Documento eliminato.",
  ordinata: "Comanda inviata: ti abbiamo mandato un riassunto per e-mail.", ritirata: "Comanda ritirata.",
  comanda: "Comanda aggiornata.",
  domanda: "Domanda inviata: ti abbiamo mandato un riassunto per e-mail.", domanda_ritirata: "Domanda ritirata.",
  conclusa: "Richiesta di versamento inviata.", rimborso: "Domanda aggiornata.",
  noleggio: "Richiesta aggiornata.",
  pubblicata: "Pubblicato: è sul sito in uno o due minuti.", rifiutato: "Annuncio rifiutato: abbiamo avvisato chi l’ha mandato.", tolta_dal_sito: "Tolto: sparisce dal sito in uno o due minuti.",
};

// errore da mostrare a chi usa la pagina
export class Errore extends Error {
  constructor(messaggio, stato = 400) { super(messaggio); this.stato = stato; }
}

// «super»: ha tutti i ruoli, anche quelli futuri, e nessuno glieli può togliere (cambiaPersona() in worker.js). Non è in
// RUOLI, quindi non compare nelle pagine e non si può dare da lì: solo dal database, vedi LEGGIMI.md
export const eSuper = (persona) => persona.ruoli.split(",").includes("super");

export function haRuolo(persona, ruolo) {
  return eSuper(persona) || persona.ruoli.split(",").includes(ruolo);
}

// ------------------------------------------------------------------ e-mail (Brevo)

export async function mail({ env, url }, a, nome, oggetto, corpo, rispondiA, da = "CAS Ticino – Area riservata") {
  if (env.SVILUPPO === "1" && ["localhost", "127.0.0.1"].includes(url.hostname)) return console.log(`e-mail a ${a}: ${oggetto}\n${corpo}\n`);
  if (!env.BREVO_API_KEY) return console.log("e-mail non inviata: manca BREVO_API_KEY");
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: da, email: env.MAIL_MITTENTE },
      to: [{ email: a, name: nome }],
      ...(rispondiA ? { replyTo: { email: rispondiA } } : {}),
      subject: oggetto,
      textContent: corpo,
    }),
  });
  if (!r.ok) console.log("e-mail non inviata", r.status, await r.text());
}

// chi ha un ruolo e riceve gli avvisi
export async function responsabili(env, ruolo) {
  return (await env.DB.prepare("SELECT nome, email FROM monitori WHERE attivo = 1 AND ',' || ruoli || ',' LIKE ?").bind(`%,${ruolo},%`).all()).results;
}

// ------------------------------------------------------------------ dati e file

// cambia una comanda o una domanda solo se nel frattempo non è cambiata (un doppio clic non manda due e-mail) e,
// nello stesso colpo, scrive nel registro chi l'ha fatto. tabella e nomi dei campi li scrive sempre il codice, mai chi
// usa la pagina; fatto: testo per il registro; condizione: [sql, …valori]
export async function passa({ env, io }, tabella, x, fatto, campi, [sql, ...valori] = ["1"]) {
  const k = Object.keys(campi), adesso = new Date().toISOString();
  const [r] = await env.DB.batch([
    env.DB.prepare(`UPDATE ${tabella} SET ${k.map((y) => `${y} = ?`).join(", ")}, aggiornata = ? WHERE id = ? AND stato = ? AND aggiornata = ? AND ${sql}`)
      .bind(...k.map((y) => campi[y]), adesso, x.id, x.stato, x.aggiornata, ...valori),
    env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) SELECT ?, ?, ?, ?, ? WHERE changes() > 0")
      .bind(tabella, x.id, adesso, io.nome, fatto),
  ]);
  return r.meta.changes > 0;
}

// quello che succede sul sito, per «Ultime modifiche» della redazione: è già successo, quindi un guasto qui non ferma niente
export async function annota({ env }, id, chi, fatto) {
  await env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) VALUES ('redazione', ?, ?, ?, ?)")
    .bind(id, new Date().toISOString(), chi, fatto).run().catch((e) => console.log("registro", e.message));
}

// registro di più righe insieme: Map id → [{quando, chi, fatto}]
export async function registro(env, tabella, righe) {
  const { results } = await env.DB.prepare("SELECT * FROM registro WHERE tabella = ? AND riga IN (SELECT value FROM json_each(?)) ORDER BY id")
    .bind(tabella, JSON.stringify(righe.map((x) => x.id))).all();
  return Map.groupBy(results, (r) => r.riga);
}

export function storia(x, passi = []) {
  return html`
    <details class="storia"><summary>Chi ha fatto cosa</summary>
      <ul>${[{ quando: x.creata, chi: x.nome, fatto: "Inviata" }, ...passi].map((p) => html`
        <li>${ora(p.quando)} · <strong>${p.chi}</strong> · ${p.fatto}</li>`)}</ul>
    </details>`;
}

// tipi di file ammessi: si riconoscono dai primi byte, non dal nome
const TIPI_FILE = { pdf: ["application/pdf", "255044462d"], jpg: ["image/jpeg", "ffd8ff"], png: ["image/png", "89504e470d0a1a0a"] };

// mette il file nell'archivio con un nome casuale; null se nel modulo non c'è un file
export async function archivia(env, file, cartella, tipi, max) {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > max) throw new Errore(`Il file è troppo grande: al massimo ${peso(max)}.`, 413);
  const contenuto = await file.arrayBuffer(), inizio = esadecimale(contenuto.slice(0, 8));
  const tipo = tipi.find((t) => inizio.startsWith(TIPI_FILE[t][1]));
  if (!tipo) throw new Errore(tipi.length > 1 ? "Il file deve essere un PDF o una foto JPG o PNG." : "Il file non è un PDF.");
  const chiave = `${cartella}/${crypto.randomUUID()}.${tipo}`;
  await env.ARCHIVIO.put(chiave, contenuto);
  return { chiave, dimensione: file.size };
}

// apre nel browser un file dell'archivio: chi chiama ha già controllato che la persona lo possa vedere
export async function invia(env, chiave, nome) {
  const file = chiave && await env.ARCHIVIO.get(chiave);
  if (!file) throw new Errore("Documento non trovato.", 404);
  const tipo = chiave.split(".").pop();
  return new Response(file.body, {
    headers: {
      "Content-Type": TIPI_FILE[tipo][0],
      "Content-Length": String(file.size),
      "Content-Disposition": `inline; filename="documento.${tipo}"; filename*=UTF-8''${codificaNome(nome)}.${tipo}`,
    },
  });
}

// ------------------------------------------------------------------ utilità

// html`…`: tutto quello che si inserisce viene reso innocuo, tranne i pezzi già fatti con html`…` o crudo()
class Html { constructor(s) { this.s = s; } }
export const crudo = (s) => new Html(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
const inserisci = (v) => Array.isArray(v) ? v.map(inserisci).join("") : v instanceof Html ? v.s : esc(v ?? "");
export function html(parti, ...valori) {
  return crudo(parti.reduce((s, p, i) => s + inserisci(valori[i - 1]) + p));
}

export async function modulo({ request }, max = 1e5) {
  if (Number(request.headers.get("Content-Length")) > max) throw new Errore("Il contenuto inviato è troppo grande.", 413);
  try { return await request.formData(); } catch { throw new Errore("Modulo non valido."); }
}

export function vai(dove, biscotti = []) {
  const r = new Response(null, { status: 303, headers: { Location: dove } });
  for (const b of biscotti) r.headers.append("Set-Cookie", b);
  return r;
}

// __Host-: solo via https e solo per questo indirizzo; HttpOnly: nessuno script lo può leggere
export const biscotto = (nome, valore, secondi) => `__Host-${nome}=${valore}; Path=/; Max-Age=${secondi}; HttpOnly; Secure; SameSite=Lax`;

export function leggiBiscotto(request, nome) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)__Host-${nome}=([0-9a-f]{64})(?:;|$)`));
  return m ? m[1] : null;
}

const esadecimale = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const casuale = () => esadecimale(crypto.getRandomValues(new Uint8Array(32)));
export const impronta = async (s) => esadecimale(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
export const uguali = (a, b) => crypto.subtle.timingSafeEqual(new TextEncoder().encode(a), new TextEncoder().encode(b)); // stessa lunghezza: sono impronte

// una riga sola, oppure con gli a capo
export function testo(v, max, aCapo = false) {
  const s = typeof v === "string" ? v : "";
  return (aCapo ? s.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ") : s.replace(/\s+/g, " ")).trim().slice(0, max);
}

export function leggiEmail(v) {
  const s = testo(v, 201).toLowerCase();
  return s.length <= 200 && /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[a-z0-9-]{2,}$/.test(s) ? s : null;
}

// nome del file nell'intestazione: encodeURIComponent lascia stare '()* che lì non sono ammessi
export const codificaNome = (s) => encodeURIComponent(s.toWellFormed().replace(/[\\/:*?"<>|]+/g, "-")).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`);
export const peso = (b) => b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} kB` : `${(b / 1048576).toFixed(1).replace(".0", "")} MB`;
export const ora = (iso) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
export const giorno = (iso) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

// date AAAA-MM-GG, oggi in Svizzera
export const oggi = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
export const dataCh = (s) => s.split("-").reverse().join(".");
export function piuGiorni(data, n) {
  const d = new Date(`${data}T00:00:00Z`);
  if (isNaN(d)) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && piuGiorni(s, 0) === s;

// importi in centesimi: «1'234.50», «1234,5» → 123450; null se non si capisce o è zero
export function centesimi(v) {
  const m = testo(v, 12).replace(/['’ ]/g, "").match(/^(\d{1,6})(?:[.,](\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0")) || null : null;
}
export const franchi = (c) => `Fr.\u00a0${(c / 100).toFixed(2)}`;   // spazio unificatore: l’importo non va a capo da solo

// ------------------------------------------------------------------ pagina

export function elimina(azione, domanda, altro = "") {
  return html`
    <details class="elimina"><summary>Elimina…</summary>
      <form method="post" action="${azione}">${altro}<p>${domanda}</p><button name="azione" value="elimina">Sì, elimina</button></form>
    </details>`;
}

// script e stile in più: solo per i moduli della redazione, gli unici con JavaScript
// pubblica { lingua, nome, torna, dove }: pagina per chi non ha accesso (annunci.js)
export function pagina({ env, url, io, conti = {} }, titolo, corpo, stato = 200, { script = "", stile: altro = "", pubblica = { lingua: "it", nome: "Area riservata", torna: "Torna al sito", dove: env.SITO } } = {}) {
  const nonce = script && casuale();
  const voci = [["/", "Documenti"], ["/materiale", "Comanda materiale"], ["/rimborsi", "Rimborsi formazione"]];
  const gestione = io ? [
    ["materiale", "/gestione/materiale", "Comande", conti.materiale], ["materiale", "/gestione/noleggio", "Noleggio", conti.noleggio], ["rimborsi", "/gestione/rimborsi", "Rimborsi", conti.rimborsi],
    ["redazione", "/redazione", "Redazione"], ["redazione", "/gestione/mercatino", "Mercatino", conti.mercatino], ["amministrazione", "/gestione/documenti", "Documenti"], ["amministrazione", "/gestione/persone", "Persone"],
  ].filter(([ruolo]) => haRuolo(io, ruolo)).map(([, ...v]) => v) : [];
  const voce = ([v, nome, n]) => html`<a href="${v}"${url.pathname === v || url.pathname.startsWith(`${v}/`) ? crudo(' aria-current="page"') : ""}>${nome}${
    n ? html` <span class="numero">${n}<span class="nascosto"> da elaborare</span></span>` : ""}</a>`;
  const ok = url.searchParams.get("ok") || "", fatto = stato === 200 && io && Object.hasOwn(FATTO, ok) ? FATTO[ok] : "";
  const tutta = html`<!doctype html>
<html lang="${pubblica.lingua}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${titolo} · ${pubblica.nome} · CAS Ticino</title>
<link rel="icon" href="${env.SITO}assets/logo-cas.webp">
<style>${crudo(stile(env.SITO) + altro)}</style>
</head>
<body>
<header>
<div class="largo testata">
  <a class="marchio" href="${pubblica.dove === env.SITO ? "/" : pubblica.dove}"><img src="${env.SITO}assets/logo-cas-stemma.webp" width="37" height="44" alt=""><span><strong>CAS Ticino</strong><small>${pubblica.nome}</small></span></a>
  ${io ? html`<form class="esci" method="post" action="/esci"><span class="muted">${io.nome}</span><button>Esci</button></form>` : html`<a href="${pubblica.dove}">${pubblica.torna}</a>`}
</div>
${io ? html`<nav class="largo" aria-label="Area riservata">${voci.map(voce)}</nav>` : ""}
${gestione.length ? html`<div class="gestione"><nav class="largo" aria-labelledby="gestione"><span id="gestione">Gestione</span>${gestione.map(voce)}</nav></div>` : ""}
</header>
<main class="largo">
${fatto ? html`<p class="fatto" role="status">${fatto}</p>` : ""}
${corpo}
</main>
${script ? html`<script nonce="${nonce}">${crudo(script)}</script>` : ""}
</body>
</html>`;
  return new Response(tutta.s, { status: stato, headers: {
    "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `${politica(env)}${nonce ? `; script-src 'nonce-${nonce}'` : ""}`,
  } });
}

function politica(env) {
  const sito = new URL(env.SITO).origin;
  return `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' ${sito}; font-src ${sito}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
}

// intestazioni di sicurezza su ogni risposta. Referrer-Policy: con «no-referrer» il browser manderebbe
// «Origin: null» con i moduli e il controllo in instrada() li rifiuterebbe. Valgono se la risposta non ne ha già di sue
export function protetta(r) {
  for (const [k, v] of Object.entries({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000",
  })) if (!r.headers.has(k)) r.headers.set(k, v);
  return r;
}

// colori, caratteri e spigoli vivi del sito (assets/site.css)
const stile = (sito) => `
@font-face{font-family:Geist;font-weight:100 900;font-display:swap;src:url(${sito}assets/fonts/geist-latin.woff2) format("woff2")}
:root{--bg:#fff;--surface:#F0F2F0;--ink:#121816;--ink-2:#36403C;--muted:#5B6661;--line:rgba(18,24,22,.14);--line-strong:rgba(18,24,22,.32);--accent:#EF1C24;--accent-hover:#C9141B;--ok:#2F7A4A;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 Geist,system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:.22em}
a:hover{color:var(--accent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
h1{margin:0 0 20px;font-size:clamp(32px,6vw,48px);line-height:1.05;letter-spacing:-.035em}
h2{margin:0 0 12px;font-size:22px;line-height:1.2;letter-spacing:-.02em}
p{margin:0 0 16px}
.largo{max-width:880px;margin:0 auto;padding-left:20px;padding-right:20px}
.stretta{max-width:460px}
header{border-bottom:1px solid var(--line)}
.testata{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 20px;padding-top:14px;padding-bottom:14px}
.marchio{display:flex;align-items:center;gap:10px;text-decoration:none;line-height:1.15}
.marchio:hover{color:var(--ink)}
.marchio strong,.marchio small{display:block}
.marchio strong{font-size:20px;letter-spacing:-.03em}
.marchio small{font-size:13px;color:var(--ink-2)}
nav{display:flex;flex-wrap:wrap;gap:0 24px}
nav a{padding:10px 0;font-size:15px;font-weight:600;text-decoration:none;border-bottom:3px solid transparent}
nav a[aria-current]{border-color:var(--accent)}
.sezioni{margin-bottom:32px;border-bottom:1px solid var(--line)}
.pagine{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 20px;margin-top:20px}
.lungo{flex:1 1 320px;min-width:0}
.spunta:has(:disabled),input:disabled{color:var(--muted);cursor:not-allowed}
input:disabled{background:var(--surface);opacity:1}
.ruoli{display:inline-flex;flex-wrap:wrap;gap:6px;margin-left:6px}
.ruoli:empty{display:none}
.gestione{background:var(--surface);border-top:1px solid var(--line)}
#gestione{padding:10px 0;font-size:15px;color:var(--muted)}
.numero{display:inline-block;min-width:22px;margin-left:4px;padding:0 7px;border-radius:11px;background:var(--accent);color:#fff;font-size:13px;line-height:22px;text-align:center}
.nascosto{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
main{padding-top:40px;padding-bottom:80px}
section{margin-bottom:44px}
form{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;justify-items:start}
.esci{display:flex;align-items:center;gap:14px}
label{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;width:100%;min-width:0;font-size:15px;font-weight:550;color:var(--ink-2)}
input,textarea,select{width:100%;min-width:0;min-height:48px;padding:10px 12px;border:1.5px solid var(--line-strong);border-radius:0;background:var(--bg);color:var(--ink);font:500 16px/1.5 Geist,system-ui,sans-serif}
input:focus,textarea:focus,select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(239,28,36,.18)}
.codice{font-size:26px;letter-spacing:.12em}
.spunta{display:flex;align-items:center;gap:10px}
.spunta input{width:22px;min-height:22px;height:22px;margin:0;accent-color:var(--accent)}
button{min-height:44px;padding:0 18px;border:1.5px solid var(--line-strong);border-radius:0;background:transparent;color:var(--ink);font:600 15px/1 Geist,system-ui,sans-serif;cursor:pointer}
button:hover{border-color:var(--ink)}
.bottone{display:inline-block;padding:11px 18px;background:var(--accent);color:#fff;font-weight:600;font-size:15px;text-decoration:none}
.bottone:hover{background:var(--accent-hover);color:#fff}
button.primario{background:var(--accent);border-color:var(--accent);color:#fff}
button.primario:hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.muted{color:var(--muted);font-size:15px;font-weight:400}
form+.muted{margin-top:20px}
.errore,.fatto{padding:12px 16px;border-left:4px solid var(--accent);background:var(--surface)}
.fatto{border-color:var(--ok)}
.elenco{list-style:none;margin:0;padding:0;border-top:1px solid var(--line)}
.elenco li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 20px;padding:12px 0;border-bottom:1px solid var(--line)}
.elenco a{font-weight:600}
.elenco .stato{align-self:flex-start}
.voce{border-top:1px solid var(--line)}
.voce:last-child{border-bottom:1px solid var(--line)}
.voce>summary{padding:12px 0;cursor:pointer}
.voce>form{padding:8px 0 16px}
.elimina{margin-bottom:20px}
.elimina summary{cursor:pointer;font-size:15px;color:var(--muted)}
.storia{margin-bottom:14px;font-size:15px}
.storia summary{cursor:pointer;color:var(--muted)}
.storia ul{margin:8px 0 0;padding-left:20px}
.elimina form{padding-top:10px}
.elimina p{margin:0}
.elimina form+form{margin-top:16px;padding-top:16px;border-top:1px solid var(--line)}
.testo{white-space:pre-line}
.nota{padding:10px 14px;background:var(--surface)}
.data{padding:12px 16px;border-left:4px solid var(--ink);background:var(--surface)}
.coppia{display:grid;grid-template-columns:1fr 1fr;gap:12px;width:100%}
.stato.stato--approvata,.stato.stato--versata{background:var(--ok);color:#fff}
.stato.stato--da_versare{background:var(--accent);color:#fff}
ol{margin:0 0 20px;padding-left:22px}
li+li{margin-top:4px}
.elenco li+li{margin-top:0}
.riga{display:grid;grid-template-columns:1fr 110px;gap:12px;width:100%;min-width:0;margin:0;padding:14px 16px 18px;border:1px solid var(--line)}
.riga label:last-child{grid-column:1/-1}
.riga label{align-content:end}
@media (max-width:520px){.riga,.coppia{grid-template-columns:1fr}}
legend{padding:0 6px;font-size:15px;font-weight:700}
.comanda{margin-bottom:20px;padding:18px 18px 4px;border:1px solid var(--line-strong)}
.comanda>form{margin-bottom:18px}
.comanda ul{margin:0 0 16px;padding-left:20px}
.testa{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 16px;margin:0}
.stato{padding:2px 10px;background:var(--surface);font-size:14px;font-weight:650}
.stato--da_pagare{background:var(--accent);color:#fff}
.stato--confermata,.stato--arrivata{background:var(--ok);color:#fff}
table{width:100%;margin-bottom:16px;border-collapse:collapse;font-size:16px}
th,td{padding:8px 12px 8px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{overflow-wrap:normal}
.scorre{overflow-x:auto}
.scorre table{min-width:640px}
`;
