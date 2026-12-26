// Area riservata: proposte di gite e calendario del prossimo programma. Si propone, si corregge, si esporta e si proietta solo qui;
// le gite stanno nella tabella «proposte» di D1 (fino a dicembre 2026 nel Postgres di cas-calendario, l'app su Render ora chiusa).
// Chi ha il ruolo «programma» (Gestione › Programma gite, /gestione/programma): accende le proposte (spunta «proposte_gite»: spenta,
// i capigita non vedono voce e pagine), imposta anno e chiusura dell'inserimento (programma_anno, programma_chiusura), corregge o
// elimina tutte le gite anche a inserimento chiuso, esporta l'Excel e apre la proiezione a schermo intero per la serata capigita
// (/gestione/programma/proiezione, proiezione-browser.js).
// Le gite inserite qui hanno autore «area:<numero della persona>»: gli altri le correggono o eliminano solo se le hanno inserite loro,
// finché l'inserimento è aperto.

import { chiave } from "./programma.js";
import { sezioneGestione, decidiAnnullamento } from "./annullamenti.js";
import { Errore, html, crudo, pagina, modulo, vai, testo, dataCh, dataValida, haRuolo, casuale, politica } from "./comune.js";
import { salva as salvaImpostazione, ultima } from "./impostazioni.js";
import { xlsx } from "./xlsx.js";
import { SCRIPT } from "./proposte-browser.js";
import { PROIEZIONE } from "./proiezione-browser.js";

// ---- liste del programma (erano in config.py di cas-calendario) ----
const GRUPPI = ["Attivi", "Giovani", "Senior", "Capigita", "Soccorso", "Tutti"];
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
const SENZA_RISERVA = ["COR", "EVE"];   // niente data alternativa
const USCITE = 8;   // le uscite che si possono inserire insieme per un corso, oltre alla giornata di prova
// titoli ben fatti dei programmi passati, mostrati sotto il titolo secondo la tipologia
const ESEMPI = {
  ALP: ["Galenstock 3586 m (traversata S-N) - UR", "Piz Balzet 2868 m - GR"], ARR: ["Vie lunghe al Grimsel - BE", "Multitiro a Cavergno - Valle Maggia"],
  SA: ["Pazolastock 2740 m - UR", "Monte Ponteranica 2378 m (Val Gerola) - Italia"], RA: ["Gridone 2186 m - Locarnese", "Da Splügen a Sufers 1650 m - GR"],
  ESC: ["Piz Giübin 2776 m - Val Leventina", "Cimadera - Capanna Pairolo 1349 m - Luganese"], COR: ["Corso base di alpinismo", "Corso di sci alpinismo"],
  CASC: ["Cascate di ghiaccio (Val d’Avers) - GR", "Cascate serali a San Bernardino - GR"], EVE: ["Assemblea CAS Ticino - Lugano", "Castagnata - Luganese"],
  FER: ["Ferrata del San Salvatore 913 m - Lugano", "Ferrata di Leukerbad - VS"], BOU: ["Boulder al Gottardo - Valle Leventina", "Boulder ad Avegno - Locarnese"],
  MTB: ["MTB all’alpe Brusino 674 m - Mendrisiotto", "Piana del Laveggio in MTB - Mendrisio"],
};
const CONDIZIONE = {
  A: "A - Poco impegnativo (3 - 5 h; fino 800 m di salita)", B: "B - Abbastanza impegnativo (4 - 7 h; ca. 800 - 1300 m di salita)",
  C: "C - Impegnativo (6 - 10 h; 1300 - 1600 m di salita)", D: "D - Molto impegnativo (più di 10 h; più di 1600 m di salita)",
};
const FUSO = "Europe/Zurich";
// ---- fine della copia ----

// «Tutti» comprende già gli altri gruppi: da solo
const soloTutti = (gruppi) => gruppi.includes("Tutti") ? ["Tutti"] : gruppi;
const CAMPI = ["titolo", "capogita", "co_capogita", "data_inizio", "data_fine", "data_alternativa", "gruppi", "tipologia", "difficolta", "condizione",
  "guida", "numero_partecipanti", "descrizione", "alloggio", "ritrovo"];   // FIELDS in db.py
const ETICHETTE = {
  titolo: "Titolo gita", capogita: "Capogita", co_capogita: "Co-capogita", data_inizio: "Data inizio", data_fine: "Data fine",
  data_alternativa: "Data alternativa", gruppi: "Gruppo", tipologia: "Tipologia", difficolta: "Difficoltà", condizione: "Esigenze di condizione fisica",
  guida: "Guida", numero_partecipanti: "Numero partecipanti (capigita esclusi)", descrizione: "Descrizione itinerario e materiale",
  alloggio: "Alloggio, capanna e costi", ritrovo: "Orario e luogo di ritrovo",
};
const TITOLO = 50;   // caratteri: Droptour taglia il resto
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
  const { results } = await env.DB.prepare("SELECT nome, valore FROM impostazioni WHERE nome IN ('programma_anno', 'programma_chiusura')").all();
  const d = Object.fromEntries(results.map((r) => [r.nome.slice(10), r.valore]));
  const chiusura = d.chiusura || "";
  return { anno: Number(d.anno) || new Date().getFullYear(), chiusura, aperto: !chiusura || adessoLocale() < chiusura };
}

// per la pagina iniziale: il riquadro in evidenza finché le proposte sono accese e l'inserimento è aperto (worker.js)
export async function richiamoProposte(env, imp) {
  if (!accese(imp)) return "";
  const s = await impostazioni(env);
  if (!s.aperto) return "";
  return html`<section class="piena richiamo"><h2>Programma gite ${s.anno}</h2>
      <p>Le proposte per il programma ${s.anno} sono aperte${s.chiusura ? html` fino al <strong>${dataCh(s.chiusura.slice(0, 10))} alle ${s.chiusura.slice(11)}</strong>` : ""}: guarda il calendario e proponi le tue gite.</p>
      <p><a class="bottone" href="/proposte/nuova">Proponi una gita</a> <a href="/proposte">Vedi il calendario</a></p>
    </section>`;
}

