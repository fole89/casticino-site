// Area riservata: proposte di gite e calendario del prossimo programma. Si propone, si corregge e si esporta solo qui; i dati stanno
// nel database Postgres (Neon) di cas-calendario (github.com/fole89/cas-calendario, su Render), letto e scritto con neon.js.
// cas-calendario resta solo per la proiezione a schermo intero alla serata capigita (CALENDARIO_URL in wrangler.toml).
// Chi ha il ruolo «programma» (Gestione › Programma gite, /gestione/programma): accende le proposte (spunta «proposte_gite» nella
// tabella impostazioni di D1: spenta, i capigita non vedono voce e pagine), imposta anno e chiusura dell'inserimento (tabella
// impostazioni di Neon, come le legge cas-calendario), corregge o elimina tutte le gite anche a inserimento chiuso ed esporta l'Excel.
// Le gite inserite qui hanno autore «area:<numero della persona>»: gli altri le correggono o eliminano solo se le hanno inserite loro,
// finché l'inserimento è aperto.

import { Errore, html, crudo, pagina, modulo, vai, testo, dataCh, dataValida, haRuolo } from "./comune.js";
import { salva as salvaImpostazione, ultima } from "./impostazioni.js";
import { xlsx } from "./xlsx.js";
import { neon } from "./neon.js";
import { SCRIPT } from "./proposte-browser.js";

// ---- copia di config.py di cas-calendario: se cambia là, va cambiata anche qui ----
const GRUPPI = ["Attivi", "Giovani", "Senior", "Monitori", "Capigita", "Soccorso", "Tutti"];
const TIPOLOGIE = {
  ALP: ["Alpinismo", "#355b94"], ARR: ["Arrampicata", "#cf6b42"], SA: ["Scialpinismo", "#4f84bd"], RA: ["Racchette", "#83a966"],
  ESC: ["Escursionismo", "#359074"], COR: ["Corso", "#8359a2"], CASC: ["Cascate", "#45abc6"], EVE: ["Evento", "#c88f37"],
  FER: ["Ferrata", "#c45865"], BOU: ["Boulder", "#d28d47"], MTB: ["MountainBike", "#588b64"],
};
const scala = (prefisso, da, a) => Array.from({ length: a - da + 1 }, (_, i) => `${prefisso}${da + i}`);
const ALPINA = ["F", "PD-", "PD", "PD+", "AD-", "AD", "AD+", "D"], ROCCIA = ["5a", "5b", "5c", "6a", "6b"];
const DIFFICOLTA = {
  ALP: ALPINA, SA: ALPINA, FER: scala("K", 1, 6), ESC: scala("T", 1, 6), MTB: scala("S", 0, 5), COR: ["I", "II", "III", "IV", "V"].map((x) => `LC-${x}`),
  CASC: scala("WI", 1, 5), RA: scala("WT", 1, 6), ARR: ROCCIA, BOU: ROCCIA, EVE: [],
};
const FACOLTATIVI = ["EVE"];   // TIPOLOGIE_CAMPI_FACOLTATIVI
const CONDIZIONE = {
  A: "A - Poco impegnativo (3 - 5 h; fino 800 m di salita)", B: "B - Abbastanza impegnativo (4 - 7 h; ca. 800 - 1300 m di salita)",
  C: "C - Impegnativo (6 - 10 h; 1300 - 1600 m di salita)", D: "D - Molto impegnativo (più di 10 h; più di 1600 m di salita)",
};
const FUSO = "Europe/Zurich";
// ---- fine della copia ----

const CAMPI = ["titolo", "capogita", "co_capogita", "data_inizio", "data_fine", "data_alternativa", "gruppi", "tipologia", "difficolta", "condizione",
  "guida", "numero_partecipanti", "descrizione", "alloggio", "ritrovo"];   // FIELDS in db.py
