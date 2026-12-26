// Area riservata: archivio del programma gite, tutte le gite di tutti i gruppi. Droptour (data/gite.json del sito) toglie quelle passate,
// quindi ogni notte copiaProgramma() le conserva qui, con i nomi dei capigita. Serve per proporre al capogita le sue gite: attività dei
// rimborsi (rimborsi.js), spese (spese.js); la tassa d'iscrizione (tasse.js) ne usa una parte. Si cancellano dopo CONSERVA_PROGRAMMA mesi.

import { Errore, haRuolo, RUOLI_STATISTICHE, html, crudo, pagina, oggi, piuGiorni, dataCh } from "./comune.js";
import { sezioniSostituti } from "./sostituti.js";
import { sezioneAnnullamenti, linkAnnullamento } from "./annullamenti.js";
import { statiPreparazioni, pulsantePreparazione } from "./preparazione.js";
import { listePerGita, STILE as STILE_LISTA } from "./emergenza.js";

export const CONSERVA_PROGRAMMA = 30;   // mesi: più dei 24 dei rimborsi e delle spese che le citano

// i nomi di Droptour e quelli dell'area possono avere accenti o ordine diversi; quelli scritti proprio in un altro modo su Droptour vanno in
// STESSA_PERSONA (chiave sbagliata → giusta), se no la persona conta due volte nelle statistiche e non trova le sue gite
const STESSA_PERSONA = { "geoffrey jolly": "geoffroy jolly" };
export const chiave = (nome) => {
  const k = nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z]+/).filter(Boolean).sort().join(" ");
  return Object.hasOwn(STESSA_PERSONA, k) ? STESSA_PERSONA[k] : k;
};
export const guidata = (io, capigita) => capigita.some((n) => chiave(n) === chiave(io.nome));

export const giorniGita = (x) => Math.round((Date.parse(x.al || x.dal) - Date.parse(x.dal)) / 864e5) + 1;
export const DROPTOUR_CAPIGITA = "https://ssl.dropnet.ch/casticino/manager/touren/index.php";   // dove il capogita gestisce le sue gite
export const DROPTOUR = "https://ssl.dropnet.ch/casticino/gite/index.php?page=detail&touren_nummer=";
// «12 iscritti su 15 posti»; posti 0 = senza limite
export const iscrittiTesto = (x) => x.iscritti == null ? "" : `${x.iscritti === 1 ? "1 iscritto" : `${x.iscritti} iscritti`}${x.posti ? ` su ${x.posti} posti` : ""}`;
export const quandoGita = (x) => x.al && x.al !== x.dal ? `${dataCh(x.dal)} – ${dataCh(x.al)}` : dataCh(x.dal);

// lo stato di ogni gita letto da Droptour: data/gite.json può essere vecchio di un giorno, quando update-gite.yml parte in ritardo. Se Droptour
// non risponde restano annullate quelle che lo erano già. Numero della gita → stato, come STATO in scripts/update_gite.py
const ELENCO_DROPTOUR = "https://ssl.dropnet.ch/casticino/dropnetapps/tours/api/?action=command&command=getItems&limit=500&language=it";
const STATO_DROPTOUR = { 2: "annullata", 3: "completa" };
async function statiDroptour(env) {
  try {
    const r = await fetch(ELENCO_DROPTOUR, { signal: AbortSignal.timeout(60e3) });   // a volte ci mette 15 secondi
    const stati = new Map((r.ok ? await r.text() : "").split("<item ").slice(1).map((x) => [/^id="(\d+)"/.exec(x)?.[1], / tour_status="(\d+)"/.exec(x)?.[1]])
      .filter(([id, s]) => id && s).map(([id, s]) => [id, STATO_DROPTOUR[s] || ""]));
    if (stati.size) return stati;
    console.log("stati Droptour", r.status);
  } catch (e) { console.log("stati Droptour", e.message); }
  return new Map((await env.DB.prepare("SELECT id FROM programma WHERE annullata = 1").all()).results.map((x) => [String(x.id), "annullata"]));
}

