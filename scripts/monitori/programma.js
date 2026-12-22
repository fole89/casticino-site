// Area riservata: archivio del programma gite, tutte le gite di tutti i gruppi. Droptour (data/gite.json del sito) toglie quelle passate,
// quindi ogni notte copiaProgramma() le conserva qui, con i nomi dei capigita. Serve per proporre al capogita le sue gite: attività dei
// rimborsi (rimborsi.js), spese (spese.js); la tassa d'iscrizione (tasse.js) ne usa una parte. Si cancellano dopo CONSERVA_PROGRAMMA mesi.

import { Errore, html, pagina, oggi, piuGiorni, dataCh } from "./comune.js";
import { sezioniSostituti } from "./sostituti.js";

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

// copia nell'archivio e restituisce le gite del programma così come arrivano
export async function copiaProgramma(env) {
  if (env.DEMO === "1") return [];   // area di prova: il programma è inventato (demo.js), non si copia quello vero
  const r = await fetch(`${env.SITO}data/gite.json`);
  if (!r.ok) throw new Errore("Il programma delle gite non risponde: riprova più tardi.", 502);
  const tutte = (await r.json()).gite.filter((g) => /^\d+$/.test(g.id));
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
      aggiornata = excluded.aggiornata`).bind(dati, adesso)]);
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

// «Le mie gite»: quelle guidate come capogita o co-capogita, anno per anno
export async function paginaMieGite(c) {
  const { env, io } = c, [programma, { cercate, sezioni }] = await Promise.all([tutte(env), sezioniSostituti(c)]), mie = programma.filter((x) => guidata(io, x.capigita));
  // in cima quelle in programma, dalla più vicina, con il link alla gita su Droptour (che toglie quelle passate); sotto quelle fatte, anno per anno dalla più recente
  const future = mie.filter((x) => x.dal >= oggi()).reverse(), anni = [...Map.groupBy(mie.filter((x) => x.dal < oggi()), (x) => x.dal.slice(0, 4))];
  const elenco = (righe) => html`<ul class="elenco">${righe.map((x) => html`<li><span class="lungo">${x.dal >= oggi() ? html`<a href="${DROPTOUR}${x.id}" rel="noopener"><strong>${x.titolo}</strong></a>` : html`<strong>${x.titolo}</strong>`}<br><span class="muted">${quandoGita(x)} · ${giorniTesto(x.giorni)}${
    x.capigita.length > 1 ? ` · con ${x.capigita.filter((n) => chiave(n) !== chiave(io.nome)).join(", ")}` : ""}</span></span> <span class="muted">${x.annullata ? "annullata" : x.dal >= oggi() ? iscrittiTesto(x) || "in programma" : ""}${x.dal >= oggi() && !x.annullata ? html`<br>${cercate.includes(x.id) ? "ricerca aperta" : html`<a href="/gite/sostituto?gita=${x.id}">Cerca sostituto</a>`}` : ""}</span></li>`)}</ul>`;
  return pagina(c, "Le mie gite", html`
    <h1>Le mie gite</h1>
    <p class="lead">Le gite del programma che guidi come capogita o co-capogita, anno per anno.</p>
    <p><a class="bottone" href="${DROPTOUR_CAPIGITA}" rel="noopener">Gestisci le tue gite su Droptour</a></p>
    <p class="muted">Iscritti, comunicazioni ai partecipanti e resoconto si gestiscono su Droptour, con il tuo accesso da capogita.</p>
    ${sezioni}
    ${future.length ? html`
    <section><h2>In programma</h2>
      ${elenco(future)}
    </section>` : ""}
    ${anni.map(([anno, righe]) => {
      const n = conta(righe);
      return html`
    <section><h2>${anno} <span class="muted">· ${giteTesto(n.gite)}, ${giorniTesto(n.giorni)}</span></h2>
      ${elenco(righe)}
    </section>`;
    })}
    ${mie.length ? "" : html`<p class="muted">Nel programma non c’è nessuna gita con il tuo nome come capogita o co-capogita.</p>`}
    <p><a href="/impostazioni#calendario">Mettile nel calendario del telefono</a></p>`);
}