const ETICHETTE = {
  titolo: "Titolo gita", capogita: "Capogita", co_capogita: "Co-capogita", data_inizio: "Data inizio", data_fine: "Data fine",
  data_alternativa: "Data alternativa", gruppi: "Gruppo", tipologia: "Tipologia", difficolta: "Difficoltà", condizione: "Esigenze di condizione fisica",
  guida: "Guida", numero_partecipanti: "Numero partecipanti (capigita esclusi)", descrizione: "Descrizione itinerario e materiale",
  alloggio: "Alloggio, capanna e costi", ritrovo: "Orario e luogo di ritrovo",
};
const MAX = { titolo: 300, capogita: 100, co_capogita: 100, guida: 100, numero_partecipanti: 4, descrizione: 4000, alloggio: 2000, ritrovo: 300 };

export const accese = (imp) => !!imp.proposte_gite && imp.proposte_gite.valore === "1";
const autore = (io) => `area:${io.id}`;
const gestisce = (io) => haRuolo(io, "programma");

// ora locale come la scrive cas-calendario: AAAA-MM-GGTHH:MM
const adessoLocale = () => new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
  .format(new Date()).replace(" ", "T");
// timestamp UTC di creata_il e modificata_il: AAAA-MM-GG HH:MM:SS
const utc = () => new Date().toISOString().slice(0, 19).replace("T", " ");

async function impostazioni(env) {
  const righe = await neon(env, "SELECT chiave, valore FROM impostazioni");
  const d = Object.fromEntries(righe.map((r) => [r.chiave, r.valore]));
  const chiusura = d.chiusura || "";
  return { anno: Number(d.anno) || new Date().getFullYear(), chiusura, aperto: !chiusura || adessoLocale() < chiusura };
}

const leggiGita = (r) => r && { ...r, id: Number(r.id), gruppi: JSON.parse(r.gruppi || "[]") };
const gita = async (env, id) => leggiGita((await neon(env, "SELECT * FROM gite WHERE id = ?", [id]))[0]);
const puoModificare = (io, g, s) => gestisce(io) || s.aperto && g.autore === autore(io);

// ------------------------------------------------------------------ pagine

export async function proposte(c) {
  const { url, request, imp } = c, via = url.pathname, post = request.method === "POST";
  if (!accese(imp) && !gestisce(c.io)) throw new Errore("Pagina non trovata.", 404);
  if (via === "/proposte" && !post) return paginaProgramma(c);
  if (via === "/proposte/nuova") return post ? salva(c) : paginaModulo(c, {});
  const m = via.match(/^\/proposte\/(\d{1,9})(\/modifica|\/elimina)?$/);
  if (!m) throw new Errore("Pagina non trovata.", 404);
  const id = Number(m[1]);
  if (!m[2] && !post) return paginaGita(c, id);
  if (m[2] === "/modifica") return post ? salva(c, id) : paginaModulo(c, {}, id);
  if (m[2] === "/elimina" && post) return elimina(c, id);
  throw new Errore("Pagina non trovata.", 404);
}

