// Area riservata: spese dei capigita per le gite (auto, mezzi pubblici, pernottamento, altro). Il capogita le scrive qui con le ricevute; chi ha il
// ruolo «Rimborsi e spese» le controlla e le approva, il cassiere versa e conferma. Oggi la sezione non rimborsa queste spese: in futuro le dovrebbe
// coprire la tassa d'iscrizione (tasse.js).
//
//   inviata → (approva, con l'importo riconosciuto) → approvata → (versa) → versata; rifiutata: con un motivo, prima dell'approvazione; ritirata: dal capogita

import {
  haRuolo, Errore, html, crudo, pagina, modulo, vai, testo, mailA, oggi, piuGiorni, dataCh, dataValida, franchi, centesimi, controllaIban, giorno,
  responsabili, passa, registro, storia, archivia, invia,
} from "./comune.js";
import { totali } from "./riepilogo.js";
import { mieGite, gitaProgramma } from "./programma.js";

// In prova la vede solo chi ha il ruolo «Rimborsi e spese» o «Cassiere», e si possono gestire anche le proprie spese. Come toglierla dalla prova: LEGGIMI.md
const PROVA = true;
const MAX_FILE = 10 * 1024 * 1024, MAX_RICEVUTE = 5;
const TIPI_FILE = ["pdf", "jpg", "png"];
export const CONSERVA_SPESE = 24;    // mesi

const TARIFFA_KM = 15;           // centesimi al chilometro per il capogita: si calcola l'auto piena
const MAX_KM = 5000;
const GITE_GIORNI = 365;          // quanto indietro si propongono le gite del programma

const VOCI = { mezzi: "Mezzi pubblici e biglietti", pernottamento: "Pernottamento e pasti", altro: "Altro" };   // anche nomi delle colonne
export const STATI = { inviata: "Da approvare", approvata: "Da versare", versata: "Versata", rifiutata: "Non accolta", ritirata: "Ritirata" };

const approva = (io) => haRuolo(io, "rimborsi");
const versa = (io) => haRuolo(io, "cassiere");
const vede = (io) => !PROVA || approva(io) || versa(io);
const propria = (io, x) => !PROVA && x.persona === io.id;   // nessuno approva o versa a sé stesso
const altri = (x) => `È la tua richiesta: la deve gestire un’altra persona con il ruolo «${x.stato === "approvata" ? "Cassiere" : "Rimborsi e spese"}».`;

const SCELTA = `SELECT s.*, COALESCE(m.nome, s.nome) AS nome, COALESCE(m.email, s.email) AS email
  FROM spese s LEFT JOIN monitori m ON m.id = s.persona`;
const spesa = (env, id) => env.DB.prepare(`${SCELTA} WHERE s.id = ?`).bind(id).first();
const elenco = async (env, dove, ...valori) => (await env.DB.prepare(`${SCELTA} WHERE ${dove}`).bind(...valori).all()).results;

const quando = (x) => dataCh(x.dal) + (x.al === x.dal ? "" : ` – ${dataCh(x.al)}`);
const voci = (x) => [...(x.km ? [`Auto: ${x.km} km × ${franchi(x.auto / x.km)} = ${franchi(x.auto)}`] : []), ...Object.entries(VOCI).filter(([k]) => x[k]).map(([k, nome]) => `${nome}: ${franchi(x[k])}`)];
const riassunto = (x) => `${x.gita}\nData: ${quando(x)}\n${voci(x).join("\n")}\nTotale: ${franchi(x.totale)}`;

const avvisoProva = () => PROVA ? html`<p class="errore">In prova: per ora la sezione non rimborsa le spese delle gite.</p>` : "";

// ------------------------------------------------------------------ capogita

export async function spese(c) {
  const { request, url, env, io } = c, via = url.pathname, post = request.method === "POST";
  if (!vede(io)) throw new Errore("Pagina non trovata.", 404);
  if (via === "/spese") return post ? chiedi(c) : paginaSpese(c);
  const m = via.match(/^\/spese\/(\d{1,9})(?:\/ricevuta\/(\d))?$/);
  if (!m || post === !!m[2]) throw new Errore("Pagina non trovata.", 404);
  const x = await spesa(env, Number(m[1]));
  // la stessa risposta se non esiste o se è di un'altra persona
  if (!x || (x.persona !== io.id && !(m[2] && (approva(io) || versa(io))))) throw new Errore("Spesa non trovata.", 404);
  if (m[2]) return invia(env, JSON.parse(x.ricevute)[Number(m[2]) - 1], `spesa-${x.id}-ricevuta-${m[2]}`);
  if ((await modulo(c)).get("azione") !== "ritira") throw new Errore("Azione non prevista.");
  if (x.stato !== "inviata" || !(await passa(c, "spese", x, "Ritirata", { stato: "ritirata" }))) throw new Errore("Questa richiesta non si può più ritirare.", 409);
  return vai("/spese?ok=spesa_ritirata");
}

