// Area riservata: tassa d'iscrizione alle gite (nel codice «tasse»). Il capogita la incassa dai partecipanti, qui scrive quanti la devono e ogni tanto
// versa alla sezione tutto quello che ha raccolto, con una QR-fattura sola. Il cassiere conferma gli arrivi.
// Servono solo i numeri: mai i nomi dei partecipanti.
//
//   gita (tabella tasse):  attesa → (il capogita scrive quante persone) → dichiarata → entra in un versamento
//   versamento:            aperto → (il cassiere vede i soldi sul conto) → versato; annullato: le gite tornano da versare
//
// Le gite vengono da data/gite.json del sito (Droptour), attraverso l'archivio del programma (programma.js): copiaGite() copia qui ogni notte quelle soggette.

import { Errore, haRuolo, html, pagina, modulo, vai, testo, mailA, oggi, piuGiorni, dataCh, franchi, giorno, passa, registro, storia } from "./comune.js";
import { svgQr, testoQrFattura, riferimentoRf } from "./qr.js";
import { copiaProgramma, annullateTardi, guidata } from "./programma.js";

// In prova la vede solo chi ha il ruolo «cassiere» e si possono dichiarare anche gite future. Come toglierla dalla prova: LEGGIMI.md
const PROVA = true;
const DAL = "2026-01-01";            // prima gita con la tassa
const TARIFFA = 500;                 // centesimi per persona e giorno
const GRUPPI = ["Attivi", "Seniori", "Tutti"];  // basta uno di questi: le gite solo Giovani sono escluse; in quelle miste i giovani li toglie il capogita dal numero
const TIPI_ESCLUSI = ["COR", "SOC", "EVE", "CUL"];   // corsi, soccorso, eventi, cultura
const GIORNI_PRIMA = PROVA ? 60 : 2; // quanto prima si copia una gita
const MAX_PERSONE = 200;
export const CONSERVA_TASSE = 24;    // mesi
// il conto della sezione (IBAN in scripts/redesign/comune.py) e il recapito postale
export const CONTO = { iban: "CH09 0076 4128 9526 1200 6", nome: "Club Alpino Svizzero Sezione Ticino", via: "Casella postale", numero: "112", cap: "6998", luogo: "Monteggio 2" };
export const STATI = { aperto: "Da versare", versato: "Ricevuto", annullato: "Annullato" };

export const vede = (io) => !PROVA || haRuolo(io, "cassiere");

const giorni = (x) => Math.round((Date.parse(x.al || x.dal) - Date.parse(x.dal)) / 864e5) + 1;
export const fatta = (x) => PROVA || (x.al || x.dal) <= oggi();
const quando = (x) => x.al && x.al !== x.dal ? `${dataCh(x.dal)} – ${dataCh(x.al)}` : dataCh(x.dal);
const persone = (n) => n === 1 ? "1 persona" : `${n} persone`;
const quantiGiorni = (n) => n === 1 ? "1 giorno" : `${n} giorni`;
const riferimento = (v) => riferimentoRf(`GITE${String(v.id).padStart(6, "0")}`);
const somma = (righe) => righe.reduce((s, x) => s + x.importo, 0);
const dettaglio = (x) => `${persone(x.partecipanti)} × ${quantiGiorni(giorni(x))} × ${franchi(TARIFFA)}`;

// una volta per stagione: gite invernali (novembre–aprile) entro fine maggio, estive (maggio–ottobre) entro fine novembre
export function termine(x) {
  const [anno, mese] = x.dal.split("-").map(Number);
  return mese <= 4 ? `${anno}-05-31` : mese <= 10 ? `${anno}-11-30` : `${anno + 1}-05-31`;
}

export const mia = (io, x) => x.persona === io.id || guidata(io, x.capigita);

