// Area riservata: preparazione di una gita (/gite/<numero>/preparazione), da «Le mie gite»: itinerario, alternative, meteo, neve, 3x3, gruppo, materiale,
// emergenza e decisione. Si riempie in più giorni; capogita e co-capogita aprono lo stesso modulo, uno alla volta o quasi: se intanto l'altro ha
// salvato, i campi si uniscono e solo quelli cambiati da tutti e due si chiedono di nuovo. In caso d'incidente deve poter mostrare come ci si è
// preparati: ogni salvataggio resta in «preparazioni_storia» con data, ora e nome, meteo e neve sono note datate, e dopo la gita si può solo leggere e stampare.

import { Errore, html, crudo, pagina, modulo, vai, testo, oggi, dataCh, piuGiorni } from "./comune.js";
import { gitaProgramma, gitaStorico, guidata, quandoGita, DROPTOUR_CAPIGITA } from "./programma.js";
import { contatti, STILE as STILE_CONTATTI } from "./emergenza.js";

export const CONSERVA_PREPARAZIONI = 36;   // mesi dopo la gita
export const SENZA_PREPARAZIONE = ["EVE", "SOC", "CUL"];
const MAX = 4000, NOTE = [["meteo", "Meteo"], ["neve", "Neve, valanghe e condizioni"]];

// sezione: chiave, titolo, spiegazione, campi [chiave, nome, aiuto, righe]
const SEZIONI = [
  ["itinerario", "Itinerario", "", [
    ["percorso", "Percorso previsto", "Salita e discesa, con quote ed esposizioni", 5],
    ["misure", "Dislivello, distanza e difficoltà", "", 2],
    ["orario", "Tabella di marcia", "Partenza, punti intermedi, cima, rientro", 4],
    ["passaggi", "Passaggi chiave", "Dove sta il pericolo o la difficoltà e come si affronta", 4],
    ["carta", "Carte, guide e tracce", "Fogli della carta nazionale, link a mappe e relazioni", 3],
  ]],
  ["alternative", "Alternative", "", [
    ["alternative", "Percorsi alternativi e altre mete", "Che cosa si fa se le condizioni non sono quelle previste", 4],
    ["rinuncia", "Quando si rinuncia", "Ora limite, punti di decisione, condizioni che fanno tornare indietro", 3],
    ["fuga", "Vie di fuga e ripari", "", 3],
  ]],
  ["condizioni", "Meteo e condizioni", "Aggiungi una nota ogni volta che controlli: resta con data, ora e nome, così si vede come è cambiata la situazione.", []],
  ["3x3", "3x3", "La prima riga si prepara a casa; nelle altre due scrivi che cosa controllare sul posto.", []],
  ["gruppo", "Gruppo e cordate", "Basta il nome: niente dati di salute né altre informazioni delicate.", [
    ["gruppo", "Partecipanti", "Quanti sono, livello ed esperienza", 4],
    ["cordate", "Cordate o gruppi", "Chi va con chi e chi guida", 5],
  ]],
  ["materiale", "Materiale", "Spunta quello che hai previsto per il gruppo.", [
    ["altro_materiale", "Altro materiale e chi lo porta", "", 4],
  ]],
  ["organizzazione", "Organizzazione", "", [
    ["logistica", "Ritrovo, trasporti e pernottamento", "Orari, auto, capanna, prenotazioni", 4],
  ]],
  ["emergenza", "In caso d’emergenza", "I numeri di soccorso e del comitato di crisi si aggiungono da soli nella stampa.", [
    ["soccorso", "Informazioni per i soccorsi", "Copertura telefonica, punti raggiungibili, capanne vicine", 3],
  ]],
  ["decisione", "Decisione", "La mattina della gita, o la sera prima.", [
    ["motivo", "Motivi della decisione", "", 3],
  ]],
];
const FATTORI = [["condizioni", "Condizioni"], ["terreno", "Terreno"], ["gruppo", "Fattore umano"]];
const FILTRI = [
  ["casa", "Pianificazione", ["Bollettino, meteo, innevamento, informazioni da chi è sul posto", "Pendenze, esposizioni, quote, passaggi chiave, alternative", "Chi partecipa, capacità, equipaggiamento, responsabilità"]],
  ["posto", "Sul posto", ["Corrispondono alle previsioni? Neve nuova, vento, visibilità, segnali di pericolo", "Corrisponde a quanto pianificato? Che cosa si vede, altre tracce", "Controllo del materiale, forma del giorno, altri gruppi, orario"]],
  ["pendio", "Singolo pendio o passaggio", ["Accumuli recenti, irraggiamento, visibilità", "Pendenza, forma, che cosa c’è sopra e sotto, conseguenze di una caduta", "Stanchezza, disciplina, distanze, punti di raccolta, scelta della traccia"]],
];
const DECISIONI = ["Si parte come previsto", "Si parte con una meta o un percorso alternativo", "Si rinuncia"];
const tre = (f, k) => `tre_${f}_${k}`;
const TESTI = [...SEZIONI.flatMap(([, , , campi]) => campi.map(([k]) => k)), ...FILTRI.flatMap(([f]) => FATTORI.map(([k]) => tre(f, k)))];
const CAMPI = [...TESTI, "materiale", "decisione", "pronta"];