async function paginaSpese(c, { d = null, errore = "" } = {}) {
  const { env, io } = c, mie = await elenco(env, "s.persona = ? ORDER BY s.id DESC", io.id);
  const programma = await mieGite(env, io, piuGiorni(oggi(), -GITE_GIORNI)), altra = !programma.length || (d && d.gita_id === "");
  // il conto dell'ultima volta, per non riscriverlo
  d ??= mie.length ? { iban: mie[0].iban, conto: mie[0].conto } : {};
  return pagina(c, "Spese delle gite", html`
    <h1>Spese delle gite</h1>
    ${avvisoProva()}
    <p class="lead">Hai avuto spese come capogita? Scrivile qui con le ricevute: il responsabile le controlla e le approva, poi il cassiere versa sul tuo conto.</p>
    <details class="apri"${errore || !mie.length ? html` open` : ""}><summary>Nuova richiesta</summary>
      <form method="post" action="/spese" enctype="multipart/form-data">
        ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
        ${programma.length ? html`
        <label>Gita <select name="gita_id"><option value="">Altra gita o attività, non nel programma</option>${programma.map((g) => html`
          <option value="${g.id}"${String(d.gita_id ?? programma[0].id) === String(g.id) ? crudo(" selected") : ""}>${dataCh(g.dal)} · ${g.titolo}</option>`)}</select></label>
        <p class="muted">Le tue gite dell’ultimo anno nel programma di Droptour. Se non c’è, scegli «Altra gita» e scrivila qui sotto.</p>` : ""}
        <details class="apri apri--secondo"${altra ? crudo(" open") : ""}><summary>${programma.length ? "Altra gita o attività" : "La gita"}</summary>
          <label>Nome della gita o dell’attività <input name="gita" maxlength="200" value="${d.gita}"></label>
          <div class="coppia">
            <label>Dal <input type="date" name="dal" max="${oggi()}" value="${d.dal}"></label>
            <label>Al <input type="date" name="al" max="${oggi()}" value="${d.al}"></label>
          </div>
        </details>
        <label>Chilometri in auto, andata e ritorno (${franchi(TARIFFA_KM)} al km, calcolato sull’auto piena) <input name="km" inputmode="numeric" maxlength="4" placeholder="0" value="${d.km}"></label>
        ${Object.entries(VOCI).map(([k, nome]) => html`
        <label>${nome}, in franchi <input name="${k}" inputmode="decimal" maxlength="12" placeholder="0.00" value="${d[k]}"></label>`)}
        <label>Spiegazione (tragitto, numero di notti, cos’è «altro») <textarea name="note" rows="3" required maxlength="1000">${d.note}</textarea></label>
        <label>Ricevute (PDF o foto, al massimo ${MAX_RICEVUTE}, 10 MB l’una) <input type="file" name="ricevute" multiple accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"></label>
        <p class="muted">Per i chilometri in auto non servono.</p>
        <label>IBAN <input name="iban" required maxlength="42" autocomplete="off" placeholder="CH…" value="${d.iban}"></label>
        <label>Intestatario del conto e indirizzo <textarea name="conto" rows="3" required maxlength="300">${d.conto}</textarea></label>
        <button class="primario">Invia la richiesta</button>
        <p class="muted">L’IBAN lo vede solo il cassiere.</p>
      </form>
    </details>
    <section><h2>Le mie richieste</h2><div>
      ${mie.length ? mie.map((x) => html`
      <article class="comanda">
        ${testata(x, x.gita)}
        ${corpo(x)}
        ${x.stato === "inviata" ? html`
        <details class="elimina"><summary>Ritira la richiesta…</summary>
          <form method="post" action="/spese/${x.id}"><p>Ritirare la richiesta n. ${x.id}? Non si può annullare.</p><button name="azione" value="ritira">Sì, ritira</button></form>
        </details>` : ""}
      </article>`) : html`<p class="muted">Ancora nessuna.</p>`}</div>
    </section>`, errore ? 400 : 200);
}