export async function gite(env, dove = "1", ...valori) {
  const { results } = await env.DB.prepare(`SELECT * FROM tasse WHERE ${dove} ORDER BY dal, id`).bind(...valori).all();
  return results.map((x) => ({ ...x, capigita: JSON.parse(x.capigita) }));
}

// ------------------------------------------------------------------ copia del programma, ogni notte

export async function copiaGite(env) {
  const limite = piuGiorni(oggi(), GIORNI_PRIMA);
  const soggette = (await copiaProgramma(env)).filter((g) => /^\d+$/.test(g.id) && g.dal >= DAL && g.dal <= limite
    && !TIPI_ESCLUSI.includes(g.sigla) && g.gruppi.some((x) => GRUPPI.includes(x)));
  await annullateTardi(env);
  const adesso = new Date().toISOString(), dati = JSON.stringify(soggette.filter((g) => g.stato !== "annullata"));
  // quello che il capogita ha già dichiarato non cambia più; una gita annullata si toglie, dichiarata o no, finché non è in un versamento
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO tasse (id, titolo, dal, al, capigita, iscritti, stato, creata, aggiornata)
      SELECT CAST(value ->> 'id' AS INTEGER), value ->> 'titolo', value ->> 'dal', value ->> 'al', value -> 'capigita', value ->> 'iscritti', 'attesa', ?2, ?2 FROM json_each(?1) WHERE 1
      ON CONFLICT (id) DO UPDATE SET titolo = excluded.titolo, dal = excluded.dal, al = excluded.al, capigita = excluded.capigita, iscritti = excluded.iscritti
      WHERE stato = 'attesa'`).bind(dati, adesso),
    env.DB.prepare("DELETE FROM tasse WHERE versamento IS NULL AND id IN (SELECT id FROM programma WHERE annullata = 1)"),
  ]);
}

// ------------------------------------------------------------------ capogita

// per «Da fare»: gite ancora da dichiarare, al più presto AVVISO giorni prima della partenza
const AVVISO = 7;
export async function tasseDaFare(env, io) {
  return vede(io) ? (await gite(env, "stato = 'attesa'")).filter((x) => fatta(x) && x.dal <= piuGiorni(oggi(), AVVISO) && mia(io, x)).length : 0;
}

export async function tasse(c) {
  const { request, url, io } = c, via = url.pathname.slice("/tassa".length), post = request.method === "POST";
  if (!vede(io)) throw new Errore("Pagina non trovata.", 404);
  let m;
  if (!via && !post) return paginaTasse(c);
  if (via === "/versa" && post) return versa(c);
  if ((m = via.match(/^\/gita\/(\d+)$/)) && post) return dichiara(c, Number(m[1]));
  if ((m = via.match(/^\/(\d+)$/))) return post ? ritira(c, Number(m[1])) : paginaVersamento(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

const avvisoProva = () => PROVA ? html`<p class="errore">In prova: la tassa non è ancora in vigore. Non incassare e non versare niente.</p>` : "";

function moduloGita(x) {
  const gia = x.stato === "dichiarata";
  return html`
    <form method="post" action="/tassa/gita/${x.id}">
      <label>Quante persone devono la tassa? <input type="number" name="partecipanti" required min="0" max="${MAX_PERSONE}" inputmode="numeric" value="${gia ? x.partecipanti : x.iscritti || ""}"></label>
      <p class="muted">${gia ? "" : `Iscritti su Droptour: ${x.iscritti}. `}Conta anche chi si è iscritto e non è venuto. Non contare te, l’eventuale co-capogita e i giovani. Se la gita è annullata su Droptour sparisce da sola da questo elenco.</p>
      <button class="${gia ? "" : "primario"}">${gia ? "Correggi" : "Salva"}</button>
    </form>`;
}

async function paginaTasse(c) {
  const { env, io, url } = c, tutte = (await gite(env)).filter(fatta), mie = tutte.filter((x) => mia(io, x));
  const scelta = Number(url.searchParams.get("gita")), altra = tutte.filter((x) => x.id === scelta && x.stato === "attesa" && !mia(io, x));
  const attesa = [...altra, ...mie.filter((x) => x.stato === "attesa")];
  const altre = tutte.filter((x) => x.stato === "attesa" && !attesa.includes(x));
  const pronte = mie.filter((x) => x.stato === "dichiarata" && x.persona === io.id && !x.versamento);
  const chiuse = mie.filter((x) => x.stato === "dichiarata" && !pronte.includes(x)).reverse();
  const versamenti = (await env.DB.prepare("SELECT * FROM versamenti WHERE persona = ? AND stato <> 'annullato' ORDER BY id DESC").bind(io.id).all()).results;
  const scadenza = pronte.filter((x) => x.importo).map(termine).sort()[0];
  return pagina(c, "Tassa d’iscrizione", html`
    <h1>Tassa d’iscrizione</h1>
    ${avvisoProva()}
    <p class="lead">Ogni partecipante paga ${franchi(TARIFFA)} al giorno di gita: li incassi tu e li versi alla sezione una volta per stagione. Capogita, co-capogita e giovani non pagano.</p>
    <section><h2>Gite da dichiarare</h2>
      ${attesa.length ? attesa.map((x) => html`
      <article class="comanda">
        <p class="testa"><strong>${x.titolo}</strong></p>
        <p class="muted">${quando(x)} · ${quantiGiorni(giorni(x))} · ${franchi(TARIFFA * giorni(x))} a persona</p>
        ${moduloGita(x)}
      </article>`) : html`<p class="muted">Nessuna.</p>`}
      ${altre.length ? html`
      <details class="apri apri--secondo"><summary>Non trovi la tua gita?</summary>
        <form method="get" action="/tassa"><label>Gita <select name="gita">${altre.map((x) => html`<option value="${x.id}">${dataCh(x.dal)} · ${x.titolo}</option>`)}</select></label><button>Mostra</button></form>
      </details>` : ""}
    </section>
    <section><h2>Da versare</h2>
      ${pronte.map((x) => html`
      <details class="voce"><summary><strong>${x.titolo}</strong> <span class="muted">${quando(x)} · ${x.importo ? `${dettaglio(x)} = ${franchi(x.importo)}` : "niente da versare"}</span></summary>${moduloGita(x)}</details>`)}
      ${scadenza ? html`
      <p class="data">Totale: <strong>${franchi(somma(pronte))}</strong>, da versare entro il <strong>${dataCh(scadenza)}</strong>. Puoi aspettare la fine della stagione e versare tutto insieme.</p>
      <form method="post" action="/tassa/versa"><button class="primario">Prepara il versamento</button></form>` : html`<p class="muted">Niente da versare.</p>`}
    </section>
    ${versamenti.length ? html`
    <section><h2>Versamenti</h2>
      <ul class="elenco">${versamenti.map((v) => html`<li><a href="/tassa/${v.id}">n. ${v.id}, ${franchi(v.importo)}</a> <span class="muted">${giorno(v.creata)}</span> ${etichetta(v)}</li>`)}</ul>
    </section>` : ""}
    ${chiuse.length ? html`
    <section><h2>Gite dichiarate</h2>
      <ul class="elenco">${chiuse.map((x) => html`<li><span class="lungo"><strong>${x.titolo}</strong><br><span class="muted">${quando(x)}${x.persona === io.id ? "" : ` · dichiarata da ${x.nome}`}</span></span> <span>${franchi(x.importo)}</span></li>`)}</ul>
    </section>` : ""}`);
}

const etichetta = (v) => html`<span class="stato stato--${{ aperto: "da_versare", versato: "versata" }[v.stato] || ""}">${STATI[v.stato]}</span>`;

async function dichiara(c, id) {
  const { env, io } = c, n = testo((await modulo(c)).get("partecipanti"), 10), [x] = await gite(env, "id = ?", id);
  if (!x || !fatta(x)) throw new Errore("Gita non trovata.", 404);
  if (!/^\d+$/.test(n) || Number(n) > MAX_PERSONE) throw new Errore(`Il numero di persone va da 0 a ${MAX_PERSONE}.`);
  if (x.stato === "dichiarata" && x.persona !== io.id) throw new Errore(`Questa gita l’ha già dichiarata ${x.nome}.`, 409);
  const partecipanti = Number(n), importo = partecipanti * giorni(x) * TARIFFA;
  if (!(await passa(c, "tasse", x, `${persone(partecipanti)}: ${franchi(importo)}`, { stato: "dichiarata", partecipanti, importo, persona: io.id, nome: io.nome }, ["versamento IS NULL"]))) {
    throw new Errore("Questa gita è già in un versamento o è appena cambiata: ricarica la pagina.", 409);
  }
  return vai("/tassa?ok=gita_dichiarata");
}

// tutte le gite dichiarate e non ancora versate, in un versamento solo; nello stesso colpo, così un doppio clic non ne fa due
async function versa(c) {
  const { env, io } = c, adesso = new Date().toISOString(), libere = "persona = ? AND stato = 'dichiarata' AND versamento IS NULL AND importo > 0";
  const r = await env.DB.batch([
    env.DB.prepare(`INSERT INTO versamenti (persona, nome, email, importo, stato, creata, aggiornata)
      SELECT ?, ?, ?, SUM(importo), 'aperto', ?, ? FROM tasse WHERE ${libere} HAVING COUNT(*) > 0`).bind(io.id, io.nome, io.email, adesso, adesso, io.id),
    env.DB.prepare(`UPDATE tasse SET versamento = (SELECT MAX(id) FROM versamenti WHERE persona = ?), aggiornata = ? WHERE changes() > 0 AND ${libere}`).bind(io.id, adesso, io.id),
    env.DB.prepare("SELECT MAX(id) AS id FROM versamenti WHERE persona = ? AND stato = 'aperto'").bind(io.id),
  ]);
  const { id } = r[2].results[0];
  if (!id) throw new Errore("Non c’è niente da versare.", 409);
  return vai(`/tassa/${id}`);
}

const versamento = (env, id) => env.DB.prepare("SELECT * FROM versamenti WHERE id = ?").bind(id).first();

const elencoGite = (righe) => html`<ul>${righe.map((x) => html`<li>${x.titolo}, ${quando(x)}<br><span class="muted">${dettaglio(x)} = ${franchi(x.importo)}</span></li>`)}</ul>`;

async function paginaVersamento(c, id) {
  const { env, io } = c, v = await versamento(env, id);
  if (!v || v.persona !== io.id) throw new Errore("Versamento non trovato.", 404);
  const righe = await gite(env, "versamento = ?", id), rf = riferimento(v);
  return pagina(c, `Versamento n. ${id}`, html`
    <h1>Versamento n. ${id}</h1>
    ${avvisoProva()}
    <section><h2>${franchi(v.importo)}</h2>
      <p>${etichetta(v)}</p>
      ${v.stato === "aperto" ? html`
      <p>Inquadra il codice con l’app della tua banca: importo e riferimento sono già compilati. Se sei sul telefono, copia i dati qui sotto.</p>
      <div>${svgQr(testoQrFattura(CONTO, v.importo, rf, `Tassa d'iscrizione gite, versamento ${id}`))}</div>
      <table><tbody>
        <tr><th scope="row">IBAN</th><td>${CONTO.iban}</td></tr>
        <tr><th scope="row">A favore di</th><td>${CONTO.nome}<br>${CONTO.via} ${CONTO.numero}<br>${CONTO.cap} ${CONTO.luogo}</td></tr>
        <tr><th scope="row">Importo</th><td>${franchi(v.importo)}</td></tr>
        <tr><th scope="row">Riferimento</th><td>${rf.match(/.{1,4}/g).join(" ")}</td></tr>
      </tbody></table>
      <p class="muted">Quando il cassiere vede il versamento sul conto, qui diventa «${STATI.versato}» e ricevi un’e-mail.</p>` : ""}
    </section>
    <section><h2>Gite comprese</h2>${righe.length ? elencoGite(righe) : html`<p class="muted">Nessuna.</p>`}</section>
    ${v.stato === "aperto" ? html`
    <details class="elimina"><summary>Devi correggere qualcosa?</summary>
      <form method="post" action="/tassa/${id}"><p>Annulla il versamento solo se non hai ancora pagato: le gite tornano tra quelle da versare e le puoi correggere.</p><button>Annulla il versamento</button></form>
    </details>` : ""}`);
}