async function paginaProgramma(c) {
  const { env, io } = c, s = await impostazioni(env);
  const righe = (await neon(env, "SELECT id, titolo, capogita, co_capogita, data_inizio, data_fine, tipologia, autore FROM gite ORDER BY data_inizio, id"))
    .map((r) => ({ ...r, id: Number(r.id) }));
  const mie = righe.filter((r) => r.autore === autore(io));
  // per lo script del calendario: la fine è esclusiva, come in /api/gite di cas-calendario
  const dati = { anno: s.anno, colori: Object.fromEntries(Object.entries(TIPOLOGIE).map(([k, [, colore]]) => [k, colore])),
    nomi: Object.fromEntries(Object.entries(TIPOLOGIE).map(([k, [nome]]) => [k, nome])),
    gite: righe.map((r) => ({ id: r.id, nome: r.titolo, capogita: r.capogita, co: r.co_capogita, dal: r.data_inizio, fine: dopo(r.data_fine), tipo: r.tipologia, url: `/proposte/${r.id}` })) };
  const delAnno = righe.filter((r) => r.data_inizio.startsWith(String(s.anno)));
  return pagina(c, `Programma gite ${s.anno}`, html`
    <h1>Programma gite ${s.anno}</h1>
    <p class="lead">Le gite proposte per il programma ${s.anno}: vedi dove sono già previsti corsi e altre gite, poi proponi le tue.</p>
    ${s.aperto ? "" : html`<p class="muted">L’inserimento delle proposte è chiuso${gestisce(io) ? ": tu puoi ancora inserire e correggere" : ""}.</p>`}
    ${s.aperto || gestisce(io) ? html`<p><a class="bottone" href="/proposte/nuova">Proponi una gita</a>${gestisce(io) ? html` <a href="/gestione/programma">Gestisci il programma</a>` : ""}</p>` : ""}
    <section><h2>Le mie proposte</h2>
      ${mie.length ? html`<ul class="elenco">${mie.map((r) => html`<li><span class="lungo"><a href="/proposte/${r.id}"><strong>${r.titolo}</strong></a><br>
        <span class="muted">${periodo(r)} · ${TIPOLOGIE[r.tipologia]?.[0] || r.tipologia}</span></span>${s.aperto || gestisce(io) ? html` <a href="/proposte/${r.id}/modifica">Modifica</a>` : ""}</li>`)}</ul>`
        : html`<p class="muted">Non hai ancora proposto gite da qui.</p>`}
    </section>
    <section class="piena programma"><h2 id="titolo-calendario">Calendario ${s.anno}</h2>
      <div class="pg-legenda">${Object.entries(TIPOLOGIE).map(([k, [nome, colore]]) => html`<span><i style="background:${colore}"></i>${k} · ${nome}</span>`)}</div>
      <div id="calendario">
        ${delAnno.length ? html`<ul class="elenco">${delAnno.map((r) => html`<li><span class="lungo"><a href="/proposte/${r.id}"><strong>${r.titolo}</strong></a><br><span class="muted">${periodo(r)} · ${r.tipologia} · ${capi(r)}</span></span></li>`)}</ul>`
          : html`<p class="muted">Ancora nessuna gita per il ${s.anno}.</p>`}
      </div>
    </section>
    <script type="application/json" id="dati-calendario">${crudo(JSON.stringify(dati).replace(/</g, "\\u003c"))}</script>`, 200, { script: SCRIPT, stile: STILE });
}

const dopo = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const periodo = (r) => r.data_fine && r.data_fine !== r.data_inizio ? `${dataCh(r.data_inizio)} – ${dataCh(r.data_fine)}` : dataCh(r.data_inizio);
const capi = (r) => r.capogita + (r.co_capogita ? ` + ${r.co_capogita}` : "");

async function paginaGita(c, id) {
  const { env, io } = c, [g, s] = await Promise.all([gita(env, id), impostazioni(env)]);
  if (!g) throw new Errore("Gita non trovata.", 404);
  const valore = (k) => k === "gruppi" ? g.gruppi.join(", ") : k === "tipologia" ? `${g.tipologia} (${TIPOLOGIE[g.tipologia]?.[0] || "?"})`
    : k === "condizione" && g.condizione ? CONDIZIONE[g.condizione] || g.condizione : k.startsWith("data_") && g[k] ? dataCh(g[k]) : g[k] || "—";
  return pagina(c, g.titolo, html`
    <h1>${g.titolo}</h1>
    <table><tbody>${CAMPI.filter((k) => k !== "titolo").map((k) => html`<tr><th scope="row">${ETICHETTE[k]}</th><td class="testo">${valore(k)}</td></tr>`)}
      ${gestisce(io) ? html`<tr><th scope="row">Inserita da</th><td>${await chiHaInserito(env, g)}, ${quando(g.creata_il)}${g.modificata_il ? html`; modificata ${quando(g.modificata_il)}` : ""}</td></tr>` : ""}</tbody></table>
    <p><a href="/proposte">Torna al programma</a>${puoModificare(io, g, s) ? html` · <a href="/proposte/${g.id}/modifica">Modifica</a>` : ""}</p>
    ${puoModificare(io, g, s) ? html`
    <details class="elimina"><summary>Elimina la gita…</summary>
      <form method="post" action="/proposte/${g.id}/elimina"><p>Eliminare «${g.titolo}» dal programma? Non si può annullare.</p><button>Sì, elimina</button></form>
    </details>` : ""}`);
}

