// Area riservata: casella delle idee. Chiunque entra nell'area manda un'idea o un suggerimento per la sezione (/idee), con il
// suo nome o in forma anonima; chi ha il ruolo «amministrazione» le legge in Gestione › Amministrazione › Idee (/gestione/idee).
// In forma anonima non si salva niente che porti alla persona: né il numero, né il nome, né l'e-mail, e la data è solo il giorno;
// nemmeno il registro ne tiene traccia. Si cancellano CONSERVA_IDEE mesi dopo l'invio (scheduled() in worker.js).

import { Errore, html, crudo, pagina, modulo, vai, testo, oggi, dataCh, responsabili, mailA } from "./comune.js";

export const CONSERVA_IDEE = 24;   // mesi
const MAX = 4000;

const sue = async (env, io) => (await env.DB.prepare("SELECT * FROM idee WHERE persona = ? ORDER BY id DESC").bind(io.id).all()).results;

// ------------------------------------------------------------------ per chi scrive

export async function idee(c) {
  const { env, io, request } = c;
  if (request.method === "POST") {
    const f = await modulo(c), t = testo(f.get("testo"), MAX, true), anonima = f.get("anonima") === "1";
    if (!t) throw new Errore("Scrivi la tua idea.");
    await env.DB.prepare("INSERT INTO idee (persona, nome, email, testo, creata) VALUES (?, ?, ?, ?, ?)")
      .bind(anonima ? null : io.id, anonima ? null : io.nome, anonima ? null : io.email, t, oggi()).run();
    // a chi le legge, senza il testo: si legge nell'area
    for (const r of await responsabili(env, "amministrazione")) {
      if (r.email === io.email && !anonima) continue;
      c.ctx.waitUntil(mailA(c, "gestione", r.email, r.nome, anonima ? "Area riservata: nuova idea anonima" : `Area riservata: nuova idea di ${io.nome}`,
        `Nella casella delle idee ne è arrivata una nuova.\n\nPer leggerla: ${c.url.origin}/gestione/idee\n\nCAS Ticino`));
    }
    return vai(`/idee?ok=${anonima ? "idea_anonima" : "idea_inviata"}`);
  }
  const mie = await sue(env, io);
  return pagina(c, "Idee e suggerimenti", html`
    <h1>Idee e suggerimenti</h1>
    <p class="lead">Un’idea per una gita, un corso, la sezione o quest’area? Scrivila qui: la legge il comitato.</p>
    <form method="post" action="/idee">
      <label>La tua idea <textarea name="testo" rows="7" maxlength="${MAX}" required></textarea></label>
      <label class="spunta"><input type="checkbox" name="anonima" value="1"> <span>Mandala in forma anonima<small>Non salviamo né il tuo nome né la tua e-mail: nessuno, nemmeno chi gestisce l’area, può sapere chi l’ha scritta. Così però non ti possiamo rispondere.</small></span></label>
      <p><button class="primario">Invia</button></p>
    </form>
    <section><h2>Le tue idee</h2>
      ${mie.length ? html`<ul class="elenco idee">${mie.map((x) => html`<li><span class="lungo"><span class="muted">${dataCh(x.creata)}${x.letta ? " · letta" : ""}</span><br><span class="testo">${x.testo}</span></span></li>`)}</ul>`
        : html`<p class="muted">Non hai ancora mandato idee con il tuo nome. Quelle anonime non compaiono qui.</p>`}
    </section>`, 200, { stile: STILE });
}

// ------------------------------------------------------------------ per chi le legge

export async function gestioneIdee(c) {
  const { env, request } = c;
  if (request.method === "POST") {
    const f = await modulo(c), id = Number(f.get("id")), azione = f.get("azione");
    if (!Number.isInteger(id)) throw new Errore("Idea non valida.");
    if (azione === "letta") await env.DB.prepare("UPDATE idee SET letta = 1 WHERE id = ?").bind(id).run();
    else if (azione === "nuova") await env.DB.prepare("UPDATE idee SET letta = 0 WHERE id = ?").bind(id).run();
    else if (azione === "elimina") await env.DB.prepare("DELETE FROM idee WHERE id = ?").bind(id).run();
    else throw new Errore("Azione non valida.");
    return vai(`/gestione/idee?ok=${azione === "elimina" ? "idea_eliminata" : "idea_letta"}`);
  }
  const { results } = await env.DB.prepare("SELECT * FROM idee ORDER BY letta, id DESC").all();
  const [nuove, lette] = [results.filter((x) => !x.letta), results.filter((x) => x.letta)];
  const voce = (x) => html`<li>
    <p class="muted">${dataCh(x.creata)} · ${x.nome ? html`${x.nome}${x.email ? html` · <a href="mailto:${x.email}">${x.email}</a>` : ""}` : "anonima"}</p>
    <p class="testo">${x.testo}</p>
    <form method="post" action="/gestione/idee" class="azioni"><input type="hidden" name="id" value="${x.id}">
      ${x.letta ? html`<button name="azione" value="nuova">Segna come da leggere</button>` : html`<button name="azione" value="letta" class="primario">Segna come letta</button>`}
      <details class="elimina"><summary>Elimina…</summary><p>Eliminare questa idea? Non si può annullare.</p><button name="azione" value="elimina">Sì, elimina</button></details>
    </form></li>`;
  return pagina(c, "Idee", html`
    <h1>Idee e suggerimenti</h1>
    <p class="lead">Quello che i capigita mandano dalla casella delle idee, con il nome o in forma anonima. Si cancellano da sole dopo ${CONSERVA_IDEE} mesi.</p>
    <section><h2>Da leggere</h2>
      ${nuove.length ? html`<ul class="elenco idee">${nuove.map(voce)}</ul>` : html`<p class="muted">Nessuna idea nuova.</p>`}
    </section>
    ${lette.length ? html`<section><h2>Lette</h2><ul class="elenco idee">${lette.map(voce)}</ul></section>` : ""}`, 200, { stile: STILE });
}

const STILE = `
.idee li{display:block;padding:14px 0}
.idee li>p{margin:0 0 6px}
.idee .testo{white-space:pre-line}
.idee .azioni{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px 16px;margin-top:10px}
.idee .azioni .elimina{margin:0}
`;
