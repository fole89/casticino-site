// Area riservata: «Cerca sostituto» (/sostituti). Un capogita cerca chi lo sostituisca, o un co-capogita, per una sua gita futura del
// programma; gli altri si offrono, lui ne sceglie uno e gli altri lo sanno. Le iscrizioni e il nome del capogita restano su Droptour:
// finché là non c'è il nome nuovo, la pagina lo ricorda a chi ha cercato.
//
//   aperta → (scegli) → trovata; ritirata: da chi ha cercato, o quando cerca di nuovo per la stessa gita
//
// Con la ricerca parte un'e-mail a chi, secondo la pagina Capigita del sito, guida quel tipo di gite: chi cerca può cambiare le categorie.
// Il giorno dopo l'inizio della gita ricerca e offerte, con i telefoni, si cancellano (scheduled() in worker.js).

import { Errore, html, crudo, pagina, modulo, vai, testo, oggi, dataCh, giorno, mailA, mailMolti, passa } from "./comune.js";
import { chiave, guidata, gitePersona, gitaProgramma, quandoGita, DROPTOUR, DROPTOUR_CAPIGITA } from "./programma.js";
import { capigitaSito } from "./proposte.js";
import { CAPIGITA_DEMO } from "./demo.js";

const MAX_TESTO = 1000, MAX_NOTA = 500, MAX_TELEFONO = 40;
const TIPI = { sostituto: ["un sostituto", "Un sostituto: io non posso esserci"], co: ["un co-capogita", "Un co-capogita: guidiamo insieme"] };
// le categorie della pagina Capigita (RUOLI_CAPIGITA in redazione.js) che si possono avvisare
const CATEGORIE = [["estivo", "Estivo"], ["invernale", "Invernale"], ["arrampicata", "Arrampicata"], ["escursionismo", "Escursionismo"], ["seniori", "Seniori"]];
// proposte secondo il tipo di gita di Droptour; per gli altri (corsi, eventi, bici…) sceglie chi cerca
const PER_TIPO = { ALP: ["estivo"], ESC: ["escursionismo", "estivo"], FER: ["arrampicata", "estivo"], ARR: ["arrampicata"], BOU: ["arrampicata"],
  SA: ["invernale"], RA: ["invernale"], CASC: ["invernale"] };
const proposteCategorie = (g) => [...PER_TIPO[g.sigla] || [], ...(g.gruppi.length && g.gruppi.every((x) => /^senior/i.test(x)) ? ["seniori"] : [])];

// ------------------------------------------------------------------ dati

const CAMPI = `s.*, p.capigita AS guide, coalesce(p.annullata, 0) AS annullata FROM sostituti s JOIN monitori m ON m.id = s.persona AND m.attivo = 1 LEFT JOIN programma p ON p.id = s.gita`;
const leggi = (x) => x && { ...x, guide: JSON.parse(x.guide || "[]") };
const visibili = async (env) => (await env.DB.prepare(`SELECT ${CAMPI} WHERE s.stato IN ('aperta', 'trovata') AND s.dal >= ? AND coalesce(p.annullata, 0) = 0 ORDER BY s.dal, s.id`)
  .bind(oggi()).all()).results.map(leggi);
const offerte = async (env, righe) => Map.groupBy((await env.DB.prepare("SELECT * FROM offerte_sostituti WHERE richiesta IN (SELECT value FROM json_each(?)) ORDER BY id")
  .bind(JSON.stringify(righe.map((x) => x.id))).all()).results, (o) => o.richiesta);
// su Droptour c'è già chi è stato scelto (e, se è un sostituto, non c'è più chi ha cercato)
const sistemata = (x) => x.guide.some((n) => chiave(n) === chiave(x.scelto)) && (x.tipo === "co" || !guidata({ nome: x.nome }, x.guide));