// per «Da fare»: le gite proposte da altri che cercano un co-capogita, finché proposte e inserimento sono aperti
export async function proposteDaFare(env, io) {
  const [{ results }, acceso, s] = await Promise.all([env.DB.prepare(`SELECT titolo, capogita, autore, data_inizio, data_fine FROM proposte WHERE cerca_co = 1
    AND NOT EXISTS (SELECT 1 FROM no_proposte n WHERE n.proposta = proposte.id AND n.persona = ?) ORDER BY data_inizio, id`).bind(io.id).all(),
    env.DB.prepare("SELECT valore FROM impostazioni WHERE nome = 'proposte_gite'").first(), impostazioni(env)]);
  const r = acceso?.valore === "1" && s.aperto ? results.filter((x) => x.data_inizio.startsWith(`${s.anno}-`) && !guida(io, x)) : [];
  return { n: r.length, anno: s.anno, chi: r.length ? `${r[0].capogita} cerca un co-capogita per il programma ${s.anno}: ${r[0].titolo}, ${periodo(r[0])}` : "" };
}

const leggiGita = (r) => r && { ...r, id: Number(r.id), gruppi: JSON.parse(r.gruppi || "[]") };
const gita = async (env, id) => leggiGita(await env.DB.prepare("SELECT * FROM proposte WHERE id = ?").bind(id).first());
const puoModificare = (io, g, s) => gestisce(io) || s.aperto && g.autore === autore(io);

// ------------------------------------------------------------------ pagine

export async function proposte(c) {
  const { url, request, imp } = c, via = url.pathname, post = request.method === "POST";
  if (!accese(imp) && !gestisce(c.io)) throw new Errore("Pagina non trovata.", 404);
  if (via === "/proposte" && !post) return paginaProgramma(c);
  if (via === "/proposte/nuova") return post ? salva(c) : paginaModulo(c, {});
  const m = via.match(/^\/proposte\/(\d{1,9})(\/modifica|\/elimina|\/co)?$/);
  if (!m) throw new Errore("Pagina non trovata.", 404);
  const id = Number(m[1]);
  if (!m[2] && !post) return paginaGita(c, id);
  if (m[2] === "/modifica") return post ? salva(c, id) : paginaModulo(c, {}, id);
  if (m[2] === "/elimina" && post) return elimina(c, id);
  if (m[2] === "/co" && post) return cambiaCo(c, id);
  throw new Errore("Pagina non trovata.", 404);
}

