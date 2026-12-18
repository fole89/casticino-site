// Area riservata: riepilogo per anno, solo totali e nessun nome. Le pratiche concluse si cancellano dopo un certo tempo: prima,
// la pulizia notturna somma quelle buone nella tabella «riepilogo» (conserva()); per noleggi e gite fa lo stesso il servizio
// del noleggio.

import { html, pagina, haRuolo, franchi } from "./comune.js";
import { BUDGET, DAL_ANNO } from "./rimborsi.js";

// pratiche che contano: comande consegnate (anno dell'ordine), rimborsi versati (anno del budget), spese delle gite versate (anno della gita; si vedono in spese.js)
const FONTI = {
  comande: { anno: "CAST(substr(giorno, 1, 4) AS INTEGER)", importo: "totale", buone: "stato = 'consegnata'" },
  rimborsi: { anno: "anno", importo: "contributo", buone: "stato = 'versata' AND anno IS NOT NULL" },
  spese: { anno: "CAST(substr(dal, 1, 4) AS INTEGER)", importo: "versato", buone: "stato = 'versata'" },
};
const MATERIALE = { noleggio: "Noleggi", gita: "Materiale per gite", giovani: "Materiale per gite e corsi giovani", corso: "Materiale per corsi" };

// da mettere nello stesso batch della cancellazione, subito prima, con la stessa condizione
export function conserva(env, cosa, condizione, valore) {
  const f = FONTI[cosa];
  return env.DB.prepare(`INSERT INTO riepilogo (anno, cosa, volte, totale)
    SELECT ${f.anno}, '${cosa}', COUNT(*), COALESCE(SUM(${f.importo}), 0) FROM ${cosa} WHERE ${f.buone} AND ${condizione} GROUP BY 1
    ON CONFLICT (anno, cosa) DO UPDATE SET volte = volte + excluded.volte, totale = totale + excluded.totale`).bind(valore);
}

export async function totali(env, cosa) {
  const f = FONTI[cosa];
  const { results } = await env.DB.prepare(`SELECT anno, SUM(volte) AS volte, SUM(totale) AS totale FROM (
      SELECT anno, volte, totale FROM riepilogo WHERE cosa = ?
      UNION ALL SELECT ${f.anno}, 1, COALESCE(${f.importo}, 0) FROM ${cosa} WHERE ${f.buone}) GROUP BY anno`).bind(cosa).all();
  return new Map(results.map((r) => [r.anno, r]));
}

export async function paginaRiepilogo(c) {
  const { env, io } = c, tutto = haRuolo(io, "amministrazione");
  const magazzino = tutto || haRuolo(io, "materiale"), fondo = tutto || haRuolo(io, "rimborsi"), niente = new Map();
  const [uscite, comande, rimborsi] = await Promise.all([
    magazzino ? env.NOLEGGIO.riepilogo() : [], magazzino ? totali(env, "comande") : niente, fondo ? totali(env, "rimborsi") : niente]);
  const anni = [...new Set([...uscite.map((x) => x.anno), ...comande.keys(), ...rimborsi.keys()])].sort((a, b) => b - a);
  const riga = (...celle) => html`<tr>${celle.map((x, i) => i ? html`<td>${x}</td>` : html`<th scope="row">${x}</th>`)}</tr>`;
  const tabella = (titoli, righe) => html`<div class="scorre stretta" tabindex="0" role="region" aria-label="${titoli[0]}"><table class="totali"><thead><tr>${titoli.map((t) => html`<th scope="col">${t}</th>`)}</tr></thead><tbody>${righe}</tbody></table></div>`;

  const anno = (a) => {
    const suoi = uscite.filter((x) => x.anno === a), co = comande.get(a), ri = rimborsi.get(a);
    const somma = (righe, campo) => righe.reduce((s, x) => s + x[campo], 0);
    const articoli = [...Map.groupBy(suoi.filter((x) => x.articolo), (x) => x.articolo).values()]
      .map((g) => ({ nome: g[0].nome, volte: somma(g, "volte"), pezzi: somma(g, "pezzi") })).sort((x, y) => y.pezzi - x.pezzi || x.nome.localeCompare(y.nome));
    return html`
    <section><h2>${a}</h2><div>
      ${tabella(["", "Quante", "Importo"], html`
        ${magazzino ? Object.entries(MATERIALE).map(([k, nome]) => {
          const x = suoi.find((y) => y.tipo === k && !y.articolo);
          return riga(nome, x ? x.volte : 0, k === "giovani" ? "gratis" : franchi((x ? x.totale : 0) * 100));
        }) : ""}
        ${magazzino ? riga("Comande di materiale consegnate", co ? co.volte : 0, franchi(co ? co.totale : 0)) : ""}
        ${fondo && a >= DAL_ANNO ? riga("Rimborsi formazione versati", ri ? ri.volte : 0, html`${franchi(ri ? ri.totale : 0)} <span class="muted">su ${franchi(BUDGET)}</span>`) : ""}`)}
      ${articoli.length ? html`<details class="voce"><summary><strong>Articoli più richiesti</strong></summary>
        ${tabella(["", "Richieste", "Pezzi"], articoli.map((x) => riga(x.nome, x.volte, x.pezzi)))}</details>` : ""}
    </div></section>`;
  };
  return pagina(c, "Riepilogo", html`
    <h1>Riepilogo annuale</h1>
    <p class="lead">Solo totali, senza nomi: restano anche quando le singole richieste vengono cancellate.</p>
    ${anni.length ? anni.map(anno) : html`<p>Ancora niente da riassumere.</p>`}
    <p class="muted">${magazzino ? "Il materiale conta da quando viene ritirato, con l’importo previsto e, dopo la riconsegna, quello pagato; le comande quando sono consegnate. " : ""}${fondo ? "I rimborsi contano quando sono versati, nell’anno del budget." : ""}</p>`);
}