// per «Da fare»: ricerche mie con offerte da guardare, e nomi da cambiare su Droptour
export async function sostitutiDaFare(env, io) {
  const { results } = await env.DB.prepare(`SELECT ${CAMPI.replace(" FROM", ", (SELECT COUNT(*) FROM offerte_sostituti o WHERE o.richiesta = s.id) AS offerte FROM")}
    WHERE s.persona = ? AND s.stato IN ('aperta', 'trovata') AND s.dal >= ? AND coalesce(p.annullata, 0) = 0`).bind(io.id, oggi()).all();
  const mie = results.map(leggi);
  return { scegliere: mie.filter((x) => x.stato === "aperta" && x.offerte).length, droptour: mie.filter((x) => x.stato === "trovata" && !sistemata(x)).length };
}

// nella pagina iniziale: le ricerche aperte degli altri a cui la persona non ha ancora risposto
export async function richiamoSostituti(env, io) {
  const { results } = await env.DB.prepare(`SELECT ${CAMPI} WHERE s.stato = 'aperta' AND s.dal >= ?1 AND s.persona <> ?2 AND coalesce(p.annullata, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM offerte_sostituti o WHERE o.richiesta = s.id AND o.persona = ?2) ORDER BY s.dal, s.id`).bind(oggi(), io.id).all();
  const altre = results.map(leggi).filter((x) => !guidata(io, x.guide));
  if (!altre.length) return "";
  return html`<section class="piena richiamo"><h2>Puoi dare una mano?</h2>
      ${altre.slice(0, 3).map((x) => html`<p><strong>${x.titolo}</strong>, ${quandoGita(x)}: ${x.nome} cerca ${TIPI[x.tipo][0]}.</p>`)}
      <p><a class="bottone" href="/sostituti">${altre.length > 3 ? `Vedi tutte (${altre.length})` : "Guarda e rispondi"}</a></p>
    </section>`;
}

// ------------------------------------------------------------------ pagine

export async function sostituti(c) {
  const { request, url } = c, post = request.method === "POST";
  if (url.pathname === "/sostituti") return post ? cerca(c) : paginaSostituti(c);
  const m = url.pathname.match(/^\/sostituti\/(\d{1,9})$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);
  return cambia(c, Number(m[1]));
}

async function paginaSostituti(c) {
  const { env, io, url } = c, [tutte, future] = await Promise.all([visibili(env), gitePersona(env, io, oggi())]), off = await offerte(env, tutte);
  const mie = tutte.filter((x) => x.persona === io.id), altre = tutte.filter((x) => x.persona !== io.id && x.stato === "aperta" && !guidata(io, x.guide));
  const scelto = tutte.filter((x) => x.stato === "trovata" && x.scelta === io.id);
  const libere = future.filter((g) => !g.annullata && !mie.some((x) => x.gita === g.id && x.stato === "aperta"));
  const chiesta = libere.find((g) => String(g.id) === url.searchParams.get("gita"));
  return pagina(c, "Cerca sostituto", html`
    <h1>Cerca sostituto</h1>
    <p class="lead">Non puoi guidare una tua gita, o ti serve un co-capogita? Chiedilo agli altri capigita.</p>
    ${mie.length ? html`<section><h2>Le tue ricerche</h2>${mie.map((x) => mia(x, off.get(x.id) || []))}</section>` : ""}
    ${scelto.length ? html`<section><h2>Conto su di te</h2>${scelto.map((x) => html`<article class="comanda">${testata(x)}
      <p>${x.tipo === "co" ? `Guidi con ${x.nome}.` : `Sostituisci ${x.nome}.`} Per accordarvi: <a href="mailto:${x.email}">${x.email}</a></p></article>`)}</section>` : ""}
    ${chiesta ? "" : html`<section><h2>Chi cerca adesso</h2>
      ${altre.length ? altre.map((x) => altra(x, (off.get(x.id) || []).find((o) => o.persona === io.id))) : html`<p class="muted">In questo momento nessun altro cerca.</p>`}
    </section>`}
    <section id="nuova"><h2>Nuova ricerca</h2>
      ${chiesta ? moduloNuova(chiesta) : libere.length ? html`
      <p>Per quale gita?</p>
      <ul class="elenco">${libere.map((g) => html`<li><span class="lungo"><strong>${g.titolo}</strong><br><span class="muted">${quandoGita(g)}</span></span> <a href="/sostituti?gita=${g.id}#nuova">Cerca</a></li>`)}</ul>`
        : html`<p class="muted">Nel programma non c’è nessuna tua gita futura per cui cercare. Compaiono quelle con il tuo nome come capogita o co-capogita su Droptour.</p>`}
    </section>`);
}