const COMUNE = ["Farmacia", "Sacco bivacco o telo termico", "Carta e bussola o GPS", "Telefono carico e batteria di riserva", "Lampada frontale", "Kit di riparazione"];
const VALANGHE = "ARTVA, pala e sonda per tutti", CORDA = "Corda", IMBRACO = "Casco e imbracatura", GHIACCIO = "Ramponi e piccozza", CREPACCI = "Materiale per il recupero da crepaccio";
const MATERIALE = {
  SA: [VALANGHE, "Coltelli da neve", GHIACCIO, CORDA, CREPACCI], RA: [VALANGHE, "Ramponi o ramponcini"], CASC: [VALANGHE, IMBRACO, CORDA, GHIACCIO, "Viti da ghiaccio e rinvii"],
  ALP: [IMBRACO, CORDA, GHIACCIO, CREPACCI, "Protezioni e rinvii"], ARR: [IMBRACO, CORDA, "Rinvii e materiale da sosta", "Protezioni mobili"], BOU: ["Crash pad"],
  FER: [IMBRACO, "Set da ferrata", CORDA], MTB: ["Casco", "Attrezzi e camere d’aria"], COR: [VALANGHE, IMBRACO, CORDA, GHIACCIO],
};
const listaMateriale = (x) => [...(MATERIALE[x.sigla] || []), ...COMUNE];
const LINK = [["https://www.slf.ch/it/bollettino-valanghe-e-situazione-nivologica/", "Bollettino valanghe"], ["https://www.meteosvizzera.admin.ch/", "MeteoSvizzera"],
  ["https://whiterisk.ch/it", "White Risk"], ["https://map.geo.admin.ch/?lang=it", "Carta swisstopo"]];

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

export async function preparazione(c, id, anteprima) {
  const { env, io, request } = c, x = await gitaProgramma(env, id) || await gitaStorico(env, io, id);
  if (!x) throw new Errore("Gita non trovata.", 404);
  if (!guidata(io, x.capigita)) throw new Errore("La preparazione la vedono solo il capogita e il co-capogita.", 403);
  if (anteprima) return paginaAnteprima(c, x, await leggi(env, id));
  if (request.method === "POST") return salva(c, x);
  const p = await leggi(env, id);
  if (finita(x) || x.annullata) { if (p.versione) return vai(`${base(x)}/anteprima`); throw new Errore(x.annullata ? "Questa gita è annullata." : "Per questa gita non è stata salvata nessuna preparazione."); }
  return paginaModulo(c, x, p, p.dati);
}

// ------------------------------------------------------------------ modulo

