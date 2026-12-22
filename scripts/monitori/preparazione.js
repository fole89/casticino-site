// Area riservata: preparazione di una gita (/gite/<numero>/preparazione), da «Le mie gite»: itinerario, alternative, meteo, neve, 3x3, gruppo, materiale,
// emergenza e decisione. Si riempie in più giorni; capogita e co-capogita aprono lo stesso modulo, uno alla volta o quasi: se intanto l'altro ha
// salvato, i campi si uniscono e solo quelli cambiati da tutti e due si chiedono di nuovo. In caso d'incidente deve poter mostrare come ci si è
// preparati: ogni salvataggio resta in «preparazioni_storia» con data, ora e nome, meteo e neve sono note datate, e dopo la gita si può solo leggere e stampare.

import { Errore, haRuolo, html, crudo, pagina, modulo, vai, testo, oggi, dataCh, piuGiorni, archivia, invia } from "./comune.js";
import { SCRIPT, marcia, riassunto, totale, durata } from "./preparazione-browser.js";
import { FOGLIO, STILE_FOGLIO, logo, icona } from "./foglio-emergenza.js";
import { gitaProgramma, gitaStorico, guidata, giteTra, quandoGita, DROPTOUR_CAPIGITA } from "./programma.js";
import { contatti, STILE as STILE_CONTATTI } from "./emergenza.js";

export const CONSERVA_PREPARAZIONI = 36;   // mesi dopo la gita
export const CONSERVA_PARTECIPANTI = 30;   // giorni dopo la gita
export const SENZA_PREPARAZIONE = ["EVE", "SOC", "CUL"];
const MAX_PERSONE = 80, MAX_IMMAGINI = 4, MAX_FILE = 10 * 1024 * 1024;
const MAX = 4000, NOTE = [["meteo", "Meteo"], ["neve", "Neve, valanghe e condizioni"]], NEVE_ESTATE = "Stato del percorso";

// Contenuti dal manuale G+S «3×3 Sport in montagna» (30.905.111), dal formulario CAS per le gite estive (Riskbox, controllo della pianificazione), dal modulo G+S
// «Pianificare un'escursione» (chilometri-sforzo) e da «Montagne sicure» del Cantone (zone a rischio valanghe).
// Il modulo è estivo o invernale (campo «stagione», proposto da tipologia e mese): cambiano gli aiuti e le parti con «solo». Quello che la stagione nasconde resta salvato
const INVERNO = "invernale", ESTATE = "estiva";
const stagioneProposta = (x) => ["SA", "RA", "CASC"].includes(x.sigla) || ["COR", "ESC"].includes(x.sigla) && ["11", "12", "01", "02", "03", "04"].includes(x.dal.slice(5, 7)) ? INVERNO : ESTATE;

// sezione: chiave, titolo, spiegazione, campi [chiave, nome, aiuto (uno per tutto l'anno o { estate, inverno }), righe, solo]
const SEZIONI = [
  ["itinerario", "Itinerario", "", [
    ["percorso", "Percorso previsto", { estate: "Salita e discesa, sentiero, tracce, ghiacciaio, roccia", inverno: "Salita e discesa, con esposizione e pendenza dei tratti ripidi" }, 5],
    ["passaggi", "Passaggi chiave", { estate: "Dove sono e con che tattica si affrontano: tratti esposti, crepacci, caduta sassi, assicurazione, punti di non ritorno", inverno: "Dove sono e con che tattica si affrontano: pendii ripidi, distanze, punti di raccolta, cambi d’assetto" }, 4],
    ["zone", "Zone a rischio valanghe", "Pendii sopra i 30°, esposizione, quota, neve ventata, pendii sovrastanti: confrontali con il bollettino", 4, INVERNO],
    ["fauna", "Zone di tranquillità e protezione della fauna", "Se il percorso le tocca, da dove si passa", 2, INVERNO],
    ["misure", "Difficoltà e impegno", "", 2],
    ["carta", "Carte, guide e ricognizione", "Fogli della carta nazionale, relazioni, link; ricognizione fatta, quando e da chi", 3],
  ]],
  ["marcia", "Tabella di marcia", "Un punto per riga, dalla partenza al rientro: i passaggi chiave, le soste, la cima. Con quota e distanza il tempo si calcola da solo; se lo scrivi tu, vale il tuo.", []],
  ["immagini", "Cartina e foto", "Per esempio uno screenshot della carta con l’itinerario, lo schizzo della via o una foto con il tracciato. Fino a quattro immagini JPG o PNG; si stampano grandi, dopo la tabella di marcia.", []],
  ["alternative", "Alternative", "", [
    ["alternative", "Percorsi alternativi e altre mete", "Che cosa si fa se le condizioni non sono quelle previste", 4],
    ["rinuncia", "Quando si rinuncia", "Punti di decisione, ora limite, condizioni che fanno tornare indietro", 3],
    ["fuga", "Vie di fuga e ripari", "Punti di rientro, capanne, bivacchi", 3],
  ]],
  ["condizioni", "Meteo e condizioni", "Aggiungi una nota ogni volta che controlli: resta con data, ora e nome, così si vede come è cambiata la situazione.", []],
  ["3x3", "3×3", "La prima riga si prepara a casa. Nelle altre due scrivi che cosa controllare sul posto e nei punti critici.", []],
  ["riskbox", "Riskbox", "Valuta ogni punto da «facile, ottimale» a «limite personale, cattivo, incerto». Se non hai una risposta sicura, lascialo vuoto: conta come sfavorevole.", [
    ["risk_note", "Osservazioni", "", 3],
  ], ESTATE],
  ["gruppo", "Gruppo e cordate", "Basta il nome: niente dati di salute né altre informazioni delicate.", [
    ["gruppo", "Partecipanti", "Quanti sono, livello, esperienza, chi è il più debole", 4],
    ["cordate", "Conduzione, cordate o gruppi", { estate: "Chi conduce, chi va con chi, capicordata", inverno: "Chi conduce, chi va con chi, ordine di marcia, chi chiude" }, 5],
  ]],
  ["materiale", "Materiale", "Spunta quello che hai previsto per il gruppo.", [
    ["altro_materiale", "Altro materiale e chi lo porta", "", 4],
  ]],
  ["organizzazione", "Organizzazione", "", [
    ["logistica", "Ritrovo, trasporti e pernottamento", "Orari, mezzi pubblici o auto, capanna, prenotazioni", 4],
  ]],
  ["emergenza", "In caso d’emergenza", "I numeri di soccorso, il comitato di crisi e il foglio con i primi passi si aggiungono da soli nella stampa.", [
    ["soccorso", "Informazioni per i soccorsi", "Dove c’è campo, punti raggiungibili, cavi, capanne vicine", 3],
  ]],
  ["decisione", "Controllo e decisione", "Una gita è pianificata bene se puoi spuntare tutti e sei i punti.", [
    ["motivo", "Motivi della decisione", "", 3],
  ]],
];
const FATTORI = [["condizioni", "Condizioni"], ["terreno", "Terreno"], ["gruppo", "Persone"]];
const FILTRI = [
  ["casa", "Pianificazione", "Che cosa ci attende?", {
    estate: ["Previsioni meteo, informazioni da custodi e guide, neve residua, ghiaccio, bagnato, caduta sassi, ora e stagione", "Percorso e durata, punti chiave, ghiacciaio, qualità della roccia, possibilità di assicurare, varianti, punti di rientro e di decisione",
      "Gruppo: numero, esperienza, condizione, motivazione, materiale. Capigita: competenza, responsabilità, regole, dotazione d’emergenza"],
    inverno: ["Previsioni meteo, bollettino valanghe, neve fresca e ventata, informazioni da chi è stato sul posto, ora e stagione", "Pendenza ed esposizione dei pendii, punti chiave, varianti, punti di rientro e di decisione, zone di tranquillità",
      "Gruppo: numero, esperienza, condizione, motivazione, materiale. Capigita: competenza, responsabilità, regole, dotazione d’emergenza"] }],
  ["posto", "Sul posto", "Le mie previsioni trovano conferma?", {
    estate: ["Tempo attuale e tendenza, visibilità, temperatura, temporali, crepacci, bagnato, caduta sassi", "Previsione e realtà coincidono? Che cosa c’è sopra e sotto, punti pericolosi, qualità della roccia, pericolo di cadute",
      "Chi c’è davvero, forma del giorno, attrezzatura, altri gruppi, tabella di marcia ancora realistica, fame e stanchezza"],
    inverno: ["Tempo attuale e tendenza, visibilità, temperatura, neve fresca e accumuli, segnali d’allarme, cornici", "Previsione e realtà coincidono? Pendenza, esposizione, forma, che cosa c’è sopra e sotto",
      "Chi c’è davvero, controllo ARTVA, forma del giorno, attrezzatura, altri gruppi, tabella di marcia ancora realistica"] }],
  ["pendio", "Punti isolati", "Qual è la situazione adesso?", {
    estate: ["Visibilità, temporali, caduta sassi, crepacci e ponti, bagnato, ghiaccio, neve vecchia", "Si può aggirare? Assicurazione, qualità della roccia, conseguenze di una caduta", "Concentrazione, paura, stanchezza, capacità, disciplina, istruzioni chiare, chi decide"],
    inverno: ["Quantità critica di neve fresca, accumuli, irraggiamento, temperatura, visibilità", "Si può aggirare? Quota, esposizione, pendenza, grandezza del pendio, pericolo di distacco", "Concentrazione, paura, stanchezza, disciplina, distanze, istruzioni chiare, chi decide"] }],
];
const LUCI = { verde: "Verde: rischio basso", giallo: "Giallo: serve più attenzione", rosso: "Rosso: non si fa, o si cambia" };
const RISK = ["Conduzione del gruppo e delle cordate", "Gruppo: grandezza, omogeneità, dinamica", "Materiale", "Orientamento e ricerca dell’itinerario", "Difficoltà generale, impegno", "Difficoltà tecnica", "Lunghezza: resistenza, condizione fisica, tempi",
  "Meteo", "Condizioni dell’itinerario", "Assicurazione", "Possibilità di ritirata", "Pericoli particolari: altre persone, crepacci, caduta sassi"];
