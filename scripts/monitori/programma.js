// Area riservata: archivio del programma gite, tutte le gite di tutti i gruppi. Droptour (data/gite.json del sito) toglie quelle passate,
// quindi ogni notte copiaProgramma() le conserva qui, con i nomi dei capigita. Serve per proporre al capogita le sue gite: attività dei
// rimborsi (rimborsi.js), spese (spese.js); la quota d'iscrizione (tasse.js) ne usa una parte. Si cancellano dopo CONSERVA_PROGRAMMA mesi.

import { Errore, html, crudo, pagina, oggi, dataCh } from "./comune.js";

export const CONSERVA_PROGRAMMA = 30;   // mesi: più dei 24 dei rimborsi e delle spese che le citano

// i nomi di Droptour e quelli dell'area possono avere accenti o ordine diversi
export const chiave = (nome) => nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z]+/).filter(Boolean).sort().join(" ");
export const guidata = (io, capigita) => capigita.some((n) => chiave(n) === chiave(io.nome));

export const giorniGita = (x) => Math.round((Date.parse(x.al || x.dal) - Date.parse(x.dal)) / 864e5) + 1;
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

const ARCHIVIO_DAL = "19.12.2026";   // prima gita copiata: quelle di prima Droptour non le dà più
const giorniTesto = (n) => n === 1 ? "1 giorno" : `${n} giorni`;
const giteTesto = (n) => n === 1 ? "1 gita" : `${n} gite`;
const tutte = async (env) => (await env.DB.prepare("SELECT * FROM programma ORDER BY dal DESC, id DESC").all()).results.map(leggi);
// contano le gite fatte (iniziate entro oggi) e non annullate
const conta = (righe) => { const f = righe.filter((x) => !x.annullata && x.dal <= oggi()); return { gite: f.length, giorni: f.reduce((s, x) => s + x.giorni, 0) }; };

// «Le mie gite»: quelle guidate come capogita o co-capogita, anno per anno
export async function paginaMieGite(c) {
  const { env, io } = c, mie = (await tutte(env)).filter((x) => guidata(io, x.capigita));
  // in cima quelle in programma, dalla più vicina; sotto quelle fatte, anno per anno dalla più recente
  const future = mie.filter((x) => x.dal >= oggi()).reverse(), anni = [...Map.groupBy(mie.filter((x) => x.dal < oggi()), (x) => x.dal.slice(0, 4))];
  const elenco = (righe) => html`<ul class="elenco">${righe.map((x) => html`<li><span class="lungo"><strong>${x.titolo}</strong><br><span class="muted">${quandoGita(x)} · ${giorniTesto(x.giorni)}${
    x.capigita.length > 1 ? ` · con ${x.capigita.filter((n) => chiave(n) !== chiave(io.nome)).join(", ")}` : ""}</span></span> <span class="muted">${x.annullata ? "annullata" : x.dal >= oggi() ? iscrittiTesto(x) || "in programma" : ""}</span></li>`)}</ul>`;
  return pagina(c, "Le mie gite", html`
    <h1>Le mie gite</h1>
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

// pagina iniziale: le prossime gite della persona, anche annullate, con gli iscritti; niente se non ne ha
export async function prossimeGite(env, io) {
  const prossime = (await gitePersona(env, io, oggi())).slice(0, 3);
  return prossime.length ? html`
    <section class="piena"><h2>Le tue prossime gite</h2>
      <ul class="elenco">${prossime.map((x) => html`<li><span class="lungo"><a href="${DROPTOUR}${x.id}"><strong>${x.titolo}</strong></a><br><span class="muted">${quandoGita(x)}</span></span> <span${x.annullata ? crudo(' class="muted"') : ""}>${x.annullata ? "annullata" : iscrittiTesto(x)}</span></li>`)}</ul>
      <p><a href="/gite">Tutte le mie gite</a></p>
    </section>` : "";
}

// per chi gestisce: gite e giorni di ogni capogita in un anno
export async function paginaCapigita(c) {
  const { env, url } = c, righe = await tutte(env), anni = [...new Set(righe.map((x) => x.dal.slice(0, 4)))].sort().reverse();
  const anno = anni.includes(url.searchParams.get("anno")) ? url.searchParams.get("anno") : anni.includes(oggi().slice(0, 4)) ? oggi().slice(0, 4) : anni[0];
  const persone = new Map();
  for (const x of righe.filter((y) => y.dal.startsWith(anno))) for (const nome of x.capigita) {
    const k = chiave(nome);
    if (!persone.has(k)) persone.set(k, { nome, gite: [] });
    persone.get(k).gite.push(x);
  }
  const tabella = [...persone.values()].map((p) => ({ ...p, ...conta(p.gite), future: p.gite.filter((x) => !x.annullata && x.dal > oggi()).length }))
    .sort((p, q) => q.giorni - p.giorni || q.gite - p.gite || p.nome.localeCompare(q.nome));
  return pagina(c, "Gite dei capigita", html`
    <h1>Gite dei capigita</h1>
    <p class="lead">Quante gite del programma ha guidato ogni capogita, anche come co-capogita. Contano quelle già fatte e non annullate.</p>
    ${anni.length > 1 ? html`<form method="get" action="/gestione/capigita"><label>Anno <select name="anno">${anni.map((a) => html`<option${a === anno ? crudo(" selected") : ""}>${a}</option>`)}</select></label><button>Mostra</button></form>` : ""}
    ${tabella.length ? html`
    <div class="scorre" tabindex="0" role="region" aria-label="Capigita"><table class="totali">
      <thead><tr><th scope="col">Capogita</th><th scope="col">Gite fatte</th><th scope="col">Giorni</th><th scope="col">In programma</th></tr></thead>
      <tbody>${tabella.map((p) => html`<tr><th scope="row">${p.nome}</th><td>${p.gite}</td><td>${p.giorni}</td><td>${p.future || ""}</td></tr>`)}</tbody>
    </table></div>` : html`<p class="muted">Nessuna gita ${anno ? `nel ${anno}` : "nell’archivio"}.</p>`}
    <p class="muted">Dal programma di Droptour; l’archivio comincia il ${ARCHIVIO_DAL}. Le gite annullate non contano.</p>`);
}