async function paginaProgramma(c) {
  const { env, io } = c, s = await impostazioni(env);
  const righe = (await env.DB.prepare("SELECT id, titolo, capogita, co_capogita, data_inizio, data_fine, tipologia, autore, cerca_co FROM proposte ORDER BY data_inizio, id").all()).results;
  const mie = righe.filter((r) => r.autore === autore(io));
  // per lo script del calendario: la fine è esclusiva
  const dati = { anno: s.anno, colori: Object.fromEntries(Object.entries(TIPOLOGIE).map(([k, [, colore]]) => [k, colore])),
    nomi: Object.fromEntries(Object.entries(TIPOLOGIE).map(([k, [nome]]) => [k, nome])),
    gite: righe.map((r) => ({ id: r.id, nome: r.titolo, capogita: r.capogita, co: co(r), dal: r.data_inizio, fine: dopo(r.data_fine), tipo: r.tipologia, url: `/proposte/${r.id}` })) };
  const delAnno = righe.filter((r) => r.data_inizio.startsWith(String(s.anno))), cercano = delAnno.filter((r) => r.cerca_co === 1 && !guida(io, r));
  const no = await rifiutate(env, io);
  return pagina(c, `Programma gite ${s.anno}`, html`
    <h1>Programma gite ${s.anno}</h1>
    <p class="lead">Le gite proposte per il programma ${s.anno}: vedi dove sono già previsti corsi e altre gite, poi proponi le tue.</p>
    ${s.aperto ? "" : html`<p class="muted">L’inserimento delle proposte è chiuso${gestisce(io) ? ": tu puoi ancora inserire e correggere" : ""}.</p>`}
    ${s.aperto || gestisce(io) ? html`<p><a class="bottone" href="/proposte/nuova">Proponi una gita</a></p>` : ""}
    ${gestisce(io) ? html`<p class="muted">Anno, chiusura, esportazione in Excel e proiezione: <a href="/gestione/programma">Gestione › Programma gite</a>.</p>` : ""}
    ${cercano.length ? html`<section id="cercano"><h2>Cercano un co-capogita</h2>
      <ul class="elenco">${cercano.map((r) => html`<li><span class="lungo"><a href="/proposte/${r.id}"><strong>${r.titolo}</strong></a><br>
        <span class="muted">${periodo(r)} · ${TIPOLOGIE[r.tipologia]?.[0] || r.tipologia} · con ${r.capogita}${no.has(r.id) ? " · hai risposto che non puoi" : ""}</span></span> <a href="/proposte/${r.id}">Guarda</a></li>`)}</ul>
    </section>` : ""}
    <section><h2>Le mie proposte</h2>
      ${mie.length ? html`<ul class="elenco">${mie.map((r) => html`<li><span class="lungo"><a href="/proposte/${r.id}"><strong>${r.titolo}</strong></a><br>
        <span class="muted">${periodo(r)} · ${TIPOLOGIE[r.tipologia]?.[0] || r.tipologia}${co(r) ? ` · ${r.cerca_co === 1 ? co(r) : `con ${co(r)}${r.cerca_co === 2 ? ", che si è offerto da qui" : ""}`}` : ""}</span></span>${s.aperto || gestisce(io) ? html` <a href="/proposte/${r.id}/modifica">Modifica</a>` : ""}</li>`)}</ul>`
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
// il co-capogita, o che lo si cerca: così compare anche nel calendario e nella proiezione
const co = (r) => r.co_capogita || (r.cerca_co === 1 ? "cerca co-capogita" : "");
const capi = (r) => r.capogita + (co(r) ? ` + ${co(r)}` : "");
const guida = (io, r) => r.autore === autore(io) || chiave(r.capogita) === chiave(io.nome);

async function paginaGita(c, id) {
  const { env, io } = c, [g, s] = await Promise.all([gita(env, id), impostazioni(env)]);
  if (!g) throw new Errore("Gita non trovata.", 404);
  const valore = (k) => k === "gruppi" ? g.gruppi.join(", ") : k === "tipologia" ? `${g.tipologia} (${TIPOLOGIE[g.tipologia]?.[0] || "?"})`
    : k === "condizione" && g.condizione ? CONDIZIONE[g.condizione] || g.condizione : k.startsWith("data_") && g[k] ? dataCh(g[k]) : k === "co_capogita" && g.cerca_co === 1 ? "Si cerca" : g[k] || "—";
  return pagina(c, g.titolo, html`
    <h1>${g.titolo}</h1>
    <table><tbody>${CAMPI.filter((k) => k !== "titolo" && (k !== "data_alternativa" || g[k] || !SENZA_RISERVA.includes(g.tipologia))).map((k) => html`<tr><th scope="row">${ETICHETTE[k]}</th><td class="testo">${valore(k)}</td></tr>`)}
      ${gestisce(io) ? html`<tr><th scope="row">Inserita da</th><td>${await chiHaInserito(env, g)}, ${quando(g.creata_il)}${g.modificata_il ? html`; modificata ${quando(g.modificata_il)}` : ""}</td></tr>` : ""}</tbody></table>
    ${await sezioneCo(c, g, s)}
    <p><a href="/proposte">Torna al programma</a>${puoModificare(io, g, s) ? html` · <a href="/proposte/${g.id}/modifica">Modifica</a>` : ""}</p>
    ${puoModificare(io, g, s) ? html`
    <details class="elimina"><summary>Elimina la gita…</summary>
      <form method="post" action="/proposte/${g.id}/elimina"><p>Eliminare «${g.titolo}» dal programma? Non si può annullare.</p><button>Sì, elimina</button></form>
    </details>` : ""}`);
}

const rifiutate = async (env, io) => new Set((await env.DB.prepare("SELECT proposta FROM no_proposte WHERE persona = ?").bind(io.id).all()).results.map((x) => x.proposta));
const rifiuta = (env, io, id) => env.DB.prepare("INSERT INTO no_proposte (proposta, persona) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(id, io.id);

// «Cerco un co-capogita» (cerca_co = 1): chi si offre entra subito nella gita (cerca_co = 2) e può tornare indietro finché l'inserimento è
// aperto. Nessuna e-mail né notifica, di proposito: chi ha proposto la gita lo vede in «Le mie proposte»
async function sezioneCo({ env, io }, g, s) {
  const aperto = s.aperto || gestisce(io), offerto = g.cerca_co === 2 && chiave(g.co_capogita) === chiave(io.nome);
  if (offerto && aperto) return html`<details class="elimina"><summary>Non posso più condurla…</summary>
      <form method="post" action="/proposte/${g.id}/co"><p>Il tuo nome viene tolto e la gita cerca di nuovo un co-capogita.</p><button name="azione" value="togli">Sì, togli il mio nome</button></form></details>`;
  if (g.cerca_co !== 1 || guida(io, g)) return "";
  const no = (await rifiutate(env, io)).has(g.id), m = /^area:(\d+)$/.exec(g.autore || ""), p = m && await env.DB.prepare("SELECT nome, email FROM monitori WHERE id = ? AND attivo = 1").bind(Number(m[1])).first();
  return html`<div class="nota cerca-co"><p><strong>${g.capogita} cerca un co-capogita.</strong>${p ? html` Per parlarne prima: <a href="mailto:${p.email}">${p.email}</a>` : ""}</p>
      ${aperto ? html`<form method="post" class="risposte" action="/proposte/${g.id}/co"><button name="azione" value="offri" class="primario">Mi offro</button>${no ? "" : html` <button name="azione" value="no">Non posso</button>`}</form>` : ""}
      ${no ? html`<p class="muted">Hai risposto che non puoi: non è più in «Da fare». Se cambi idea, puoi ancora offrirti.</p>` : ""}</div>`;
}

async function cambiaCo(c, id) {
  const { env, io } = c, azione = (await modulo(c)).get("azione"), [g, s] = await Promise.all([gita(env, id), impostazioni(env)]);
  if (!g) throw new Errore("Gita non trovata.", 404);
  if (!s.aperto && !gestisce(io)) throw new Errore("L’inserimento delle gite è chiuso.", 409);
  if (azione === "offri") {
    if (guida(io, g)) throw new Errore("Questa gita la conduci già.");
    const r = await env.DB.prepare("UPDATE proposte SET co_capogita = ?, cerca_co = 2, modificata_il = ? WHERE id = ? AND cerca_co = 1").bind(io.nome.slice(0, MAX.co_capogita), utc(), id).run();
    if (!r.meta.changes) throw new Errore("Questa gita non cerca più un co-capogita: forse qualcuno è arrivato prima.", 409);
    return vai(`/proposte/${id}?ok=co_offerto`);
  }
  if (azione === "no" && g.cerca_co === 1 && !guida(io, g)) {
    // chi ha proposto la gita non lo viene a sapere
    await rifiuta(env, io, id).run();
    return vai("/proposte?ok=co_no");
  }
  if (azione !== "togli" || g.cerca_co !== 2 || chiave(g.co_capogita) !== chiave(io.nome)) throw new Errore("Azione non valida.", 403);
  // chi si ritira non se la ritrova in «Da fare»
  await env.DB.batch([env.DB.prepare("UPDATE proposte SET co_capogita = '', cerca_co = 1, modificata_il = ? WHERE id = ? AND cerca_co = 2 AND co_capogita = ?").bind(utc(), id, g.co_capogita), rifiuta(env, io, id)]);
  return vai(`/proposte/${id}?ok=co_tolto`);
}

// per chi gestisce: le gite dell'area portano il numero della persona; le altre vengono da cas-calendario o dall'import Excel di allora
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

// i capigita della pagina Capigita del sito (data/capigita.json): { nome, dal, ruoli, … }; anche per le statistiche (statistiche.js)
export async function capigitaSito(env) {
  try {
    const r = await fetch(`${env.SITO}data/capigita.json`, { cf: { cacheTtl: 3600 } });
    return r.ok ? (await r.json()).capigita : [];
  } catch (e) { console.log("capigita.json", e.message); return []; }
}

// i suggerimenti: i capigita del sito, chi è nell'area e i nomi già usati
async function nomiCapigita(env) {
  const [elenco, usati, monitori] = await Promise.all([capigitaSito(env),
    env.DB.prepare("SELECT capogita, co_capogita FROM proposte").all(), env.DB.prepare("SELECT nome FROM monitori WHERE attivo = 1 AND capanna = ''").all()]);
  const nomi = new Set([...elenco.map((p) => p.nome), ...usati.results.flatMap((r) => [r.capogita, r.co_capogita]), ...monitori.results.map((r) => r.nome)]);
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
  // una gita nuova parte dal 1° gennaio dell'anno del programma, di un giorno solo, e comincia dentro quell'anno
  const nuova = !id, primo = `${s.anno}-01-01`, limiti = nuova ? html` min="${primo}" max="${s.anno}-12-31"` : "";
  const v = (k) => d[k] ?? (!nuova ? "" : k === "capogita" ? io.nome : k === "data_inizio" || k === "data_fine" ? primo : "");
  const gruppi = soloTutti(d.gruppi || []);
  const obbl = (testo, k) => html`<span>${testo}<span data-obbligo="${k}"> *</span></span>`;
  return pagina(c, id ? "Modifica la gita" : "Proponi una gita", html`
    <h1>${id ? "Modifica la gita" : "Proponi una gita"}</h1>
    <p class="muted">I campi con * sono obbligatori.${gestisce(io) ? "" : " Finché l’inserimento è aperto puoi correggere o eliminare la gita da «Le mie proposte»."}</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="${id ? `/proposte/${id}/modifica` : "/proposte/nuova"}" id="proposta">
      ${id ? html`<input type="hidden" name="co_prima" value="${d.co_prima ?? d.co_capogita}">` : ""}
      <label>Tipologia * <select name="tipologia" required><option value="">Scegli…</option>${Object.entries(TIPOLOGIE).map(([k, [nome]]) => html`
        <option value="${k}"${v("tipologia") === k ? crudo(" selected") : ""}>${k} (${nome})</option>`)}</select></label>
      <label>Titolo * <textarea name="titolo" rows="2" required maxlength="${TITOLO}" aria-describedby="aiuto-titolo">${v("titolo")}</textarea></label>
      <div class="nota pg-aiuto" id="aiuto-titolo">
        <p id="conta-titolo" hidden></p>
        <p class="non-corso non-evento">Meta, quota, via o versante fra parentesi se serve, poi « - » e la regione (o il cantone, o Italia). Al massimo ${TITOLO} caratteri.</p>
        <p class="solo-evento">Che cosa e, se serve, « - » e dove. Al massimo ${TITOLO} caratteri.</p>
        <p class="solo-corso">${nuova ? "Solo il nome del corso: «giornata di prova», «1a uscita», «2a uscita»… si aggiungono da soli e contano nei 50 caratteri del titolo." : "Il nome del corso e l’uscita, per esempio «Corso base di alpinismo, 2a uscita». Al massimo 50 caratteri."}</p>
        <p id="esempi" data-esempi="${JSON.stringify(ESEMPI)}" hidden></p>
      </div>
      <div class="coppia">
        <label>Capogita * <input name="capogita" required maxlength="100" list="capigita" autocomplete="off" value="${v("capogita")}"></label>
        <label>Co-capogita <input name="co_capogita" maxlength="100" list="capigita" autocomplete="off" value="${v("co_capogita")}"></label>
      </div>
      <label class="spunta"><input type="checkbox" name="cerca_co" value="1"${d.cerca_co === 1 ? crudo(" checked") : ""}> <span>Cerco un co-capogita<small>Se non sai ancora con chi farla: lo vedono tutti i capigita e chi vuole si aggiunge. Se scrivi un nome qui sopra, vale il nome.</small></span></label>
      <datalist id="capigita">${(await nomiCapigita(env)).map((n) => html`<option value="${n}"></option>`)}</datalist>
      ${nuova ? html`<fieldset class="scegli solo-corso pg-uscite"><legend>Date del corso *</legend>
        <p class="muted">Ogni data diventa una voce del programma, con gli altri dati uguali per tutte; poi le puoi correggere una per una.</p>
        <label>Giornata di prova (se c’è) <input type="date" name="prova"${limiti} value="${v("prova")}"></label>
        ${Array.from({ length: USCITE }, (_, i) => html`<div class="coppia" data-uscita>
          <label>${i + 1}a uscita, dal${i ? "" : " *"} <input type="date" name="uscita_dal"${limiti} value="${d.uscite?.[i]?.[0] || ""}"></label>
          <label>al <input type="date" name="uscita_al" min="${primo}" value="${d.uscite?.[i]?.[1] || ""}"></label>
        </div>`)}
        <button type="button" id="altra-uscita" hidden>Aggiungi un’uscita</button>
      </fieldset>` : ""}
      <div class="coppia${nuova ? " non-corso" : ""}">
        <label>Data inizio * <input type="date" name="data_inizio" required${limiti} value="${v("data_inizio")}"></label>
        <label>Data fine * <input type="date" name="data_fine" required${nuova ? html` min="${primo}"` : ""} value="${v("data_fine")}"></label>
      </div>
      <label class="non-corso non-evento">Data alternativa * <input type="date" name="data_alternativa"${nuova ? html` min="${primo}"` : ""} value="${v("data_alternativa")}"></label>
      <fieldset class="scegli"><legend>Gruppo *</legend>${GRUPPI.map((x) => html`
        <label class="spunta"><input type="checkbox" name="gruppi" value="${x}"${gruppi.includes(x) ? crudo(" checked") : ""}> <span>${x}</span></label>`)}</fieldset>
      <label>${obbl("Difficoltà", "difficolta")} <select name="difficolta" data-scale="${JSON.stringify(DIFFICOLTA)}" data-valore="${v("difficolta")}"><option value="">Scegli…</option>${
        Object.entries(DIFFICOLTA).filter(([, a]) => a.length).map(([k, a]) => html`<optgroup label="${k}">${a.map((x) => html`<option value="${x}"${v("difficolta") === x ? crudo(" selected") : ""}>${x}</option>`)}</optgroup>`)}</select></label>
      <label>${obbl("Condizione fisica", "condizione")} <select name="condizione"><option value="">Non specificata</option>${Object.entries(CONDIZIONE).map(([k, t]) => html`
        <option value="${k}"${v("condizione") === k ? crudo(" selected") : ""}>${t}</option>`)}</select></label>
      <div class="coppia">
        <label>Guida <input name="guida" maxlength="100" value="${v("guida")}"></label>
        <label>${obbl("Numero partecipanti", "numero_partecipanti")} <input type="number" name="numero_partecipanti" min="1" step="1" inputmode="numeric" value="${v("numero_partecipanti")}"></label>
      </div>
      <label>${obbl("Descrizione itinerario e materiale", "descrizione")} <textarea name="descrizione" rows="5" maxlength="${MAX.descrizione}">${v("descrizione")}</textarea></label>
      <label>Alloggio, capanna e costi <textarea name="alloggio" rows="3" maxlength="${MAX.alloggio}">${v("alloggio")}</textarea></label>
      <label>Orario e luogo di ritrovo <input name="ritrovo" maxlength="${MAX.ritrovo}" value="${v("ritrovo")}"></label>
      <button class="primario">${id ? "Salva le modifiche" : "Inserisci nel programma"}</button> <a href="/proposte">Annulla</a>
    </form>`, errore ? 400 : 200, { script: SCRIPT, stile: STILE_MODULO });
}

// le date di un corso nuovo: la giornata di prova e le uscite, in ordine; le righe vuote non contano
function leggiDate(f, d) {
  const al = f.getAll("uscita_al");
  d.prova = testo(f.get("prova"), 20);
  d.uscite = f.getAll("uscita_dal").slice(0, USCITE).map((x, i) => [testo(x, 20), testo(al[i], 20)]).filter(([a, b]) => a || b);
  if (!d.uscite.length) return "Inserisci almeno un’uscita del corso.";
  if (d.uscite.some(([a]) => !a)) return "Manca la data d’inizio di un’uscita.";
  d.uscite = d.uscite.map(([a, b]) => [a, b || a]);
  if (![d.prova || d.uscite[0][0], ...d.uscite.flat()].every(dataValida)) return "Inserisci date valide.";
  if (d.uscite.some(([a, b]) => b < a)) return "Un’uscita finisce prima di cominciare: controlla le date.";
  d.uscite.sort((x, y) => x[0].localeCompare(y[0]));
  if (d.uscite.some(([a], i) => i && a <= d.uscite[i - 1][1])) return "Due uscite del corso si sovrappongono: controlla le date.";
  if (d.prova && d.prova >= d.uscite[0][0]) return "La giornata di prova deve venire prima della 1a uscita.";
  return "";
}
// le voci del programma di un corso nuovo, con i titoli come nei programmi passati; una data sola tiene il titolo com'è
function vociCorso(d) {
  if (!d.prova && d.uscite.length === 1) return [{ ...d, data_inizio: d.uscite[0][0], data_fine: d.uscite[0][1] }];
  return [...(d.prova ? [[d.prova, d.prova, "giornata di prova"]] : []), ...d.uscite.map(([a, b], i) => [a, b, `${i + 1}a uscita`])]
    .map(([data_inizio, data_fine, nome]) => ({ ...d, titolo: `${d.titolo}, ${nome}`, data_inizio, data_fine }));
}

// il titolo più lungo, con quello che si aggiunge da solo alle voci di un corso
function titoloLungo(voci) {
  const t = voci.map((x) => x.titolo).reduce((a, b) => b.length > a.length ? b : a);
  return t.length > TITOLO ? `Il titolo può avere al massimo ${TITOLO} caratteri: «${t}» ne ha ${t.length}.` : "";
}

// le stesse regole di incoming() di cas-calendario; un corso nuovo ha più date (leggiDate())
function leggi(f, nuova) {
  const d = Object.fromEntries(CAMPI.filter((k) => k !== "gruppi").map((k) => [k, testo(f.get(k), MAX[k] || 20, ["descrizione", "alloggio", "titolo"].includes(k))]));
  d.gruppi = soloTutti([...new Set(f.getAll("gruppi"))]);
  d.cerca_co = !d.co_capogita && f.get("cerca_co") === "1" ? 1 : 0;
  d.co_prima = testo(f.get("co_prima"), MAX.co_capogita);
  const riserva = !SENZA_RISERVA.includes(d.tipologia), corso = nuova && d.tipologia === "COR", date = corso ? leggiDate(f, d) : "";
  if (!riserva) d.data_alternativa = "";
  if (!Object.hasOwn(TIPOLOGIE, d.tipologia)) return { d, errore: "Seleziona una tipologia valida." };
  for (const k of ["titolo", "capogita", ...(corso ? [] : ["data_inizio", "data_fine"]), ...(riserva ? ["data_alternativa"] : [])]) if (!d[k]) return { d, errore: `Compila il campo: ${ETICHETTE[k]}.` };
  if (!d.gruppi.length || d.gruppi.some((x) => !GRUPPI.includes(x))) return { d, errore: "Seleziona almeno un gruppo valido." };
  const obbligo = !FACOLTATIVI.includes(d.tipologia), ammesse = DIFFICOLTA[d.tipologia] || [];
  if (d.difficolta && !ammesse.includes(d.difficolta)) return { d, errore: "Difficoltà non valida per questa tipologia." };
  if (obbligo && ammesse.length && !d.difficolta) return { d, errore: `Compila il campo: ${ETICHETTE.difficolta}.` };
  if (d.condizione && !Object.hasOwn(CONDIZIONE, d.condizione)) return { d, errore: "Condizione non valida." };
  if (obbligo) for (const k of ["condizione", "numero_partecipanti", "descrizione"]) if (!d[k]) return { d, errore: `Compila il campo: ${ETICHETTE[k]}.` };
  if (d.numero_partecipanti && !/^[1-9]\d*$/.test(d.numero_partecipanti)) return { d, errore: "Il numero di partecipanti deve essere un numero intero maggiore di zero." };
  if (corso) return { d, errore: date || titoloLungo(vociCorso(d)) };
  if (![d.data_inizio, d.data_fine, ...(riserva ? [d.data_alternativa] : [])].every(dataValida)) return { d, errore: "Inserisci date valide." };
  if (d.data_fine < d.data_inizio) return { d, errore: "Data fine non valida." };
  return { d, errore: titoloLungo([d]) };
}

async function salva(c, id = null) {
  const { env, io } = c, { d, errore } = leggi(await modulo(c), !id);
  if (errore) return paginaModulo(c, d, id, errore);
  const s = await impostazioni(env), perCampi = (x) => CAMPI.map((k) => k === "gruppi" ? JSON.stringify(x.gruppi) : x[k]), valori = perCampi(d);
  if (id) {
    const g = await gita(env, id);
    if (!g || !puoModificare(io, g, s)) throw new Errore("Questa gita non la puoi modificare: l’ha inserita un’altra persona o l’inserimento è chiuso.", 403);
    // qualcuno si è offerto mentre il modulo era aperto: il suo nome resta
    if (g.cerca_co === 2 && !d.co_prima && !d.co_capogita) valori[CAMPI.indexOf("co_capogita")] = d.co_capogita = g.co_capogita;
    if (g.cerca_co === 2 && d.co_capogita === g.co_capogita) d.cerca_co = 2;   // resta scritto che si è offerto da qui
    // chi gestisce corregge anche le gite degli altri: l'autore resta quello di prima
    await env.DB.prepare(`UPDATE proposte SET ${CAMPI.map((k) => `${k} = ?`).join(", ")}, cerca_co = ?, modificata_il = ? WHERE id = ?${gestisce(io) ? "" : " AND autore = ?"}`)
      .bind(...valori, d.cerca_co, utc(), id, ...(gestisce(io) ? [] : [autore(io)])).run();
    return vai(`/proposte/${id}?ok=proposta_salvata`);
  }
  if (!s.aperto && !gestisce(io)) throw new Errore("L’inserimento delle gite è chiuso.", 409);
  const voci = d.tipologia === "COR" ? vociCorso(d) : [d];
  const r = await env.DB.batch(voci.map((x) => env.DB.prepare(`INSERT INTO proposte (${[...CAMPI, "cerca_co", "autore", "creata_il"].join(", ")}) VALUES (${[...CAMPI, "", "", ""].map(() => "?").join(", ")}) RETURNING id`)
    .bind(...perCampi(x), d.cerca_co, autore(io), utc())));
  return vai(voci.length > 1 ? "/proposte?ok=corso_inviato" : `/proposte/${r[0].results[0].id}?ok=proposta_inviata`);
}

async function elimina(c, id) {
  const { env, io } = c, [g, s] = await Promise.all([gita(env, id), impostazioni(env)]);
  if (!g || !puoModificare(io, g, s)) throw new Errore("Questa gita non la puoi eliminare.", 403);
  await env.DB.prepare(`DELETE FROM proposte WHERE id = ?${gestisce(io) ? "" : " AND autore = ?"}`).bind(id, ...(gestisce(io) ? [] : [autore(io)])).run();
  return vai("/proposte?ok=proposta_eliminata");
}

// ------------------------------------------------------------------ gestione (ruolo «programma»)

export async function gestioneProgramma(c) {
  const { env, url, request } = c;
  if (url.pathname === "/gestione/programma/export.xlsx" && request.method === "GET") return esporta(env);
  if (url.pathname === "/gestione/programma/proiezione" && request.method === "GET") return paginaProiezione(c);
  if (url.pathname === "/gestione/programma/proiezione.json" && request.method === "GET") return giteProiezione(c);
  const annulla = request.method === "POST" && url.pathname.match(/^\/gestione\/programma\/annullamenti\/(\d{1,9})$/);
  if (annulla) return decidiAnnullamento(c, Number(annulla[1]));
  if (url.pathname !== "/gestione/programma") throw new Errore("Pagina non trovata.", 404);
  if (request.method === "POST") return salvaProgramma(c);
  return paginaGestione(c);
}

async function paginaGestione(c, errore = "", d = null) {
  const { env, imp } = c, s = await impostazioni(env);
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM proposte WHERE data_inizio LIKE ?").bind(`${s.anno}-%`).first();
  const v = d || { anno: s.anno, chiusura: s.chiusura, accese: accese(imp) };
  return pagina(c, "Programma gite", html`
    <h1>Programma gite</h1>
    <p class="lead">Le proposte dei capigita per il prossimo programma: si inseriscono, si correggono e si esportano qui.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    ${await sezioneGestione(env)}
    <section><h2>Proposte</h2>
      <form method="post" action="/gestione/programma">
        <label class="spunta"><input type="checkbox" name="accese" value="1"${v.accese ? crudo(" checked") : ""}> <span>Proposte aperte ai capigita<small>Accesa, i capigita vedono «Proposte programma» nel menu: il calendario e il modulo per proporre le loro gite. Spenta, la voce sparisce; tu la vedi sempre.</small></span></label>
        ${ultima(imp.proposte_gite)}
        <div class="coppia">
          <label>Anno del programma <input type="number" name="anno" min="2000" max="2100" required value="${v.anno}"></label>
          <label>Chiusura dell’inserimento <input type="datetime-local" name="chiusura" value="${v.chiusura}"></label>
        </div>
        <p class="nota">Dopo la chiusura i capigita vedono ancora il calendario ma non possono più proporre né correggere le loro gite; tu sì.</p>
        <p><button class="primario">Salva</button></p>
      </form>
    </section>
    <section><h2>Programma ${s.anno}</h2>
      <p>${n === 1 ? "1 gita proposta" : `${n} gite proposte`} per il ${s.anno}. ${s.aperto ? (s.chiusura ? `Inserimento aperto fino al ${dataCh(s.chiusura.slice(0, 10))} alle ${s.chiusura.slice(11)}.` : "Inserimento aperto.") : "Inserimento chiuso."}</p>
      <ul class="elenco">
        <li><a href="/proposte">Calendario e gite</a> <span class="muted">Apri una gita per correggerla o eliminarla.</span></li>
        <li><a href="/gestione/programma/export.xlsx">Esporta in Excel</a> <span class="muted">Le gite del ${s.anno}, una riga per gita.</span></li>
        <li><a href="/gestione/programma/proiezione" target="_blank">Proiezione a schermo intero</a> <span class="muted">Per la serata capigita: i mesi scorrono da soli e le gite appena inserite lampeggiano. Spazio per fermare, frecce per andare avanti e indietro, Esc per uscire.</span></li>
      </ul>
    </section>`, errore ? 400 : 200);
}

async function salvaProgramma(c) {
  const { env, imp } = c, f = await modulo(c);
  const d = { anno: testo(f.get("anno"), 4), chiusura: testo(f.get("chiusura"), 16), accese: f.get("accese") === "1" };
  if (!/^\d{4}$/.test(d.anno) || +d.anno < 2000 || +d.anno > 2100) return paginaGestione(c, "Scrivi un anno valido.", d);
  if (d.chiusura && !(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.chiusura) && dataValida(d.chiusura.slice(0, 10)))) return paginaGestione(c, "Controlla la data di chiusura.", d);
  await salvaImpostazione(c, "programma_anno", d.anno);
  await salvaImpostazione(c, "programma_chiusura", d.chiusura);
  if (d.accese !== accese(imp)) await salvaImpostazione(c, "proposte_gite", d.accese ? "1" : "0");
  return vai("/gestione/programma?ok=programma");
}

// come esporta_excel.py di cas-calendario: stesse intestazioni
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
  const s = await impostazioni(env);
  const { results: righe } = await env.DB.prepare("SELECT * FROM proposte WHERE data_inizio LIKE ? ORDER BY data_inizio, id").bind(`${s.anno}-%`).all();
  const file = xlsx("Lista gite", COLONNE.map(([titolo, k, larghezza]) => ({ titolo, larghezza, a_capo: A_CAPO.includes(k) })),
    righe.map((r) => COLONNE.map(([, k]) => cellaExcel(r, k))));
  const nome = `gite_${s.anno}_${adessoLocale().replace(/-/g, "").replace("T", "-").replace(":", "")}.xlsx`;
  return new Response(file, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nome}"`,
  } });
}