// per chi gestisce: le gite dell'area portano il numero della persona; le altre vengono da cas-calendario o dall'import Excel
async function chiHaInserito(env, g) {
  const m = /^area:(\d+)$/.exec(g.autore || "");
  if (!m) return g.autore ? "cas-calendario" : "import da Excel";
  const p = await env.DB.prepare("SELECT nome FROM monitori WHERE id = ?").bind(Number(m[1])).first();
  return p ? p.nome : "una persona non più nell’area";
}
// i timestamp UTC «AAAA-MM-GG HH:MM:SS» in ora svizzera
const locale = (t) => { const [d, h] = t.split(" "); const x = new Date(`${d}T${h}Z`);
  return Object.fromEntries(new Intl.DateTimeFormat("de-CH", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(x).map((p) => [p.type, p.value])); };
const quando = (t) => { const p = locale(t); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; };

async function nomiCapigita(env) {
  const [elenco, usati, monitori] = await Promise.all([
    neon(env, "SELECT nome FROM capigita"), neon(env, "SELECT capogita, co_capogita FROM gite"),
    env.DB.prepare("SELECT nome FROM monitori WHERE attivo = 1").all()]);
  const nomi = new Set([...elenco.map((r) => r.nome), ...usati.flatMap((r) => [r.capogita, r.co_capogita]), ...monitori.results.map((r) => r.nome)]);
  return [...nomi].filter((n) => n && !/[\d,@]/.test(n)).sort((a, b) => a.localeCompare(b, "it"));
}

async function paginaModulo(c, d, id = null, errore = "") {
  const { env, io } = c, s = await impostazioni(env);
  let g = null;
  if (id) {
    g = await gita(env, id);
    if (!g) throw new Errore("Gita non trovata.", 404);
    if (!puoModificare(io, g, s)) throw new Errore("Questa gita non la puoi modificare: l’ha inserita un’altra persona o l’inserimento è chiuso.", 403);
    if (!errore) d = g;
  } else if (!s.aperto && !gestisce(io)) throw new Errore("L’inserimento delle gite è chiuso.", 409);
  const v = (k) => d[k] ?? (k === "capogita" && !id ? io.nome : "");
  const gruppi = d.gruppi || [];
  const obbl = (k) => html`<span data-obbligo="${k}"> *</span>`;
  return pagina(c, id ? "Modifica la gita" : "Proponi una gita", html`
    <h1>${id ? "Modifica la gita" : "Proponi una gita"}</h1>
    <p class="muted">I campi con * sono obbligatori.${gestisce(io) ? "" : " Finché l’inserimento è aperto puoi correggere o eliminare la gita da «Le mie proposte»."}</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="${id ? `/proposte/${id}/modifica` : "/proposte/nuova"}" id="proposta">
      <label>Titolo gita * <textarea name="titolo" rows="2" required maxlength="${MAX.titolo}">${v("titolo")}</textarea></label>
      <div class="coppia">
        <label>Capogita * <input name="capogita" required maxlength="100" list="capigita" autocomplete="off" value="${v("capogita")}"></label>
        <label>Co-capogita <input name="co_capogita" maxlength="100" list="capigita" autocomplete="off" value="${v("co_capogita")}"></label>
      </div>
      <datalist id="capigita">${(await nomiCapigita(env)).map((n) => html`<option value="${n}"></option>`)}</datalist>
      <div class="coppia">
        <label>Data inizio * <input type="date" name="data_inizio" required value="${v("data_inizio")}"></label>
        <label>Data fine * <input type="date" name="data_fine" required value="${v("data_fine")}"></label>
      </div>
      <label>Data alternativa * <input type="date" name="data_alternativa" required value="${v("data_alternativa")}"></label>
      <fieldset class="scegli"><legend>Gruppo *</legend>${GRUPPI.map((x) => html`
        <label class="spunta"><input type="checkbox" name="gruppi" value="${x}"${gruppi.includes(x) ? crudo(" checked") : ""}> <span>${x}</span></label>`)}</fieldset>
      <label>Tipologia * <select name="tipologia" required><option value="">Scegli…</option>${Object.entries(TIPOLOGIE).map(([k, [nome]]) => html`
        <option value="${k}"${v("tipologia") === k ? crudo(" selected") : ""}>${k} (${nome})</option>`)}</select></label>
      <label>Difficoltà${obbl("difficolta")} <select name="difficolta" data-scale="${JSON.stringify(DIFFICOLTA)}" data-valore="${v("difficolta")}"><option value="">Scegli…</option>${
        Object.entries(DIFFICOLTA).filter(([, a]) => a.length).map(([k, a]) => html`<optgroup label="${k}">${a.map((x) => html`<option value="${x}"${v("difficolta") === x ? crudo(" selected") : ""}>${x}</option>`)}</optgroup>`)}</select></label>
      <label>Condizione fisica${obbl("condizione")} <select name="condizione"><option value="">Non specificata</option>${Object.entries(CONDIZIONE).map(([k, t]) => html`
        <option value="${k}"${v("condizione") === k ? crudo(" selected") : ""}>${t}</option>`)}</select></label>
      <div class="coppia">
        <label>Guida <input name="guida" maxlength="100" value="${v("guida")}"></label>
        <label>Numero partecipanti${obbl("numero_partecipanti")} <input type="number" name="numero_partecipanti" min="1" step="1" inputmode="numeric" value="${v("numero_partecipanti")}"></label>
      </div>
      <label>Descrizione itinerario e materiale${obbl("descrizione")} <textarea name="descrizione" rows="5" maxlength="${MAX.descrizione}">${v("descrizione")}</textarea></label>
      <label>Alloggio, capanna e costi <textarea name="alloggio" rows="3" maxlength="${MAX.alloggio}">${v("alloggio")}</textarea></label>
      <label>Orario e luogo di ritrovo <input name="ritrovo" maxlength="${MAX.ritrovo}" value="${v("ritrovo")}"></label>
      <p class="muted">Difficoltà, condizione fisica, partecipanti e descrizione sono obbligatori tranne che per gli eventi.</p>
      <button class="primario">${id ? "Salva le modifiche" : "Inserisci la gita"}</button> <a href="/proposte">Annulla</a>
    </form>`, errore ? 400 : 200, { script: SCRIPT });
}

// le stesse regole di incoming() in cas-calendario
function leggi(f) {
  const d = Object.fromEntries(CAMPI.filter((k) => k !== "gruppi").map((k) => [k, testo(f.get(k), MAX[k] || 20, ["descrizione", "alloggio", "titolo"].includes(k))]));
  d.gruppi = [...new Set(f.getAll("gruppi"))];
  for (const k of ["titolo", "capogita", "data_inizio", "data_fine", "data_alternativa"]) if (!d[k]) return { d, errore: `Compila il campo: ${ETICHETTE[k]}.` };
  if (!d.gruppi.length || d.gruppi.some((x) => !GRUPPI.includes(x))) return { d, errore: "Seleziona almeno un gruppo valido." };
  if (!Object.hasOwn(TIPOLOGIE, d.tipologia)) return { d, errore: "Seleziona una tipologia valida." };
  const obbligo = !FACOLTATIVI.includes(d.tipologia), ammesse = DIFFICOLTA[d.tipologia] || [];
  if (d.difficolta && !ammesse.includes(d.difficolta)) return { d, errore: "Difficoltà non valida per questa tipologia." };
  if (obbligo && ammesse.length && !d.difficolta) return { d, errore: `Compila il campo: ${ETICHETTE.difficolta}.` };
  if (d.condizione && !Object.hasOwn(CONDIZIONE, d.condizione)) return { d, errore: "Condizione non valida." };
  if (obbligo) for (const k of ["condizione", "numero_partecipanti", "descrizione"]) if (!d[k]) return { d, errore: `Compila il campo: ${ETICHETTE[k]}.` };
  if (d.numero_partecipanti && !/^[1-9]\d*$/.test(d.numero_partecipanti)) return { d, errore: "Il numero di partecipanti deve essere un numero intero maggiore di zero." };
  if (![d.data_inizio, d.data_fine, d.data_alternativa].every(dataValida)) return { d, errore: "Inserisci date valide." };
  if (d.data_fine < d.data_inizio) return { d, errore: "Data fine non valida." };
  return { d, errore: "" };
}

async function salva(c, id = null) {
  const { env, io } = c, { d, errore } = leggi(await modulo(c));
  if (errore) return paginaModulo(c, d, id, errore);
  const s = await impostazioni(env), valori = CAMPI.map((k) => k === "gruppi" ? JSON.stringify(d.gruppi) : d[k]);
  if (id) {
    const g = await gita(env, id);
    if (!g || !puoModificare(io, g, s)) throw new Errore("Questa gita non la puoi modificare: l’ha inserita un’altra persona o l’inserimento è chiuso.", 403);
    // chi gestisce corregge anche le gite degli altri: l'autore resta quello di prima
    await neon(env, `UPDATE gite SET ${CAMPI.map((k) => `${k} = ?`).join(", ")}, modificata_il = ? WHERE id = ?${gestisce(io) ? "" : " AND autore = ?"}`,
      [...valori, utc(), id, ...(gestisce(io) ? [] : [autore(io)])]);
    return vai(`/proposte/${id}?ok=proposta_salvata`);
  }
  if (!s.aperto && !gestisce(io)) throw new Errore("L’inserimento delle gite è chiuso.", 409);
  const [r] = await neon(env, `INSERT INTO gite (${[...CAMPI, "autore", "creata_il"].join(", ")}) VALUES (${[...CAMPI, "", ""].map(() => "?").join(", ")}) RETURNING id`,
    [...valori, autore(io), utc()]);
  return vai(`/proposte/${r.id}?ok=proposta_inviata`);
}

async function elimina(c, id) {
  const { env, io } = c, [g, s] = await Promise.all([gita(env, id), impostazioni(env)]);
  if (!g || !puoModificare(io, g, s)) throw new Errore("Questa gita non la puoi eliminare.", 403);
  await neon(env, `DELETE FROM gite WHERE id = ?${gestisce(io) ? "" : " AND autore = ?"}`, [id, ...(gestisce(io) ? [] : [autore(io)])]);
  return vai("/proposte?ok=proposta_eliminata");
}

// ------------------------------------------------------------------ gestione (ruolo «programma»)

export async function gestioneProgramma(c) {
  const { env, url, request } = c;
  if (url.pathname === "/gestione/programma/export.xlsx" && request.method === "GET") return esporta(env);
  if (url.pathname !== "/gestione/programma") throw new Errore("Pagina non trovata.", 404);
  if (request.method === "POST") return salvaProgramma(c);
  return paginaGestione(c);
}

async function paginaGestione(c, errore = "", d = null) {
  const { env, imp } = c, s = await impostazioni(env);
  const [{ n }] = await neon(env, "SELECT COUNT(*) AS n FROM gite WHERE data_inizio LIKE ?", [`${s.anno}-%`]);
  const v = d || { anno: s.anno, chiusura: s.chiusura, accese: accese(imp) };
  const proiezione = env.CALENDARIO_URL ? new URL("proiezione", env.CALENDARIO_URL).href : "";
  return pagina(c, "Programma gite", html`
    <h1>Programma gite</h1>
    <p class="lead">Le proposte dei capigita per il prossimo programma: si inseriscono, si correggono e si esportano qui.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <section><h2>Proposte</h2>
      <form method="post" action="/gestione/programma">
        <label class="spunta"><input type="checkbox" name="accese" value="1"${v.accese ? crudo(" checked") : ""}> <span>Proposte aperte ai capigita<small>Accesa, i capigita vedono «Proposte programma» nel menu: il calendario e il modulo per proporre le loro gite. Spenta, la voce sparisce; tu la vedi sempre.</small></span></label>
        ${ultima(imp.proposte_gite)}
        <div class="coppia">
          <label>Anno del programma <input type="number" name="anno" min="2000" max="2100" required value="${v.anno}"></label>
          <label>Chiusura dell’inserimento <input type="datetime-local" name="chiusura" value="${v.chiusura}"></label>
        </div>
        <p class="nota">Dopo la chiusura i capigita vedono ancora il calendario ma non possono più proporre né correggere le loro gite; tu sì. Vuota: sempre aperto.</p>
        <p><button class="primario">Salva</button></p>
      </form>
    </section>
    <section><h2>Programma ${s.anno}</h2>
      <p>${n === "1" || n === 1 ? "1 gita proposta" : `${n} gite proposte`} per il ${s.anno}. ${s.aperto ? (s.chiusura ? `Inserimento aperto fino al ${dataCh(s.chiusura.slice(0, 10))} alle ${s.chiusura.slice(11)}.` : "Inserimento aperto.") : "Inserimento chiuso."}</p>
      <ul class="elenco">
        <li><a href="/proposte">Calendario e gite</a> <span class="muted">Apri una gita per correggerla o eliminarla.</span></li>
        <li><a href="/gestione/programma/export.xlsx">Esporta in Excel</a> <span class="muted">Tutte le gite, con le colonne che legge l’import di cas-calendario.</span></li>
        ${proiezione ? html`<li><a href="${proiezione}" target="_blank" rel="noopener">Proiezione a schermo intero</a> <span class="muted">Per la serata capigita: si apre cas-calendario, entra con la password dell’admin.</span></li>` : ""}
      </ul>
    </section>`, errore ? 400 : 200);
}

async function salvaProgramma(c) {
  const { env, imp } = c, f = await modulo(c);
  const d = { anno: testo(f.get("anno"), 4), chiusura: testo(f.get("chiusura"), 16), accese: f.get("accese") === "1" };
  if (!/^\d{4}$/.test(d.anno) || +d.anno < 2000 || +d.anno > 2100) return paginaGestione(c, "Scrivi un anno valido.", d);
  if (d.chiusura && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.chiusura) && dataValida(d.chiusura.slice(0, 10)))) return paginaGestione(c, "Controlla la data di chiusura.", d);
  await neon(env, "INSERT INTO impostazioni (chiave, valore) VALUES (?, ?), (?, ?) ON CONFLICT (chiave) DO UPDATE SET valore = excluded.valore",
    ["anno", d.anno, "chiusura", d.chiusura]);
  if (d.accese !== accese(imp)) await salvaImpostazione(c, "proposte_gite", d.accese ? "1" : "0");
  return vai("/gestione/programma?ok=programma");
}

