// Area riservata: gestione del noleggio materiale, per chi ha il ruolo «materiale». Richieste, disponibilità ed e-mail ai
// soci stanno nel servizio del noleggio (scripts/noleggio/worker.js, classe Gestione): qui solo le pagine. I due servizi
// si parlano con un collegamento interno di Cloudflare ([[services]] in wrangler.toml), che da fuori non si raggiunge.

import { Errore, html, crudo, pagina, modulo, vai, testo, dataCh, ora, elimina } from "./comune.js";

const VISTE = { attesa: "Da confermare", corso: "Confermate e fuori", concluse: "Concluse" };
const STATI = {
  attesa: ["Da confermare", "da_pagare"], confermata: ["Confermata", "confermata"], ritirata: ["Ritirata", "arrivata"],
  riconsegnata: ["Riconsegnata", ""], rifiutata: ["Rifiutata", ""], annullata: ["Annullata", ""], scaduta: ["Scaduta", ""],
};

// quante richieste aspettano una conferma, per il menu; se il noleggio non risponde il resto dell'area va avanti
export const noleggiDaConfermare = (env) => env.NOLEGGIO.daConfermare().catch((e) => { console.log("noleggio", e.message); return 0; });

export async function gestioneNoleggio(c) {
  const { request, url, env, io } = c, via = url.pathname.slice("/gestione/noleggio".length), post = request.method === "POST";
  if (!via && !post) return paginaNoleggio(c);
  const m = via.match(/^\/(\d+)$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);

  const f = await modulo(c), vista = Object.hasOwn(VISTE, f.get("vista")) ? f.get("vista") : "attesa";
  const r = await env.NOLEGGIO.cambia(Number(m[1]), testo(f.get("azione"), 20), testo(f.get("messaggio"), 2000, true), io.nome);
  if (r.errore) throw new Errore(r.errore, 409);
  return vai(`/gestione/noleggio?vista=${vista}&ok=noleggio`);
}

async function paginaNoleggio(c) {
  const scelta = c.url.searchParams.get("vista"), vista = Object.hasOwn(VISTE, scelta || "") ? scelta : "attesa";
  const { richieste, conti } = await c.env.NOLEGGIO.elenco(vista);
  const quante = { attesa: conti.attesa || 0, corso: (conti.confermata || 0) + (conti.ritirata || 0) };
  return pagina(c, "Gestione noleggio", html`
    <h1>Gestione noleggio</h1>
    <nav class="sezioni" aria-label="Richieste">${Object.entries(VISTE).map(([k, nome]) => html`
      <a href="/gestione/noleggio?vista=${k}"${k === vista ? crudo(' aria-current="page"') : ""}>${nome}${k in quante ? ` (${quante[k]})` : ""}</a>`)}</nav>
    ${richieste.length ? richieste.map((r) => scheda(r, vista)) : html`<p class="muted">Nessuna richiesta.</p>`}`);
}

function scheda(r, vista) {
  const [stato, classe] = STATI[r.stato], giorni = Math.round((Date.parse(r.al) - Date.parse(r.dal)) / 864e5) + 1;
  const bottone = (azione, nome, tipo = "primario") => html`<button name="azione" value="${azione}" class="${tipo}">${nome}</button>`;
  const invia = (contenuto) => html`<form method="post" action="/gestione/noleggio/${r.id}"><input type="hidden" name="vista" value="${vista}">${contenuto}</form>`;
  const messaggio = (etichetta, esempio = "") => html`<label>${etichetta} <textarea name="messaggio" rows="2" maxlength="2000" placeholder="${esempio}"></textarea></label>`;
  return html`
    <article class="comanda">
      <p class="testa"><strong>n. ${r.id} · ${r.nome}</strong> <span class="stato${classe ? ` stato--${classe}` : ""}">${stato}</span></p>
      <p class="muted"><a href="mailto:${r.email}">${r.email}</a> · <a href="tel:${r.telefono.replace(/[^+0-9]/g, "")}">${r.telefono}</a></p>
      <p>${r.al === r.dal ? html`<strong>${dataCh(r.dal)}</strong>` : html`Dal <strong>${dataCh(r.dal)}</strong> al <strong>${dataCh(r.al)}</strong>`} (${giorni} ${giorni === 1 ? "giorno" : "giorni"})</p>
      <ul>${r.righe.map((x) => html`<li>${x.quantita} × ${x.nome}${x.taglia ? ` (${x.taglia})` : ""}</li>`)}</ul>
      <p>Totale indicativo: <strong>Fr.&nbsp;${r.totale}.–</strong></p>
      ${r.note ? html`<p class="testo muted">Osservazioni: ${r.note}</p>` : ""}
      <details class="storia"><summary>Chi ha fatto cosa</summary>
        <p class="testo">${ora(r.creata)} Inviata${r.lingua === "it" ? "" : ` (e-mail in ${{ de: "tedesco", fr: "francese", en: "inglese" }[r.lingua]})`}${r.nota_gestore ? `\n${r.nota_gestore}` : ""}</p></details>
      ${r.stato === "attesa" ? html`
        ${invia(html`${messaggio("Messaggio per il socio (facoltativo)", "Per esempio quando si può ritirare")}${bottone("conferma", "Conferma e avvisa")}`)}
        <details class="elimina"><summary>Rifiuta…</summary>${invia(html`${messaggio("Motivo (facoltativo)")}${bottone("rifiuta", "Rifiuta e avvisa", "")}`)}</details>` : ""}
      ${r.stato === "confermata" ? html`
        ${invia(bottone("ritira", "Materiale ritirato"))}
        <details class="elimina"><summary>Annulla…</summary>${invia(html`${messaggio("Motivo (facoltativo)")}${bottone("annulla", "Annulla il noleggio e avvisa", "")}`)}</details>` : ""}
      ${r.stato === "ritirata" ? invia(bottone("riconsegna", "Materiale riconsegnato")) : ""}
      ${vista === "concluse" ? elimina(`/gestione/noleggio/${r.id}`, "Eliminare la richiesta? Non si può annullare.", html`<input type="hidden" name="vista" value="concluse">`) : ""}
    </article>`;
}