async function chiedi(c) {
  const { env, ctx, io, url } = c, f = await modulo(c, MAX_RICEVUTE * MAX_FILE + 1e5);
  const d = Object.fromEntries([["gita_id", 9], ["gita", 200], ["dal", 10], ["al", 10], ["iban", 42], ["km", 6], ...Object.keys(VOCI).map((k) => [k, 12])].map(([k, n]) => [k, testo(f.get(k), n)]));
  // una gita del programma: nome e date vengono da lì
  const gita = /^\d{1,9}$/.test(d.gita_id) ? await gitaProgramma(env, Number(d.gita_id)) : null;
  if (gita && !gita.annullata && gita.dal <= oggi()) Object.assign(d, { gita: gita.titolo, dal: gita.dal, al: gita.al || gita.dal });
  d.note = testo(f.get("note"), 1000, true); d.conto = testo(f.get("conto"), 300, true);
  const iban = d.iban.replace(/\s/g, "").toUpperCase(), importi = {}, file = f.getAll("ricevute").filter((x) => x instanceof File && x.size);
  for (const k of Object.keys(VOCI)) importi[k] = /^[0.,]*$/.test(d[k]) ? 0 : centesimi(d[k]);   // null: non si capisce
  const km = /^\d*$/.test(d.km) ? Number(d.km) : -1, auto = km * TARIFFA_KM;
  const totale = Object.values(importi).reduce((s, n) => s + n, auto), sbagliata = Object.keys(VOCI).find((k) => importi[k] === null);
  const errore =
    d.gita_id && (!gita || gita.annullata || gita.dal > oggi()) ? "Questa gita non è nel programma o non si è ancora fatta: scegline un’altra." :
    !d.gita ? "Scegli la gita, o scrivi il nome di quella fuori programma." :
    !dataValida(d.dal) || !dataValida(d.al) || d.al < d.dal || d.al > oggi() ? "Controlla le date: la gita dev’essere già fatta." :
    km < 0 || km > MAX_KM ? `I chilometri vanno scritti senza decimali, al massimo ${MAX_KM}.` :
    sbagliata ? `Controlla l’importo di «${VOCI[sbagliata]}»: scrivilo per esempio così: 45.00` :
    !totale ? "Scrivi i chilometri o almeno un importo." :
    !d.note ? "Serve una breve spiegazione delle spese." :
    file.length > MAX_RICEVUTE ? `Le ricevute possono essere al massimo ${MAX_RICEVUTE}.` :
    !file.length && totale > auto ? "Manca la ricevuta: solo per i chilometri in auto se ne può fare a meno." :
    controllaIban(iban) || (!d.conto ? "Serve l’intestatario del conto, con l’indirizzo." : "");
  if (errore) return paginaSpese(c, { d, errore: file.length ? `${errore} Poi scegli di nuovo le ricevute.` : errore });

  const chiavi = [], adesso = new Date().toISOString();
  let id;
  try {
    for (const x of file) chiavi.push((await archivia(env, x, "spese", TIPI_FILE, MAX_FILE)).chiave);
    ({ id } = await env.DB.prepare(
      `INSERT INTO spese (persona, nome, email, gita_id, gita, dal, al, km, auto, mezzi, pernottamento, altro, totale, note, ricevute, iban, conto, stato, creata, aggiornata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inviata', ?, ?) RETURNING id`
    ).bind(io.id, io.nome, io.email, gita ? gita.id : null, d.gita, d.dal, d.al, km, auto, importi.mezzi, importi.pernottamento, importi.altro, totale, d.note, JSON.stringify(chiavi), iban, d.conto, adesso, adesso).first());
  } catch (e) {
    if (chiavi.length) await env.ARCHIVIO.delete(chiavi);
    throw e;
  }
  const x = { ...d, ...importi, km, auto, totale };
  ctx.waitUntil(mailA(c, "spese", io.email, io.nome, `Spese gite: richiesta n. ${id} ricevuta`,
    `Ciao ${io.nome},\n\nabbiamo ricevuto la tua richiesta n. ${id}:\n\n${riassunto(x)}\n\nTi scriviamo quando è stata controllata.\n\nLe tue spese: ${url.origin}/spese\n\nCAS Ticino`));
  // nelle e-mail mai l'IBAN
  for (const r of await responsabili(env, "rimborsi", io.email)) {
    ctx.waitUntil(mailA(c, "gestione", r.email, r.nome, `Spese gite: nuova richiesta n. ${id} di ${io.nome}`,
      `${io.nome} (${io.email}) chiede il rimborso di queste spese:\n\n${riassunto(x)}\n\n${d.note}\n\nPer approvarla: ${url.origin}/gestione/spese\n\nCAS Ticino`, io.email));
  }
  return vai("/spese?ok=spesa_chiesta");
}

