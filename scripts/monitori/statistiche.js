// Area riservata: statistiche del programma gite (Gestione › Gite › Statistiche, ruoli in RUOLI_STATISTICHE).
// Rifà la vecchia dashboard (fole89.github.io/CAS) senza dati personali: solo le gite e i nomi dei capigita.
// I dati sono nella tabella storico_gite: le gite 2017–2027 importate una volta dalla vecchia dashboard, poi ogni notte
// copiaProgramma() (programma.js) aggiunge e aggiorna quelle di Droptour. Non si cancellano: servono gli anni passati.
// Tutto è calcolato qui a ogni richiesta (poche migliaia di gite) e mostrato senza JavaScript: grafici a barre in HTML.

import { Errore, html, crudo, pagina, oggi, dataCh, testo } from "./comune.js";
import { chiave, giorniGita, DROPTOUR } from "./programma.js";
import { capigitaSito } from "./proposte.js";
import { xlsx } from "./xlsx.js";

const VIA = "/gestione/statistiche";
// chi le vede: chi fa il programma e chi segue capigita, formazione e rimborsi (giorni di gita per le regole dei rimborsi)
export const RUOLI_STATISTICHE = ["programma", "amministrazione", "formazione", "rimborsi"];
const ANNI_CAPIGITA = 6;             // colonne della vista Capigita: l'anno scelto e i 5 prima
const INATTIVO = 3;                  // anni senza gite (l'anno scelto compreso) per contare come inattivo
const SOLO_SOCCORSO = 0.9;           // parte di attività di soccorso da cui chi non è sul sito è «Soccorso» e non aiuto capogita
const NON_GUIDANO = ["aiuto", "soccorso"];   // ruoli di capigita.json che da soli non chiedono di guidare gite
const RUOLI = { estivo: "Estivo", invernale: "Invernale", arrampicata: "Arrampicata", escursionismo: "Escursionismo", seniori: "Seniori",
  aiuto: "Aiuto capogita", soccorso: "Soccorso alpino" };   // come RUOLI_CAPIGITA in redazione.js
// non negli elenchi delle persone (le loro gite contano comunque): capigita che non ci sono più e capigita che non sono persone
const ESCLUSI = ["Stefano Larghi", "Michela Albisetti", "Comitato CAS Ticino", "Segretariato Seniori"].map(chiave);
const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
const STATI = { annullata: "Annullata", completa: "Completa", "nuova data": "Nuova data" };

// durata: quella scritta da Droptour nelle gite importate («Sera», «2 Giorni»), altrimenti dalle date
const giorni = (x) => /^(sera|mattino|pomeriggio)$/i.test(x.durata || "") ? 0.5 : Math.abs(parseInt(x.durata, 10)) || giorniGita(x);
const leggi = (x) => ({ ...x, gruppi: JSON.parse(x.gruppi), capigita: JSON.parse(x.capigita), anno: x.dal.slice(0, 4), giorni: giorni(x) });
const annullata = (x) => x.stato === "annullata";
const soccorso = (x) => x.sigla === "SOC";
const quando = (x) => x.al && x.al !== x.dal ? `${dataCh(x.dal)} – ${dataCh(x.al)}` : dataCh(x.dal);
const numero = (n) => Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
const conta = (righe, k) => { const m = new Map(); for (const x of righe) for (const v of [].concat(k(x))) if (v !== "" && v != null) m.set(v, (m.get(v) || 0) + 1); return m; };
const ordinate = (m) => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));

// ------------------------------------------------------------------ filtri

function filtri(url, righe) {
  const q = (k, n = 40) => testo(url.searchParams.get(k), n);
  const anni = [...new Set(righe.map((x) => x.anno))].sort().reverse();
  const a = q("anno", 4);
  return {
    anni, anno: a === "tutti" ? "" : anni.includes(a) ? a : anni[0] || oggi().slice(0, 4),   // di base l'ultimo anno con gite
    tipo: q("tipo", 10), gruppo: q("gruppo"), cerca: q("cerca", 60), soccorso: url.searchParams.get("soccorso") === "1",
  };
}

