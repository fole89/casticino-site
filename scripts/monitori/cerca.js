// Area riservata: ricerca (/cerca, la lente accanto alla rotella delle impostazioni). Una sola casella per documenti, persone, pratiche e gite;
// ognuno trova solo quello che già vede con i suoi ruoli (FONTI: chi = ruoli, vuoto = tutti). Si cerca per numero o per testo
// (nome, e-mail, titolo…), senza distinguere maiuscole; ogni fonte dà al massimo MAX risultati, i più recenti, con un link alla sua pagina.

import { Errore, html, crudo, pagina, testo, haRuolo, dataCh, giorno, franchi as chf } from "./comune.js";
import { STATI as STATI_COMANDE } from "./materiale.js";
import { STATI as STATI_RIMBORSI } from "./rimborsi.js";
import { STATI as STATI_SPESE } from "./spese.js";
import { STATI as STATI_QUOTA } from "./tasse.js";
import { STATI as STATI_CORSI, vedeFormazione } from "./formazione.js";
import { RUOLI_STATISTICHE } from "./statistiche.js";
import { DROPTOUR } from "./programma.js";

const MAX = 20;
const periodo = (dal, al) => al && al !== dal ? `${dataCh(dal)} – ${dataCh(al)}` : dataCh(dal);
const franchi = (c) => c == null ? "" : chf(c);   // importi in centesimi, come nelle tabelle

// nome, ruoli, campi in cui cercare, query (dopo SELECT … FROM), riga → [titolo, dettagli, link]
const FONTI = [
  ["Documenti", [], ["titolo", "categoria"], "id, titolo, categoria, aggiornato FROM documenti", (x) => [x.titolo, `${x.categoria} · ${giorno(x.aggiornato)}`, `/documenti/${x.id}`]],
  ["Persone", ["amministrazione"], ["nome", "email"], "id, nome, email, attivo FROM monitori", (x) => [x.nome, `${x.email}${x.attivo ? "" : " · accesso tolto"}`, `/gestione/persone?cerca=${encodeURIComponent(x.nome)}`]],
  ["Comande", ["materiale"], ["nome", "email"], "id, nome, giorno, stato, totale FROM comande", (x) => [`n. ${x.id} · ${x.nome}`, [STATI_COMANDE[x.stato], `ordine del ${dataCh(x.giorno)}`, franchi(x.totale)].filter(Boolean).join(" · "), `/gestione/materiale#n${x.id}`]],
  ["Corsi", ["formazione"], ["m.nome", "c.corso", "c.ente"], "c.id, c.persona, m.nome, c.corso, c.dal, c.al, c.stato FROM corsi c JOIN monitori m ON m.id = c.persona", (x) => [`${x.corso} · ${x.nome}`, `${STATI_CORSI[x.stato]} · ${periodo(x.dal, x.al)}`, `/gestione/formazione?vista=elenco&persona=${x.persona}#n${x.id}`], "c.id"],
  ["Rimborsi formazione", ["rimborsi", "cassiere"], ["nome", "corso", "ente"], "id, nome, corso, stato, contributo FROM rimborsi", (x) => [`n. ${x.id} · ${x.nome}`, `${x.corso} · ${STATI_RIMBORSI[x.stato]}${x.contributo ? ` · ${franchi(x.contributo)}` : ""}`, `/gestione/rimborsi#n${x.id}`],
    "id", (io) => haRuolo(io, "rimborsi") ? "" : "stato IN ('da_versare', 'versata')"],   // il cassiere vede solo quelle da versare e versate
  ["Spese delle gite", ["rimborsi", "cassiere"], ["nome", "gita"], "id, nome, gita, dal, stato, totale FROM spese", (x) => [`n. ${x.id} · ${x.nome}`, `${x.gita} · ${dataCh(x.dal)} · ${STATI_SPESE[x.stato]} · ${franchi(x.totale)}`, `/gestione/spese#n${x.id}`]],
  ["Versamenti della tassa", ["cassiere"], ["nome", "email"], "id, nome, importo, stato, creata FROM versamenti", (x) => [`n. ${x.id} · ${x.nome}`, `${STATI_QUOTA[x.stato]} · ${franchi(x.importo)} · ${giorno(x.creata)}`, `/gestione/quota#n${x.id}`]],
  ["Gite del programma", RUOLI_STATISTICHE, ["titolo", "capigita"], "id, titolo, dal, al, tipo, capigita, stato FROM storico_gite", (x) => [x.titolo, `${periodo(x.dal, x.al)} · ${x.tipo}${x.stato === "annullata" ? " · annullata" : ""} · ${JSON.parse(x.capigita).join(", ")}`, `${DROPTOUR}${x.id}`], "dal"],
  ["Proposte programma", ["programma"], ["titolo"], "id, titolo, data_inizio FROM proposte", (x) => [x.titolo, dataCh(x.data_inizio), `/proposte/${x.id}`]],
];