function paginaModulo(c, x, p, d, conflitti = {}, nuove = {}) {
  const v = (k) => d[k] || "", ha = Object.keys(conflitti).length;
  const intanto = (k) => k in conflitti ? html`<span class="pr-intanto"><strong>Intanto ${p.chi} ha scritto:</strong> <span class="testo">${conflitti[k] || "(vuoto)"}</span></span>` : "";
  const campo = ([k, nome, aiuto, righe]) => html`<label>${nome}${aiuto ? html`<small>${aiuto}</small>` : ""} <textarea name="${k}" rows="${righe}" maxlength="${MAX}">${v(k)}</textarea>${intanto(k)}</label>`;
  const note = d.note || [], spunte = Array.isArray(d.materiale) ? d.materiale : [];
  const dentro = {
    condizioni: () => html`<p class="pr-link">${LINK.map(([u, n]) => html`<a href="${u}" rel="noopener" target="_blank">${n}</a>`)}</p>
      ${NOTE.map(([k, nome]) => html`<h3>${nome}</h3>
      ${note.filter((n) => n.k === k).map((n) => html`<div class="pr-nota"><p class="muted">${ora(n.quando)} · ${n.chi}</p><p class="testo">${n.testo}</p>
        <label class="spunta"><input type="checkbox" name="togli" value="${n.id}"> <span>Togli questa nota</span></label></div>`)}
      <label>Nuova nota${k === "neve" ? html`<small>Grado di pericolo, quote ed esposizioni, problema valanghivo, stato di neve, ghiacciaio o roccia, fonte</small>` : html`<small>Previsione, vento, zero termico, evoluzione, fonte</small>`} <textarea name="nuova_${k}" rows="4" maxlength="${MAX}">${nuove[k] || ""}</textarea></label>`)}`,
    "3x3": () => FILTRI.map(([f, nome, aiuti]) => html`<fieldset class="scegli pr-filtro"><legend>${nome}</legend><div class="pr-tre">${FATTORI.map(([k, t], i) => campo([tre(f, k), t, aiuti[i], 5]))}</div></fieldset>`),
    gruppo: () => html`<p><a href="${DROPTOUR_CAPIGITA}" rel="noopener" target="_blank">Iscritti su Droptour</a></p>`,
    materiale: () => html`<fieldset class="scegli"><legend class="nascosto">Materiale previsto</legend>${listaMateriale(x).map((m) => html`<label class="spunta"><input type="checkbox" name="materiale" value="${m}"${spunte.includes(m) ? crudo(" checked") : ""}> <span>${m}</span></label>`)}${intanto("materiale")}</fieldset>
      <p><a href="/materiale-gite${x.dal >= piuGiorni(oggi(), 7) ? `?gita=${x.id}` : ""}" target="_blank">Chiedi materiale della sezione</a></p>`,
    decisione: () => html`<label>Decisione <select name="decisione"><option value="">Ancora da prendere</option>${DECISIONI.map((t) => html`<option${v("decisione") === t ? crudo(" selected") : ""}>${t}</option>`)}</select>${intanto("decisione")}</label>`,
  };
  return pagina(c, "Prepara la gita", html`
    <h1>Prepara la gita</h1>
    <p class="lead"><a href="/gite/${x.id}">${x.titolo}</a>, ${quandoGita(x)}</p>
    <p class="muted">${p.versione ? `Ultimo salvataggio: ${ora(p.aggiornata)}, ${p.chi}. ` : ""}${x.capigita.length > 1 ? `Lo stesso modulo lo aprono tutti i capigita: ${x.capigita.join(", ")}. ` : ""}Compila quello che serve, anche in più giorni; fino alla fine della gita puoi riprendere e aggiornare.</p>
    ${ha ? html`<p class="errore" role="alert">Mentre scrivevi, ${p.chi} ha salvato e ha cambiato gli stessi campi. Il resto è salvato: controlla i campi segnati, tieni quello che serve e salva di nuovo.</p>` : ""}
    <nav class="sezioni" aria-label="Sezioni">${SEZIONI.map(([k, nome]) => html`<a href="#s-${k}">${nome}</a>`)}</nav>
    <form method="post" action="${base(x)}" id="preparazione"${ha ? crudo(' data-aperta="1"') : ""}>
      <input type="hidden" name="versione" value="${p.versione}">
      ${SEZIONI.map(([k, nome, spiega, campi]) => html`<section id="s-${k}"><h2>${nome}</h2><div class="pr-campi">
        ${spiega ? html`<p class="muted">${spiega}</p>` : ""}${dentro[k] ? dentro[k]() : ""}${campi.map(campo)}</div></section>`)}
      <div class="pr-salva">
        <label class="spunta"><input type="checkbox" name="pronta" value="1"${d.pronta ? crudo(" checked") : ""}> <span>Preparazione pronta</span></label>
        <button class="primario" name="azione" value="salva">Salva</button> <button name="azione" value="anteprima">Salva e apri l’anteprima</button>
      </div>
    </form>`, ha ? 409 : 200, { script: SCRIPT, stile: STILE() });
}