// ------------------------------------------------------------------ proiezione (ruolo «programma»)

// tempi in millisecondi (erano in config.py di cas-calendario)
const TEMPI = { aggiorna: 3000, lampeggia: 60000, pausa: 100, scorre: 30000 };

// una pagina a sé, senza menu: tutto lo schermo è per il calendario (proiezione-browser.js)
async function paginaProiezione(c) {
  const { env, url } = c, s = await impostazioni(env), nonce = casuale();
  const dati = { anno: s.anno, tempi: TEMPI, dati: "/gestione/programma/proiezione.json", esci: "/gestione/programma",
    logo: `${env.SITO}assets/logo-cas-stemma.webp`, indirizzo: `${url.host}/proposte`,
    colori: Object.fromEntries(Object.entries(TIPOLOGIE).map(([k, [, colore]]) => [k, colore])),
    nomi: Object.fromEntries(Object.entries(TIPOLOGIE).map(([k, [nome]]) => [k, nome])) };
  const corpo = html`<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Programma gite ${s.anno} · Proiezione · CAS Ticino</title>
<link rel="icon" href="${env.SITO}assets/logo-cas.webp">
<style>${crudo(STILE_PROIEZIONE(env.SITO))}</style>
</head>
<body>
<main id="calendario"><p class="attendi">Carico il programma…</p></main>
<div class="comandi"><button type="button" id="schermo-intero" hidden>⛶ Schermo intero</button><button type="button" id="esci">■ Esci</button></div>
<script type="application/json" id="dati-proiezione">${crudo(JSON.stringify(dati).replace(/</g, "\\u003c"))}</script>
<script nonce="${nonce}">${crudo(PROIEZIONE)}</script>
</body>
</html>`;
  return new Response(corpo.s, { headers: {
    "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `${politica(env)}; script-src 'nonce-${nonce}'; connect-src 'self'`,
  } });
}