const testata = (x, stato = "") => html`<h3>${x.titolo}</h3>
        <p class="muted">${quandoGita(x)} · <a href="${DROPTOUR}${x.gita}" rel="noopener">La gita su Droptour</a>${stato}</p>`;

const moduloNuova = (g) => html`
      <form method="post" action="/sostituti"><input type="hidden" name="gita" value="${g.id}">
        <p><strong>${g.titolo}</strong><br><span class="muted">${quandoGita(g)}</span> · <a href="/sostituti#nuova">Un’altra gita</a></p>
        <label>Cosa cerchi <select name="tipo" required>${Object.entries(TIPI).map(([k, [, nome]]) => html`<option value="${k}">${nome}</option>`)}</select></label>
        <label>Cosa è utile sapere (facoltativo) <textarea name="testo" rows="4" maxlength="${MAX_TESTO}"></textarea></label>
        <p class="muted">Per esempio quanti iscritti ci sono o cosa è già organizzato. Lo leggono tutti i capigita: niente nomi dei partecipanti né motivi di salute.</p>
        <fieldset class="scegli"><legend>Avvisa per e-mail i capigita di</legend>${CATEGORIE.map(([k, nome]) => html`
          <label class="spunta"><input type="checkbox" name="avvisa" value="${k}"${proposteCategorie(g).includes(k) ? crudo(" checked") : ""}> <span>${nome}</span></label>`)}
        </fieldset>
        <p class="muted">Gli altri vedono comunque la ricerca nella pagina iniziale.</p>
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
        <p class="muted">Se ${x.scelto} non può più, avvisatevi e fai una nuova ricerca qui sotto.</p>
      </article>`;
  }
  return html`<article class="comanda" id="n${x.id}">${testata(x)}
        ${cerchi}
        ${off.length ? html`<p><strong>${off.length === 1 ? "Si è offerta una persona" : `Si sono offerte ${off.length} persone`}</strong></p>
        ${off.map((o) => html`<form method="post" action="/sostituti/${x.id}"><input type="hidden" name="offerta" value="${o.id}">
          <p><strong>${o.nome}</strong> · ${chiamalo(o)}</p>${o.nota ? html`<p class="testo">${o.nota}</p>` : ""}
          <button name="azione" value="scegli" class="primario">Scegli ${o.nome}</button></form>`)}` : html`<p class="muted">Ancora nessuna offerta. Quando qualcuno si offre ti scriviamo.</p>`}
        <details class="elimina"><summary>Chiudi la ricerca…</summary>
          <form method="post" action="/sostituti/${x.id}"><p>Non ti serve più, o hai trovato in un altro modo? Chi si è offerto riceve un’e-mail.</p><button name="azione" value="ritira">Sì, chiudi</button></form>
        </details>
      </article>`;
}

const altra = (x, o) => html`<article class="comanda" id="n${x.id}">${testata(x)}
        <p><strong>${x.nome}</strong> cerca ${TIPI[x.tipo][0]}.</p>${x.testo ? html`<p class="testo">${x.testo}</p>` : ""}
        ${o ? html`<p><span class="stato">Offerta mandata</span> ${x.nome} ti scrive appena sceglie.</p>
        <details class="elimina"><summary>Ritira l’offerta…</summary>
          <form method="post" action="/sostituti/${x.id}"><p>${x.nome} riceve un’e-mail.</p><button name="azione" value="togli">Sì, ritira</button></form>
        </details>` : html`
        <details class="apri"><summary>Mi offro</summary>
          <form method="post" action="/sostituti/${x.id}">
            <label>Telefono (facoltativo) <input type="tel" name="telefono" maxlength="${MAX_TELEFONO}" autocomplete="tel"></label>
            <label>Messaggio (facoltativo) <textarea name="nota" rows="3" maxlength="${MAX_NOTA}"></textarea></label>
            <p class="muted">Il tuo nome, la tua e-mail e il telefono li vede solo ${x.nome}.</p>
            <button name="azione" value="offri" class="primario">Mi offro</button>
          </form>
        </details>`}
      </article>`;