const vede = (io, ruoli, nome) => (!ruoli.length || ruoli.some((r) => haRuolo(io, r))) && (nome !== "Corsi" || vedeFormazione(io));

async function cerca(env, io, q) {
  const n = /^\d{1,9}$/.test(q) ? Number(q) : -1, simile = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const mie = FONTI.filter(([nome, ruoli]) => vede(io, ruoli, nome));
  const db = mie.map(([, , campi, da, , ordine = "id", filtro]) => {
    const solo = filtro ? filtro(io) : "";
    const id = da.startsWith("c.") ? "c.id" : "id";
    return env.DB.prepare(`SELECT ${da} WHERE (${id} = ?1 OR ${campi.map((k) => `${k} LIKE ?2 ESCAPE '\\'`).join(" OR ")})${solo ? ` AND ${solo}` : ""} ORDER BY ${ordine} DESC LIMIT ${MAX}`).bind(n, simile);
  });
  const risultati = (await env.DB.batch(db)).map((r, i) => [mie[i][0], r.results.map(mie[i][4])]);
  // il noleggio sta nel suo servizio (scripts/noleggio)
  if (haRuolo(io, "materiale")) {
    const nol = await env.NOLEGGIO.cerca(q).catch((e) => { console.log("noleggio", e.message); return []; });
    risultati.splice(3, 0, ["Noleggio", nol.map((x) => [`n. ${x.id} · ${x.nome}`, [x.attivita, periodo(x.dal, x.al), x.stato].filter(Boolean).join(" · "), `/gestione/noleggio#n${x.id}`])]);
  }
  return risultati.filter(([, righe]) => righe.length);
}

export async function paginaCerca(c) {
  if (c.request.method !== "GET") throw new Errore("Richiesta non prevista.", 405);
  const q = testo(c.url.searchParams.get("q"), 60).trim();
  const trovati = q.length >= 2 || /^\d+$/.test(q) ? await cerca(c.env, c.io, q) : null;
  const totale = trovati ? trovati.reduce((s, [, r]) => s + r.length, 0) : 0;
  return pagina(c, "Cerca", html`
    <h1>Cerca</h1>
    <p class="lead">Documenti, persone, pratiche e gite: trovi quello che vedi già con i tuoi ruoli. Cerca per nome, titolo o numero.</p>
    <form class="cerca" method="get" action="/cerca" role="search"><label><span class="nascosto">Cerca</span>
      <input type="search" name="q" value="${q}" maxlength="60" placeholder="Nome, titolo o numero" autofocus></label><button>Cerca</button></form>
    ${trovati === null ? (q ? html`<p class="muted">Scrivi almeno due lettere.</p>` : "")
      : !totale ? html`<p>Niente per «${q}».</p>`
      : trovati.map(([nome, righe]) => html`
    <section><h2>${nome} (${righe.length}${righe.length === MAX ? "+" : ""})</h2>
      <ul class="elenco">${righe.map(([titolo, dettagli, link]) => html`
        <li><span class="lungo"><a href="${link}"${link.startsWith("http") ? crudo(" rel=\"noopener\"") : ""}><strong>${titolo}</strong></a><br><span class="muted">${dettagli}</span></span></li>`)}</ul>
    </section>`)}`);
}