// copia nell'archivio e restituisce le gite del programma così come arrivano
export async function copiaProgramma(env) {
  if (env.DEMO === "1") return [];   // area di prova: il programma è inventato (demo.js), non si copia quello vero
  const [r, stati] = await Promise.all([fetch(`${env.SITO}data/gite.json`), statiDroptour(env)]);
  if (!r.ok) throw new Errore("Il programma delle gite non risponde: riprova più tardi.", 502);
  const tutte = (await r.json()).gite.filter((g) => /^\d+$/.test(g.id)).map((g) => ({ ...g, stato: stati.get(g.id) ?? g.stato }));
  const dati = JSON.stringify(tutte), adesso = new Date().toISOString();
  await env.DB.batch([env.DB.prepare(`INSERT INTO programma (id, titolo, dal, al, sigla, gruppi, capigita, annullata, aggiornata, iscritti, posti)
    SELECT CAST(value ->> 'id' AS INTEGER), value ->> 'titolo', value ->> 'dal', value ->> 'al', value ->> 'sigla', value -> 'gruppi', value -> 'capigita',
      value ->> 'stato' = 'annullata', ?2, value ->> 'iscritti', value ->> 'posti' FROM json_each(?1) WHERE 1
    ON CONFLICT (id) DO UPDATE SET titolo = excluded.titolo, dal = excluded.dal, al = excluded.al, sigla = excluded.sigla, gruppi = excluded.gruppi,
      capigita = excluded.capigita, annullata = excluded.annullata, aggiornata = excluded.aggiornata, iscritti = excluded.iscritti, posti = excluded.posti`).bind(dati, adesso),
    // lo storico delle statistiche (statistiche.js): stesse gite, con tipo e difficoltà, mai cancellate; la durata delle importate resta
    env.DB.prepare(`INSERT INTO storico_gite (id, titolo, dal, al, sigla, tipo, gruppi, capigita, cond, tecn, stato, posti, iscritti, aggiornata)
    SELECT CAST(value ->> 'id' AS INTEGER), value ->> 'titolo', value ->> 'dal', coalesce(value ->> 'al', ''), coalesce(value ->> 'sigla', ''), coalesce(value ->> 'tipo', ''),
      value -> 'gruppi', value -> 'capigita', coalesce(value ->> 'cond', ''), coalesce(value ->> 'tecn', ''), coalesce(value ->> 'stato', ''), value ->> 'posti', value ->> 'iscritti', ?2
      FROM json_each(?1) WHERE 1
    ON CONFLICT (id) DO UPDATE SET titolo = excluded.titolo, dal = excluded.dal, al = excluded.al, sigla = excluded.sigla, tipo = excluded.tipo, gruppi = excluded.gruppi,
      capigita = excluded.capigita, cond = excluded.cond, tecn = excluded.tecn, stato = excluded.stato, posti = excluded.posti, iscritti = excluded.iscritti,
      aggiornata = excluded.aggiornata`).bind(dati, adesso),
    // i dettagli per la pagina della gita; restano anche quando Droptour la toglie dall'elenco
    env.DB.prepare(`INSERT INTO programma_schede (id, dettagli) SELECT CAST(value ->> 'id' AS INTEGER), json_object('tipo', value ->> 'tipo', 'stato', value ->> 'stato',
      'iscrizione', value ->> 'iscrizione', 'iscrizione_dal', value ->> 'iscrizione_dal', 'iscrizione_al', value ->> 'iscrizione_al', 'scheda', json(coalesce(value -> 'scheda', '[]')))
      FROM json_each(?1) WHERE 1 ON CONFLICT (id) DO UPDATE SET dettagli = excluded.dettagli`).bind(dati)]);
  return tutte;
}