// ------------------------------------------------------------------ parti comuni alle due pagine

const testata = (x, titolo) => html`
  <p class="testa"><strong>n. ${x.id} · ${titolo}</strong><span class="stato stato--${x.stato === "approvata" ? "da_versare" : x.stato}">${STATI[x.stato]}</span></p>`;

function corpo(x) {
  const ricevute = JSON.parse(x.ricevute);
  return html`
    <p>${quando(x)}<br>${voci(x).map((v) => html`${v}<br>`)}Totale: <strong>${franchi(x.totale)}</strong>${["approvata", "versata"].includes(x.stato) && x.versato !== x.totale ? html` · ${x.stato === "versata" ? "versati" : "approvati"} <strong>${franchi(x.versato)}</strong>` : ""}</p>
    <p class="testo muted">${x.note}</p>
    ${x.messaggio ? html`<p class="testo nota">${x.messaggio}</p>` : ""}
    <p>${ricevute.length ? ricevute.map((_, i) => html`${i ? " · " : ""}<a href="/spese/${x.id}/ricevuta/${i + 1}">Ricevuta${ricevute.length > 1 ? ` ${i + 1}` : ""}</a>`) : html`<span class="muted">Senza ricevute</span>`}</p>`;
}

// ------------------------------------------------------------------ gestione: approva chi ha il ruolo «Rimborsi e spese», versa il cassiere