// le gite per la proiezione, l'ETag fa rispondere 304 se non è cambiato niente; solo le gite che cominciano nell'anno del programma: quelle degli anni prima restano salvate ma non contano
async function giteProiezione({ env, request }) {
  const s = await impostazioni(env);
  const { results } = await env.DB.prepare("SELECT id, titolo, capogita, co_capogita, data_inizio, data_fine, tipologia, creata_il, modificata_il, cerca_co FROM proposte WHERE data_inizio LIKE ? ORDER BY data_inizio, id")
    .bind(`${s.anno}-%`).all();
  const corpo = JSON.stringify(results.map((r) => {
    const agg = r.modificata_il > r.creata_il ? r.modificata_il : r.creata_il;
    return { id: r.id, nome: r.titolo, capogita: r.capogita, co: co(r), dal: r.data_inizio, fine: dopo(r.data_fine), tipo: r.tipologia,
      url: `/proposte/${r.id}`, agg: `${agg.replace(" ", "T")}Z`, modificata: !!r.modificata_il };
  }));
  const impronta = [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(corpo)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const etag = `"${impronta}"`;
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: { ETag: etag } });
  return new Response(corpo, { headers: { "Content-Type": "application/json; charset=utf-8", ETag: etag } });
}

// come calendario.css di cas-calendario (la parte della proiezione), con i caratteri e gli angoli arrotondati dell'area
const STILE_PROIEZIONE = (sito) => `
@font-face{font-family:Geist;font-weight:100 900;font-display:swap;src:url(${sito}assets/fonts/geist-latin.woff2) format("woff2")}
*{box-sizing:border-box}[hidden]{display:none!important}
html,body{margin:0;height:100%;overflow:hidden;background:#F0F2F0;color:#121816;font-family:Geist,system-ui,sans-serif}
#calendario{height:100vh;height:100dvh;padding:8px 10px}
.attendi{margin:40px;font-size:20px}
.proiezione{height:100%;display:grid;grid-template-columns:minmax(0,1fr) clamp(230px,19vw,380px);gap:10px}
.scorre{position:relative;height:100%;min-height:0;overflow:hidden}
.traccia{will-change:transform}
.riga{height:var(--riga);display:grid;padding-bottom:10px}
.mese{height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;padding:8px 10px;background:#fff;border:1px solid rgba(18,24,22,.14)}
.mese h2{font-size:clamp(18px,1.6vw,31px);margin:0 0 2px;line-height:1.1}
.giorni,.barre{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
.nomi span{text-align:center;font-size:clamp(11px,.88vw,16px);font-weight:700;color:#5B6661;padding:0 0 2px}
.settimane{flex:1;min-height:0;display:grid;grid-auto-rows:auto;align-content:stretch}
.settimana{display:flex;flex-direction:column;border-bottom:1px solid rgba(18,24,22,.1)}
.giorno{height:clamp(17px,2.7vh,30px);padding:1px 4px;margin:0 1px 0 0;background:#DCE1DD;font-size:clamp(11px,.94vw,17px);font-weight:700;color:#36403C;line-height:1.3}
.giorno.fuori{background:transparent;color:transparent}
.barre{flex:none;grid-auto-rows:minmax(clamp(20px,3.5vh,38px),auto);align-content:start;overflow:hidden}
.barra{display:flex;flex-direction:column;justify-content:center;min-width:0;margin:1px 2px;padding:2px 6px;border-radius:5px;background:var(--colore);color:#fff;text-decoration:none;font-size:clamp(12px,1vw,20px);font-weight:650;line-height:1.12;overflow:hidden}
.barra span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.barra .capi{font-weight:450;font-size:.92em;opacity:.92}
.mese.fitto .barra{font-size:clamp(11px,.86vw,17px);padding:1px 5px}
.mese.fitto .barre{grid-auto-rows:minmax(clamp(17px,2.9vh,32px),auto)}
.settimana.corta .capi{display:none}
.pausa{position:absolute;top:8px;right:8px;z-index:2;background:#121816;color:#fff;padding:4px 10px;font-size:clamp(11px,.8vw,15px);font-weight:700}
.lato{min-height:0;display:flex;flex-direction:column;gap:8px;overflow:hidden;background:#fff;border:1px solid rgba(18,24,22,.14);padding:10px}
.testa{display:flex;align-items:center;gap:10px}
.testa img{height:clamp(34px,3.2vw,60px);width:auto;flex:none}
.testa h1{margin:0;font-size:clamp(18px,1.6vw,30px);line-height:1.1}
.lato h2{margin:4px 0 0;font-size:clamp(13px,1vw,19px)}
.entra{background:#121816;color:#fff;padding:10px 12px;font-size:clamp(11px,.8vw,15px)}
.entra strong{display:block;font-size:clamp(15px,1.3vw,24px);word-break:break-all;margin-top:3px}
.ultime{list-style:none;margin:0;padding:0;flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:5px}
.ultime li{border-left:6px solid;background:#F0F2F0;padding:5px 8px;font-size:clamp(10px,.75vw,14px);display:flex;flex-direction:column;gap:1px}
.ultime b{font-size:clamp(11px,.85vw,16px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ultime small{color:#5B6661}
.ultime li.arrivata{animation:arriva 1.1s ease-in-out infinite}
@keyframes arriva{50%{background:#ffe38a}}
.legenda{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 8px;font-size:clamp(9px,.65vw,12px);color:#36403C}
.legenda span{display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden}
.legenda i{width:8px;height:8px;display:inline-block;flex:none}
.conto{display:flex;align-items:baseline;gap:10px;background:#F0F2F0;padding:8px 12px}
.conto strong{font-size:clamp(28px,2.6vw,52px);line-height:1;font-weight:800}
.conto span{font-size:clamp(12px,.9vw,17px);font-weight:700}
.conto.cresciuto{animation:arriva 1.1s ease-in-out 5}
.stato{margin:0;font-size:clamp(9px,.65vw,12px);color:#5B6661}.stato.male{color:#C9141B;font-weight:700}
.comandi{position:fixed;right:16px;bottom:10px;z-index:5;display:flex;gap:7px}
.comandi button{font:inherit;font-size:12px;padding:4px 10px;border:0;background:#121816;color:#fff;opacity:.55;cursor:pointer}
.comandi button:hover,.comandi button:focus-visible{opacity:1}
.mese,.lato{border-radius:12px}.entra,.conto,.pausa,.comandi button,.ultime li{border-radius:8px}.legenda i{border-radius:2px}
@media (prefers-reduced-motion:reduce){.ultime li.arrivata,.conto.cresciuto{animation:none;background:#ffe38a}}
`;

