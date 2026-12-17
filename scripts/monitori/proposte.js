// Area riservata: proposte di gite e calendario del prossimo programma. I dati stanno nel database di cas-calendario
// (github.com/fole89/cas-calendario, su Render con Postgres su Neon), letto e scritto da qui con neon.js: le gite inserite qui
// compaiono subito anche là, in proiezione alla serata capigita e nell'export Excel. Anno e chiusura dell'inserimento si
// impostano in cas-calendario (Impostazioni dell'admin); qui si leggono.
// Si accende con la spunta «proposte_gite» in Impostazioni: spenta, voce del menu e pagine spariscono.
// Le gite inserite qui hanno autore «area:<numero della persona>»: le corregge o elimina solo chi le ha inserite, finché
// l'inserimento è aperto (come in cas-calendario, dove l'autore è il codice del browser).

import { Errore, html, crudo, pagina, modulo, vai, testo, dataCh, dataValida } from "./comune.js";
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
const chiusuraTesto = (s) => `${dataCh(s.chiusura.slice(0, 10))} alle ${s.chiusura.slice(11, 16)}`;

const leggiGita = (r) => r && { ...r, id: Number(r.id), gruppi: JSON.parse(r.gruppi || "[]") };
const gita = async (env, id) => leggiGita((await neon(env, "SELECT * FROM gite WHERE id = ?", [id]))[0]);
const puoModificare = (io, g, s) => s.aperto && g.autore === autore(io);

// ------------------------------------------------------------------ pagine

export async function proposte(c) {
  const { url, request, imp } = c, via = url.pathname, post = request.method === "POST";
  if (!accese(imp)) throw new Errore("Pagina non trovata.", 404);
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
    <p class="data">${s.aperto ? (s.chiusura ? `Inserimento aperto fino al ${chiusuraTesto(s)}.` : "Inserimento aperto.") : `Inserimento chiuso${s.chiusura ? ` dal ${chiusuraTesto(s)}` : ""}.`}
      ${delAnno.length === 1 ? "1 gita" : `${delAnno.length} gite`} nel calendario.</p>
    ${s.aperto ? html`<p><a class="bottone" href="/proposte/nuova">Proponi una gita</a></p>` : ""}
    <section><h2>Le mie proposte</h2>
      ${mie.length ? html`<ul class="elenco">${mie.map((r) => html`<li><span class="lungo"><a href="/proposte/${r.id}"><strong>${r.titolo}</strong></a><br>
        <span class="muted">${periodo(r)} · ${TIPOLOGIE[r.tipologia]?.[0] || r.tipologia}</span></span>${s.aperto ? html` <a href="/proposte/${r.id}/modifica">Modifica</a>` : ""}</li>`)}</ul>`
        : html`<p class="muted">Non hai ancora proposto gite da qui.</p>`}
    </section>
    <section class="piena programma"><h2 id="titolo-calendario">Calendario ${s.anno}</h2>
      <div class="legenda">${Object.entries(TIPOLOGIE).map(([k, [nome, colore]]) => html`<span><i style="background:${colore}"></i>${k} · ${nome}</span>`)}</div>
      <p><button type="button" id="indietro" hidden>Anno intero</button></p>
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
    <table><tbody>${CAMPI.filter((k) => k !== "titolo").map((k) => html`<tr><th scope="row">${ETICHETTE[k]}</th><td class="testo">${valore(k)}</td></tr>`)}</tbody></table>
    <p><a href="/proposte">Torna al programma</a>${puoModificare(io, g, s) ? html` · <a href="/proposte/${g.id}/modifica">Modifica</a>` : ""}</p>
    ${puoModificare(io, g, s) ? html`
    <details class="elimina"><summary>Elimina la gita…</summary>
      <form method="post" action="/proposte/${g.id}/elimina"><p>Eliminare «${g.titolo}» dal programma? Non si può annullare.</p><button>Sì, elimina</button></form>
    </details>` : ""}`);
}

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
  } else if (!s.aperto) throw new Errore("L’inserimento delle gite è chiuso.", 409);
  const v = (k) => d[k] ?? (k === "capogita" && !id ? io.nome : "");
  const gruppi = d.gruppi || [];
  const obbl = (k) => html`<span data-obbligo="${k}"> *</span>`;
  return pagina(c, id ? "Modifica la gita" : "Proponi una gita", html`
    <h1>${id ? "Modifica la gita" : "Proponi una gita"}</h1>
    <p class="muted">I campi con * sono obbligatori. Finché l’inserimento è aperto puoi correggere o eliminare la gita da «Le mie proposte».</p>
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
    await neon(env, `UPDATE gite SET ${CAMPI.map((k) => `${k} = ?`).join(", ")}, modificata_il = ? WHERE id = ? AND autore = ?`, [...valori, utc(), id, autore(io)]);
    return vai(`/proposte/${id}?ok=proposta_salvata`);
  }
  if (!s.aperto) throw new Errore("L’inserimento delle gite è chiuso.", 409);
  const [r] = await neon(env, `INSERT INTO gite (${[...CAMPI, "autore", "creata_il"].join(", ")}) VALUES (${[...CAMPI, "", ""].map(() => "?").join(", ")}) RETURNING id`,
    [...valori, autore(io), utc()]);
  return vai(`/proposte/${r.id}?ok=proposta_inviata`);
}

async function elimina(c, id) {
  const { env, io } = c, [g, s] = await Promise.all([gita(env, id), impostazioni(env)]);
  if (!g || !puoModificare(io, g, s)) throw new Errore("Questa gita non la puoi eliminare.", 403);
  await neon(env, "DELETE FROM gite WHERE id = ? AND autore = ?", [id, autore(io)]);
  return vai("/proposte?ok=proposta_eliminata");
}

// calendario: come calendario.css di cas-calendario, con i colori dell'area
const STILE = `
.legenda{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.legenda span{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid var(--line);font-size:12px}
.legenda i{width:10px;height:10px;display:inline-block}
.anno{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;align-items:start}
@media (max-width:900px){.anno{grid-template-columns:1fr}}
.mese{border:1px solid var(--line);padding:12px;min-width:0}
.mese h3{margin:0 0 8px;font-size:18px}
.mese h3 button{padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:650;cursor:pointer}
.sett-nomi,.giorni,.barre{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
.sett-nomi span{text-align:center;font-size:11px;font-weight:650;color:var(--muted);padding-bottom:4px}
.giorni span{height:22px;padding:3px 5px;font-size:12px;font-weight:650;line-height:1.3;background:var(--surface);border:1px solid var(--bg)}
.giorni span.fuori{background:none;color:transparent}
.barre{grid-auto-rows:auto;padding:2px 0 4px;margin-bottom:2px;border-bottom:1px solid var(--line)}
.barra{display:flex;flex-direction:column;justify-content:center;min-width:0;margin:1px;padding:3px 6px;color:#fff;text-decoration:none;font-size:12px;font-weight:650;line-height:1.25;overflow:hidden}
.barra:hover{filter:brightness(.88);color:#fff}
.barra span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.barra span+span{font-weight:450;opacity:.92}
.mese--grande .giorni span{height:auto;min-height:32px;font-size:14px}
.mese--grande .barra{font-size:13px;padding:5px 9px;margin:2px}
`;