export async function gestioneSpese(c) {
  const { request, url } = c, via = url.pathname.slice("/gestione/spese".length), post = request.method === "POST";
  if (!via && !post) return paginaGestione(c);
  const m = via.match(/^\/(\d{1,9})$/);
  if (m && post) return cambia(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

async function paginaGestione(c) {
  const { env, io } = c;
  const [inviate, approvate] = await Promise.all(["inviata", "approvata"].map((stato) => elenco(env, "s.stato = ? ORDER BY s.id", stato)));
  const concluse = await elenco(env, "s.stato NOT IN ('inviata', 'approvata') ORDER BY s.aggiornata DESC LIMIT 50");
  const passi = await registro(env, "spese", [...inviate, ...approvate, ...concluse]);
  // per le gite del programma: la tassa d'iscrizione incassata (tasse.js)
  const ids = [...new Set([...inviate, ...approvate].map((x) => x.gita_id).filter(Boolean))];
  const quote_gite = new Map(ids.length ? (await env.DB.prepare(
    `SELECT t.id, t.stato, t.partecipanti, t.importo, v.stato AS versamento FROM tasse t LEFT JOIN versamenti v ON v.id = t.versamento WHERE t.id IN (${ids.map(() => "?").join(", ")})`
  ).bind(...ids).all()).results.map((r) => [r.id, r]) : []);
  const quotaGita = (x) => {
    if (!x.gita_id) return html`<p class="muted">Gita fuori programma</p>`;
    const q = quote_gite.get(x.gita_id);
    return html`<p class="muted">Tassa d’iscrizione di questa gita: ${!q ? "non prevista" : q.stato === "attesa" ? "non ancora dichiarata"
      : `${q.partecipanti === 1 ? "1 persona" : `${q.partecipanti} persone`}, ${franchi(q.importo)}${q.versamento === "versato" ? ", ricevuta" : ", non ancora ricevuta"}`}</p>`;
  };
  // solo due anni: le tasse più vecchie di 24 mesi si cancellano
  const anno = Number(oggi().slice(0, 4)), versate = await totali(env, "spese");
  const quote = new Map((await env.DB.prepare(
    "SELECT CAST(substr(dal, 1, 4) AS INTEGER) AS anno, SUM(importo) AS n FROM tasse WHERE versamento IN (SELECT id FROM versamenti WHERE stato = 'versato') GROUP BY 1").all()).results.map((r) => [r.anno, r.n]));
  const scheda = (x, azioni) => html`
      <article class="comanda" id="n${x.id}">
        ${testata(x, x.nome)}
        <p class="muted"><a href="mailto:${x.email}">${x.email}</a> · ricevuta il ${giorno(x.creata)}</p>
        <p><strong>${x.gita}</strong></p>
        ${quotaGita(x)}
        ${corpo(x)}
        ${storia(x, passi.get(x.id))}
        ${azioni}
      </article>`;
  // chi ha un solo ruolo vede anche l'altra fase, senza pulsanti
  const daApprovare = (x) => !approva(io) ? html`<p class="muted">La approva chi ha il ruolo «Rimborsi e spese».</p>` : propria(io, x) ? html`<p class="nota">${altri(x)}</p>` : html`
        <form method="post" action="/gestione/spese/${x.id}">
          <label>Importo riconosciuto in franchi <input name="importo" required inputmode="decimal" maxlength="12" value="${(x.totale / 100).toFixed(2)}"></label>
          <label>Messaggio per il capogita, facoltativo (per esempio perché l’importo è più basso) <textarea name="messaggio" rows="2" maxlength="1000"></textarea></label>
          <button name="azione" value="approva" class="primario">Approva: passa al cassiere</button>
        </form>
        <details class="elimina"><summary>Non accogliere…</summary>
          <form method="post" action="/gestione/spese/${x.id}">
            <label>Messaggio per il capogita <textarea name="messaggio" rows="3" required maxlength="1000"></textarea></label>
            <p class="muted">Se manca solo qualcosa, scrivi cosa: il capogita può mandare una richiesta nuova.</p>
            <button name="azione" value="rifiuta">Non accolta: avvisa</button>
          </form>
        </details>`;
  const daVersare = (x) => !versa(io) ? html`<p class="muted">La versa il cassiere.</p>` : propria(io, x) ? html`<p class="nota">${altri(x)}</p>` : html`
        <p class="testo nota">IBAN: ${x.iban.replace(/(.{4})(?=.)/g, "$1 ")}\n${x.conto}</p>
        <form method="post" action="/gestione/spese/${x.id}">
          <p>Da versare: <strong>${franchi(x.versato)}</strong></p>
          <button name="azione" value="versa" class="primario">Versato: avvisa</button>
        </form>`;
  const gruppo = (titolo, righe, azioni) => html`
    <section><h2>${titolo} (${righe.length})</h2><div>
      ${righe.length ? righe.map((x) => scheda(x, azioni(x))) : html`<p class="muted">Nessuna.</p>`}</div>
    </section>`;
  const fasi = [gruppo("Da approvare", inviate, daApprovare), gruppo("Approvate, da versare", approvate, daVersare)];
  return pagina(c, "Spese", html`
    <h1>Spese</h1>
    <p class="lead">Le spese dei capigita per le gite: approvale, poi versale.</p>
    ${avvisoProva()}
    <section><h2>Tasse e spese</h2>
      <div class="scorre stretta" tabindex="0" role="region" aria-label="Tasse e spese"><table class="totali"><thead><tr><th scope="col">Anno della gita</th><th scope="col">Tasse ricevute</th><th scope="col">Spese versate</th></tr></thead><tbody>${[anno, anno - 1].map((a) => html`
        <tr><th scope="row">${a}</th><td>${franchi(quote.get(a) || 0)}</td><td>${franchi(versate.get(a)?.totale || 0)}</td></tr>`)}</tbody></table></div>
    </section>
    ${approva(io) ? fasi : fasi.reverse()}
    ${concluse.length ? html`
    <section><h2>Ultime concluse</h2><div>${concluse.map((x) => html`
      <details class="voce" id="n${x.id}"><summary><strong>n. ${x.id} · ${x.nome}</strong> <span class="muted">${STATI[x.stato]} · ${franchi(x.versato ?? x.totale)}</span></summary><p><strong>${x.gita}</strong></p>${corpo(x)}${storia(x, passi.get(x.id))}</details>`)}</div>
    </section>` : ""}`);
}

// approvata → versata, con l'e-mail al capogita; anche dalla pagina dei pagamenti (pagamenti.js). false: è già cambiata
export async function versaSpesa(c, x) {
  if (x.stato !== "approvata" || !(await passa(c, "spese", x, `Versati ${franchi(x.versato)}`, { stato: "versata" }))) return false;
  c.ctx.waitUntil(mailA(c, "spese", x.email, x.nome, `Spese gite: richiesta n. ${x.id} versata`,
    `Ciao ${x.nome},

abbiamo versato ${franchi(x.versato)} per le spese della gita «${x.gita}» (richiesta n. ${x.id}). Grazie per il tuo impegno!

Le tue spese: ${c.url.origin}/spese

CAS Ticino`, c.io.email));
  return true;
}
export const speseDaVersare = (env) => elenco(env, "s.stato = 'approvata' ORDER BY s.id");
export const spesaPropria = (io, x) => propria(io, x);

async function cambia(c, id) {
  const { env, ctx, io, url } = c, f = await modulo(c), x = await spesa(env, id), azione = f.get("azione");
  if (!x) throw new Errore("Spesa non trovata.", 404);
  if (!["approva", "rifiuta", "versa"].includes(azione)) throw new Errore("Azione non prevista.");
  if (azione === "versa" ? !versa(io) : !approva(io)) throw new Errore(azione === "versa" ? "Il versamento lo conferma il cassiere." : "Questa decisione spetta a chi ha il ruolo «Rimborsi e spese».", 403);
  if (x.stato !== (azione === "versa" ? "approvata" : "inviata")) throw new Errore(`La richiesta n. ${id} è già cambiata: ricarica la pagina.`, 409);
  if (propria(io, x)) throw new Errore(altri(x), 403);
  const messaggio = testo(f.get("messaggio"), 1000, true), importo = centesimi(f.get("importo"));
  if (azione === "approva" && !importo) throw new Errore("Controlla l’importo: scrivilo per esempio così: 45.00");
  if (azione === "approva" && importo > x.totale) throw new Errore(`La richiesta è di ${franchi(x.totale)}: non si può riconoscere di più.`);
  if (azione === "rifiuta" && !messaggio) throw new Errore("Scrivi il messaggio per il capogita.");
  if (azione === "versa") {
    if (!(await versaSpesa(c, x))) throw new Errore(`La richiesta n. ${id} è già cambiata: ricarica la pagina.`, 409);
    return vai("/gestione/spese?ok=spesa_versa");
  }
  const [fatto, nuovi, frase, oggetto] = {
    approva: [`Approvata: ${franchi(importo)}${messaggio ? ` (${messaggio})` : ""}`, { stato: "approvata", versato: importo, messaggio },
      `la tua richiesta n. ${id} per la gita «${x.gita}» è stata approvata: ${franchi(importo)}${importo < x.totale ? ` su ${franchi(x.totale)}` : ""}.${messaggio ? `\n\n${messaggio}` : ""}\n\nIl cassiere te li verserà sul conto indicato.`, "approvata"],
    rifiuta: [`Non accolta: ${messaggio}`, { stato: "rifiutata", messaggio },
      `la tua richiesta n. ${id} per la gita «${x.gita}» non è stata accolta.\n\n${messaggio}`, "non accolta"],
  }[azione];
  if (!(await passa(c, "spese", x, fatto, nuovi))) throw new Errore(`La richiesta n. ${id} è già cambiata: ricarica la pagina.`, 409);
  ctx.waitUntil(mailA(c, "spese", x.email, x.nome, `Spese gite: richiesta n. ${id} ${oggetto}`,
    `Ciao ${x.nome},\n\n${frase}\n\nLe tue spese: ${url.origin}/spese\n\nCAS Ticino`, io.email));
  // nelle e-mail mai l'IBAN
  if (azione === "approva") for (const r of await responsabili(env, "cassiere", x.email)) {
    ctx.waitUntil(mailA(c, "gestione", r.email, r.nome, `Spese gite: richiesta n. ${id} da versare`,
      `${io.nome} ha approvato la richiesta n. ${id} di ${x.nome} per la gita «${x.gita}»: da versare ${franchi(importo)}.\n\nPer versarla: ${url.origin}/gestione/spese\n\nCAS Ticino`, io.email));
  }
  return vai(`/gestione/spese?ok=spesa_${azione}`);
}