// le gite che passano i filtri; conAnno false: tutti gli anni (andamento, capigita)
const scelte = (righe, f, conAnno = true) => righe.filter((x) => (f.soccorso || !soccorso(x)) && (!conAnno || !f.anno || x.anno === f.anno)
  && (!f.tipo || x.sigla === f.tipo) && (!f.gruppo || x.gruppi.includes(f.gruppo) || x.gruppi.includes("Tutti")));   // come sul sito (gite.js)

const parametri = (f, vista, altro = {}) => new URLSearchParams(Object.entries({ vista, anno: f.anno || "tutti", tipo: f.tipo, gruppo: f.gruppo,
  soccorso: f.soccorso ? "1" : "", cerca: f.cerca, ...altro }).filter(([, v]) => v)).toString();

const sel = (nome, voci, v, primo) => html`<select name="${nome}">${primo ? html`<option value="${primo[0]}">${primo[1]}</option>` : ""}${voci.map(([k, t]) => html`
    <option value="${k}"${k === v ? crudo(" selected") : ""}>${t}</option>`)}</select>`;

// altri: filtri propri della vista (Capigita: ruolo e stato al posto di anno, tipo e gruppo)
function moduloFiltri(f, vista, righe, { anno = true, tutti = true, cerca = false, altri = null } = {}) {
  const tipi = altri ? [] : ordinate(conta(righe, (x) => x.sigla)).map(([s]) => [s, righe.find((x) => x.sigla === s).tipo || s]).sort((a, b) => a[1].localeCompare(b[1]));
  const gruppi = altri ? [] : [...conta(righe, (x) => x.gruppi).keys()].filter((g) => g !== "Tutti").sort();   // «Tutti» di Droptour: aperte a tutti i gruppi
  return html`<form class="filtri" method="get" action="${VIA}"><input type="hidden" name="vista" value="${vista}">
    ${anno ? html`<label>Anno ${sel("anno", f.anni.map((a) => [a, a]), f.anno, tutti ? ["tutti", "Tutti gli anni"] : null)}</label>` : ""}
    ${altri || html`<label>Tipo ${sel("tipo", tipi, f.tipo, ["", "Tutti"])}</label>
    <label>Gruppo ${sel("gruppo", gruppi.map((g) => [g, g]), f.gruppo, ["", "Tutti"])}</label>`}
    ${cerca ? html`<label>Gita o capogita <input type="search" name="cerca" value="${f.cerca}" maxlength="60"></label>` : ""}
    <label class="spunta"><input type="checkbox" name="soccorso" value="1"${f.soccorso ? crudo(" checked") : ""}> <span>Con il Soccorso</span></label>
    <button class="mostra">Mostra</button>
  </form>`;
}

// ------------------------------------------------------------------ grafici: barre in una tabella, leggibili anche senza colori

function barre(titolo, voci, { nota = "", formato = numero } = {}) {
  const max = Math.max(0, ...voci.map(([, n]) => n));
  return html`<figure class="grafico"><figcaption>${titolo}</figcaption>
    ${voci.length ? html`<table class="barre"><tbody>${voci.map(([e, n]) => html`
      <tr><th scope="row">${e}</th><td><span class="barra" style="--v:${max ? n / max : 0}"></span><span class="n">${formato(n)}</span></td></tr>`)}</tbody></table>`
    : html`<p class="muted">Nessuna gita.</p>`}
    ${nota ? html`<p class="muted">${nota}</p>` : ""}</figure>`;
}

const cifre = (voci) => html`<ul class="cifre">${voci.map(([n, e, sotto]) => html`<li><strong>${n}</strong><span>${e}</span>${sotto ? html`<small>${sotto}</small>` : ""}</li>`)}</ul>`;

const capigitaDi = (righe) => conta(righe.filter((x) => !annullata(x)), (x) => [...new Set(x.capigita.map((n) => n.trim()).filter(Boolean))]);

function durate(righe) {
  const fasce = [["Mezza giornata o sera", (g) => g < 1], ["1 giorno", (g) => g === 1], ["2 giorni", (g) => g === 2], ["3–4 giorni", (g) => g >= 3 && g <= 4], ["5 giorni o più", (g) => g >= 5]];
  return fasce.map(([e, ok]) => [e, righe.filter((x) => ok(x.giorni)).length]).filter(([, n]) => n);
}