// come esporta_excel.py di cas-calendario: stesse intestazioni, così il file si può reimportare
const COLONNE = [["Attività", "titolo", 45], ["Gruppo", "gruppi", 20], ["Data di inizio", "data_inizio", 13], ["Data finale", "data_fine", 13],
  ["Data di riserva", "data_alternativa", 13], ["Tipo di gita", "tipologia", 10], ["Tipologia", "tipologia_nome", 16], ["Esigenze tecniche", "difficolta", 10],
  ["Esigenze cond. fisica", "condizione", 10], ["Capogita", "capogita", 25], ["Capogita 2", "co_capogita", 25], ["Guida alpina", "guida", 20],
  ["No. Max.", "numero_partecipanti", 10], ["Descrizione percorso", "descrizione", 60], ["Alloggio / Ristorazione", "alloggio", 35], ["Ritrovo", "ritrovo", 35],
  ["Inserita il", "creata_il", 17], ["Modificata il", "modificata_il", 17]];
const A_CAPO = ["descrizione", "alloggio", "ritrovo"];

function cellaExcel(r, k) {
  if (k === "gruppi") return JSON.parse(r.gruppi || "[]").join("|");
  if (k === "tipologia_nome") return TIPOLOGIE[r.tipologia]?.[0] || "";
  if (k.startsWith("data_")) return dataValida(r[k] || "") ? { data: r[k] } : null;
  if (k === "creata_il" || k === "modificata_il") {
    if (!r[k]) return null;
    const p = locale(r[k]);
    return { ora: [+p.year, +p.month, +p.day, +p.hour, +p.minute] };
  }
  if (k === "numero_partecipanti" && /^\d+$/.test(r[k] || "")) return Number(r[k]);
  return r[k] || null;
}