// modulo: i campi seguono la tipologia, anche senza JavaScript
const STILE_MODULO = `
#proposta:not(:has(option[value=COR]:checked)) .solo-corso,#proposta:has(option[value=COR]:checked) .non-corso,
#proposta:not(:has(option[value=EVE]:checked)) .solo-evento,#proposta:has(option[value=EVE]:checked) .non-evento,
.pg-uscite [hidden],.pg-aiuto [hidden]{display:none}
.pg-aiuto{width:100%;font-size:15px}.pg-aiuto p{margin:0}.pg-aiuto p+p{margin-top:6px}
.pg-uscite{width:100%}.pg-uscite>*{margin-bottom:12px}
`;

// calendario: come calendario.css di cas-calendario, con i colori dell'area
const STILE = `
.pg-legenda{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.pg-legenda span{display:inline-flex;align-items:center;gap:6px;padding:3px 8px;border:1px solid var(--line);font-size:12px}
.pg-legenda span{border-radius:6px}.pg-legenda i{border-radius:3px;width:10px;height:10px;display:inline-block}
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
.pg-barra{display:flex;flex-direction:column;justify-content:center;min-width:0;margin:2px 3px;padding:5px 9px;border-radius:6px;color:#fff;text-decoration:none;font-size:13px;font-weight:650;line-height:1.3;overflow:hidden}
.pg-barra:hover{filter:brightness(.88);color:#fff}
.pg-barra span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pg-barra span+span{font-weight:450;opacity:.92}
.pg-elenco{display:grid;gap:24px}
.pg-mese-elenco h3{margin:0 0 8px;font-size:20px}
.pg-mese-elenco ul{margin:0;padding:0;list-style:none}
.pg-mese-elenco li+li{border-top:1px solid var(--line)}
.pg-mese-elenco a{display:grid;gap:2px;padding:10px 0 10px 14px;border-left:5px solid var(--pg-colore);text-decoration:none;color:var(--ink)}
.pg-mese-elenco a:hover{background:var(--surface)}
.pg-mese-elenco strong{font-weight:650;overflow-wrap:anywhere}
.pg-quando{font-size:14px;font-weight:550}
.pg-chi{font-size:14px;color:var(--muted);overflow-wrap:anywhere}
@media (max-width:720px){.pg-legenda{display:none}}
`;