// Droptour toglie le gite dall'elenco il giorno dopo l'inizio: quelle annullate all'ultimo momento, dopo la copia del mattino, si riconoscono
// dalla scheda, che resta leggibile e ha il titolo «…/Annullata». Si riguardano per GIORNI_ANNULLATE giorni; se Droptour non risponde, la volta dopo
const GIORNI_ANNULLATE = 14, SCHEDA_DROPTOUR = "https://ssl.dropnet.ch/casticino/dropnetapps/tours/api/?action=command&command=getItem&language=it&item_id=";
export async function annullateTardi(env) {
  if (env.DEMO === "1") return;
  const { results } = await env.DB.prepare("SELECT id FROM programma WHERE annullata = 0 AND dal < ? AND dal >= ? ORDER BY dal DESC LIMIT 25")
    .bind(oggi(), piuGiorni(oggi(), -GIORNI_ANNULLATE)).all();
  const id = (await Promise.all(results.map(async (x) => {
    try {
      const r = await fetch(SCHEDA_DROPTOUR + x.id, { signal: AbortSignal.timeout(8000) });
      return r.ok && /^\s*<h1>[^<]*\/\s*Annullata\s*<\/h1>/i.test(await r.text()) ? x.id : null;
    } catch { return null; }
  }))).filter(Boolean);
  if (!id.length) return;
  await env.DB.batch([
    env.DB.prepare("UPDATE programma SET annullata = 1 WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(id)),
    env.DB.prepare("UPDATE storico_gite SET stato = 'annullata' WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(id)),
  ]);
}

const leggi = (x) => ({ ...x, gruppi: JSON.parse(x.gruppi), capigita: JSON.parse(x.capigita), giorni: giorniGita(x) });

// le gite non annullate guidate dalla persona che cominciano tra `da` e `a` (di solito oggi: quelle già fatte); le più recenti prima
export async function mieGite(env, io, da, a = oggi()) {
  const { results } = await env.DB.prepare("SELECT * FROM programma WHERE annullata = 0 AND dal >= ? AND dal <= ? ORDER BY dal DESC, id DESC").bind(da, a).all();
  return results.map(leggi).filter((x) => guidata(io, x.capigita));
}

// tutte le gite della persona dal giorno `da`, anche future e annullate (calendario.js)
export async function gitePersona(env, io, da) {
  const { results } = await env.DB.prepare("SELECT * FROM programma WHERE dal >= ? ORDER BY dal, id").bind(da).all();
  return results.map(leggi).filter((x) => guidata(io, x.capigita));
}

// tutte le gite che finiscono dopo `da` e cominciano entro `a`, dalla prima (preparazione.js)
export async function giteTra(env, da, a) {
  const { results } = await env.DB.prepare("SELECT * FROM programma WHERE coalesce(nullif(al, ''), dal) >= ? AND dal <= ? ORDER BY dal, id").bind(da, a).all();
  return results.map(leggi);
}

export async function gitaProgramma(env, id) {
  const x = await env.DB.prepare("SELECT * FROM programma WHERE id = ?").bind(id).first();
  return x && leggi(x);
}

// ------------------------------------------------------------------ pagine

const giorniTesto = (n) => n === 1 ? "1 giorno" : `${n} giorni`;
const giteTesto = (n) => n === 1 ? "1 gita" : `${n} gite`;
const tutte = async (env) => (await env.DB.prepare("SELECT * FROM programma ORDER BY dal DESC, id DESC").all()).results.map(leggi);
// contano le gite fatte (iniziate entro oggi) e non annullate
const conta = (righe) => { const f = righe.filter((x) => !x.annullata && x.dal <= oggi()); return { gite: f.length, giorni: f.reduce((s, x) => s + x.giorni, 0) }; };

// ogni sezione in un riquadro, con il bordo delle schede .comanda, che qui dentro lo perdono: le sezioni sono tante e molto diverse
const STILE_MIE = `
main>section{padding:clamp(20px,2.4vw,32px);border:1px solid var(--line-strong);border-radius:var(--r-l)}
main>section+section{margin-top:12px}
main>section .comanda{padding:0;border:0;border-radius:0}
main>section .comanda>h3:first-child{margin-top:0}
main>section .comanda+.comanda{padding-top:20px;border-top:1px solid var(--line)}
main>section .comanda:last-child{margin-bottom:0}
.mg-azioni{display:flex;flex-wrap:wrap;align-items:center;gap:10px;width:100%;margin-top:10px;font-size:15px}
.mg-lista{width:100%;margin-top:10px}.mg-lista p{margin:0 0 10px}
@media (max-width:600px){.mg-azioni{gap:8px}.mg-azioni .bottone{flex:1 1 auto;padding:0 10px;font-size:14px}li>.mg-azioni>.bottone:first-child{flex-basis:100%}}
`;

// «Le mie gite»: quelle guidate come capogita o co-capogita, anno per anno
export async function paginaMieGite(c) {
  const { env, io } = c, [programma, { cercate, sezioni, altre, aperte }, schede, liste, stati, annulla] = await Promise.all([tutte(env), sezioniSostituti(c), env.DB.prepare("SELECT id FROM programma_schede").all(), listePerGita(c), statiPreparazioni(env), sezioneAnnullamenti(c)]);
  const dettagli = new Set(schede.results.map((x) => x.id)), mie = programma.filter((x) => guidata(io, x.capigita));
  // in cima quelle in programma, dalla più vicina, poi quelle fatte, anno per anno dalla più recente
  // quelle già cominciate restano in cima finché c'è il fine gita da comunicare
  const attuale = (x) => x.dal >= oggi() || liste.has(x.id);
  const future = mie.filter(attuale).reverse(), anni = [...Map.groupBy(mie.filter((x) => !attuale(x)), (x) => x.dal.slice(0, 4))];
  const prima = future.find((x) => liste.get(x.id));   // il punto a cui porta «Da fare»
  const con = (x) => x.capigita.length > 1 ? ` · con ${x.capigita.filter((n) => chiave(n) !== chiave(io.nome)).join(", ")}` : "";
  const elenco = (righe) => html`<ul class="elenco">${righe.map((x) => { const futura = x.dal >= oggi(), iscritti = futura && !x.annullata && iscrittiTesto(x);
    return html`<li${x === prima ? crudo(' id="gita"') : ""}><span class="lungo">${dettagli.has(x.id) ? html`<a href="/gite/${x.id}"><strong>${x.titolo}</strong></a>` : html`<strong>${x.titolo}</strong>`}<br><span class="muted">${quandoGita(x)} · ${giorniTesto(x.giorni)}${con(x)}${iscritti ? ` · ${iscritti}` : ""}${x.annullata ? " · annullata" : ""}</span></span>
      ${liste.get(x.id) || ""}
      ${futura && !x.annullata ? html`<span class="mg-azioni">${pulsantePreparazione(x, stati)} ${cercate.includes(x.id) ? html`<span class="muted">ricerca aperta</span>` : html`<a class="bottone bottone--chiaro" href="/gite/sostituto?gita=${x.id}">Cerca sostituto</a>`} ${linkAnnullamento(x, annulla.aperte, "bottone bottone--chiaro")}</span>` : pulsantePreparazione(x, stati)}</li>`; })}</ul>`;
  // con una gita oggi o domani passano in cima, se no prima le richieste aperte
  const programmate = future.length ? html`
    <section><h2>In programma</h2>
      ${elenco(future)}
      <p><a href="/impostazioni#calendario">Mettile nel calendario del telefono</a></p>
    </section>` : "";
  return pagina(c, "Le mie gite", html`
    <h1>Le mie gite</h1>
    <p><a class="bottone" href="${DROPTOUR_CAPIGITA}" rel="noopener">Gestisci le tue gite su Droptour</a></p>
    <p class="muted">Iscritti, comunicazioni e resoconto.</p>
    ${aperte && future.length > 3 ? html`<p><a href="#cercano">${aperte === 1 ? "Un capogita cerca un sostituto o un co-capogita" : `${aperte} capigita cercano un sostituto o un co-capogita`}</a></p>` : ""}
    ${prima ? programmate : ""}
    ${sezioni}
    ${annulla.sezione}
    ${prima ? "" : programmate}
    ${altre}
    ${anni.length ? html`
    <section><h2>Gite passate</h2><div>${anni.map(([anno, righe]) => {
      const n = conta(righe);
      return html`<details class="voce"><summary><strong>${anno}</strong> <span class="muted">${giteTesto(n.gite)}, ${giorniTesto(n.giorni)}</span></summary>${elenco(righe)}</details>`;
    })}</div></section>` : ""}
    ${mie.length ? "" : html`<p class="muted">Nel programma non c’è nessuna gita con il tuo nome come capogita o co-capogita.</p>`}`, 200, { stile: STILE_LISTA + STILE_MIE });
}

// un valore della scheda (update_gite.py): testo già reso sicuro per l'HTML, con dentro solo <a href="…" rel="noopener">…</a>. Si riscrive qui da capo:
// passano solo i link http(s) e mailto, tutto il resto torna testo
const ENTITA = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'" };
const semplice = (t) => t.replace(/&(amp|lt|gt|quot|#x27|#39);/g, (_, e) => ENTITA[e]);
const valoreScheda = (t) => String(t).split(/(<a href="[^"]*" rel="noopener">[^<]*<\/a>)/).map((p) => {
  const m = /^<a href="([^"]*)" rel="noopener">([^<]*)<\/a>$/.exec(p), via = m && semplice(m[1]);
  return !m ? semplice(p) : /^(https?:\/\/|mailto:)/i.test(via) ? html`<a href="${via}" rel="noopener">${semplice(m[2])}</a>` : semplice(m[2]);
});

// le gite più vecchie dell'archivio, dallo storico delle statistiche: solo per chi le vede già là o le ha guidate
export async function gitaStorico(env, io, id) {
  const r = await env.DB.prepare("SELECT * FROM storico_gite WHERE id = ?").bind(id).first(), x = r && leggi(r);
  return x && (RUOLI_STATISTICHE.some((k) => haRuolo(io, k)) || guidata(io, x.capigita)) ? { ...x, annullata: x.stato === "annullata", vecchia: true } : null;
}

// i dettagli di una gita del programma, senza passare da Droptour; le modifiche si fanno solo là
export async function paginaGitaProgramma(c, id) {
  const { env, io } = c, [recente, s] = await Promise.all([gitaProgramma(env, id), env.DB.prepare("SELECT dettagli FROM programma_schede WHERE id = ?").bind(id).first()]);
  const x = recente || await gitaStorico(env, io, id);
  if (!x) throw new Errore("Gita non trovata.", 404);
  const d = s ? JSON.parse(s.dettagli) : { tipo: x.tipo || x.sigla }, mia = guidata(io, x.capigita), futura = x.dal >= oggi() && !x.annullata;
  const cercata = mia && futura && await env.DB.prepare("SELECT 1 FROM sostituti WHERE gita = ? AND stato IN ('aperta', 'trovata')").bind(id).first();
  const annulla = mia && futura && (await sezioneAnnullamenti(c)).aperte;
  const prepara = mia ? pulsantePreparazione(x, await statiPreparazioni(env)) : "";
  const iscrizioni = !d.iscrizione ? "" : [d.iscrizione_dal && `dal ${dataCh(d.iscrizione_dal)}`, d.iscrizione_al && `al ${dataCh(d.iscrizione_al)}`].filter(Boolean).join(" ");
  const righe = [["Data", `${quandoGita(x)} · ${x.durata === "Sera" ? "sera" : giorniTesto(x.giorni)}`], ["Tipo", d.tipo], ["Gruppo", x.gruppi.join(", ")], [x.capigita.length > 1 ? "Capigita" : "Capogita", x.capigita.join(", ")],
    ["Iscritti", iscrittiTesto(x)], ["Iscrizioni", iscrizioni], ["Difficoltà", s ? "" : [x.cond, x.tecn].filter(Boolean).join(" · ")], ...(d.scheda || []).map(([k, v]) => [k, valoreScheda(v)])].filter(([, v]) => v && v.length);
  return pagina(c, x.titolo, html`
    <h1>${x.titolo}</h1>
    ${x.annullata ? html`<p class="errore">Questa gita è annullata.</p>` : d.stato === "completa" && futura ? html`<p class="nota">La gita è completa.</p>` : ""}
    ${prepara ? html`<p>${prepara}</p>` : ""}
    <table><tbody>${righe.map(([k, v]) => html`<tr><th scope="row">${k}</th><td class="testo">${v}</td></tr>`)}</tbody></table>
    ${s ? "" : html`<p class="muted">Di questa gita l’area conserva solo i dati essenziali. <a href="${DROPTOUR}${x.id}" rel="noopener">Scheda su Droptour</a></p>`}
    ${x.vecchia ? "" : html`<p class="muted">Dati di Droptour del ${dataCh(x.aggiornata.slice(0, 10))}: si aggiornano una volta al giorno.${mia ? html` Per cambiare la gita o vedere chi è iscritto: <a href="${DROPTOUR_CAPIGITA}" rel="noopener">Droptour</a>.` : ""}</p>`}
    ${mia ? html`<p><a href="/gite">Torna a «Le mie gite»</a>${futura && !cercata ? html` · <a href="/gite/sostituto?gita=${x.id}">Cerca sostituto</a>` : ""}${annulla ? html` · ${linkAnnullamento(x, annulla)}` : ""}</p>` : ""}`, 200, { stile: STILE_LISTA });
}
