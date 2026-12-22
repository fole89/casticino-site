// Area riservata: «Cerca sostituto», dentro «Le mie gite» (/gite). Un capogita cerca chi lo sostituisca, o un co-capogita, per una sua gita futura del
// programma; gli altri si offrono, lui ne sceglie uno e gli altri lo sanno. Le iscrizioni e il nome del capogita restano su Droptour:
// finché là non c'è il nome nuovo, la pagina lo ricorda a chi ha cercato.
//
//   aperta → (scegli) → trovata; ritirata: da chi ha cercato, o quando cerca di nuovo per la stessa gita
//
// Quando uno cerca non parte nessuna e-mail, per non consumare quelle del giorno: gli altri lo vedono in «Da fare» quando entrano, e chi
// ha le notifiche sul telefono (push.js) ne riceve una.
// Si scrive solo a una persona per volta: a chi cerca quando qualcuno si offre, a chi si è offerto quando è deciso.
// Il giorno dopo l'inizio della gita ricerca e offerte, con i telefoni, si cancellano (scheduled() in worker.js).

import { Errore, html, pagina, modulo, vai, testo, oggi, giorno, mailA, passa } from "./comune.js";
import { notificheAttive, notificaMolti } from "./push.js";
import { chiave, guidata, gitaProgramma, quandoGita, DROPTOUR_CAPIGITA } from "./programma.js";

const MAX_TESTO = 1000, MAX_NOTA = 500, MAX_TELEFONO = 40;
const TIPI = { sostituto: ["un sostituto", "Un sostituto: io non posso esserci"], co: ["un co-capogita", "Un co-capogita: conduciamo insieme"] };

// ------------------------------------------------------------------ dati

const CAMPI = `s.*, p.capigita AS guide, coalesce(p.annullata, 0) AS annullata FROM sostituti s JOIN monitori m ON m.id = s.persona AND m.attivo = 1 LEFT JOIN programma p ON p.id = s.gita`;
const leggi = (x) => x && { ...x, guide: JSON.parse(x.guide || "[]") };
const visibili = async (env) => (await env.DB.prepare(`SELECT ${CAMPI} WHERE s.stato IN ('aperta', 'trovata') AND s.dal >= ? AND coalesce(p.annullata, 0) = 0 ORDER BY s.dal, s.id`)
  .bind(oggi()).all()).results.map(leggi);
const offerte = async (env, righe) => Map.groupBy((await env.DB.prepare("SELECT * FROM offerte_sostituti WHERE richiesta IN (SELECT value FROM json_each(?)) ORDER BY id")
  .bind(JSON.stringify(righe.map((x) => x.id))).all()).results, (o) => o.richiesta);
// su Droptour c'è già chi è stato scelto (e, se è un sostituto, non c'è più chi ha cercato)
const sistemata = (x) => x.guide.some((n) => chiave(n) === chiave(x.scelto)) && (x.tipo === "co" || !guidata({ nome: x.nome }, x.guide));

// per «Da fare»: ricerche mie con offerte da guardare, nomi da cambiare su Droptour, e ricerche degli altri a cui non ho ancora risposto
export async function sostitutiDaFare(env, io) {
  const [{ results }, altri] = await env.DB.batch([env.DB.prepare(`SELECT ${CAMPI.replace(" FROM", ", (SELECT COUNT(*) FROM offerte_sostituti o WHERE o.richiesta = s.id) AS offerte FROM")}
    WHERE s.persona = ? AND s.stato IN ('aperta', 'trovata') AND s.dal >= ? AND coalesce(p.annullata, 0) = 0`).bind(io.id, oggi()),
  env.DB.prepare(`SELECT ${CAMPI} WHERE s.stato = 'aperta' AND s.dal >= ?1 AND s.persona <> ?2 AND coalesce(p.annullata, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM offerte_sostituti o WHERE o.richiesta = s.id AND o.persona = ?2)
    AND NOT EXISTS (SELECT 1 FROM no_sostituti n WHERE n.richiesta = s.id AND n.persona = ?2) ORDER BY s.dal, s.id`).bind(oggi(), io.id)]);
  const altre = altri.results.map(leggi).filter((x) => !guidata(io, x.guide)), x = altre[0];
  const mie = results.map(leggi);
  return { scegliere: mie.filter((x) => x.stato === "aperta" && x.offerte).length, droptour: mie.filter((x) => x.stato === "trovata" && !sistemata(x)).length,
    altre: altre.length, chi: x ? `${x.nome} cerca ${TIPI[x.tipo][0]}: ${x.titolo}, ${quandoGita(x)}` : "" };
}