// il versamento annullato lascia libere le sue gite, nella stessa transazione: o tutte e due le cose o nessuna
async function annulla(c, v) {
  const libera = c.env.DB.prepare("UPDATE tasse SET versamento = NULL WHERE versamento = ?1 AND EXISTS (SELECT 1 FROM versamenti WHERE id = ?1 AND stato = 'annullato')").bind(v.id);
  if (v.stato !== "aperto" || !(await passa(c, "versamenti", v, "Annullato", { stato: "annullato" }, undefined, [libera]))) throw new Errore("Questo versamento non si può più annullare.", 409);
}

async function ritira(c, id) {
  const v = await versamento(c.env, id);
  if (!v || v.persona !== c.io.id) throw new Errore("Versamento non trovato.", 404);
  await annulla(c, v);
  return vai("/tassa?ok=versamento_annullato");
}

// ------------------------------------------------------------------ cassiere

export async function gestioneTasse(c) {
  const { request, url } = c, via = url.pathname.slice("/gestione/tassa".length), post = request.method === "POST";
  if (!via && !post) return paginaGestione(c);
  if (via === "/aggiorna" && post) {
    await copiaGite(c.env);
    return vai("/gestione/tassa?ok=gite_aggiornate");
  }
  const m = via.match(/^\/(\d+)$/);
  if (m && post) return cambia(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

async function paginaGestione(c) {
  const { env } = c, tutte = (await gite(env)).filter(fatta), attesa = tutte.filter((x) => x.stato === "attesa");
  const versamenti = (await env.DB.prepare(
    `SELECT v.*, COALESCE(m.nome, v.nome) AS nome, COALESCE(m.email, v.email) AS email FROM versamenti v LEFT JOIN monitori m ON m.id = v.persona
     WHERE v.stato <> 'annullato' ORDER BY v.id DESC`).all()).results;
  const aperti = versamenti.filter((v) => v.stato === "aperto"), versati = versamenti.filter((v) => v.stato === "versato");
  const passi = await registro(env, "versamenti", versamenti), sue = Map.groupBy(tutte.filter((x) => x.versamento), (x) => x.versamento);
  const ricevuti = new Set(versati.map((v) => v.id));
  const stagioni = [...Map.groupBy(tutte, termine)].sort(([a], [b]) => b.localeCompare(a));
  const corpo = (v) => html`
    <p class="muted"><a href="mailto:${v.email}">${v.email}</a> · preparato il ${giorno(v.creata)}<br>Riferimento ${riferimento(v)}</p>
    ${elencoGite(sue.get(v.id) || [])}${storia(v, passi.get(v.id), "Preparato")}`;
  return pagina(c, "Tassa d’iscrizione", html`
    <h1>Tassa d’iscrizione</h1>
    <p class="lead">Le tasse raccolte dai capigita nelle gite: controlla i versamenti e le gite ancora da dichiarare.</p>
    ${avvisoProva()}
    <section><h2>Stagioni</h2>
      ${stagioni.length ? html`
      <div class="scorre stretta" tabindex="0" role="region" aria-label="Stagioni"><table class="totali"><thead><tr><th scope="col">Da versare entro</th><th scope="col">Gite</th><th scope="col">Dichiarato</th><th scope="col">Ricevuto</th></tr></thead><tbody>${stagioni.map(([entro, x]) => html`
        <tr><th scope="row">${dataCh(entro)}</th><td>${x.length}</td><td>${franchi(somma(x))}</td><td>${franchi(somma(x.filter((y) => ricevuti.has(y.versamento))))}</td></tr>`)}</tbody></table></div>` : html`<p class="muted">Ancora nessuna gita.</p>`}
      <form method="post" action="/gestione/tassa/aggiorna"><button>Aggiorna le gite dal programma</button></form>
    </section>
    <section><h2>Versamenti da controllare (${aperti.length})</h2>
      ${aperti.length ? aperti.map((v) => html`
      <article class="comanda" id="n${v.id}">
        <p class="testa"><strong>n. ${v.id} · ${v.nome}</strong><span>${franchi(v.importo)}</span></p>
        ${corpo(v)}
        <form method="post" action="/gestione/tassa/${v.id}"><button name="azione" value="ricevuto" class="primario">Ricevuto sul conto</button></form>
        <details class="elimina"><summary>Annulla…</summary>
          <form method="post" action="/gestione/tassa/${v.id}"><p>Solo se i soldi non sono arrivati: le gite tornano da versare e il capogita riceve un’e-mail.</p><button name="azione" value="annulla">Sì, annulla</button></form>
        </details>
      </article>`) : html`<p class="muted">Nessuno.</p>`}
    </section>
    <section><h2>Gite non ancora dichiarate (${attesa.length})</h2>
      ${attesa.length ? html`<ul class="elenco">${attesa.map((x) => html`<li><span class="lungo"><strong>${x.titolo}</strong><br><span class="muted">${quando(x)} · ${x.capigita.join(", ")}</span></span> <span class="muted">${x.iscritti === 1 ? "1 iscritto" : `${x.iscritti} iscritti`}</span></li>`)}</ul>` : html`<p class="muted">Nessuna.</p>`}
    </section>
    ${versati.length ? html`<section><h2>Ricevuti</h2>${versati.slice(0, 50).map((v) => html`<details class="voce" id="n${v.id}"><summary><strong>n. ${v.id} · ${v.nome}</strong> <span class="muted">${franchi(v.importo)}</span></summary>${corpo(v)}</details>`)}</section>` : ""}`);
}

async function cambia(c, id) {
  const { env, ctx, io, url } = c, azione = (await modulo(c)).get("azione"), v = await versamento(env, id);
  if (!v) throw new Errore("Versamento non trovato.", 404);
  if (!["ricevuto", "annulla"].includes(azione)) throw new Errore("Azione non prevista.");
  if (azione === "annulla") await annulla(c, v);
  else if (v.stato !== "aperto" || !(await passa(c, "versamenti", v, `Ricevuto: ${franchi(v.importo)}`, { stato: "versato" }))) {
    throw new Errore(`Il versamento n. ${id} è già cambiato: ora è «${STATI[v.stato]}».`, 409);
  }
  const frase = azione === "annulla" ? "è stato annullato. Le gite sono di nuovo tra quelle da versare: controllale e prepara un versamento nuovo."
    : `di ${franchi(v.importo)} è arrivato sul conto della sezione. Grazie!`;
  const a = await env.DB.prepare("SELECT nome, email FROM monitori WHERE id = ?").bind(v.persona).first() || v;
  ctx.waitUntil(mailA(c, "quota", a.email, a.nome, `Tassa d’iscrizione: versamento n. ${id} ${azione === "annulla" ? "annullato" : "ricevuto"}`,
    `Ciao ${a.nome},\n\nil tuo versamento n. ${id} ${frase}\n\nLe tue tasse d’iscrizione: ${url.origin}/tassa\n\nCAS Ticino`, io.email));
  return vai(`/gestione/tassa?ok=versamento_${azione}`);
}