async function esporta(env) {
  const [righe, s] = await Promise.all([neon(env, "SELECT * FROM gite ORDER BY data_inizio, id"), impostazioni(env)]);
  const file = xlsx("Lista gite", COLONNE.map(([titolo, k, larghezza]) => ({ titolo, larghezza, a_capo: A_CAPO.includes(k) })),
    righe.map((r) => COLONNE.map(([, k]) => cellaExcel(r, k))));
  const nome = `gite_${s.anno}_${adessoLocale().replace(/-/g, "").replace("T", "-").replace(":", "")}.xlsx`;
  return new Response(file, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nome}"`,
  } });
}

// calendario: come calendario.css di cas-calendario, con i colori dell'area
const STILE = `
.pg-legenda{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.pg-legenda span{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid var(--line);font-size:12px}
.pg-legenda i{width:10px;height:10px;display:inline-block}
.pg-anno{display:grid;gap:28px}
.pg-mese{min-width:0}
.pg-mese h3{margin:0 0 10px;font-size:22px}
.pg-sett-nomi,.pg-giorni,.pg-barre{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
.pg-sett-nomi span{padding:6px 8px;font-size:13px;font-weight:650;color:var(--muted);background:var(--surface)}
.pg-giorni span{min-height:30px;padding:5px 8px;font-size:14px;font-weight:650;line-height:1.3;border-top:1px solid var(--line);border-left:1px solid var(--line)}
.pg-giorni span:last-child{border-right:1px solid var(--line)}
.pg-giorni span.pg-fuori{color:transparent}
.pg-barre{grid-auto-rows:auto;padding:3px 0 6px;border-left:1px solid var(--line);border-right:1px solid var(--line)}
.pg-mese>:last-child{border-bottom:1px solid var(--line)}
.pg-barra{display:flex;flex-direction:column;justify-content:center;min-width:0;margin:2px 3px;padding:5px 9px;color:#fff;text-decoration:none;font-size:13px;font-weight:650;line-height:1.3;overflow:hidden}
.pg-barra:hover{filter:brightness(.88);color:#fff}
.pg-barra span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pg-barra span+span{font-weight:450;opacity:.92}
.pg-elenco{display:grid;gap:24px}
.pg-mese-elenco h3{margin:0 0 8px;font-size:20px}
.pg-mese-elenco ul{margin:0;padding:0;list-style:none;border-top:1px solid var(--line)}
.pg-mese-elenco li{border-bottom:1px solid var(--line)}
.pg-mese-elenco a{display:grid;gap:2px;padding:10px 0 10px 14px;border-left:5px solid var(--pg-colore);text-decoration:none;color:var(--ink)}
.pg-mese-elenco a:hover{background:var(--surface)}
.pg-mese-elenco strong{font-weight:650;overflow-wrap:anywhere}
.pg-quando{font-size:14px;font-weight:550}
.pg-chi{font-size:14px;color:var(--muted);overflow-wrap:anywhere}
@media (max-width:720px){.pg-legenda{display:none}}
`;