// ------------------------------------------------------------------ pagine

// tutto sta in «Le mie gite» (programma.js); qui il modulo per una gita e le azioni
export async function sostituti(c) {
  const { request, url } = c, post = request.method === "POST";
  if (url.pathname === "/gite/sostituto") return post ? cerca(c) : paginaCerca(c);
  const m = url.pathname.match(/^\/gite\/sostituto\/(\d{1,9})$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);
  return cambia(c, Number(m[1]));
}

async function paginaCerca(c) {
  const id = c.url.searchParams.get("gita"), g = /^\d{1,9}$/.test(id || "") ? await gitaProgramma(c.env, Number(id)) : null;
  if (!g || g.annullata || g.dal < oggi() || !guidata(c.io, g.capigita)) return vai("/gite");
  return pagina(c, "Cerca sostituto", html`
    <h1>Cerca sostituto</h1>
    <p class="lead">Non puoi condurre la gita, o ti serve un co-capogita? Chiedilo agli altri capigita.</p>
    ${moduloNuova(g, notificheAttive(c.env))}`);
}

// per «Le mie gite»: le sezioni con le ricerche, solo se ce ne sono, e i numeri delle gite per cui la persona sta già cercando
export async function sezioniSostituti({ env, io }) {
  const tutte = await visibili(env), off = tutte.length ? await offerte(env, tutte) : new Map();
  const no = new Set(tutte.length ? (await env.DB.prepare("SELECT richiesta FROM no_sostituti WHERE persona = ?").bind(io.id).all()).results.map((x) => x.richiesta) : []);
  const mie = tutte.filter((x) => x.persona === io.id), altre = tutte.filter((x) => x.persona !== io.id && x.stato === "aperta" && !guidata(io, x.guide));
  const scelto = tutte.filter((x) => x.stato === "trovata" && x.scelta === io.id);
  // le ricerche degli altri stanno sotto le proprie gite, una riga ciascuna; `aperte`: quelle a cui non ha ancora risposto
  const mio = (x) => (off.get(x.id) || []).find((o) => o.persona === io.id), aperte = altre.filter((x) => !mio(x) && !no.has(x.id)).length;
  return { aperte, cercate: mie.filter((x) => x.stato === "aperta").map((x) => x.gita), sezioni: html`
    ${mie.length ? html`<section><h2>Le tue ricerche</h2>${mie.map((x) => mia(x, off.get(x.id) || []))}</section>` : ""}
    ${scelto.length ? html`<section><h2>Contano su di te</h2>${scelto.map((x) => html`<article class="comanda">${testata(x)}
      <p>${x.tipo === "co" ? `Conduci con ${x.nome}.` : `Sostituisci ${x.nome}.`} Per accordarvi: <a href="mailto:${x.email}">${x.email}</a></p></article>`)}</section>` : ""}`,
    altre: altre.length ? html`<section id="cercano"><h2>Chi cerca un sostituto</h2><div>${altre.map((x) => altra(x, mio(x), no.has(x.id)))}</div></section>` : "" };
}

const testata = (x, stato = "") => html`<h3>${x.titolo}</h3>
        <p class="muted">${quandoGita(x)} · <a href="/gite/${x.gita}">Dettagli della gita</a>${stato}</p>`;

const moduloNuova = (g, app) => html`
      <form method="post" action="/gite/sostituto"><input type="hidden" name="gita" value="${g.id}">
        <p><strong>${g.titolo}</strong><br><span class="muted">${quandoGita(g)}</span> · <a href="/gite">Un’altra gita</a></p>
        <label>Cosa cerchi <select name="tipo" required>${Object.entries(TIPI).map(([k, [, nome]]) => html`<option value="${k}">${nome}</option>`)}</select></label>
        <label>Cosa è utile sapere (facoltativo) <textarea name="testo" rows="4" maxlength="${MAX_TESTO}"></textarea></label>
        <p class="muted">Per esempio quanti iscritti ci sono o cosa è già organizzato. Lo leggono tutti i capigita: niente nomi dei partecipanti né motivi di salute.</p>
        <p class="muted">Gli altri capigita vedono la ricerca in «Da fare» quando entrano nell’area${app ? " e chi ha l’app riceve una notifica" : ""}. Non parte nessuna e-mail: se manca poco alla gita, senti anche tu qualcuno.</p>
        <button class="primario">Cerca</button>
      </form>`;