// ------------------------------------------------------------------ viste

function panoramica(c, righe, f) {
  const sel = scelte(righe, f), fatte = sel.filter((x) => !annullata(x)), corsi = fatte.filter((x) => x.sigla === "COR").length;
  const capi = capigitaDi(sel), conIscritti = fatte.filter((x) => x.iscritti != null);
  const iscritti = conIscritti.reduce((s, x) => s + x.iscritti, 0), conPosti = conIscritti.filter((x) => x.posti > 0);
  const occupati = conPosti.length ? Math.round(100 * conPosti.reduce((s, x) => s + Math.min(x.iscritti, x.posti), 0) / conPosti.reduce((s, x) => s + x.posti, 0)) : null;
  const periodo = f.anno || `${f.anni.at(-1)}–${f.anni[0]}`;
  return html`
    ${moduloFiltri(f, "", righe)}
    ${cifre([
      [fatte.length, `Attività ${periodo}`, `${sel.length - fatte.length} annullate`],
      [fatte.length - corsi, "Gite e altre attività"], [corsi, "Corsi"],
      [numero(fatte.reduce((s, x) => s + x.giorni, 0)), "Giorni di attività"],
      [capi.size, "Capigita con almeno una gita"],
      ...(conIscritti.length ? [[iscritti, "Iscritti", occupati != null ? `${occupati}% dei posti, dove c’è un limite` : ""]] : []),
    ])}
    <div class="grafici">
      ${barre("Tipologie di attività", ordinate(conta(fatte, (x) => x.tipo || x.sigla)))}
      ${barre("Distribuzione mensile", MESI.map((m, i) => [m, fatte.filter((x) => +x.dal.slice(5, 7) === i + 1).length]))}
      ${barre("Gruppi", ordinate(conta(fatte, (x) => x.gruppi)), { nota: "Una gita aperta a più gruppi conta per ognuno." })}
      ${barre("Durata", durate(fatte))}
      ${barre("Condizione fisica richiesta", [...conta(fatte, (x) => x.cond)].sort())}
      ${barre("Difficoltà tecnica (le 12 più usate)", ordinate(conta(fatte, (x) => x.tecn)).slice(0, 12))}
      ${barre("I 15 capigita con più attività", ordinate(capi).slice(0, 15), { nota: "Anche come co-capogita; senza le gite annullate." })}
    </div>
    ${conIscritti.length && conIscritti.length < fatte.length ? html`<p class="muted">Gli iscritti ci sono solo per le gite copiate da Droptour dal dicembre 2026.</p>` : ""}`;
}

function andamento(c, righe, f) {
  const sel = scelte(righe, f, false), anni = [...f.anni].reverse();
  const gruppi = Map.groupBy(sel, (x) => x.anno), perAnno = (k) => anni.map((a) => [a, k(gruppi.get(a) || [])]);
  const perTipo = conta(sel.filter((x) => !annullata(x)), (x) => `${x.anno}|${x.tipo || x.sigla}`);   // una passata sola per la tabella
  const tipi = ordinate(conta(sel.filter((x) => !annullata(x)), (x) => x.tipo || x.sigla)).map(([t]) => t);
  return html`
    ${moduloFiltri(f, "anni", righe, { anno: false })}
    <div class="grafici">
      ${barre("Attività per anno", perAnno((r) => r.filter((x) => !annullata(x)).length), { nota: "Senza le annullate." })}
      ${barre("Giorni di attività per anno", perAnno((r) => r.filter((x) => !annullata(x)).reduce((s, x) => s + x.giorni, 0)))}
      ${barre("Capigita con almeno una gita, per anno", perAnno((r) => capigitaDi(r).size))}
      ${barre("Annullate per anno", perAnno((r) => r.length ? Math.round(100 * r.filter(annullata).length / r.length) : 0), { formato: (n) => `${n}%` })}
    </div>
    <section class="piena"><h2>Tipologie per anno</h2>
      <div class="scorre" tabindex="0" role="region" aria-label="Tipologie per anno"><table class="totali tipi-anni">
        <thead><tr><th scope="col">Tipo</th>${anni.map((a) => html`<th scope="col">${a}</th>`)}</tr></thead>
        <tbody>${tipi.map((t) => html`<tr><th scope="row">${t}</th>${anni.map((a) => html`<td>${perTipo.get(`${a}|${t}`) || ""}</td>`)}</tr>`)}</tbody>
      </table></div>
    </section>`;
}

