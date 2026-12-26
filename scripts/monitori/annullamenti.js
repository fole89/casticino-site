// Area riservata: richieste di annullamento, dentro «Le mie gite» (/gite). Il capogita non annulla da sé una gita del programma: lo chiede
// qui con un motivo, e chi ha il ruolo «programma» accetta o rifiuta in Gestione › Programma gite (proposte.js).
//
//   inviata → accettata (poi chi gestisce la annulla a mano su Droptour) o rifiutata (con un motivo); ritirata: da chi l'ha mandata
//
// Fa stato Droptour: finché la gita là non risulta annullata, il numero su «Programma gite» lo ricorda a chi gestisce il programma.
// Le richieste si cancellano il giorno dopo l'inizio della gita (scheduled() in worker.js).

import { Errore, html, pagina, modulo, vai, testo, oggi, giorno, mailA, passa, responsabili } from "./comune.js";
import { guidata, gitaProgramma, quandoGita, DROPTOUR_CAPIGITA } from "./programma.js";

const MAX_TESTO = 1000;
const CAMPI = `a.*, m.nome, m.email, p.titolo, p.dal, p.al, p.capigita, p.annullata
  FROM annullamenti a JOIN monitori m ON m.id = a.persona JOIN programma p ON p.id = a.gita`;

// l'ultima richiesta di ogni gita futura non ancora annullata
const ultime = async (env) => (await env.DB.prepare(`SELECT ${CAMPI} WHERE p.dal >= ? AND p.annullata = 0
  AND a.id = (SELECT MAX(id) FROM annullamenti WHERE gita = a.gita AND stato <> 'ritirata') ORDER BY p.dal, a.id`).bind(oggi()).all())
  .results.map((x) => ({ ...x, capigita: JSON.parse(x.capigita) }));

// ------------------------------------------------------------------ capogita

// accanto a una propria gita futura: il link per chiederlo, o a che punto è la richiesta. aperte: numero della gita → stato
export const linkAnnullamento = (x, aperte, classe = "") => ({ inviata: "annullamento chiesto", accettata: "annullamento accettato" })[aperte.get(x.id)]
  || html`<a class="${classe}" href="/gite/annullamento?gita=${x.id}">Chiedi di annullarla</a>`;

// per «Le mie gite»: le richieste per le gite che la persona conduce. Il motivo lo rilegge solo chi l'ha scritto, non l'altro capogita
export async function sezioneAnnullamenti({ env, io }) {
  const mie = (await ultime(env)).filter((x) => guidata(io, x.capigita));
  return { aperte: new Map(mie.map((x) => [x.gita, x.stato])), sezione: mie.length ? html`<section><h2>Richieste di annullamento</h2>${mie.map((x) => html`
      <article class="comanda"><h3>${x.titolo}</h3>
        <p class="muted">${quandoGita(x)} · <a href="/gite/${x.gita}">Dettagli della gita</a></p>
        <p>${x.persona === io.id ? "L’hai chiesto" : `L’ha chiesto ${x.nome}`} il ${giorno(x.creata)}. ${
          x.stato === "inviata" ? "Aspetta la risposta di chi gestisce il programma." : x.stato === "accettata" ? html`<span class="stato stato--approvata">Accettata</span> Chi gestisce il programma la annulla su Droptour; qui si vede dal giorno dopo.`
          : html`<span class="stato">Non accolta</span> La gita resta in programma.`}</p>
        ${x.persona === io.id ? html`<p class="testo">${x.motivo}</p>` : ""}
        ${x.risposta ? html`<p class="testo"><strong>Risposta:</strong> ${x.risposta}</p>` : ""}
        ${x.stato === "inviata" && x.persona === io.id ? html`<details class="elimina"><summary>Ritira la richiesta…</summary>
          <form method="post" action="/gite/annullamento/${x.id}"><p>La gita resta in programma.</p><button>Sì, ritira</button></form>
        </details>` : ""}
      </article>`)}</section>` : "" };
}

export async function annullamenti(c) {
  const { env, io, request, url } = c, post = request.method === "POST";
  if (url.pathname === "/gite/annullamento") return post ? chiedi(c) : paginaChiedi(c);
  const m = url.pathname.match(/^\/gite\/annullamento\/(\d{1,9})$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);
  const x = await env.DB.prepare("SELECT * FROM annullamenti WHERE id = ? AND persona = ?").bind(Number(m[1]), io.id).first();
  if (!x || x.stato !== "inviata" || !await passa(c, "annullamenti", x, "Ritirata", { stato: "ritirata" })) throw new Errore("Questa richiesta non si può più ritirare: ha già una risposta.", 409);
  return vai("/gite?ok=annullamento_ritirato");
}

const miaFutura = async ({ env, io }, id) => {
  const g = /^\d{1,9}$/.test(id || "") ? await gitaProgramma(env, Number(id)) : null;
  return g && !g.annullata && g.dal >= oggi() && guidata(io, g.capigita) ? g : null;
};