const chiamalo = (o) => html`<a href="mailto:${o.email}">${o.email}</a>${o.telefono ? html` · <a href="tel:${o.telefono.replace(/[^\d+]/g, "")}">${o.telefono}</a>` : ""}`;

function mia(x, off) {
  const cerchi = html`<p>Cerchi ${TIPI[x.tipo][0]}, dal ${giorno(x.creata)}.</p>${x.testo ? html`<p class="testo">${x.testo}</p>` : ""}`;
  if (x.stato === "trovata") {
    const o = off.find((y) => y.persona === x.scelta);
    return html`<article class="comanda" id="n${x.id}">${testata(x)}
        <p><span class="stato stato--approvata">Trovato</span> <strong>${x.scelto}</strong>${o ? html` · ${chiamalo(o)}` : ""}</p>
        ${sistemata(x) ? "" : html`<p class="nota">Manca un passo: su Droptour il nome del capogita non cambia da solo. <a href="${DROPTOUR_CAPIGITA}" rel="noopener">Aggiornalo su Droptour</a>; qui si vede dal giorno dopo.</p>`}
        <p class="muted">Se ${x.scelto} non può più, avvisatevi e cerca di nuovo dalla gita qui sotto.</p>
      </article>`;
  }
  return html`<article class="comanda" id="n${x.id}">${testata(x)}
        ${cerchi}
        ${off.length ? html`<p><strong>${off.length === 1 ? "Si è offerta una persona" : `Si sono offerte ${off.length} persone`}</strong></p>
        ${off.map((o) => html`<form method="post" action="/gite/sostituto/${x.id}"><input type="hidden" name="offerta" value="${o.id}">
          <p><strong>${o.nome}</strong> · ${chiamalo(o)}</p>${o.nota ? html`<p class="testo">${o.nota}</p>` : ""}
          <button name="azione" value="scegli" class="primario">Scegli ${o.nome}</button></form>`)}` : html`<p class="muted">Ancora nessuna offerta. Quando qualcuno si offre ti scriviamo.</p>`}
        <details class="elimina"><summary>Chiudi la ricerca…</summary>
          <form method="post" action="/gite/sostituto/${x.id}"><p>Non ti serve più, o hai trovato in un altro modo? Chi si è offerto riceve un’e-mail.</p><button name="azione" value="ritira">Sì, chiudi</button></form>
        </details>
      </article>`;
}

// no: ha già risposto «Non posso»; può sempre ripensarci e offrirsi
const altra = (x, o, no) => html`<details class="voce" id="n${x.id}"><summary><strong>${x.titolo}</strong> <span class="muted">${quandoGita(x)} · ${x.nome} cerca ${TIPI[x.tipo][0]}</span>${o ? html` <span class="stato">Offerta mandata</span>` : no ? html` <span class="stato">Non posso</span>` : ""}</summary>
        <p><a href="/gite/${x.gita}">Dettagli della gita</a></p>${x.testo ? html`<p class="testo">${x.testo}</p>` : ""}
        ${o ? html`<p>${x.nome} ti scrive appena sceglie.</p>
        <details class="elimina"><summary>Ritira l’offerta…</summary>
          <form method="post" action="/gite/sostituto/${x.id}"><p>${x.nome} riceve un’e-mail.</p><button name="azione" value="togli">Sì, ritira</button></form>
        </details>` : html`
        <div class="risposte"><details class="apri"><summary>Mi offro</summary>
          <form method="post" action="/gite/sostituto/${x.id}">
            <label>Telefono (facoltativo) <input type="tel" name="telefono" maxlength="${MAX_TELEFONO}" autocomplete="tel"></label>
            <label>Messaggio (facoltativo) <textarea name="nota" rows="3" maxlength="${MAX_NOTA}"></textarea></label>
            <p class="muted">Il tuo nome, la tua e-mail e il telefono li vede solo ${x.nome}.</p>
            <button name="azione" value="offri" class="primario">Mi offro</button>
          </form>
        </details>
        ${no ? html`<p class="muted">Hai risposto che non puoi: non è più in «Da fare». Se cambi idea, puoi ancora offrirti.</p>`
          : html`<form method="post" action="/gite/sostituto/${x.id}"><button name="azione" value="no">Non posso</button></form>`}</div>`}
      </details>`;