// ------------------------------------------------------------------ azioni

const saluto = "\n\nCAS Ticino";

async function cerca(c) {
  const { env, io, ctx, url } = c, f = await modulo(c), id = f.get("gita"), tipo = f.get("tipo");
  const g = /^\d{1,9}$/.test(id || "") ? await gitaProgramma(env, Number(id)) : null;
  if (!g || g.annullata || g.dal < oggi() || !guidata(io, g.capigita)) throw new Errore("Scegli una tua gita futura del programma.");
  if (!Object.hasOwn(TIPI, tipo)) throw new Errore("Scegli che cosa cerchi.");
  const avvisa = f.getAll("avvisa").filter((k) => CATEGORIE.some(([x]) => x === k)), nota = testo(f.get("testo"), MAX_TESTO, true), adesso = new Date();
  // chi chiude e riapre subito non fa ripartire le e-mail a tutti
  const gia = await env.DB.prepare("SELECT 1 FROM sostituti WHERE gita = ? AND persona = ? AND creata > ?").bind(g.id, io.id, new Date(adesso - 24 * 3600e3).toISOString()).first();
  const [, r] = await env.DB.batch([
    env.DB.prepare("UPDATE sostituti SET stato = 'ritirata', aggiornata = ? WHERE gita = ? AND persona = ? AND stato = 'trovata'").bind(adesso.toISOString(), g.id, io.id),
    env.DB.prepare(`INSERT INTO sostituti (gita, titolo, dal, al, tipo, testo, persona, nome, email, stato, creata, aggiornata)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'aperta', ?10, ?10 WHERE NOT EXISTS (SELECT 1 FROM sostituti WHERE gita = ?1 AND persona = ?7 AND stato = 'aperta')`)
      .bind(g.id, g.titolo, g.dal, g.al, tipo, nota, io.id, io.nome, io.email, adesso.toISOString()),
  ]);
  if (!r.meta.changes) throw new Errore("Per questa gita hai già una ricerca aperta.", 409);
  if (avvisa.length && !gia) ctx.waitUntil(avvisaCapigita(c, g, tipo, nota, avvisa).catch((e) => console.log("sostituti", e.message)));
  return vai(`/sostituti?ok=${!avvisa.length ? "ricerca_aperta" : gia ? "ricerca_gia" : "ricerca_avvisati"}`);
}

// chi guida quel tipo di gite secondo il sito, ha l'accesso e non guida già questa
async function avvisaCapigita(c, g, tipo, nota, categorie) {
  const { env, io, url } = c, elenco = env.DEMO === "1" ? CAPIGITA_DEMO : await capigitaSito(env);
  const adatti = new Set(elenco.filter((p) => (p.ruoli || []).some((r) => categorie.includes(r))).map((p) => chiave(p.nome)));
  const { results } = await env.DB.prepare("SELECT nome, email FROM monitori WHERE attivo = 1 AND capanna = '' AND id <> ?").bind(io.id).all();
  const chi = results.filter((p) => adatti.has(chiave(p.nome)) && !guidata(p, g.capigita));
  await mailMolti(c, "sostituti", chi, `${io.nome} cerca ${TIPI[tipo][0]}: ${g.titolo}, ${dataCh(g.dal)}`,
    `Ciao,\n\n${io.nome} cerca ${TIPI[tipo][0]} per questa gita:\n${g.titolo}, ${quandoGita(g)}\n${nota ? `\n${nota}\n` : ""}\nPuoi dare una mano? Rispondi qui: ${url.origin}/sostituti\n\nQueste e-mail si spengono nelle Impostazioni dell’area riservata.${saluto}`);
}