async function paginaChiedi(c) {
  const g = await miaFutura(c, c.url.searchParams.get("gita"));
  if (!g) return vai("/gite");
  return pagina(c, "Chiedi di annullare la gita", html`
    <h1>Chiedi di annullare la gita</h1>
    <p class="lead">Decide chi gestisce il programma: fino ad allora la gita resta valida.</p>
    <form method="post" action="/gite/annullamento"><input type="hidden" name="gita" value="${g.id}">
      <p><strong>${g.titolo}</strong><br><span class="muted">${quandoGita(g)}</span> · <a href="/gite">Un’altra gita</a></p>
      <label>Motivo <textarea name="motivo" rows="4" required maxlength="${MAX_TESTO}"></textarea></label>
      <p class="muted">Lo legge solo chi gestisce il programma gite.</p>
      <button class="primario">Invia la richiesta</button>
    </form>`);
}

async function chiedi(c) {
  const { env, io, ctx, url } = c, f = await modulo(c), g = await miaFutura(c, f.get("gita")), motivo = testo(f.get("motivo"), MAX_TESTO, true);
  if (!g) throw new Errore("Scegli una tua gita futura del programma.");
  if (!motivo) throw new Errore("Scrivi il motivo.");
  const r = await env.DB.prepare(`INSERT INTO annullamenti (gita, persona, motivo, stato, creata, aggiornata)
    SELECT ?1, ?2, ?3, 'inviata', ?4, ?4 WHERE NOT EXISTS (SELECT 1 FROM annullamenti WHERE gita = ?1 AND stato IN ('inviata', 'accettata'))`)
    .bind(g.id, io.id, motivo, new Date().toISOString()).run();
  if (!r.meta.changes) throw new Errore("Per questa gita l’annullamento è già stato chiesto.", 409);
  for (const p of await responsabili(env, "programma")) ctx.waitUntil(mailA(c, "gestione", p.email, p.nome, `Richiesta di annullamento: ${g.titolo}`,
    `Ciao ${p.nome},\n\n${io.nome} chiede di annullare ${g.titolo}, ${quandoGita(g)}.\n\n${motivo}\n\nPer rispondere: ${url.origin}/gestione/programma\n\nCAS Ticino`, io.email));
  return vai("/gite?ok=annullamento_chiesto");
}

// ------------------------------------------------------------------ gestione (ruolo «programma», già controllato in worker.js)

export async function sezioneGestione(env) {
  const tutte = await ultime(env), con = (stato) => tutte.filter((x) => x.stato === stato), accettate = con("accettata"), rifiutate = con("rifiutata");
  const riga = (x) => html`<strong><a href="/gite/${x.gita}">${x.titolo}</a></strong><br><span class="muted">${quandoGita(x)} · chiesto da <a href="mailto:${x.email}">${x.nome}</a> il ${giorno(x.creata)}</span>`;
  return !tutte.length ? "" : html`<section id="annullamenti"><h2>Richieste di annullamento</h2>
      ${con("inviata").map((x) => html`<article class="comanda" id="n${x.id}"><p>${riga(x)}</p>
        <p class="testo">${x.motivo}</p>
        <form method="post" action="/gestione/programma/annullamenti/${x.id}">
          <label>Risposta (obbligatoria se rifiuti) <textarea name="risposta" rows="3" required maxlength="${MAX_TESTO}"></textarea></label>
          <div class="risposte"><button name="azione" value="accetta" class="primario" formnovalidate>Accetta</button> <button name="azione" value="rifiuta">Rifiuta</button></div>
        </form></article>`)}
      ${accettate.length ? html`<h3>Accettate, da annullare su Droptour</h3>
      <p class="muted">Annullale su <a href="${DROPTOUR_CAPIGITA}" rel="noopener">Droptour</a>: qui spariscono dal giorno dopo.</p>
      <ul class="elenco">${accettate.map((x) => html`<li><span class="lungo">${riga(x)}</span></li>`)}</ul>` : ""}
      ${rifiutate.length ? html`<h3>Non accolte</h3>
      <ul class="elenco">${rifiutate.map((x) => html`<li><span class="lungo">${riga(x)}<br>${x.risposta}</span></li>`)}</ul>` : ""}
    </section>`;
}

export async function decidiAnnullamento(c, id) {
  const { env, ctx, url } = c, f = await modulo(c), azione = f.get("azione"), risposta = testo(f.get("risposta"), MAX_TESTO, true), si = azione === "accetta";
  if (!si && azione !== "rifiuta") throw new Errore("Azione non valida.");
  if (!si && !risposta) throw new Errore("Scrivi perché la gita non si può annullare.");
  const x = await env.DB.prepare(`SELECT ${CAMPI} WHERE a.id = ?`).bind(id).first();
  if (!x || x.stato !== "inviata" || !await passa(c, "annullamenti", x, si ? "Accettata" : `Non accolta: ${risposta}`, { stato: si ? "accettata" : "rifiutata", risposta })) {
    throw new Errore("Questa richiesta nel frattempo è cambiata: ricarica la pagina.", 409);
  }
  ctx.waitUntil(mailA(c, "annullamenti", x.email, x.nome, `${si ? "Annullamento accettato" : "Annullamento non accolto"}: ${x.titolo}`,
    `Ciao ${x.nome},\n\nla tua richiesta di annullare «${x.titolo}», ${quandoGita(x)}, ${si ? "è stata accettata. La annulla su Droptour chi gestisce il programma." : "non è stata accolta: la gita resta in programma."}${
      risposta ? `\n\n${risposta}` : ""}\n\nLe tue gite: ${url.origin}/gite\n\nCAS Ticino`, c.io.email));
  return vai(`/gestione/programma?ok=${si ? "annullamento_accettato" : "annullamento_rifiutato"}`);
}