const cercate = (righe, f) => {
  const parole = f.cerca.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/).filter(Boolean);
  const piatto = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return scelte(righe, f).filter((x) => parole.every((p) => piatto(`${x.titolo} ${x.capigita.join(" ")}`).includes(p)))
    .sort((a, b) => a.dal.localeCompare(b.dal) || a.id - b.id);
};

function lista(c, righe, f) {
  const elenco = cercate(righe, f);
  const difficolta = (x) => [x.cond, x.tecn].filter(Boolean).join(" · ");
  const posti = (x) => x.iscritti != null ? `${x.iscritti}${x.posti ? ` / ${x.posti}` : ""}` : x.posti ? `– / ${x.posti}` : "";
  return html`
    ${moduloFiltri(f, "gite", righe, { cerca: true })}
    <p>${elenco.length === 1 ? "1 gita" : `${elenco.length} gite`}. <a href="${VIA}/gite.xlsx?${parametri(f, "gite")}">Scarica in Excel</a></p>
    ${elenco.length ? html`<div class="scorre larga" tabindex="0" role="region" aria-label="Gite"><table class="gite">
      <thead><tr><th scope="col">Data</th><th scope="col">Gita</th><th scope="col">Tipo</th><th scope="col">Gruppi</th><th scope="col">Capigita</th><th scope="col">Difficoltà</th><th scope="col">Iscritti / posti</th><th scope="col">Stato</th></tr></thead>
      <tbody>${elenco.map((x) => html`<tr${annullata(x) ? crudo(' class="annullata"') : ""}><td>${quando(x)}</td><td><a href="${DROPTOUR}${x.id}" rel="noopener">${x.titolo}</a></td>
        <td>${x.tipo || x.sigla}</td><td>${x.gruppi.join(", ")}</td><td>${x.capigita.join(", ")}</td><td>${difficolta(x)}</td><td>${posti(x)}</td><td>${STATI[x.stato] || ""}</td></tr>`)}</tbody>
    </table></div>` : html`<p class="muted">Nessuna gita.</p>`}`;
}