// ------------------------------------------------------------------ azioni

const saluto = "\n\nCAS Ticino";

async function cerca(c) {
  const { env, io, ctx } = c, f = await modulo(c), id = f.get("gita"), tipo = f.get("tipo");
  const g = /^\d{1,9}$/.test(id || "") ? await gitaProgramma(env, Number(id)) : null;
  if (!g || g.annullata || g.dal < oggi() || !guidata(io, g.capigita)) throw new Errore("Scegli una tua gita futura del programma.");
  if (!Object.hasOwn(TIPI, tipo)) throw new Errore("Scegli che cosa cerchi.");
  const nota = testo(f.get("testo"), MAX_TESTO, true), adesso = new Date();
  const [, r] = await env.DB.batch([
    env.DB.prepare("UPDATE sostituti SET stato = 'ritirata', aggiornata = ? WHERE gita = ? AND persona = ? AND stato = 'trovata'").bind(adesso.toISOString(), g.id, io.id),
    env.DB.prepare(`INSERT INTO sostituti (gita, titolo, dal, al, tipo, testo, persona, nome, email, stato, creata, aggiornata)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'aperta', ?10, ?10 WHERE NOT EXISTS (SELECT 1 FROM sostituti WHERE gita = ?1 AND persona = ?7 AND stato = 'aperta')`)
      .bind(g.id, g.titolo, g.dal, g.al, tipo, nota, io.id, io.nome, io.email, adesso.toISOString()),
  ]);
  if (!r.meta.changes) throw new Errore("Per questa gita hai già una ricerca aperta.", 409);
  if (notificheAttive(env)) ctx.waitUntil(avvisaAltri(env, io, g, tipo).catch((e) => console.log("sostituti", e.message)));
  return vai("/gite?ok=ricerca_aperta");
}

// una notifica agli altri capigita che le hanno; chi chiude e riapre la stessa ricerca in giornata non la fa ripartire
async function avvisaAltri(env, io, g, tipo) {
  const ieri = new Date(Date.now() - 24 * 3600e3).toISOString();
  if ((await env.DB.prepare("SELECT COUNT(*) AS n FROM sostituti WHERE gita = ? AND persona = ? AND creata > ?").bind(g.id, io.id, ieri).first()).n > 1) return;
  const { results } = await env.DB.prepare(`SELECT DISTINCT m.id, m.nome FROM monitori m JOIN dispositivi d ON d.persona = m.id WHERE m.attivo = 1 AND m.capanna = '' AND m.id <> ?
    AND NOT EXISTS (SELECT 1 FROM mail_spente s WHERE s.persona = m.id AND s.tipo = 'sostituti')`).bind(io.id).all();
  await notificaMolti(env, results.filter((p) => !guidata(p, g.capigita)).map((p) => p.id),
    { titolo: tipo === "co" ? "Si cerca un co-capogita" : "Si cerca un sostituto", testo: `${g.titolo}, ${quandoGita(g)}`, via: "/gite#cercano" });
}