// avverte chi chiude la pagina con testo non salvato
const SCRIPT = `(() => { const f = document.getElementById("preparazione"); let aperta = !!f.dataset.aperta;
f.addEventListener("input", () => { aperta = true; }); f.addEventListener("submit", () => { aperta = false; });
addEventListener("beforeunload", (e) => { if (aperta) e.preventDefault(); }); })();`;

async function salva(c, x) {
  const { env, io } = c;
  if (finita(x) || x.annullata) throw new Errore("La gita è finita o annullata: la preparazione non si può più cambiare.", 409);
  const f = await modulo(c, 6e5), da = Number(f.get("versione")) || 0;
  const mio = Object.fromEntries(TESTI.map((k) => [k, testo(f.get(k), MAX, true)]));
  mio.materiale = listaMateriale(x).filter((m) => f.getAll("materiale").includes(m));
  if (!mio.materiale.length) mio.materiale = "";
  mio.decisione = DECISIONI.includes(f.get("decisione")) ? f.get("decisione") : "";
  mio.pronta = f.get("pronta") === "1" ? "1" : "";
  const nuove = Object.fromEntries(NOTE.map(([k]) => [k, testo(f.get(`nuova_${k}`), MAX, true)])), togli = f.getAll("togli").map(Number);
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
      if (altri.has(k)) conflitti[k] = Array.isArray(p.dati[k]) ? p.dati[k].join(", ") : p.dati[k] || "";
      else cambi[k] = d[k] = mio[k];
    }
    const quando = new Date().toISOString(), tolte = (d.note || []).filter((n) => togli.includes(n.id)), rimaste = (d.note || []).filter((n) => !togli.includes(n.id));
    let id = d.ultima_nota || 0;
    const aggiunte = NOTE.filter(([k]) => nuove[k]).map(([k]) => ({ id: ++id, k, testo: nuove[k], quando, chi: io.nome }));
    if (tolte.length || aggiunte.length) { d.note = [...rimaste, ...aggiunte]; d.ultima_nota = id; }
    if (aggiunte.length) cambi.nota_aggiunta = aggiunte;
    if (tolte.length) cambi.nota_tolta = tolte;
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
        ]);
      } catch (e) {
        if (volta < 2 && /UNIQUE|constraint/i.test(e.message)) continue;
        throw e;
      }
    }
    if (Object.keys(conflitti).length) return paginaModulo(c, x, { ...ultimo, versione }, { ...d, ...Object.fromEntries(Object.keys(conflitti).map((k) => [k, mio[k]])) }, conflitti);
    return vai(f.get("azione") === "anteprima" ? `${base(x)}/anteprima?ok=preparazione` : `${base(x)}?ok=preparazione`);
  }
}

// ------------------------------------------------------------------ anteprima e stampa