function esporta(righe, f) {
  const colonne = [["Dal", 12], ["Al", 12], ["Gita", 50], ["Tipo", 20], ["Gruppi", 22], ["Capigita", 34], ["Condizione", 11], ["Tecnica", 10],
    ["Giorni", 8], ["Iscritti", 9], ["Posti", 8], ["Stato", 12], ["Numero Droptour", 12]].map(([titolo, larghezza]) => ({ titolo, larghezza }));
  const file = xlsx("Gite", colonne, cercate(righe, f).map((x) => [{ data: x.dal }, x.al && x.al !== x.dal ? { data: x.al } : null, x.titolo, x.tipo || x.sigla,
    x.gruppi.join(", "), x.capigita.join(", "), x.cond, x.tecn, x.giorni, x.iscritti, x.posti || null, STATI[x.stato] || "", x.id]));
  return new Response(file, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="gite_${f.anno || "tutti-gli-anni"}.xlsx"` } });
}

// per ogni capogita (chiave del nome): nome, ruoli e «dal» da capigita.json, gite non annullate per anno
async function capigitaPerAnno(env, sel) {
  const elenco = await capigitaSito(env), persone = new Map(), chiavi = new Map();   // chiave() costa: una volta per nome
  const persona = (nome) => {
    if (!chiavi.has(nome)) chiavi.set(nome, chiave(nome));
    const k = chiavi.get(nome);
    if (!persone.has(k)) persone.set(k, { nome, ruoli: null, dal: "", anni: {} });
    return persone.get(k);
  };
  for (const p of elenco) Object.assign(persona(p.nome), { nome: p.nome, ruoli: p.ruoli || [], dal: String(p.dal || "") });
  for (const x of sel.filter((y) => !annullata(y))) for (const n of new Set(x.capigita.map((y) => y.trim()).filter(Boolean))) {
    const p = persona(n);
    p.anni[x.anno] = (p.anni[x.anno] || 0) + 1;
  }
  for (const k of ESCLUSI) persone.delete(k);
  return [...persone.values()];
}
const inElenco = (p) => p.ruoli !== null;
const guida = (p) => inElenco(p) && p.ruoli.some((r) => !NON_GUIDANO.includes(r));
const ultimo = (p) => Object.keys(p.anni).sort().at(-1) || "";
// chi guida gite senza essere nella pagina Capigita del sito è un aiuto capogita, o «Soccorso» se ha solo (o quasi) attività di soccorso
const ruoli = (p) => inElenco(p) ? p.ruoli.map((r) => RUOLI[r] || r).join(", ") : p.soccorso ? "Soccorso" : RUOLI.aiuto;
// le chiavi di chi è «Soccorso»: su tutte le attività, anche quando il filtro lascia fuori quelle di soccorso
export function soloSoccorso(righe) {
  const conta = new Map(), chiavi = new Map();
  for (const x of righe.filter((y) => !annullata(y))) for (const n of x.capigita) {
    if (!chiavi.has(n)) chiavi.set(n, chiave(n));
    const k = chiavi.get(n), c = conta.get(k) || [0, 0];
    conta.set(k, [c[0] + soccorso(x), c[1] + 1]);
  }
  return new Set([...conta].filter(([, [soc, tutte]]) => soc >= tutte * SOLO_SOCCORSO).map(([k]) => k));
}

// anno: quello in corso. Nuovo: prime attività quest'anno; attivo: qualche attività negli ultimi anni (o già in programma);
// inattivo: nessuna, anche chi non ne ha mai guidate
const primo = (p) => Object.keys(p.anni).sort()[0] || "";
function statoCapogita(p, anno) {
  if (primo(p) === anno) return "Nuovo";
  return ultimo(p) && +ultimo(p) >= +anno - INATTIVO + 1 ? "Attivo" : `Inattivo da ${INATTIVO}+ anni`;
}

const STATI_CAPOGITA = ["Nuovo", "Attivo", `Inattivo da ${INATTIVO}+ anni`];

// sempre gli ultimi anni del programma, tutti i tipi e gruppi; si filtra per ruolo e stato
async function vistaCapigita(c, righe, f) {
  const ultimo_ = f.anni[0], anni = Array.from({ length: ANNI_CAPIGITA }, (_, i) => String(+ultimo_ - ANNI_CAPIGITA + 1 + i));
  const quest = oggi().slice(0, 4), ruolo = testo(c.url.searchParams.get("ruolo"), 20), stato = testo(c.url.searchParams.get("stato"), 30), perNome = c.url.searchParams.get("ordine") === "nome";
  const tutte = scelte(righe, { ...f, anno: "", tipo: "", gruppo: "" }, false);
  const delSoccorso = soloSoccorso(righe);
  const persone = (await capigitaPerAnno(c.env, tutte)).map((p) => ({ ...p, soccorso: delSoccorso.has(chiave(p.nome)) })).filter((p) => (inElenco(p) || anni.some((a) => p.anni[a]))
    && (!ruolo || (inElenco(p) ? p.ruoli : [p.soccorso ? "soccorso" : "aiuto"]).includes(ruolo)) && (!stato || statoCapogita(p, quest) === stato));
  const totale = (p) => anni.reduce((s, a) => s + (p.anni[a] || 0), 0);
  persone.sort((p, q) => (perNome ? 0 : totale(q) - totale(p)) || p.nome.localeCompare(q.nome, "it"));
  return html`
    ${moduloFiltri(f, "capigita", righe, { anno: false, altri: html`
      <label>Ordine ${sel("ordine", [["", "Più attività"], ["nome", "Alfabetico"]], perNome ? "nome" : "")}</label>
      <label>Ruolo ${sel("ruolo", Object.entries(RUOLI), ruolo, ["", "Tutti"])}</label>
      <label>Stato ${sel("stato", STATI_CAPOGITA.map((s) => [s, s]), stato, ["", "Tutti"])}</label>` })}
    <p class="lead">Per ogni anno, le attività guidate come capogita o co-capogita, senza le annullate.</p>
    <p>${persone.length === 1 ? "1 persona" : `${persone.length} persone`}.</p>
    <div class="scorre larga" tabindex="0" role="region" aria-label="Capigita"><table class="totali capi">
      <thead><tr><th scope="col">Capogita</th><th scope="col" class="testo">Ruoli</th><th scope="col" class="testo">Stato</th>${anni.map((a) => html`<th scope="col">${a}</th>`)}<th scope="col">Totale</th><th scope="col">Ultima</th></tr></thead>
      <tbody>${persone.map((p) => html`<tr><th scope="row">${p.nome}</th><td class="testo">${ruoli(p)}</td><td class="testo">${statoCapogita(p, quest)}</td>
        ${anni.map((a) => html`<td>${p.anni[a] || ""}</td>`)}<td>${totale(p) || ""}</td><td>${ultimo(p)}</td></tr>`)}</tbody>
    </table></div>
    <p class="muted">Aiuto capogita: ha guidato attività ma non è nella pagina Capigita del sito. Soccorso: come sopra, ma con solo o quasi solo attività di soccorso. Nuovo: prime attività nel ${quest}. Inattivo: nessuna attività dal ${+quest - INATTIVO + 1}, o mai.</p>`;
}

async function daSeguire(c, righe, f) {
  const anno = f.anno || f.anni[0], prima = Array.from({ length: INATTIVO }, (_, i) => String(+anno - INATTIVO + i));
  const persone = (await capigitaPerAnno(c.env, scelte(righe, f, false))).filter(guida).sort((p, q) => p.nome.localeCompare(q.nome));
  const senza = persone.filter((p) => !p.anni[anno] && prima.some((a) => p.anni[a]));
  const inattivi = persone.filter((p) => !(ultimo(p) && +ultimo(p) >= +prima[0]));   // anche chi ha gite solo negli anni dopo conta come attivo
  const senzaCapo = scelte(righe, f).filter((x) => !annullata(x) && !x.capigita.some((n) => n.trim()));
  return html`
    ${moduloFiltri(f, "problemi", righe, { tutti: false })}
    ${cifre([[senza.length, `Capigita attivi senza attività nel ${anno}`], [inattivi.length, `Capigita inattivi da ${INATTIVO}+ anni`], [senzaCapo.length, `Attività ${anno} senza capogita`]])}
    <section><h2>Senza attività nel ${anno} (${senza.length})</h2><div>
      <p>Hanno guidato attività negli anni prima, ma nessuna nel ${anno}.</p>
      ${senza.length ? html`<div class="scorre" tabindex="0" role="region" aria-label="Senza attività"><table class="totali">
        <thead><tr><th scope="col">Capogita</th><th scope="col" class="testo">Ruoli</th>${prima.map((a) => html`<th scope="col">${a}</th>`)}</tr></thead>
        <tbody>${senza.map((p) => html`<tr><th scope="row">${p.nome}</th><td class="testo">${ruoli(p)}</td>${prima.map((a) => html`<td>${p.anni[a] || ""}</td>`)}</tr>`)}</tbody>
      </table></div>` : html`<p class="muted">Nessuno.</p>`}
    </div></section>
    <section><h2>Inattivi da ${INATTIVO}+ anni (${inattivi.length})</h2><div>
      <p>Nella pagina Capigita del sito, ma senza attività dal ${prima[0]} al ${anno}.</p>
      ${inattivi.length ? html`<div class="scorre" tabindex="0" role="region" aria-label="Inattivi"><table class="totali">
        <thead><tr><th scope="col">Capogita</th><th scope="col" class="testo">Ruoli</th><th scope="col">Capogita dal</th><th scope="col">Ultima attività</th></tr></thead>
        <tbody>${inattivi.map((p) => html`<tr><th scope="row">${p.nome}</th><td class="testo">${ruoli(p)}</td><td>${p.dal}</td><td>${ultimo(p) || "–"}</td></tr>`)}</tbody>
      </table></div>` : html`<p class="muted">Nessuno.</p>`}
    </div></section>
    ${senzaCapo.length ? html`<section><h2>Senza capogita (${senzaCapo.length})</h2><div><ul class="elenco">${senzaCapo.map((x) => html`
      <li><a href="${DROPTOUR}${x.id}" rel="noopener">${x.titolo}</a> <span class="muted">${quando(x)} · ${x.tipo || x.sigla}</span></li>`)}</ul></div></section>` : ""}`;
}

const VISTE = { "": ["Panoramica", panoramica], anni: ["Andamento", andamento], gite: ["Lista gite", lista], capigita: ["Capigita", vistaCapigita], problemi: ["Da seguire", daSeguire] };

const STILE = `
.cifre{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,170px),1fr));gap:10px;margin:0 0 clamp(28px,3vw,44px);padding:0;list-style:none}
.cifre li{display:grid;gap:2px;padding:16px 18px;background:var(--surface)}
.cifre strong{font-size:30px;font-weight:650;line-height:1.1;font-variant-numeric:tabular-nums}
.cifre span{font-size:15px;color:var(--ink-2)}.cifre small{font-size:13px;color:var(--muted)}
.grafici{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr));gap:clamp(24px,3vw,40px);margin-bottom:clamp(28px,3vw,44px)}
.grafico{margin:0}.grafico figcaption{margin-bottom:8px;font-size:17px;font-weight:600}
.barre{margin:0;font-size:14px}.barre th,.barre td{padding:4px 0;border:0;vertical-align:middle}
.barre th{width:40%;padding-right:12px;font-weight:450;color:var(--ink-2)}
.barre td{display:flex;align-items:center;gap:8px}
.barre .barra{display:block;flex:0 0 auto;width:calc(var(--v)*(100% - 48px));min-width:2px;height:14px;background:var(--ink)}
.barre .n{font-variant-numeric:tabular-nums}
table.gite{min-width:1000px;font-size:14px}table.gite td{padding-right:14px}
.tipi-anni{font-size:15px}.tipi-anni :is(td,th):nth-child(n+2){padding-left:12px}.tipi-anni th[scope=row]{font-size:15px;white-space:nowrap}
main>.scorre.larga{max-width:none}
.capi{font-size:15px}.capi :is(td,th):nth-child(n+2){padding-left:12px}.capi th[scope=row]{font-size:15px;white-space:nowrap}
tr.annullata td{color:var(--muted);text-decoration:line-through}tr.annullata td:last-child{text-decoration:none}
.totali :is(td,th).testo{width:auto;min-width:9em;text-align:left;font-size:14px;color:var(--ink-2)}`;

// l'unico JavaScript della pagina: i filtri si applicano appena cambiano (senza JavaScript resta il pulsante «Mostra»)
const SCRIPT = `for (const f of document.querySelectorAll("form.filtri")) {
  f.querySelector(".mostra").style.display = "none";
  f.addEventListener("change", () => f.requestSubmit());
}`;

export async function statistiche(c) {
  const { env, url, request } = c;
  if (request.method !== "GET") throw new Errore("Richiesta non prevista.", 405);
  const righe = (await env.DB.prepare("SELECT * FROM storico_gite ORDER BY dal, id").all()).results.map(leggi);
  const f = filtri(url, righe);
  if (url.pathname === `${VIA}/gite.xlsx`) return esporta(righe, f);
  if (url.pathname !== VIA) throw new Errore("Pagina non trovata.", 404);
  const vista = url.searchParams.get("vista") || "";
  if (!Object.hasOwn(VISTE, vista)) throw new Errore("Pagina non trovata.", 404);
  return pagina(c, "Statistiche", html`
    <h1>Statistiche</h1>
    <nav class="sezioni" aria-label="Statistiche">${Object.entries(VISTE).map(([k, [nome]]) => html`
      <a href="${VIA}?${parametri(f, k)}"${k === vista ? crudo(' aria-current="page"') : ""}>${nome}</a>`)}</nav>
    ${righe.length ? await VISTE[vista][1](c, righe, f) : html`<p class="muted">Nessuna gita nello storico.</p>`}`,
    200, { stile: STILE, script: SCRIPT });
}