const RISK_SCALA = ["facile, ottimale", "piuttosto buono", "medio", "piuttosto sfavorevole", "limite personale, cattivo o incerto"];
const CONTROLLO = ["L’itinerario è chiaro e l’ho memorizzato", "So dove sono i passaggi chiave e con che tattica affrontarli", "Ho alternative se sul terreno le previsioni non sono confermate", "Orari, capacità ed equipaggiamento sono realistici",
  "Le condizioni attuali permettono la gita e ho una buona sensazione", "La conduzione è definita e tutti sono informati e motivati"];
const DECISIONI = ["Si parte come previsto", "Si parte con una meta o un percorso alternativo", "Si rinuncia"];
const GRADI = ["1 debole", "2 moderato", "3 marcato", "4 forte", "5 molto forte"], PROBLEMI = ["Neve fresca", "Neve ventata", "Neve vecchia", "Neve bagnata", "Neve slittante"];
const TAPPE = 14, tre = (f, k) => `tre_${f}_${k}`;
const TESTI = [...SEZIONI.flatMap(([, , , campi]) => campi.map(([k]) => k)), ...FILTRI.flatMap(([f]) => FATTORI.map(([k]) => tre(f, k)))];
const CAMPI = [...TESTI, ...FILTRI.map(([f]) => `luce_${f}`), "stagione", "partenza", "fattore", "tappe", "risk", "controllo", "materiale", "decisione", "pronta"];

// la scatola: ogni punto è un peso da −2 (verde) a +2 (rosso); si rovescia quando il rosso non è più equilibrato dal verde. I punti senza risposta contano +2
function riskbox(risk) {
  if (!Array.isArray(risk) || !risk.some(Boolean)) return null;
  const peso = RISK.reduce((s, _, i) => s + (risk[i] ? Number(risk[i]) - 3 : 2), 0), vuoti = RISK.filter((_, i) => !risk[i]).length;
  const esito = peso > 0 ? "La scatola si rovescia: rischio elevato, si consiglia la rinuncia" : peso > -5 ? "Vicina al punto di ribaltamento: rischio accresciuto" : "Scatola stabile: rischio relativamente basso";
  return { peso, esito, vuoti };
}

const COMUNE = ["Farmacia", "Sacco bivacco o telo termico", "Carta topografica 1:25 000 su carta", "Bussola, altimetro o GPS", "Telefono carico e batteria di riserva", "Lampada frontale", "Kit di riparazione"];
const VALANGHE = "ARTVA, pala e sonda per tutti", CORDA = "Corda", IMBRACO = "Casco e imbracatura", GHIACCIO = "Ramponi e piccozza", CREPACCI = "Materiale per il recupero da crepaccio";
const MATERIALE = {
  SA: [VALANGHE, "Coltelli da neve", GHIACCIO, CORDA, CREPACCI], RA: [VALANGHE, "Ramponi o ramponcini"], CASC: [VALANGHE, IMBRACO, CORDA, GHIACCIO, "Viti da ghiaccio e rinvii"],
  ALP: [IMBRACO, CORDA, GHIACCIO, CREPACCI, "Protezioni e rinvii"], ARR: [IMBRACO, CORDA, "Rinvii e materiale da sosta", "Protezioni mobili"], BOU: ["Crash pad"],
  FER: [IMBRACO, "Set da ferrata", CORDA], MTB: ["Casco", "Attrezzi e camere d’aria"], COR: [IMBRACO, CORDA, GHIACCIO],
};
const listaMateriale = (x) => [...new Set([VALANGHE, ...(MATERIALE[x.sigla] || []), ...COMUNE])];   // ARTVA: sempre possibile, si vede solo nel modulo invernale
const LINK = [["https://www.meteosvizzera.admin.ch/", "MeteoSvizzera"], ["https://map.geo.admin.ch/?lang=it", "Carta swisstopo"], ["https://www.slf.ch/it/bollettino-valanghe-e-situazione-nivologica/", "Bollettino valanghe", INVERNO],
  ["https://whiterisk.ch/it", "White Risk", INVERNO], ["https://www.skitourenguru.ch/", "Skitourenguru", INVERNO], ["https://www4.ti.ch/di/montagne-sicure/montagna-in-inverno/pianificazione-gita", "Montagne sicure", INVERNO]];