const NOMI = { materiale: "materiale", decisione: "decisione", pronta: "stato", nota_aggiunta: "nota su meteo o condizioni", nota_tolta: "nota tolta" };
const sezioneDi = (k) => NOMI[k] || (k.startsWith("tre_") ? "3x3" : (SEZIONI.find(([, , , campi]) => campi.some(([n]) => n === k)) || ["", k])[1].toLowerCase());

async function paginaAnteprima(c, x, p) {
  const { env, imp } = c, d = p.dati, chiusa = finita(x) || x.annullata;
  if (!p.versione) throw new Errore("Per questa gita non è ancora stata salvata nessuna preparazione.", 404);
  const { results: storia } = await env.DB.prepare("SELECT quando, chi, campi FROM preparazioni_storia WHERE gita = ? ORDER BY versione").bind(x.id).all();
  const testoCampo = (k, nome) => d[k] ? html`<h3>${nome}</h3><p class="testo">${d[k]}</p>` : "";
  const note = d.note || [], tel = contatti(imp), persone = (l) => l.map((q) => `${q.nome} ${q.telefono}`).join(" · ");
  const haTre = FILTRI.some(([f]) => FATTORI.some(([k]) => d[tre(f, k)]));
  const extra = {
    condizioni: () => note.length ? NOTE.map(([k, nome]) => { const n = note.filter((q) => q.k === k); return n.length ? html`<h3>${nome}</h3>${n.map((q) => html`<div class="pr-nota"><p class="muted">${ora(q.quando)} · ${q.chi}</p><p class="testo">${q.testo}</p></div>`)}` : ""; }) : "",
    "3x3": () => haTre ? html`<table class="pr-tabella"><thead><tr><td></td>${FATTORI.map(([, t]) => html`<th scope="col">${t}</th>`)}</tr></thead><tbody>${FILTRI.map(([f, nome]) => html`<tr><th scope="row">${nome}</th>${FATTORI.map(([k, t]) => html`<td class="testo" data-nome="${t}">${d[tre(f, k)] || "—"}</td>`)}</tr>`)}</tbody></table>` : "",
    materiale: () => d.materiale && d.materiale.length ? html`<ul>${d.materiale.map((m) => html`<li>${m}</li>`)}</ul>` : "",
    emergenza: () => html`<p><strong>Rega 1414 · Ambulanza 144 · Europeo 112</strong></p>${tel.maggiore.length ? html`<p>Evento maggiore, in quest’ordine: ${persone(tel.maggiore)}</p>` : ""}${tel.lieve.length ? html`<p>Evento lieve, a fine gita: ${persone(tel.lieve)}</p>` : ""}`,
    decisione: () => d.decisione ? html`<p><strong>${d.decisione}</strong></p>` : "",
  };
  const vuota = ([k, , , campi]) => !(campi.some(([n]) => d[n]) || k === "condizioni" && note.length || k === "3x3" && haTre || k === "materiale" && d.materiale?.length || k === "decisione" && d.decisione);
  const mancano = SEZIONI.filter(vuota).map(([, nome]) => nome);
  return pagina(c, "Anteprima", html`
    <div class="pr-schermo">
      <p class="pr-tasti"><button type="button" class="primario" id="stampa">Stampa o salva in PDF</button>${chiusa ? "" : html` <a class="bottone bottone--chiaro" href="${base(x)}">Torna al modulo</a>`}</p>
      ${chiusa ? html`<p class="muted">La gita è finita: la preparazione si può solo leggere e stampare.</p>` : mancano.length ? html`<p class="nota">Ancora vuote: ${mancano.join(", ")}.</p>` : ""}
    </div>
    <article class="pr-foglio">
      <h1>${x.titolo}</h1>
      <p class="lead">Preparazione della gita · ${quandoGita(x)}</p>
      <p>${x.capigita.length > 1 ? "Capigita" : "Capogita"}: ${x.capigita.join(", ")}<br>${d.pronta ? "Preparazione pronta" : "Preparazione in corso"}, ultimo salvataggio ${ora(p.aggiornata)} (${p.chi})</p>
      ${SEZIONI.filter((s) => !vuota(s) || s[0] === "emergenza").map(([k, nome, , campi]) => html`<section><h2>${nome}</h2><div>${k === "decisione" || k === "materiale" || k === "condizioni" || k === "3x3" || k === "emergenza" ? extra[k]() : ""}${campi.map(([n, t]) => testoCampo(n, t))}</div></section>`)}
      <section><h2>Salvataggi</h2><ul class="pr-storia">${storia.map((s) => html`<li>${ora(s.quando)}, ${s.chi}: ${[...new Set(Object.keys(JSON.parse(s.campi)).map(sezioneDi))].join(", ")}</li>`)}</ul></section>
      <p class="muted">Stampato dall’area riservata del CAS Ticino il ${dataCh(oggi())}.</p>
    </article>`, 200, { script: `document.getElementById("stampa").onclick = () => print();`, stile: STILE() });
}