async function cambia(c, id) {
  const { env, io, ctx, url } = c, f = await modulo(c), azione = f.get("azione");
  const x = leggi(await env.DB.prepare(`SELECT ${CAMPI} WHERE s.id = ?`).bind(id).first());
  if (!x || x.dal < oggi() || x.annullata) throw new Errore("Ricerca non trovata: forse la gita è già passata o è stata annullata.", 404);
  const mio = x.persona === io.id, chiusa = () => new Errore("Questa ricerca nel frattempo è stata chiusa.", 409), gita = `${x.titolo}, ${quandoGita(x)}`;
  const scrivi = (a, nome, oggetto, corpo, rispondiA) => ctx.waitUntil(mailA(c, "offerte", a, nome, oggetto, `Ciao ${nome},\n\n${corpo}${saluto}`, rispondiA));
  if (x.stato !== "aperta") throw chiusa();

  if (azione === "offri" && !mio) {
    if (guidata(io, x.guide)) throw new Errore("Conduci già questa gita.");
    const telefono = testo(f.get("telefono"), MAX_TELEFONO), nota = testo(f.get("nota"), MAX_NOTA, true);
    if (telefono && !/^\+?[\d\s()/.-]{6,}$/.test(telefono)) throw new Errore("Controlla il numero di telefono.");
    const r = await env.DB.prepare(`INSERT INTO offerte_sostituti (richiesta, persona, nome, email, telefono, nota, creata)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM sostituti WHERE id = ? AND stato = 'aperta') ON CONFLICT DO NOTHING`)
      .bind(id, io.id, io.nome, io.email, telefono, nota, new Date().toISOString(), id).run();
    // un doppio clic non manda due e-mail
    if (r.meta.changes) scrivi(x.email, x.nome, `${io.nome} si offre: ${x.titolo}`,
      `${io.nome} si offre per ${gita}.\n${nota ? `\n${nota}\n` : ""}\nE-mail: ${io.email}${telefono ? `\nTelefono: ${telefono}` : ""}\n\nPer scegliere: ${url.origin}/gite`, io.email);
    return vai("/gite?ok=offerta_fatta");
  }
  if (azione === "no" && !mio) {
    // lo sa solo l'area, per toglierla da «Da fare»: a chi cerca non si dice
    await env.DB.prepare("INSERT INTO no_sostituti (richiesta, persona) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(id, io.id).run();
    return vai("/gite?ok=ricerca_no");
  }
  if (azione === "togli" && !mio) {
    // solo finché è aperta: chi è già stato scelto si accorda di persona
    const r = await env.DB.prepare("DELETE FROM offerte_sostituti WHERE richiesta = ?1 AND persona = ?2 AND EXISTS (SELECT 1 FROM sostituti WHERE id = ?1 AND stato = 'aperta')").bind(id, io.id).run();
    if (!r.meta.changes) throw chiusa();
    scrivi(x.email, x.nome, `${io.nome} ha ritirato l’offerta: ${x.titolo}`, `${io.nome} non può più per ${gita}.\n\nLa tua ricerca: ${url.origin}/gite`);
    return vai("/gite?ok=offerta_tolta");
  }
  if (!mio) throw new Errore("Azione non valida.", 403);

  const off = (await offerte(env, [x])).get(id) || [];
  if (azione === "scegli") {
    const o = off.find((y) => String(y.id) === f.get("offerta"));
    if (!o) throw new Errore("Questa offerta non c’è più: è stata ritirata.", 409);
    if (!await passa(c, "sostituti", x, `Scelto ${o.nome}`, { stato: "trovata", scelta: o.persona, scelto: o.nome }, ["EXISTS (SELECT 1 FROM offerte_sostituti WHERE id = ?)", o.id])) throw chiusa();
    scrivi(o.email, o.nome, `${x.nome} conta su di te: ${x.titolo}`,
      `${x.nome} ti ha scelto per ${gita}. ${x.tipo === "co" ? "La conducete insieme." : "La conduci tu al suo posto."}\n\nPer accordarvi scrivi a ${x.email}, o rispondi a questa e-mail.\n\nI dettagli della gita: ${url.origin}/gite/${x.gita}`, x.email);
    for (const y of off) if (y.id !== o.id) scrivi(y.email, y.nome, `Già trovato: ${x.titolo}`, `${x.nome} ha già trovato ${TIPI[x.tipo][0]} per ${gita}. Grazie per esserti fatto avanti!`);
    return vai("/gite?ok=sostituto_scelto");
  }
  if (azione === "ritira") {
    if (!await passa(c, "sostituti", x, "Ricerca chiusa", { stato: "ritirata" })) throw chiusa();
    for (const y of off) scrivi(y.email, y.nome, `Ricerca chiusa: ${x.titolo}`, `${x.nome} non cerca più per ${gita}. Grazie per esserti fatto avanti!`);
    return vai("/gite?ok=ricerca_chiusa");
  }
  throw new Errore("Azione non valida.");
}