const solo = (k) => k ? ` solo-${k}` : "", stagione = (x, d) => d.stagione || stagioneProposta(x);
const aiutoDi = (a) => typeof a === "string" ? a && html`<small>${a}</small>` : html`<small class="solo-${ESTATE}">${a.estate}</small><small class="solo-${INVERNO}">${a.inverno}</small>`;
const ora = (t) => new Intl.DateTimeFormat("it-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(t));
const uguali = (a, b) => JSON.stringify(a || "") === JSON.stringify(b || "");
const finita = (x) => (x.al || x.dal) < oggi();
const base = (x) => `/gite/${x.id}/preparazione`;

// per «Le mie gite»: numero della gita → pronta o no
export const statiPreparazioni = async (env) => new Map((await env.DB.prepare("SELECT gita, pronta FROM preparazioni").all()).results.map((r) => [r.gita, r.pronta === 1]));
export function pulsantePreparazione(x, stati) {
  const c = stati.has(x.id), chiusa = finita(x) || x.annullata;
  if (chiusa ? !c : SENZA_PREPARAZIONE.includes(x.sigla)) return "";
  return html`<a class="bottone bottone--chiaro" href="${base(x)}${chiusa ? "/anteprima" : ""}">${chiusa ? "Preparazione" : !c ? "Prepara la gita" : stati.get(x.id) ? "Preparazione pronta" : "Continua la preparazione"}</a>`;
}

const leggi = async (env, id) => {
  const r = await env.DB.prepare("SELECT * FROM preparazioni WHERE gita = ?").bind(id).first();
  return r ? { ...r, dati: JSON.parse(r.dati) } : { versione: 0, dati: {} };
};

// le immagini stanno nell'archivio privato; una tolta non si vede più ma resta, come le note, fino alla cancellazione della preparazione
const leggiImmagini = async (env, id) => (await env.DB.prepare("SELECT id, chiave, didascalia, quando, chi FROM preparazioni_immagini WHERE gita = ? AND tolta IS NULL ORDER BY id").bind(id).all()).results;
const figura = (x, m, extra = "") => html`<figure><img src="${base(x)}/immagine/${m.id}" alt="${m.didascalia || "Immagine dell’itinerario"}">${m.didascalia || extra ? html`<figcaption>${m.didascalia}${extra}</figcaption>` : ""}</figure>`;

// partecipanti e contatti d'emergenza: una lista per gita, che si sovrascrive. Nella storia va solo quante persone sono, mai i loro dati
const leggiLista = async (env, id) => { const r = await env.DB.prepare("SELECT lista, quando, chi, fine FROM preparazioni_partecipanti WHERE gita = ?").bind(id).first(); return r ? { ...r, lista: JSON.parse(r.lista) } : { lista: [], quando: "" }; };
const DROPTOUR_ISCRITTI = "https://ssl.dropnet.ch/casticino/dropnetapps/tours/admin.php?page=anmeldungen&selected_status=0&tourID=";
const chiama = (t) => String(t || "").split(/(\+?\d(?:[\s'’./()-]{0,2}\d){7,})/).map((p, i) => i % 2 ? html`<a href="tel:${p.replace(/[^\d+]/g, "")}">${p}</a>` : p);

export async function preparazione(c, id, anteprima, immagine) {
  const { env, io, request } = c, x = await gitaProgramma(env, id) || await gitaStorico(env, io, id);
  if (!x) throw new Errore("Gita non trovata.", 404);
  if (!guidata(io, x.capigita)) {
    if (!haRuolo(io, "sicurezza")) throw new Errore("La preparazione la vedono solo i capigita della gita e chi si occupa della sicurezza.", 403);
    if (request.method === "POST") throw new Errore("La preparazione la cambiano solo i capigita della gita.", 403);
    if (!immagine) return paginaAnteprima(c, x, await leggi(env, id), true);
  }
  if (immagine) {
    const m = (await leggiImmagini(env, id)).find((q) => q.id === immagine);
    if (!m) throw new Errore("Immagine non trovata.", 404);
    return invia(env, m.chiave, `${x.titolo} ${m.id}`);
  }
  if (anteprima) return paginaAnteprima(c, x, await leggi(env, id));
  if (request.method === "POST") return salva(c, x);
  const p = await leggi(env, id);
  if (finita(x) || x.annullata) { if (p.versione) return vai(`${base(x)}/anteprima`); throw new Errore(x.annullata ? "Questa gita è annullata." : "Per questa gita non è stata salvata nessuna preparazione."); }
  return paginaModulo(c, x, p, p.dati);
}

// ------------------------------------------------------------------ modulo

async function paginaModulo(c, x, p, d, conflitti = {}, nuove = {}, avvisi = []) {
  const [immagini, part] = await Promise.all([leggiImmagini(c.env, x.id), leggiLista(c.env, x.id)]);
  const persona = (q) => html`<div class="pr-persona"><label>Nome <input name="p_nome" maxlength="100" value="${q.nome}"></label><label>Telefono <input name="p_telefono" maxlength="60" value="${q.telefono}"></label>
    <label>Contatto d’emergenza <input name="p_emergenza" maxlength="200" value="${q.emergenza}"></label><button type="button" data-togli aria-label="Togli questa persona">Togli</button></div>`;
  const v = (k) => d[k] || "", ha = Object.keys(conflitti).length;
  const intanto = (k) => k in conflitti ? html`<span class="pr-intanto"><strong>Intanto ${p.chi} ha scritto:</strong> <span class="testo">${conflitti[k] || "(vuoto)"}</span></span>` : "";
  const campo = ([k, nome, aiuto, righe, quando]) => html`<label class="${solo(quando)}">${nome}${aiutoDi(aiuto)} <textarea name="${k}" rows="${righe}" maxlength="${MAX}">${v(k)}</textarea>${intanto(k)}</label>`;
  const note = d.note || [], spunte = Array.isArray(d.materiale) ? d.materiale : [];
  const tappe = Array.isArray(d.tappe) ? d.tappe : [], calcolo = marcia(Array.from({ length: TAPPE }, (_, i) => tappe[i] || []), v("partenza"), v("fattore"));
  const risk = Array.isArray(d.risk) ? d.risk : [], fatti = Array.isArray(d.controllo) ? d.controllo : [], sua = stagione(x, d);
  const dentro = {
    marcia: () => html`<div class="coppia"><label>Ora di partenza <input type="time" name="partenza" value="${v("partenza")}"></label>
        <label>Fattore velocità (km-sforzo all’ora) <input name="fattore" inputmode="decimal" maxlength="4" placeholder="4" value="${v("fattore")}"></label></div>
      <p class="muted">Un km-sforzo è 1 km in piano, 100 m di salita o 150 m di discesa ripida. Fattore: 2–4 per un gruppo grande o poco allenato con bagaglio, 3–5 senza bagaglio; 3–5 per un gruppo piccolo e allenato con bagaglio, 4–6 senza. Per sci in discesa e arrampicata scrivi tu la durata.</p>
      ${Array.from({ length: TAPPE }, (_, i) => { const t = tappe[i] || []; return html`<div class="pr-tappa" data-tappa>
        ${[["Luogo o punto chiave", 80, "text"], ["Quota m", 6, "numeric"], ["Km dal punto prima", 5, "decimal"], ["Durata min", 4, "numeric"], ["Sosta min", 4, "numeric"], ["Difficoltà, note", 120, "text"]].map(([nome, max, tipo], n) => html`<label>${n || i ? nome : "Partenza"} <input name="tappa${n}" maxlength="${max}" inputmode="${tipo}" value="${t[n] || ""}"></label>`)}
        <output>${riassunto(calcolo.punti[i])}</output></div>`; })}
      <button type="button" id="altra-tappa" hidden>Aggiungi un punto</button>
      <p class="pr-totale" id="totale-marcia">${totale(calcolo.tot)}</p>${intanto("tappe")}${intanto("partenza")}${intanto("fattore")}`,
    immagini: () => html`${immagini.length ? html`<div class="pr-immagini">${immagini.map((m) => html`<div>${figura(x, m)}<label class="spunta"><input type="checkbox" name="togli_immagine" value="${m.id}"> <span>Togli questa immagine</span></label></div>`)}</div>` : ""}
      ${Array.from({ length: MAX_IMMAGINI - immagini.length }, (_, i) => html`<div class="coppia pr-nuova" data-immagine><label>Nuova immagine <input type="file" name="immagine${i}" accept="image/jpeg,image/png,image/webp"></label>
        <label>Didascalia e fonte <input name="didascalia${i}" maxlength="200" placeholder="Salita in rosso. Carta: swisstopo"></label></div>`)}`,
    riskbox: () => { const e = riskbox(d.risk); return html`<div class="pr-risk">${RISK.map((nome, i) => html`<fieldset><legend>${nome}</legend><span class="pr-scala"><span>${RISK_SCALA.map((t, n) => html`<input type="radio" name="risk${i}" value="${n + 1}" title="${t}" aria-label="${t}"${risk[i] === String(n + 1) ? crudo(" checked") : ""}>`)}</span><label class="pr-vuoto"><input type="radio" name="risk${i}" value=""${risk[i] ? "" : crudo(" checked")}> non so</label></span></fieldset>`)}</div>
      ${e ? html`<p class="data">${e.esito}.${e.vuoti ? ` Punti senza risposta: ${e.vuoti}.` : ""}</p>` : html`<p class="muted">Il risultato compare dopo il salvataggio.</p>`}${intanto("risk")}`; },
    condizioni: () => html`<p class="pr-link">${LINK.map(([u, n, q]) => html`<a class="${solo(q)}" href="${u}" rel="noopener" target="_blank">${n}</a>`)}</p>
      ${NOTE.map(([k, nome]) => html`<h3>${k === "neve" ? html`<span class="solo-${ESTATE}">${NEVE_ESTATE}</span><span class="solo-${INVERNO}">${nome}</span>` : nome}</h3>
      ${note.filter((n) => n.k === k).map((n) => html`<div class="pr-nota"><p class="muted">${ora(n.quando)} · ${n.chi}</p><p class="testo">${n.testo}</p>
        <label class="spunta"><input type="checkbox" name="togli" value="${n.id}"> <span>Togli questa nota</span></label></div>`)}
      ${k === "neve" ? html`<div class="coppia solo-${INVERNO}"><label>Grado di pericolo valanghe <select name="grado"><option value="">—</option>${GRADI.map((g) => html`<option>${g}</option>`)}</select></label>
        <label>Esposizioni e quote critiche <input name="esposizioni" maxlength="120" placeholder="NO–E sopra 2200 m"></label></div>
      <fieldset class="scegli pr-problemi solo-${INVERNO}"><legend>Problema valanghivo</legend>${PROBLEMI.map((g) => html`<label class="spunta"><input type="checkbox" name="problema" value="${g}"> <span>${g}</span></label>`)}</fieldset>` : ""}
      <label>Nuova nota${aiutoDi(k === "neve" ? { estate: "Stato di sentiero, neve residua, ghiacciaio, roccia, acqua; tracce recenti; chi te l’ha detto (custode, guida, internet)", inverno: "Che cosa dice il testo del bollettino, neve fresca e da quando, vento, tracce, chi te l’ha detto (custode, guida, internet)" }
        : { estate: "Regione, nuvolosità, precipitazioni, temporali e da che ora, vento, zero termico, evoluzione nella giornata e il giorno dopo, fonte", inverno: "Regione, nuvolosità, nevicate e limite della neve, vento e direzione, zero termico, visibilità, evoluzione, fonte" })} <textarea name="nuova_${k}" rows="4" maxlength="${MAX}">${nuove[k] || ""}</textarea></label>`)}`,
    "3x3": () => FILTRI.map(([f, nome, domanda, aiuti]) => html`<fieldset class="scegli pr-filtro"><legend>${nome} <span class="muted">${domanda}</span></legend><div class="pr-tre">${FATTORI.map(([k, t], i) => campo([tre(f, k), t, { estate: aiuti.estate[i], inverno: aiuti.inverno[i] }, 5]))}</div>
      <label class="pr-luce">Valutazione <select name="luce_${f}"><option value="">—</option>${Object.entries(LUCI).map(([k, t]) => html`<option value="${k}"${v(`luce_${f}`) === k ? crudo(" selected") : ""}>${t}</option>`)}</select>${intanto(`luce_${f}`)}</label></fieldset>`),
    gruppo: () => html`<div id="lista" class="pr-lista" data-dal="${x.dal}"><h3>Partecipanti e contatti d’emergenza</h3>
      <p class="muted">Scarica l’Excel degli iscritti da Droptour (<a href="${DROPTOUR_ISCRITTI}${x.id}" rel="noopener" target="_blank">iscritti di questa gita</a>, <a href="${DROPTOUR_CAPIGITA}" rel="noopener" target="_blank">le tue gite</a>) e sceglilo qui: restano solo nome, telefono e contatto d’emergenza. Se lo carichi di nuovo, sostituisce la lista; i contatti che hai scritto a mano restano. La vedono i capigita della gita e i responsabili della sicurezza; si cancella ${CONSERVA_PARTECIPANTI} giorni dopo la gita.</p>
      ${c.env.DEMO === "1" ? html`<p class="nota">Area di prova: non caricare una lista vera, qui la può vedere chiunque. Usa l’<a href="/demo/iscrizioni.xlsx?gita=${x.id}">Excel d’esempio</a>.</p>` : ""}
      <label>Excel degli iscritti <input type="file" id="excel" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      <p role="status" class="pr-esito"></p>
      ${part.quando ? html`<p class="muted">Lista salvata il ${ora(part.quando)} da ${part.chi}.</p>` : ""}
      <div class="pr-persone">${part.lista.map(persona)}</div><template>${persona({})}</template>
      <button type="button" id="altra-persona">Aggiungi una persona</button>
      <input type="hidden" name="lista_quando" value="${part.quando}"><input type="hidden" name="lista_cambiata" value=""></div>`,
    materiale: () => html`<fieldset class="scegli"><legend class="nascosto">Materiale previsto</legend>${listaMateriale(x).map((m) => html`<label class="spunta${m === VALANGHE ? solo(INVERNO) : ""}"><input type="checkbox" name="materiale" value="${m}"${spunte.includes(m) ? crudo(" checked") : ""}> <span>${m}</span></label>`)}${intanto("materiale")}</fieldset>
      <p><a href="/materiale-gite${x.dal >= piuGiorni(oggi(), 7) ? `?gita=${x.id}` : ""}" target="_blank">Chiedi materiale della sezione</a></p>`,
    decisione: () => html`<fieldset class="scegli"><legend>Controllo della pianificazione</legend>${CONTROLLO.map((t, i) => html`<label class="spunta"><input type="checkbox" name="controllo" value="${i}"${fatti.includes(String(i)) ? crudo(" checked") : ""}> <span>${t}</span></label>`)}${intanto("controllo")}</fieldset>
      <label>Decisione<small>La sera prima o la mattina della gita</small> <select name="decisione"><option value="">Ancora da prendere</option>${DECISIONI.map((t) => html`<option${v("decisione") === t ? crudo(" selected") : ""}>${t}</option>`)}</select>${intanto("decisione")}${intanto("stagione")}</label>`,
  };
  return pagina(c, "Prepara la gita", html`
    <h1>Prepara la gita</h1>
    <p class="lead"><a href="/gite/${x.id}">${x.titolo}</a>, ${quandoGita(x)}</p>
    <p class="muted">${p.versione ? `Ultimo salvataggio: ${ora(p.aggiornata)}, ${p.chi}. ` : ""}${x.capigita.length > 1 ? `Lo stesso modulo lo aprono tutti i capigita: ${x.capigita.join(", ")}. ` : ""}Compila quello che serve, anche in più giorni; fino alla fine della gita puoi riprendere e aggiornare. La leggono anche i responsabili della sicurezza.</p>
    ${ha ? html`<p class="errore" role="alert">Mentre scrivevi, ${p.chi} ha salvato e ha cambiato gli stessi campi. Il resto è salvato: controlla i campi segnati, tieni quello che serve e salva di nuovo.</p>` : ""}
    ${avvisi.map((t) => html`<p class="errore" role="alert">${t}</p>`)}
    <form method="post" enctype="multipart/form-data" action="${base(x)}" id="preparazione"${ha ? crudo(' data-aperta="1"') : ""}>
      <input type="hidden" name="versione" value="${p.versione}">
      <fieldset class="scegli pr-stagione"><legend>Modulo</legend>${[[ESTATE, "Gita estiva"], [INVERNO, "Gita invernale"]].map(([k, t]) => html`<label class="spunta"><input type="radio" name="stagione" value="${k}"${sua === k ? crudo(" checked") : ""}> <span>${t}</span></label>`)}</fieldset>
      <nav class="sezioni" aria-label="Sezioni">${SEZIONI.map(([k, nome, , , q]) => html`<a class="${solo(q)}" href="#s-${k}">${nome}</a>`)}</nav>
      ${SEZIONI.map(([k, nome, spiega, campi, q]) => html`<section id="s-${k}" class="${solo(q)}"><h2>${nome}</h2><div class="pr-campi">
        ${spiega ? html`<p class="muted">${spiega}</p>` : ""}${dentro[k] ? dentro[k]() : ""}${campi.map(campo)}</div></section>`)}
      <div class="pr-salva">
        <label class="spunta"><input type="checkbox" name="pronta" value="1"${d.pronta ? crudo(" checked") : ""}> <span>Preparazione pronta</span></label>
        <button class="primario" name="azione" value="salva">Salva</button> <button name="azione" value="anteprima">Salva e apri l’anteprima</button>
      </div>
    </form>`, ha ? 409 : 200, { script: SCRIPT, stile: STILE() });
}

// il valore di un campo come testo, per mostrare che cosa ha scritto l'altro
const leggibile = (k, w) => !w ? "" : k === "tappe" ? w.map((t) => t.filter(Boolean).join(", ")).join("\n") : k === "risk" ? RISK.map((t, i) => `${t}: ${w[i] ? RISK_SCALA[w[i] - 1] : "non so"}`).join("\n")
  : k === "controllo" ? w.map((i) => CONTROLLO[i]).join("\n") : Array.isArray(w) ? w.join(", ") : LUCI[w] || w;

async function salva(c, x) {
  const { env, io } = c;
  if (finita(x) || x.annullata) throw new Errore("La gita è finita o annullata: la preparazione non si può più cambiare.", 409);
  const f = await modulo(c, MAX_IMMAGINI * MAX_FILE + 6e5), da = Number(f.get("versione")) || 0;
  const mio = Object.fromEntries(TESTI.map((k) => [k, testo(f.get(k), MAX, true)]));
  mio.materiale = listaMateriale(x).filter((m) => f.getAll("materiale").includes(m));
  if (!mio.materiale.length) mio.materiale = "";
  const scelta = (k, ammessi) => ammessi.includes(f.get(k)) ? f.get(k) : "", pieno = (a) => a.some((t) => Array.isArray(t) ? t.some(Boolean) : t) ? a : "";
  // la stagione e il fattore si salvano solo se diversi da quelli proposti
  mio.stagione = scelta("stagione", [ESTATE, INVERNO]);
  if (mio.stagione === stagioneProposta(x)) mio.stagione = "";
  mio.partenza = /^\d{2}:\d{2}$/.test(f.get("partenza") || "") ? f.get("partenza") : "";
  mio.fattore = testo(f.get("fattore"), 4).replace(",", ".");
  if (!(Number(mio.fattore) >= 0.5 && Number(mio.fattore) <= 10)) mio.fattore = "";
  const colonne = [80, 6, 5, 4, 4, 120].map((max, n) => f.getAll(`tappa${n}`).slice(0, TAPPE).map((t) => testo(t, max)));
  mio.tappe = pieno(colonne[0].map((_, i) => colonne.map((col) => col[i] || "")).filter((t) => t.some(Boolean)));
  mio.risk = pieno(RISK.map((_, i) => scelta(`risk${i}`, ["1", "2", "3", "4", "5"])));
  mio.controllo = pieno(CONTROLLO.map((_, i) => String(i)).filter((i) => f.getAll("controllo").includes(i)));
  for (const [k] of FILTRI) mio[`luce_${k}`] = scelta(`luce_${k}`, Object.keys(LUCI));
  mio.decisione = DECISIONI.includes(f.get("decisione")) ? f.get("decisione") : "";
  mio.pronta = f.get("pronta") === "1" ? "1" : "";
  const nuove = Object.fromEntries(NOTE.map(([k]) => [k, testo(f.get(`nuova_${k}`), MAX, true)])), togli = f.getAll("togli").map(Number);
  // i dati del bollettino diventano la prima riga della nota
  const bollettino = [scelta("grado", GRADI) && `Grado ${f.get("grado")}`, testo(f.get("esposizioni"), 120), PROBLEMI.filter((g) => f.getAll("problema").includes(g)).join(", ").toLowerCase()].filter(Boolean).join(" · ");
  if (bollettino) nuove.neve = [bollettino, nuove.neve].filter(Boolean).join("\n");
  // le immagini vanno prima nell'archivio; una sbagliata non deve far perdere il testo appena scritto
  const caricate = [], rifiutate = [], toglieImmagini = f.getAll("togli_immagine").map(Number), visibili = await leggiImmagini(env, x.id);
  const tolteImmagini = visibili.filter((m) => toglieImmagini.includes(m.id));
  for (let i = 0; i < MAX_IMMAGINI; i++) {
    const file = f.get(`immagine${i}`);
    if (!(file instanceof File) || !file.size) continue;
    if (visibili.length - tolteImmagini.length + caricate.length >= MAX_IMMAGINI) { rifiutate.push(file.name); continue; }
    try { caricate.push({ chiave: (await archivia(env, file, "preparazioni", ["jpg", "png"], MAX_FILE)).chiave, didascalia: testo(f.get(`didascalia${i}`), 200) }); }
    catch (e) { if (!(e instanceof Errore)) throw e; rifiutate.push(file.name); }
  }
  const avvisi = rifiutate.length ? [`Il resto è salvato, ma non ${rifiutate.length > 1 ? "queste immagini" : "questa immagine"}: ${rifiutate.join(", ")}. Si possono avere al massimo quattro immagini, JPG o PNG, fino a 10 MB l’una.`] : [];
  const [nomi, telefoni, contattiDi] = [["p_nome", 100], ["p_telefono", 60], ["p_emergenza", 200]].map(([k, n]) => f.getAll(k).slice(0, MAX_PERSONE).map((t) => testo(t, n)));
  const miaLista = nomi.map((nome, i) => ({ nome, telefono: telefoni[i] || "", emergenza: contattiDi[i] || "" })).filter((q) => q.nome);
  const viaCaricate = () => caricate.length && env.ARCHIVIO.delete(caricate.map((m) => m.chiave));
  for (let volta = 0; ; volta++) {
    const p = await leggi(env, x.id), d = { ...p.dati }, cambi = {}, conflitti = {};
    // com'erano i campi quando questa pagina è stata aperta: l'ultimo valore scritto fino a quella versione
    let prima = p.dati, altri = new Set();
    if (p.versione !== da) {
      const { results } = await env.DB.prepare("SELECT versione, campi FROM preparazioni_storia WHERE gita = ? ORDER BY versione").bind(x.id).all();
      prima = {};
      for (const r of results) { const campi = JSON.parse(r.campi); if (r.versione <= da) Object.assign(prima, campi); else Object.keys(campi).forEach((k) => altri.add(k)); }
    }
    for (const k of CAMPI) {
      if (uguali(mio[k], prima[k]) || uguali(mio[k], p.dati[k])) continue;   // non toccato, o già scritto uguale
      if (altri.has(k)) conflitti[k] = leggibile(k, p.dati[k]);
      else cambi[k] = d[k] = mio[k];
    }
    const quando = new Date().toISOString(), tolte = (d.note || []).filter((n) => togli.includes(n.id)), rimaste = (d.note || []).filter((n) => !togli.includes(n.id));
    let id = d.ultima_nota || 0;
    const aggiunte = NOTE.filter(([k]) => nuove[k]).map(([k]) => ({ id: ++id, k, testo: nuove[k], quando, chi: io.nome }));
    if (tolte.length || aggiunte.length) { d.note = [...rimaste, ...aggiunte]; d.ultima_nota = id; }
    if (aggiunte.length) cambi.nota_aggiunta = aggiunte;
    if (tolte.length) cambi.nota_tolta = tolte;
    if (caricate.length) cambi.immagine_aggiunta = caricate;
    if (tolteImmagini.length) cambi.immagine_tolta = tolteImmagini.map(({ id, didascalia }) => ({ id, didascalia }));
    // la lista si salva intera: se intanto l'ha cambiata l'altro capogita, vale la sua e lo si dice
    const part = await leggiLista(env, x.id), nuovaLista = f.get("lista_cambiata") === "1" && JSON.stringify(miaLista) !== JSON.stringify(part.lista), superata = nuovaLista && (f.get("lista_quando") || "") !== part.quando;
    if (nuovaLista && !superata) cambi.partecipanti = miaLista.length;
    let versione = p.versione, ultimo = p;
    if (Object.keys(cambi).length) {
      versione++;
      try {
        await env.DB.batch([
          // la chiave (gita, versione) ferma tutto se qualcuno ha salvato in questo istante
          env.DB.prepare("INSERT INTO preparazioni_storia (gita, versione, quando, chi, campi) VALUES (?, ?, ?, ?, ?)").bind(x.id, versione, quando, io.nome, JSON.stringify(cambi)),
          env.DB.prepare(`INSERT INTO preparazioni (gita, dal, versione, dati, pronta, chi, creata, aggiornata) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
            ON CONFLICT (gita) DO UPDATE SET dal = excluded.dal, versione = excluded.versione, dati = excluded.dati, pronta = excluded.pronta, chi = excluded.chi, aggiornata = excluded.aggiornata`)
            .bind(x.id, x.dal, versione, JSON.stringify(d), d.pronta ? 1 : 0, io.nome, quando),
          ...(cambi.partecipanti === undefined ? [] : [miaLista.length
            ? env.DB.prepare("INSERT OR REPLACE INTO preparazioni_partecipanti (gita, fine, lista, quando, chi) VALUES (?, ?, ?, ?, ?)").bind(x.id, x.al || x.dal, JSON.stringify(miaLista), quando, io.nome)
            : env.DB.prepare("DELETE FROM preparazioni_partecipanti WHERE gita = ?").bind(x.id)]),
          ...caricate.map((m) => env.DB.prepare("INSERT INTO preparazioni_immagini (gita, chiave, didascalia, quando, chi) VALUES (?, ?, ?, ?, ?)").bind(x.id, m.chiave, m.didascalia, quando, io.nome)),
          ...tolteImmagini.map((m) => env.DB.prepare("UPDATE preparazioni_immagini SET tolta = ? WHERE id = ? AND gita = ? AND tolta IS NULL").bind(quando, m.id, x.id)),
        ]);
      } catch (e) {
        if (volta < 2 && /UNIQUE|constraint/i.test(e.message)) continue;
        await viaCaricate();
        throw e;
      }
    }
    if (superata) avvisi.push(`Il resto è salvato, ma la lista dei partecipanti no: intanto l’ha aggiornata ${part.chi || "l’altro capogita"}. Sotto c’è quella attuale: controllala e, se serve, carica di nuovo l’Excel.`);
    if (Object.keys(conflitti).length) return paginaModulo(c, x, { ...ultimo, versione }, { ...d, ...Object.fromEntries(Object.keys(conflitti).map((k) => [k, mio[k]])) }, conflitti, {}, avvisi);
    if (avvisi.length) return paginaModulo(c, x, await leggi(env, x.id), d, {}, {}, avvisi);
    return vai(f.get("azione") === "anteprima" ? `${base(x)}/anteprima?ok=preparazione` : `${base(x)}?ok=preparazione`);
  }
}

// ------------------------------------------------------------------ anteprima e stampa

const NOMI = { stagione: "stagione", partenza: "tabella di marcia", fattore: "tabella di marcia", tappe: "tabella di marcia", risk: "riskbox", controllo: "controllo e decisione", materiale: "materiale", decisione: "controllo e decisione", pronta: "stato", nota_aggiunta: "nota su meteo o condizioni", nota_tolta: "nota tolta", partecipanti: "lista dei partecipanti", immagine_aggiunta: "cartina e foto", immagine_tolta: "immagine tolta" };
const sezioneDi = (k) => NOMI[k] || (/^(tre|luce)_/.test(k) ? "3x3" : (SEZIONI.find(([, , , campi]) => campi.some(([n]) => n === k)) || ["", k])[1].toLowerCase());

async function paginaAnteprima(c, x, p, altrui = false) {
  const { env, imp } = c, d = p.dati, chiusa = finita(x) || x.annullata;
  if (!p.versione) throw new Errore("Per questa gita non è ancora stata salvata nessuna preparazione.", 404);
  const { results: storia } = await env.DB.prepare("SELECT quando, chi, campi FROM preparazioni_storia WHERE gita = ? ORDER BY versione").bind(x.id).all();
  const [immagini, part] = await Promise.all([leggiImmagini(env, x.id), leggiLista(env, x.id)]), senza = part.lista.filter((q) => !q.emergenza).map((q) => q.nome);
  const testoCampo = (k, nome) => d[k] ? html`<h3>${nome}</h3><p class="testo">${d[k]}</p>` : "";
  const note = d.note || [], tel = contatti(imp), persone = (l) => l.map((q) => `${q.nome} ${q.telefono}`).join(" · ");
  const haTre = FILTRI.some(([f]) => d[`luce_${f}`] || FATTORI.some(([k]) => d[tre(f, k)]));
  const sua = stagione(x, d), qui = (q) => !q || q === sua, inv = sua === INVERNO, tappe = Array.isArray(d.tappe) ? d.tappe : [], m = marcia(tappe, d.partenza, d.fattore), risk = riskbox(d.risk);
  const extra = {
    marcia: () => tappe.length ? html`<table class="pr-tabella pr-marcia"><thead><tr>${["Ora", "Luogo", "Quota", "Km", "Dislivello", "Durata", "Sosta", "Note"].map((t) => html`<th scope="col">${t}</th>`)}</tr></thead><tbody>${tappe.map((t, i) => { const q = m.punti[i];
      return html`<tr>${[["Ora", q.ora], ["Luogo", t[0]], ["Quota", t[1] && `${t[1]} m`], ["Km", t[2]], ["Dislivello", [q.su && `+${q.su}`, q.giu && `−${q.giu}`].filter(Boolean).join(" ")], ["Durata", q.inizio ? "" : durata(q.minuti)], ["Sosta", t[4] && `${t[4]} min`], ["Note", t[5]]].map(([n, w]) => html`<td data-nome="${n}">${w || ""}</td>`)}</tr>`; })}</tbody></table>
      <p>${totale(m.tot)}. Fattore velocità ${d.fattore || 4}.</p>` : "",
    immagini: () => html`<div class="pr-immagini">${immagini.map((m) => figura(x, m))}</div>`,
    riskbox: () => risk ? html`<p><strong>${risk.esito}.</strong></p><ul class="pr-storia pr-materiale">${RISK.map((t, i) => html`<li>${t}: ${d.risk[i] ? RISK_SCALA[d.risk[i] - 1] : "senza risposta sicura"}</li>`)}</ul>` : "",
    condizioni: () => note.length ? NOTE.map(([k, nome]) => { const n = note.filter((q) => q.k === k); return n.length ? html`<h3>${k === "neve" && !inv ? NEVE_ESTATE : nome}</h3>${n.map((q) => html`<div class="pr-nota"><p class="muted">${ora(q.quando)} · ${q.chi}</p><p class="testo">${q.testo}</p></div>`)}` : ""; }) : "",
    "3x3": () => haTre ? html`<table class="pr-tabella"><thead><tr><td></td>${FATTORI.map(([, t]) => html`<th scope="col">${t}</th>`)}</tr></thead><tbody>${FILTRI.map(([f, nome]) => html`<tr><th scope="row">${nome}${d[`luce_${f}`] ? html`<br><span class="pr-${d[`luce_${f}`]}">${LUCI[d[`luce_${f}`]]}</span>` : ""}</th>${FATTORI.map(([k, t]) => html`<td class="testo" data-nome="${t}">${d[tre(f, k)] || "—"}</td>`)}</tr>`)}</tbody></table>` : "",
    materiale: () => d.materiale && d.materiale.length ? html`<ul class="pr-materiale">${d.materiale.filter((m) => inv || m !== VALANGHE).map((m) => html`<li>${m}</li>`)}</ul>` : "",
    emergenza: () => html`<p class="fe-numeri"><strong>Rega 1414 · Ambulanza 144 · Polizia 117 · Europeo 112</strong></p>${tel.maggiore.length ? html`<p>Evento maggiore, in quest’ordine: ${persone(tel.maggiore)}</p>` : ""}${tel.lieve.length ? html`<p>Evento lieve, a fine gita: ${persone(tel.lieve)}</p>` : ""}`,
    decisione: () => html`<ul class="pr-controllo">${CONTROLLO.map((t, i) => html`<li>${(d.controllo || []).includes(String(i)) ? "☑" : "☐"} ${t}</li>`)}</ul>${d.decisione ? html`<h3>Decisione</h3><p><strong>${d.decisione}</strong></p>` : ""}`,
  };
  const vuota = ([k, , , campi]) => !(campi.some(([n, , , , q]) => d[n] && qui(q)) || k === "marcia" && tappe.length || k === "immagini" && immagini.length || k === "riskbox" && risk || k === "decisione" && d.controllo || k === "condizioni" && note.length || k === "3x3" && haTre || k === "materiale" && d.materiale?.length || k === "decisione" && d.decisione);
  const parti = SEZIONI.filter((z) => qui(z[4])), mancano = parti.filter((z) => z[0] !== "immagini" && vuota(z)).map(([, nome]) => nome);
  return pagina(c, "Anteprima", html`
    <div class="pr-schermo">
      <p class="pr-tasti"><button type="button" class="primario" id="stampa">Stampa o salva in PDF</button>${altrui ? html` <a class="bottone bottone--chiaro" href="/gestione/sicurezza">Tutte le gite</a>` : chiusa ? "" : html` <a class="bottone bottone--chiaro" href="${base(x)}">Torna al modulo</a>`}</p>
      <label class="spunta"><input type="checkbox" id="con-foglio" checked> <span>Stampa anche il foglio d’emergenza<small>Primi passi, dati da dare ai soccorsi e protocollo da compilare: due pagine</small></span></label>
      ${part.lista.length ? html`<label class="spunta"><input type="checkbox" id="con-lista" checked> <span>Stampa anche la lista dei partecipanti<small>Con i contatti d’emergenza: tienila per te e distruggila dopo la gita</small></span></label>` : ""}
      ${chiusa ? "" : !part.lista.length ? html`<p class="nota">Manca la lista dei partecipanti con i contatti d’emergenza.</p>` : senza.length ? html`<p class="nota">Senza contatto d’emergenza: ${senza.join(", ")}.</p>` : ""}
      ${chiusa ? html`<p class="muted">La gita è finita: la preparazione si può solo leggere e stampare.</p>` : mancano.length ? html`<p class="nota">Ancora vuote: ${mancano.join(", ")}.</p>` : ""}
    </div>
    <article class="pr-foglio">
      <div class="pr-testata">${logo(env)}<span class="pr-tipo">Gita ${sua}</span></div>
      <h1>${x.titolo}</h1>
      <p class="lead">Preparazione della gita · ${quandoGita(x)}</p>
      <p class="pr-dati">${x.capigita.length > 1 ? "Capigita" : "Capogita"}: ${x.capigita.join(", ")}<br>${d.pronta ? "Preparazione pronta" : "Preparazione in corso"}, ultimo salvataggio ${ora(p.aggiornata)} (${p.chi})</p>
      ${parti.filter((s) => !vuota(s) || s[0] === "emergenza").map(([k, nome, , campi]) => html`<section class="ic-${k}"><h2>${icona(k)}${nome}</h2><div>${extra[k] ? extra[k]() : ""}${campi.filter((z) => qui(z[4])).map(([n, t]) => testoCampo(n, t))}</div></section>`)}
      <section class="ic-storia"><h2>${icona("storia")}Salvataggi</h2><ul class="pr-storia">${storia.map((s) => html`<li>${ora(s.quando)}, ${s.chi}: ${[...new Set(Object.keys(JSON.parse(s.campi)).map(sezioneDi))].join(", ")}</li>`)}</ul></section>
      <p class="muted">Stampato dall’area riservata del CAS Ticino il ${dataCh(oggi())}.</p>
    </article>
    ${part.lista.length ? html`<aside class="fe ic-emergenza" id="partecipanti" aria-label="Partecipanti e contatti d’emergenza"><div class="fe-testa"><h2>${icona("gruppo")}Partecipanti</h2>${logo(env)}</div>
      <p><strong>${x.titolo}</strong>, ${quandoGita(x)} · ${part.lista.length === 1 ? "1 persona" : `${part.lista.length} persone`}</p>
      <table class="pr-tabella pr-contatti"><thead><tr><th scope="col">Nome</th><th scope="col">Telefono</th><th scope="col">Contatto d’emergenza</th></tr></thead><tbody>${part.lista.map((q) => html`<tr><td data-nome="Nome"><strong>${q.nome}</strong>${guidata({ nome: q.nome }, x.capigita) ? " (capogita)" : ""}</td>
        <td data-nome="Telefono">${q.telefono ? chiama(q.telefono) : "—"}</td><td data-nome="Contatto d’emergenza">${q.emergenza ? chiama(q.emergenza) : html`<strong class="pr-manca">manca</strong>`}</td></tr>`)}</tbody></table>
      <p class="muted">Lista del ${ora(part.quando)} (${part.chi}). Dati personali: solo per la gita e per un’emergenza. Nell’area si cancella ${CONSERVA_PARTECIPANTI} giorni dopo la gita.</p></aside>` : ""}
    ${FOGLIO(inv, logo(env))}`, 200, { script: `const conLista = document.getElementById("con-lista"); if (conLista) conLista.onchange = () => { document.getElementById("partecipanti").hidden = !conLista.checked; }; document.getElementById("stampa").onclick = () => print(); document.getElementById("con-foglio").onchange = (e) => { document.getElementById("foglio").hidden = !e.target.checked; };`, stile: STILE() });
}

// una funzione: i file si importano a vicenda e lo stile dei contatti può non essere ancora pronto
const STILE = () => `${STILE_CONTATTI}${STILE_FOGLIO}
#preparazione:has([name=stagione][value=estiva]:checked) .solo-invernale,#preparazione:has([name=stagione][value=invernale]:checked) .solo-estiva{display:none!important}
.pr-stagione{margin:0}.pr-stagione .spunta{display:inline-flex;width:auto;margin:0 24px 0 0}#preparazione .sezioni{margin:0}
.pr-tappa{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px 10px;padding:14px 16px;background:var(--surface);border-radius:var(--r)}.pr-tappa[hidden],#altra-tappa[hidden]{display:none}
.pr-tappa label{align-content:end;font-size:14px}.pr-tappa label:first-of-type,.pr-tappa label:nth-of-type(6),.pr-tappa output{grid-column:1/-1}.pr-tappa output{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}.pr-tappa output:empty{display:none}
#altra-tappa{justify-self:start}.pr-totale{font-weight:650}.pr-totale:empty{display:none}
.pr-risk fieldset{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 16px;align-items:center;margin:0;padding:8px 0;border:0;border-bottom:1px solid var(--line)}.pr-risk legend{float:left;padding:0;font-size:15px;font-weight:550}
.pr-scala{display:flex;align-items:center}.pr-scala>span{display:flex;flex:1;justify-content:space-between;gap:4px;padding:4px 6px;border-radius:var(--r-s);background:linear-gradient(90deg,#7DBB8D,#F6E3C2 50%,#EE8A7F)}.pr-scala input{width:28px;min-height:28px;height:28px;margin:0;accent-color:var(--ink)}.pr-vuoto{display:flex;align-items:center;gap:4px;width:auto;margin-left:14px;font-size:14px;white-space:nowrap}.pr-scala .pr-vuoto input{width:18px;min-height:18px;height:18px}
.pr-problemi .spunta{display:inline-flex;width:auto;margin:0 18px 8px 0}.pr-luce{margin-top:10px;max-width:340px}.pr-controllo{list-style:none;padding:0}
.pr-verde,.pr-giallo,.pr-rosso{display:inline-block;margin-top:4px;padding-left:8px;border-left:5px solid #2F7A4A;font-weight:550}.pr-giallo{border-color:#E0A800}.pr-rosso{border-color:var(--accent)}
.pr-marcia{table-layout:auto!important}.pr-marcia td:not(:nth-child(2),:nth-child(8)){white-space:nowrap}.pr-schermo{margin-bottom:40px}.pr-materiale{columns:2 220px;column-gap:32px}.pr-materiale li{break-inside:avoid}
@media print{.pr-schermo{margin:0}.pr-tabella:not(.pr-marcia){break-inside:avoid}}
#preparazione{max-width:none;gap:clamp(28px,4vw,52px)}
#preparazione>section{width:100%;margin:0}
.pr-campi{display:grid;gap:18px;min-width:0}.pr-campi>p,.pr-campi h3{margin:0}
#preparazione label small{display:block;font-size:14px;font-weight:400;line-height:1.4;color:var(--muted)}
.pr-link{display:flex;flex-wrap:wrap;gap:6px 18px}
.pr-nota{padding:12px 16px;background:var(--surface);border-radius:var(--r)}.pr-nota p{margin:0}.pr-nota .spunta{margin-top:10px;font-size:14px}
.pr-nota+.pr-nota{margin-top:10px}.pr-campi .pr-nota+.pr-nota{margin-top:-8px}
.pr-filtro{width:100%}.pr-tre{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px}.pr-tre label{align-content:start}@supports (grid-template-rows:subgrid){.pr-tre{row-gap:0}.pr-tre label{display:grid;grid-row:span 4;grid-template-rows:subgrid;margin-bottom:12px}}
.pr-intanto{padding:10px 14px;border-left:4px solid var(--accent);background:var(--surface);font-weight:400}
.pr-salva{position:sticky;bottom:0;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;width:100%;padding:14px 0;background:var(--bg);border-top:1px solid var(--line-strong)}
.pr-salva .spunta{width:auto;margin-right:auto}
.pr-immagini{display:grid;gap:22px}.pr-immagini figure{margin:0}.pr-immagini img{display:block;max-width:100%;max-height:80vh;width:auto;height:auto;border:1px solid var(--line);border-radius:var(--r)}.pr-immagini figcaption{margin-top:8px;font-size:15px;color:var(--muted)}
.pr-campi .pr-immagini{grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}.pr-campi .pr-immagini img{max-height:260px}.pr-campi .pr-immagini .spunta{margin-top:10px;font-size:14px}.pr-nuova[hidden]{display:none}
.pr-lista,.pr-persone{display:grid;gap:12px}.pr-lista>p{margin:0}.pr-lista>button{justify-self:start}.pr-esito{font-weight:600}.pr-esito:empty,.pr-persone:empty{display:none}.pr-manca{color:var(--accent)}.pr-contatti a{white-space:nowrap}.pr-contatti th:first-child{width:32%}.pr-contatti th:nth-child(2){width:22%}.pr-contatti tr>:first-child{padding-left:8px}
.pr-persona{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.8fr) minmax(0,1.4fr) auto;gap:8px 10px;align-items:end;padding:12px 14px;background:var(--surface);border-radius:var(--r)}.pr-persona label{font-size:14px}
.pr-tasti{display:flex;flex-wrap:wrap;gap:10px}
.pr-testata{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:28px;padding-bottom:14px;border-bottom:3px solid var(--accent)}
.pr-tipo{padding:5px 12px;border-radius:var(--r-s);background:var(--accent);color:#fff;font-size:14px;font-weight:650}
.pr-foglio{print-color-adjust:exact;-webkit-print-color-adjust:exact}.pr-foglio h2{display:flex;align-items:center;gap:12px}.pr-foglio section h3{color:var(--c)}
.pr-foglio thead :is(th,td){background:var(--t);color:var(--c)}.pr-foglio tr>:first-child{padding-left:10px}.pr-foglio .pr-nota{background:var(--t)}.pr-foglio .pr-nota+h3{margin-top:14px}
.pr-foglio h1{font-size:clamp(28px,3.4vw,44px);margin-bottom:12px}.pr-foglio h3{margin:0 0 4px;font-size:16px}
.pr-tabella{table-layout:fixed;width:100%}.pr-tabella td,.pr-tabella th{vertical-align:top;text-align:left}
@media (max-width:600px){.pr-contatti tr>:first-child{padding-left:0}.fe .pr-contatti tbody:last-child>tr:last-child>td{border:0}.pr-persona{grid-template-columns:minmax(0,1fr)}.pr-persona button{justify-self:start}.pr-tappa{grid-template-columns:1fr 1fr}.pr-risk fieldset{grid-template-columns:minmax(0,1fr)}.pr-salva{gap:8px}.pr-salva button{flex:1;padding:0 12px;min-height:44px}.pr-salva .spunta{width:100%}
.pr-tabella thead{display:none}.pr-foglio tr>:first-child{padding-left:0}.pr-tabella :is(tr,th,td){display:block;width:auto;border:0;padding:4px 0}.pr-tabella tr{padding:8px 0;border-bottom:1px solid var(--line)}.pr-tabella td:empty{display:none}.pr-tabella td::before{content:attr(data-nome);display:block;font-weight:600}}
@media print{.pr-contatti a{color:inherit;text-decoration:none}@page{margin:14mm 15mm}
.cima,.gestione,.avviso,.crumbs,.fatto,.pr-schermo{display:none!important}
body{font-size:10.5pt;line-height:1.4}.largo{max-width:none;padding:0;margin:0}
.pr-foglio section{display:block;position:relative;margin:0 0 11pt;padding:0 0 0 32pt;border:0}.pr-foglio h2{min-height:21pt;break-inside:avoid}.pr-foglio h2 .ic{position:absolute;left:0;top:0;width:21pt;height:21pt}.pr-marcia+p{break-before:avoid}.pr-foglio .pr-marcia{margin-bottom:6pt}.pr-foglio .pr-marcia :is(td,th){padding-top:2.6pt;padding-bottom:2.6pt}.pr-testata{margin-bottom:14pt;padding-bottom:8pt}.pr-dati{padding-bottom:6pt}.pr-foglio h1{font-size:22pt}.pr-foglio h2{font-size:13pt;margin:0 0 3pt;break-after:avoid}.pr-foglio h3{font-size:10.5pt;break-after:avoid}
.pr-foglio p{margin:0 0 6pt}.pr-foglio .pr-nota p{margin:0}.pr-nota{padding:5pt 8pt;border-left:2pt solid var(--c);border-radius:0;break-inside:avoid}.pr-foglio :is(.ic-riskbox,.ic-emergenza,.ic-decisione){break-inside:avoid}.pr-immagini{display:block}.pr-immagini figure{break-inside:avoid;margin:0 0 10pt}.pr-immagini img{max-height:205mm;border-radius:4pt}.pr-immagini figcaption{margin-top:4pt;font-size:9.5pt}.pr-tabella tr{break-inside:avoid}.pr-tabella :is(td,th){font-size:9.5pt;line-height:1.35;padding:4pt 6pt 4pt 0}.pr-foglio tr>:first-child{padding-left:6pt}.pr-storia,.muted{font-size:9pt}}
`;

// ------------------------------------------------------------------ gestione (ruolo «sicurezza»)

const DAL = "2026-12-22";   // da quando c'è lo strumento: le gite di prima non contano come mancanti
const STATI = { senza: "Senza preparazione", corso: "In corso", pronta: "Pronta" };

export async function gestioneSicurezza(c) {
  const { env, url, request } = c;
  if (request.method !== "GET") throw new Errore("Richiesta non prevista.", 405);
  const passate = url.searchParams.get("vista") === "passate", filtro = url.searchParams.get("stato") || "", anno = Number(oggi().slice(0, 4)) - 1;
  const da = passate ? [DAL, `${anno}-01-01`].sort().at(-1) : piuGiorni(oggi(), -30), a = passate ? oggi() : piuGiorni(oggi(), 60);
  const [gite, { results }] = await Promise.all([giteTra(env, da, a), env.DB.prepare("SELECT gita, pronta, chi, aggiornata FROM preparazioni").all()]);
  const fatte = new Map(results.map((r) => [r.gita, r]));
  const righe = gite.filter((x) => !x.annullata && !SENZA_PREPARAZIONE.includes(x.sigla) && finita(x) === passate).map((x) => { const p = fatte.get(x.id); return { x, p, stato: !p ? "senza" : p.pronta ? "pronta" : "corso" }; });
  if (passate) righe.reverse();
  const quante = (k) => righe.filter((q) => q.stato === k).length, mostrate = Object.hasOwn(STATI, filtro) ? righe.filter((q) => q.stato === filtro) : righe;
  const via = (v, k) => `/gestione/sicurezza?${new URLSearchParams({ ...(v && { vista: "passate" }), ...(k && { stato: k }) })}`, attuale = (si) => si ? crudo(' aria-current="page"') : "";
  return pagina(c, "Sicurezza", html`
    <h1>Preparazione delle gite</h1>
    <p class="lead">Per ogni gita si vede se i capigita hanno usato il modulo di preparazione; aprila per leggere i dettagli.</p>
    <nav class="sezioni" aria-label="Periodo"><a href="${via(false, "")}"${attuale(!passate)}>Prossime</a><a href="${via(true, "")}"${attuale(passate)}>Passate</a></nav>
    <p class="pr-link"><a href="${via(passate, "")}"${attuale(!filtro)}>Tutte (${righe.length})</a>${Object.entries(STATI).map(([k, t]) => html`<a href="${via(passate, k)}"${attuale(filtro === k)}>${t} (${quante(k)})</a>`)}</p>
    ${mostrate.length ? html`<ul class="elenco">${mostrate.map(({ x, p, stato }) => html`<li><span class="lungo"><a href="/gite/${x.id}"><strong>${x.titolo}</strong></a><br><span class="muted">${quandoGita(x)} · ${x.capigita.join(", ")}${p ? ` · salvata il ${ora(p.aggiornata)} da ${p.chi}` : ""}</span></span>
      <span class="stato">${STATI[stato]}</span>${p ? html`<a href="/gite/${x.id}/preparazione/anteprima">Apri</a>` : ""}</li>`)}</ul>` : html`<p class="muted">Nessuna gita.</p>`}
    <p class="muted">${passate ? `Le gite finite dal ${dataCh(da)}` : "Le gite in corso e dei prossimi 60 giorni"}, senza quelle annullate, gli eventi, le serate del soccorso e le gite culturali. Le preparazioni si cancellano ${CONSERVA_PREPARAZIONI} mesi dopo la gita.</p>`,
    200, { stile: `${STILE()}.pr-link{margin-bottom:20px}.pr-link [aria-current]{font-weight:700;text-decoration:none}` });
}