async function cambia(c, id) {
  const { env, io, ctx, url } = c, f = await modulo(c), azione = f.get("azione");
  const x = leggi(await env.DB.prepare(`SELECT ${CAMPI} WHERE s.id = ?`).bind(id).first());
  if (!x || x.dal < oggi() || x.annullata) throw new Errore("Ricerca non trovata: forse la gita è già passata o è stata annullata.", 404);
  const mio = x.persona === io.id, chiusa = () => new Errore("Questa ricerca nel frattempo è stata chiusa.", 409), gita = `${x.titolo}, ${quandoGita(x)}`;
  const scrivi = (a, nome, oggetto, corpo, rispondiA) => ctx.waitUntil(mailA(c, "offerte", a, nome, oggetto, `Ciao ${nome},\n\n${corpo}${saluto}`, rispondiA));
  if (x.stato !== "aperta") throw chiusa();

  if (azione === "offri" && !mio) {
    if (guidata(io, x.guide)) throw new Errore("Guidi già questa gita.");
    const telefono = testo(f.get("telefono"), MAX_TELEFONO), nota = testo(f.get("nota"), MAX_NOTA, true);
    if (telefono && !/^\+?[\d\s()/.-]{6,}$/.test(telefono)) throw new Errore("Controlla il numero di telefono.");
    const r = await env.DB.prepare(`INSERT INTO offerte_sostituti (richiesta, persona, nome, email, telefono, nota, creata)
      SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM sostituti WHERE id = ? AND stato = 'aperta') ON CONFLICT DO NOTHING`)
      .bind(id, io.id, io.nome, io.email, telefono, nota, new Date().toISOString(), id).run();
    // un doppio clic non manda due e-mail
    if (r.meta.changes) scrivi(x.email, x.nome, `${io.nome} si offre: ${x.titolo}`,
      `${io.nome} si offre per ${gita}.\n${nota ? `\n${nota}\n` : ""}\nE-mail: ${io.email}${telefono ? `\nTelefono: ${telefono}` : ""}\n\nPer scegliere: ${url.origin}/sostituti`, io.email);
    return vai("/sostituti?ok=offerta_fatta");
  }
  if (azione === "togli" && !mio) {
    // solo finché è aperta: chi è già stato scelto si accorda di persona
    const r = await env.DB.prepare("DELETE FROM offerte_sostituti WHERE richiesta = ?1 AND persona = ?2 AND EXISTS (SELECT 1 FROM sostituti WHERE id = ?1 AND stato = 'aperta')").bind(id, io.id).run();
    if (!r.meta.changes) throw chiusa();
    scrivi(x.email, x.nome, `${io.nome} ha ritirato l’offerta: ${x.titolo}`, `${io.nome} non può più per ${gita}.\n\nLa tua ricerca: ${url.origin}/sostituti`);
    return vai("/sostituti?ok=offerta_tolta");
  }
  if (!mio) throw new Errore("Azione non valida.", 403);

  const off = (await offerte(env, [x])).get(id) || [];
  if (azione === "scegli") {
    const o = off.find((y) => String(y.id) === f.get("offerta"));
    if (!o) throw new Errore("Questa offerta non c’è più: è stata ritirata.", 409);
    if (!await passa(c, "sostituti", x, `Scelto ${o.nome}`, { stato: "trovata", scelta: o.persona, scelto: o.nome }, ["EXISTS (SELECT 1 FROM offerte_sostituti WHERE id = ?)", o.id])) throw chiusa();
    scrivi(o.email, o.nome, `${x.nome} conta su di te: ${x.titolo}`,
      `${x.nome} ti ha scelto per ${gita}. ${x.tipo === "co" ? "Guidate insieme." : "Guidi tu al suo posto."}\n\nPer accordarvi scrivi a ${x.email}, o rispondi a questa e-mail.\n\nLa gita su Droptour: ${DROPTOUR}${x.gita}`, x.email);
    for (const y of off) if (y.id !== o.id) scrivi(y.email, y.nome, `Già trovato: ${x.titolo}`, `${x.nome} ha già trovato ${TIPI[x.tipo][0]} per ${gita}. Grazie per esserti fatto avanti!`);
    return vai("/sostituti?ok=sostituto_scelto");
  }
  if (azione === "ritira") {
    if (!await passa(c, "sostituti", x, "Ricerca chiusa", { stato: "ritirata" })) throw chiusa();
    for (const y of off) scrivi(y.email, y.nome, `Ricerca chiusa: ${x.titolo}`, `${x.nome} non cerca più per ${gita}. Grazie per esserti fatto avanti!`);
    return vai("/sostituti?ok=ricerca_chiusa");
  }
  throw new Errore("Azione non valida.");
}