// una funzione: i file si importano a vicenda e lo stile dei contatti può non essere ancora pronto
const STILE = () => `${STILE_CONTATTI}
#preparazione{max-width:none;gap:clamp(28px,4vw,52px)}
#preparazione>section{width:100%;margin:0}
.pr-campi{display:grid;gap:18px;min-width:0}.pr-campi>p,.pr-campi h3{margin:0}
#preparazione label small{display:block;font-size:14px;font-weight:400;line-height:1.4;color:var(--muted)}
.pr-link{display:flex;flex-wrap:wrap;gap:6px 18px}
.pr-nota{padding:12px 16px;background:var(--surface);border-radius:var(--r)}.pr-nota p{margin:0}.pr-nota .spunta{margin-top:10px;font-size:14px}
.pr-nota+.pr-nota{margin-top:10px}.pr-campi .pr-nota+.pr-nota{margin-top:-8px}
.pr-filtro{width:100%}.pr-tre{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px}.pr-tre label{align-content:end}
.pr-intanto{padding:10px 14px;border-left:4px solid var(--accent);background:var(--surface);font-weight:400}
.pr-salva{position:sticky;bottom:0;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;width:100%;padding:14px 0;background:var(--bg);border-top:1px solid var(--line-strong)}
.pr-salva .spunta{width:auto;margin-right:auto}
.pr-tasti{display:flex;flex-wrap:wrap;gap:10px}
.pr-foglio h1{font-size:clamp(28px,3.4vw,44px);margin-bottom:12px}.pr-foglio h3{margin:0 0 4px;font-size:16px}
.pr-tabella{table-layout:fixed;width:100%}.pr-tabella td,.pr-tabella th{vertical-align:top;text-align:left}
@media (max-width:600px){.pr-salva{gap:8px}.pr-salva button{flex:1;padding:0 12px;min-height:44px}.pr-salva .spunta{width:100%}
.pr-tabella thead{display:none}.pr-tabella :is(tr,th,td){display:block;width:auto;border:0;padding:4px 0}.pr-tabella td::before{content:attr(data-nome);display:block;font-weight:600}}
@media print{@page{margin:16mm}
.cima,.gestione,.avviso,.crumbs,.fatto,.pr-schermo{display:none!important}
body{font-size:10.5pt;line-height:1.4}.largo{max-width:none;padding:0;margin:0}
.pr-foglio section{display:block;margin:0 0 14pt;padding:0;border:0}.pr-foglio h1{font-size:20pt}.pr-foglio h2{font-size:13pt;margin:0 0 5pt;break-after:avoid}.pr-foglio h3{font-size:10.5pt;break-after:avoid}
.pr-foglio p{margin:0 0 6pt}.pr-nota{padding:0 0 0 8pt;background:none;border-left:2pt solid #999;border-radius:0;break-inside:avoid}.pr-tabella tr{break-inside:avoid}.pr-tabella :is(td,th){font-size:9.5pt;line-height:1.35;padding:4pt 6pt 4pt 0}.pr-storia,.muted{font-size:9pt}}
`;
