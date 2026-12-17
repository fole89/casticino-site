// Area riservata: contributi del fondo di promozione della formazione avanzata, secondo il regolamento del 25.8.2026
// (in vigore dal 1.1.2027). Percentuali, importi e termini sono qui sotto: se cambia il regolamento, si aggiornano qui.
// Il comitato decide in seduta; chi ha il ruolo «rimborsi» riporta qui la decisione e poi verifica attestato e attività. Il cassiere
// vede solo le domande da versare e quelle versate, e solo lui conferma il versamento.
//
//   inviata → (approva: contributo, anno, seduta) → approvata → (il capogita carica attestato e attività) → verifica
//     → (convalida, ruolo «rimborsi») → da_versare → (versa, cassiere) → versata; dalla verifica si può rimandare ad approvata con un messaggio
//   inviata → lista (budget dell'anno esaurito) → approvata; rifiutata: con un motivo; ritirata: dal capogita

import {
  haRuolo, crudo,
  Errore, html, pagina, modulo, vai, testo, mail, oggi, piuGiorni, dataCh, dataValida, franchi, centesimi, controllaIban, giorno,
  responsabili, passa, registro, storia, archivia, invia,
} from "./comune.js";
import { DISCIPLINE } from "./corsi-gs.js";
import { mieGite, quandoGita } from "./programma.js";

export const BUDGET = 750000;           // centesimi all'anno, senza riporto
export const DAL_ANNO = 2027;           // entrata in vigore
const TERMINE = "01-30";         // domande per l'anno in corso
const MIN_GITE = 4, MIN_GIORNI = 10;
const MAX_FILE = 10 * 1024 * 1024;
const TIPI_FILE = ["pdf", "jpg", "png"];

// tipo → [nome, percentuale della quota (null: decide il comitato), importo fisso in centesimi]
const TIPI = {
  superiore: ["Capocorso 1 o 2 (GS), Capogita 2 CAS, senza copertura IPG", 70],
  superiore_ipg: ["Capocorso 1 o 2 (GS), Capogita 2 CAS, con copertura IPG", 40],
  sanitario: ["Corso sanitario necessario", 50],
  condotta: ["Corso di condotta organizzato dalla Sezione", 100],
  agg_cas: ["Aggiornamento CAS organizzato all’interno della Sezione", 100],
  agg_gs: ["Aggiornamento del diploma GS (monitori del gruppo giovani)", 40],
  agg_sanitario: ["Aggiornamento del diploma sanitario", 20],
  perfezionamento: ["Altro perfezionamento, senza diploma di grado superiore", 20],
  rzb: ["Centro regionale sport di montagna (RZB)", 100, 30000],
  altro: ["Altro o caso particolare", null],
};
const STATI = {
  inviata: "In attesa del comitato", lista: "In lista d’attesa", approvata: "Approvata", verifica: "In verifica", da_versare: "Da versare",
  versata: "Versata", rifiutata: "Non accolta", ritirata: "Ritirata",
};
const IMPEGNATE = "('approvata', 'verifica', 'da_versare', 'versata')";   // stati che occupano il budget

const SCELTA = `SELECT r.*, COALESCE(m.nome, r.nome) AS nome, COALESCE(m.email, r.email) AS email
  FROM rimborsi r LEFT JOIN monitori m ON m.id = r.persona`;
const domanda = (env, id) => env.DB.prepare(`${SCELTA} WHERE r.id = ?`).bind(id).first();
const domande = async (env, dove, ...valori) => (await env.DB.prepare(`${SCELTA} WHERE ${dove}`).bind(...valori).all()).results;

const proposto = (tipo, costo) => TIPI[tipo][1] === null ? null : Math.round(costo * TIPI[tipo][1] / 100) + (TIPI[tipo][2] || 0);
const regola = ([, quota, fisso]) => quota === null ? "decide il comitato" : `${quota}% della quota${fisso ? ` + ${franchi(fisso)} una volta sola per il periodo biennale` : ""}`;
const periodo = (x) => dataCh(x.dal) + (x.al === x.dal ? "" : ` – ${dataCh(x.al)}`);
const inRitardo = (x, quando) => quando > `${x.dal.slice(0, 4)}-${TERMINE}`;

// già impegnato sul budget di un anno
async function impegnato(env, anno) {
  return (await env.DB.prepare(`SELECT COALESCE(SUM(contributo), 0) AS n FROM rimborsi WHERE anno = ? AND stato IN ${IMPEGNATE}`).bind(anno).first()).n;
}

// ------------------------------------------------------------------ capogita

export async function rimborsi(c) {
  const { request, url, env, io } = c, via = url.pathname, post = request.method === "POST";
  if (via === "/rimborsi") return post ? chiedi(c) : paginaRimborsi(c);
  const m = via.match(/^\/rimborsi\/(\d+)(?:\/(attestato|ricevuta))?$/);
  if (!m || post === !!m[2]) throw new Errore("Pagina non trovata.", 404);
  const x = await domanda(env, Number(m[1]));
  // la stessa risposta se non esiste o se è di un'altra persona
  if (!x || (x.persona !== io.id && !(m[2] && (decide(io) || (haRuolo(io, "cassiere") && PAGAMENTO.includes(x.stato)))))) throw new Errore("Domanda non trovata.", 404);
  if (m[2]) return invia(env, x[m[2]], `${m[2]}-${x.id}`);
  return cambiaMia(c, x);
}

async function paginaRimborsi(c, { d = {}, errore = "" } = {}) {
  const mie = await domande(c.env, "r.persona = ? ORDER BY r.id DESC", c.io.id);
  // le gite del programma da proporre, dal primo anno di un corso approvato
  const anni = mie.filter((x) => x.stato === "approvata").map((x) => x.dal.slice(0, 4)).sort();
  const programma = anni.length ? await mieGite(c.env, c.io, `${anni[0]}-01-01`) : [];
  // da «La mia formazione»: i dati del corso sono già scritti
  const dalCorso = c.url.searchParams.get("corso");
  if (!errore && /^\d{1,9}$/.test(dalCorso || "")) {
    d = await c.env.DB.prepare("SELECT disciplina, corso, dal, al FROM corsi WHERE id = ? AND persona = ?").bind(Number(dalCorso), c.io.id).first() || {};
    if (d.disciplina) d.corso = `${d.corso} (${DISCIPLINE[d.disciplina]})`.slice(0, 200);
  }
  const come = html`
    <section>
      <h2>Come funziona</h2>
      <ol>
        <li><strong>Fai domanda</strong> prima del corso, entro il 30 gennaio dell’anno in cui si svolge.</li>
        <li><strong>Il comitato decide</strong>, in ordine di arrivo. Se il budget dell’anno è esaurito entri in lista d’attesa, con la precedenza per l’anno dopo.</li>
        <li><strong>Carichi l’attestato</strong> appena finito il corso.</li>
        <li><strong>Dai una mano alla Sezione</strong>: segni le attività durante l’anno e, raggiunte almeno ${MIN_GITE} gite e ${MIN_GIORNI} giorni in totale, chiedi il versamento: il responsabile verifica, poi il cassiere ti versa il contributo.</li>
      </ol>
      <details class="voce"><summary><strong>Quanto paga il fondo</strong></summary>
        <table><tbody>
          <tr><td>GS1, Capogita 1 CAS</td><td>nessun contributo</td></tr>
          ${Object.values(TIPI).map((t) => html`<tr><td>${t[0]}</td><td>${regola(t)}</td></tr>`)}
        </tbody></table>
      </details>
    </section>`;
  const elenco = html`
    <section>
      <h2>Le mie domande</h2>
      ${mie.length ? mie.map((x) => html`
      <article class="comanda">
        ${testata(x)}
        ${corpo(x)}
        ${x.stato === "approvata" ? concludi(x, programma.filter((g) => g.dal >= `${x.dal.slice(0, 4)}-01-01`)) : ""}
        ${["inviata", "lista", "approvata"].includes(x.stato) ? html`
        <details class="elimina"><summary>Ritira la domanda…</summary>
          <form method="post" action="/rimborsi/${x.id}"><p>Ritirare la domanda n. ${x.id}? Non si può annullare.</p><button name="azione" value="ritira">Sì, ritira</button></form>
        </details>` : ""}
      </article>`) : html`<p class="muted">Non hai ancora fatto domande.</p>`}
    </section>`;
  return pagina(c, "Rimborsi formazione", html`
    <h1>Rimborsi formazione</h1>
    <p class="lead">Il fondo sostiene la formazione avanzata di capigita e monitori.</p>
    <p><a class="bottone" href="#nuova">Fai domanda</a></p>
    ${mie.length ? [elenco, come] : [come, elenco]}
    <section id="nuova">
      <h2>Nuova domanda</h2>
      ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
      <form method="post" action="/rimborsi">
        <label>Tipo di corso <select name="tipo" required><option value="">Scegli…</option>${Object.entries(TIPI).map(([k, t]) => html`
          <option value="${k}"${d.tipo === k ? html` selected` : ""}>${t[0]}: ${t[1] === null ? "decide il comitato" : `${t[1]}%`}</option>`)}</select></label>
        <label>Nome o numero del corso <input name="corso" required maxlength="200" value="${d.corso}"></label>
        <label>Ente organizzatore <input name="ente" required maxlength="200" value="${d.ente}"></label>
        <div class="coppia">
          <label>Dal <input type="date" name="dal" required min="${DAL_ANNO}-01-01" value="${d.dal}"></label>
          <label>Al <input type="date" name="al" required min="${DAL_ANNO}-01-01" value="${d.al}"></label>
        </div>
        <label>Quota del corso in franchi <input name="costo" required inputmode="decimal" maxlength="12" placeholder="450.00" value="${d.costo}"></label>
        <label>IBAN <input name="iban" required maxlength="42" autocomplete="off" placeholder="CH…" value="${d.iban}"></label>
        <label>Intestatario del conto e indirizzo <textarea name="conto" rows="3" required maxlength="300">${d.conto}</textarea></label>
        <label>Osservazioni <textarea name="note" rows="3" maxlength="1000">${d.note}</textarea></label>
        <button class="primario">Invia la domanda</button>
      </form>
      <p class="muted">L’IBAN lo vede solo il cassiere.</p>
    </section>`, errore ? 400 : 200);
}

// dopo l'approvazione, due parti separate: l'attestato appena finito il corso, le attività quando ci sono (spesso durante l'anno)
function concludi(x, programma) {
  const file = (nome, etichetta, obbligo) => html`<label>${etichetta} <input type="file" name="${nome}"${obbligo ? html` required` : ""} accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"></label>`;
  const caricaAttestato = html`
      <form method="post" action="/rimborsi/${x.id}" enctype="multipart/form-data">
        ${file("attestato", "Attestato del corso (PDF o foto, al massimo 10 MB)", true)}
        ${file("ricevuta", "Ricevuta della quota (facoltativa)", false)}
        <button name="azione" value="attestato" class="primario">${x.attestato ? "Sostituisci" : "Carica l’attestato"}</button>
      </form>`;
  const gite = x.gite ?? 0, giorni = x.giorni ?? 0, bastano = gite >= MIN_GITE && giorni >= MIN_GIORNI;
  // le gite già scelte restano anche se nel frattempo non sono più nel programma
  const fatte = JSON.parse(x.programma), scelte = new Set(fatte.map((g) => g.id));
  const proposte = [...programma, ...fatte.filter((g) => !programma.some((p) => p.id === g.id))].sort((p, q) => q.dal.localeCompare(p.dal));
  return html`
    <div class="passo">
      <h3>1. Attestato del corso</h3>
      ${x.al > oggi() ? html`<p class="muted">Lo carichi quando il corso è finito, dal ${dataCh(piuGiorni(x.al, 1))}.</p>`
        : x.attestato ? html`<p>Caricato: <a href="/rimborsi/${x.id}/attestato">Attestato</a>${x.ricevuta ? html` · <a href="/rimborsi/${x.id}/ricevuta">Ricevuta</a>` : ""}</p>
      <details class="elimina"><summary>Sostituisci…</summary>${caricaAttestato}</details>`
        : caricaAttestato}
    </div>
    <div class="passo">
      <h3>2. Attività per la Sezione</h3>
      <p>Servono almeno ${MIN_GITE} gite e ${MIN_GIORNI} giorni in totale: finora <strong>${gite} gite, ${giorni} giorni</strong>. Aggiornale quando vuoi durante l’anno.</p>
      <form method="post" action="/rimborsi/${x.id}">
        <fieldset class="scegli"><legend>Le tue gite nel programma, dal 1.1.${x.dal.slice(0, 4)}</legend>
          ${proposte.length ? proposte.map((g) => html`
          <label class="spunta"><input type="checkbox" name="gita" value="${g.id}"${scelte.has(g.id) ? crudo(" checked") : ""}> <span>${g.titolo}<small>${quandoGita(g)} · ${g.giorni === 1 ? "1 giorno" : `${g.giorni} giorni`}</small></span></label>`)
          : html`<p class="muted">Nel programma non c’è ancora nessuna gita fatta con il tuo nome come capogita.</p>`}
        </fieldset>
        <p class="muted">Le gite arrivano dal programma di Droptour, con il nome del capogita. Se ne manca una, scrivila qui sotto.</p>
        <div class="coppia">
          <label>Altre gite o attività, fuori programma <input type="number" name="altre_gite" min="0" max="200" inputmode="numeric" value="${x.altre_gite ?? 0}"></label>
          <label>Giorni di queste attività <input type="number" name="altri_giorni" min="0" max="366" inputmode="numeric" value="${x.altri_giorni ?? 0}"></label>
        </div>
        <label>Quali, con le date <textarea name="attivita" rows="4" maxlength="3000">${x.attivita}</textarea></label>
        <button name="azione" value="attivita"${x.attestato ? "" : html` class="primario"`}>Salva</button>
        ${x.attestato ? html`<button name="azione" value="concludi" class="primario">Salva e chiedi il versamento</button>` : ""}
      </form>
      ${!x.attestato ? html`<p class="muted">Il versamento lo chiedi quando ci sono l’attestato e le attività.</p>` : !bastano ? html`<p class="muted">Il versamento lo chiedi quando hai raggiunto il minimo.</p>` : ""}
    </div>`;
}

async function chiedi(c) {
  const { env, ctx, io, url } = c, f = await modulo(c);
  const d = Object.fromEntries([["tipo", 20], ["corso", 200], ["ente", 200], ["dal", 10], ["al", 10], ["costo", 12], ["iban", 42]].map(([k, n]) => [k, testo(f.get(k), n)]));
  d.conto = testo(f.get("conto"), 300, true); d.note = testo(f.get("note"), 1000, true);
  const costo = centesimi(d.costo), iban = d.iban.replace(/\s/g, "").toUpperCase(), ibanErrato = controllaIban(iban);
  const errore =
    !Object.hasOwn(TIPI, d.tipo) ? "Scegli il tipo di corso." :
    !d.corso || !d.ente ? "Servono il nome del corso e l’ente organizzatore." :
    !dataValida(d.dal) || !dataValida(d.al) || d.al < d.dal ? "Controlla le date del corso." :
    Number(d.dal.slice(0, 4)) < DAL_ANNO ? `Il fondo vale per i corsi dal ${DAL_ANNO}.` :
    !costo ? "Controlla la quota: scrivila per esempio così: 450.00" :
    ibanErrato ? ibanErrato :
    !d.conto ? "Serve l’intestatario del conto, con l’indirizzo." : "";
  if (errore) return paginaRimborsi(c, { d, errore });

  const adesso = new Date().toISOString();
  const { id } = await env.DB.prepare(
    `INSERT INTO rimborsi (persona, nome, email, tipo, corso, ente, dal, al, costo, iban, conto, note, stato, creata, aggiornata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'inviata', ?, ?) RETURNING id`
  ).bind(io.id, io.nome, io.email, d.tipo, d.corso, d.ente, d.dal, d.al, costo, iban, d.conto, d.note, adesso, adesso).first();
  const x = { ...d, id, costo };
  ctx.waitUntil(mail(c, io.email, io.nome, `Rimborso formazione: domanda n. ${id} ricevuta`,
    `Ciao ${io.nome},\n\nabbiamo ricevuto la tua domanda n. ${id}:\n\n${riassunto(x)}\n\n` +
    `La decisione spetta al comitato: ti scriviamo appena c’è.\n\nLe tue domande: ${url.origin}/rimborsi\n\nCAS Ticino`));
  await avvisaResponsabili(c, `Rimborso formazione: nuova domanda n. ${id} di ${io.nome}`,
    `${io.nome} (${io.email}) chiede un contributo:\n\n${riassunto(x)}${d.note ? `\n\nOsservazioni: ${d.note}` : ""}`);
  return vai("/rimborsi?ok=domanda");
}

// le attività come testo: le gite del programma, poi quelle fuori programma
const attivitaTesto = (x) => [...JSON.parse(x.programma).map((g) => `- ${quandoGita(g)}: ${g.titolo} (${g.giorni === 1 ? "1 giorno" : `${g.giorni} giorni`})`),
  ...(x.altre_gite || x.altri_giorni ? [`Fuori programma: ${x.altre_gite} gite, ${x.altri_giorni} giorni${x.attivita ? `\n${x.attivita}` : ""}`] : [])].join("\n");

const riassunto = (x) => `${x.corso}\n${TIPI[x.tipo][0]}\nEnte: ${x.ente}\nData: ${periodo(x)}\nQuota: ${franchi(x.costo)}`;

// nelle e-mail mai l'IBAN
async function avvisaResponsabili(c, oggetto, frase, ruoli = ["rimborsi"]) {
  const chi = (await Promise.all(ruoli.map((r) => responsabili(c.env, r)))).flat();
  for (const r of new Map(chi.map((x) => [x.email, x])).values()) {   // chi ha due ruoli riceve un'e-mail sola
    c.ctx.waitUntil(mail(c, r.email, r.nome, oggetto, `${frase}\n\nPer gestirla: ${c.url.origin}/gestione/rimborsi`, c.io.email));
  }
}

async function cambiaMia(c, x) {
  const { env } = c, f = await modulo(c, 2 * MAX_FILE + 1e5);
  if (f.get("azione") === "ritira") {
    if (!["inviata", "lista", "approvata"].includes(x.stato) || !(await passa(c, "rimborsi", x, "Ritirata", { stato: "ritirata" }))) {
      throw new Errore("Questa domanda non si può più ritirare.", 409);
    }
    if (x.stato === "approvata") await avvisaResponsabili(c, `Rimborso formazione: domanda n. ${x.id} ritirata`, `${x.nome} ha ritirato la domanda n. ${x.id}, già approvata: il suo contributo torna nel budget.`);
    return vai("/rimborsi?ok=domanda_ritirata");
  }
  const azione = f.get("azione");
  if (!["attestato", "attivita", "concludi"].includes(azione)) throw new Errore("Azione non prevista.");
  if (x.stato !== "approvata") throw new Errore(`La domanda è «${STATI[x.stato]}».`, 409);

  if (azione === "attestato") {
    if (x.al > oggi()) throw new Errore(`Il corso finisce il ${dataCh(x.al)}: l’attestato lo carichi quando è concluso.`);
    const attestato = await archivia(env, f.get("attestato"), "rimborsi", TIPI_FILE, MAX_FILE);
    if (!attestato) throw new Errore("Manca l’attestato del corso.");
    let ricevuta = null, fatto = false;
    try {
      ricevuta = await archivia(env, f.get("ricevuta"), "rimborsi", TIPI_FILE, MAX_FILE);
      fatto = await passa(c, "rimborsi", x, x.attestato ? "Attestato sostituito" : "Attestato caricato", { attestato: attestato.chiave, ricevuta: ricevuta ? ricevuta.chiave : x.ricevuta });
      if (!fatto) throw new Errore("La domanda è già cambiata: ricarica la pagina.", 409);
    } finally {
      // restano solo i file in uso: i nuovi se è andata bene, altrimenti quelli di prima
      const via = fatto ? [x.attestato, ricevuta && x.ricevuta] : [attestato.chiave, ricevuta && ricevuta.chiave];
      if (via.some(Boolean)) await env.ARCHIVIO.delete(via.filter(Boolean));
    }
    return vai("/rimborsi?ok=attestato");
  }

  const [altre_gite, altri_giorni] = ["altre_gite", "altri_giorni"].map((k) => /^\d{0,3}$/.test(f.get(k) || "") ? Number(f.get(k) || 0) : -1), attivita = testo(f.get("attivita"), 3000, true);
  if (altre_gite < 0 || altri_giorni < 0 || altre_gite > 200 || altri_giorni > 366) throw new Errore("Controlla il numero di gite e di giorni fuori programma.");
  if (altre_gite && !altri_giorni) throw new Errore("Scrivi anche quanti giorni sono durate le attività fuori programma.");
  if ((altre_gite || altri_giorni) && !attivita) throw new Errore("Scrivi quali attività fuori programma hai fatto, con le date.");
  // si possono scegliere solo le proprie gite del programma, o quelle già scelte prima; dell'elenco si tiene una copia
  const prima = JSON.parse(x.programma), possibili = [...await mieGite(env, c.io, `${x.dal.slice(0, 4)}-01-01`), ...prima];
  const ids = new Set(f.getAll("gita").map(Number));
  const programma = [...new Map(possibili.filter((g) => ids.has(g.id)).map((g) => [g.id, { id: g.id, titolo: g.titolo, dal: g.dal, al: g.al, giorni: g.giorni }])).values()]
    .sort((p, q) => p.dal.localeCompare(q.dal));
  const gite = programma.length + altre_gite, giorni = programma.reduce((s, g) => s + g.giorni, 0) + altri_giorni;
  const campi = { programma: JSON.stringify(programma), altre_gite, altri_giorni, gite, giorni, attivita };
  if (azione === "attivita") {
    if (!(await passa(c, "rimborsi", x, `Attività: ${gite} gite, ${giorni} giorni`, campi))) throw new Errore("La domanda è già cambiata: ricarica la pagina.", 409);
    return vai("/rimborsi?ok=attivita");
  }
  if (!x.attestato) throw new Errore("Prima carica l’attestato del corso.");
  if (gite < MIN_GITE || giorni < MIN_GIORNI) throw new Errore(`Per il versamento servono almeno ${MIN_GITE} gite e ${MIN_GIORNI} giorni in totale: ora sono ${gite} gite e ${giorni} giorni. Salva le attività e torna quando li hai raggiunti; per un caso particolare scrivi al responsabile.`);
  if (!(await passa(c, "rimborsi", x, `Versamento chiesto: ${gite} gite, ${giorni} giorni`, { ...campi, stato: "verifica", messaggio: "" }))) {
    throw new Errore("La domanda è già cambiata: ricarica la pagina.", 409);
  }
  await avvisaResponsabili(c, `Rimborso formazione: domanda n. ${x.id} da verificare`,
    `${x.nome} ha concluso il corso «${x.corso}» e chiede il versamento di ${franchi(x.contributo)}: controlla l’attestato e le attività.\n\nGite: ${gite} · giorni: ${giorni}\n\n${attivitaTesto({ ...x, ...campi })}`);
  return vai("/rimborsi?ok=conclusa");
}

// ------------------------------------------------------------------ parti comuni alle due pagine

function testata(x, conNome = false) {
  return html`
    <p class="testa"><strong>n. ${x.id} · ${conNome ? x.nome : x.corso}</strong><span class="stato stato--${x.stato}">${STATI[x.stato]}</span></p>
    <p class="muted">${conNome ? html`<a href="mailto:${x.email}">${x.email}</a> · ` : ""}ricevuta il ${giorno(x.creata)}${inRitardo(x, x.creata.slice(0, 10)) ? " · dopo il termine" : ""}</p>`;
}

function corpo(x, conCorso = false) {
  const c = proposto(x.tipo, x.costo);
  return html`
    <p>${conCorso ? html`<strong>${x.corso}</strong><br>` : ""}${TIPI[x.tipo][0]}<br>${x.ente} · ${periodo(x)}<br>Quota: ${franchi(x.costo)}${
      x.contributo !== null ? "" : c === null ? " · contributo: decide il comitato" : ` · contributo secondo il regolamento: ${franchi(c)}`}</p>
    ${x.contributo !== null && x.seduta ? html`<p>Contributo${x.stato === "versata" ? " versato" : ""}: <strong>${franchi(x.contributo)}</strong> · comitato del ${dataCh(x.seduta)}, budget ${x.anno}</p>` : ""}
    ${x.note ? html`<p class="testo muted">Osservazioni: ${x.note}</p>` : ""}
    ${x.messaggio ? html`<p class="testo nota">${x.messaggio}</p>` : ""}
    ${(x.stato !== "approvata" || conCorso) && x.gite !== null ? html`<p class="testo">Gite: ${x.gite} · giorni: ${x.giorni}\n${attivitaTesto(x)}</p>` : ""}
    ${(x.stato !== "approvata" || conCorso) && x.attestato ? html`<p><a href="/rimborsi/${x.id}/attestato">Attestato</a>${x.ricevuta ? html` · <a href="/rimborsi/${x.id}/ricevuta">Ricevuta</a>` : ""}</p>` : ""}`;
}

// ------------------------------------------------------------------ responsabile

export async function gestioneRimborsi(c) {
  const { request, url } = c, via = url.pathname.slice("/gestione/rimborsi".length), post = request.method === "POST";
  if (!via && !post) return paginaGestione(c);
  if (via === "/comitato" && !post && decide(c.io)) return paginaComitato(c);
  const m = via.match(/^\/(\d+)$/);
  if (m && post) return cambia(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

// prima chi è in lista d'attesa (ha la precedenza), poi in ordine di arrivo
const daDecidere = (env) => domande(env, "r.stato IN ('inviata', 'lista') ORDER BY r.stato = 'lista' DESC, r.id");
const annoOggi = () => Math.max(DAL_ANNO, Number(oggi().slice(0, 4)));

// solo per le prove: true lascia decidere e versare anche le proprie domande. Dopo le prove va rimesso a false
export const PROPRIE = false;
const propria = (io, x) => !PROPRIE && x.persona === io.id;   // nessuno decide o versa a sé stesso

const decide = (io) => haRuolo(io, "rimborsi");
const PAGAMENTO = ["da_versare", "versata"];   // quello che vede il cassiere
const altri = (x) => `È la tua domanda: la deve gestire un’altra persona con il ruolo «${x.stato === "da_versare" ? "Cassiere" : "Rimborsi e spese"}».`;

async function budget(env) {
  const anni = [annoOggi(), annoOggi() + 1];
  return html`<ul class="elenco">${await Promise.all(anni.map(async (a) => {
    const n = await impegnato(env, a);
    return html`<li><strong>${a}</strong> <span>liberi <strong>${franchi(BUDGET - n)}</strong> su ${franchi(BUDGET)}</span></li>`;
  }))}</ul>`;
}

async function paginaGestione(c) {
  const { env, io } = c, tutto = decide(io), decidere = tutto ? await daDecidere(env) : [];
  const aperte = await domande(env, "r.stato IN ('approvata', 'verifica', 'da_versare') ORDER BY r.id");
  const concluse = await domande(env, `r.stato IN (${tutto ? "'versata', 'rifiutata', 'ritirata'" : "'versata'"}) ORDER BY r.aggiornata DESC LIMIT 50`);
  const passi = await registro(env, "rimborsi", [...decidere, ...aperte, ...concluse]);
  const gruppo = (titolo, elenco, sotto = "") => html`<section><h2>${titolo} (${elenco.length})</h2>${elenco.length ? sotto : html`<p class="muted">Nessuna.</p>`}${elenco.map((x) => scheda(x, io, passi.get(x.id)))}</section>`;
  return pagina(c, "Gestione rimborsi", html`
    <h1>Gestione rimborsi</h1>
    <p>Le domande di rimborso per la formazione: corsi e attività sostenuti dal fondo della sezione.</p>
    <section><h2>Budget</h2>${await budget(env)}</section>
    ${tutto ? gruppo("Da approvare", decidere, decidere.length ? html`<p><a href="/gestione/rimborsi/comitato">Elenco per la seduta</a>, senza IBAN</p>` : "") : ""}
    ${tutto ? gruppo("Da verificare", aperte.filter((x) => x.stato === "verifica")) : ""}
    ${gruppo("Da versare", aperte.filter((x) => x.stato === "da_versare"))}
    ${tutto ? gruppo("Approvate", aperte.filter((x) => x.stato === "approvata")) : ""}
    ${concluse.length ? html`<section><h2>Ultime concluse</h2>${concluse.map((x) => html`<details class="voce"><summary><strong>n. ${x.id} · ${x.nome}</strong> <span class="muted">${STATI[x.stato]}</span></summary>${corpo(x, true)}${storia(x, passi.get(x.id))}</details>`)}</section>` : ""}`);
}

function scheda(x, io, passi) {
  const modulo = (contenuto) => html`<form method="post" action="/gestione/rimborsi/${x.id}">${contenuto}</form>`;
  const bottone = (azione, nome, classe = "primario") => html`<button name="azione" value="${azione}" class="${classe}">${nome}</button>`;
  const c = proposto(x.tipo, x.costo), mia = propria(io, x);
  return html`
    <article class="comanda">
      ${testata(x, true)}
      ${corpo(x, true)}
      ${storia(x, passi)}
      ${mia ? html`<p class="nota">${altri(x)}</p>` : html`
      ${["inviata", "lista"].includes(x.stato) ? modulo(html`
        <div class="coppia">
          <label>Contributo in franchi <input name="contributo" required inputmode="decimal" maxlength="12" value="${c === null ? "" : (c / 100).toFixed(2)}"></label>
          <label>Budget dell’anno <input type="number" name="anno" required min="${annoOggi()}" max="${annoOggi() + 5}" value="${Math.max(annoOggi(), Number(x.dal.slice(0, 4)))}"></label>
        </div>
        <label>Seduta del comitato <input type="date" name="seduta" required max="${oggi()}"></label>
        ${bottone("approva", "Approvata dal comitato: avvisa")}`) : ""}
      ${x.stato === "inviata" ? modulo(bottone("lista", "Budget esaurito: metti in lista d’attesa e avvisa", "")) : ""}
      ${x.stato === "da_versare" && haRuolo(io, "cassiere") ? html`
        <p class="testo nota">IBAN: ${x.iban.replace(/(.{4})(?=.)/g, "$1 ")}\n${x.conto}</p>
        ${modulo(html`
        <label>Importo versato in franchi <input name="contributo" required inputmode="decimal" maxlength="12" value="${(x.contributo / 100).toFixed(2)}"></label>
        ${bottone("versa", "Versato: avvisa")}`)}` : ""}
      ${x.stato === "verifica" && decide(io) ? modulo(html`
        <p>Controlla l’attestato e che gite e giorni bastino (almeno ${MIN_GITE} e ${MIN_GIORNI}).</p>
        ${bottone("convalida", "Verificata: passa al cassiere")}`) : ""}
      ${x.stato !== "da_versare" && decide(io) ? html`
      <details class="elimina"><summary>${x.stato === "verifica" ? "Manca qualcosa…" : "Non accogliere…"}</summary>
        ${modulo(html`
        <label>Messaggio per il capogita <textarea name="messaggio" rows="3" required maxlength="1000"></textarea></label>
        ${x.stato === "verifica" ? bottone("rimanda", "Chiedi di completare e avvisa", "") : bottone("rifiuta", "Non accolta: avvisa", "")}`)}
      </details>` : ""}`}
    </article>`;
}

async function cambia(c, id) {
  const { env } = c, f = await modulo(c), x = await domanda(env, id), azione = f.get("azione");
  if (!x) throw new Errore("Domanda non trovata.", 404);
  if (propria(c.io, x)) throw new Errore(altri(x), 403);
  const da = { approva: ["inviata", "lista"], lista: ["inviata"], rifiuta: ["inviata", "lista", "approvata"], rimanda: ["verifica"], convalida: ["verifica"], versa: ["da_versare"] };
  if (!Object.hasOwn(da, azione)) throw new Errore("Azione non prevista.");
  if (azione === "versa" ? !haRuolo(c.io, "cassiere") : !decide(c.io)) throw new Errore(azione === "versa" ? "Il versamento lo conferma il cassiere." : "Questa decisione spetta a chi ha il ruolo «Rimborsi e spese».", 403);
  if (!da[azione].includes(x.stato)) throw new Errore(`La domanda n. ${id} è già cambiata: ora è «${STATI[x.stato]}».`, 409);

  const contributo = centesimi(f.get("contributo")), messaggio = testo(f.get("messaggio"), 1000, true);
  if (["approva", "versa"].includes(azione) && !contributo) throw new Errore("Controlla l’importo: scrivilo per esempio così: 315.00");
  if (["rifiuta", "rimanda"].includes(azione) && !messaggio) throw new Errore("Scrivi il messaggio per il capogita.");
  let nuovi, fatto, oggetto, frase, condizione;

  if (azione === "approva") {
    const anno = Number(f.get("anno")), seduta = testo(f.get("seduta"), 10);
    if (!Number.isInteger(anno) || anno < annoOggi() || anno > annoOggi() + 5) throw new Errore("Controlla l’anno del budget.");
    if (!dataValida(seduta) || seduta > oggi()) throw new Errore("Controlla la data della seduta.");
    const liberi = BUDGET - await impegnato(env, anno);
    if (contributo > liberi) throw new Errore(`Il budget ${anno} non basta: restano ${franchi(liberi)}. Metti la domanda in lista d’attesa o usa il budget dell’anno dopo.`, 409);
    nuovi = { stato: "approvata", contributo, anno, seduta, messaggio: "" };
    // il budget si ricontrolla mentre si scrive: due approvazioni insieme non lo superano
    condizione = [`(SELECT COALESCE(SUM(contributo), 0) FROM rimborsi WHERE anno = ? AND stato IN ${IMPEGNATE}) + ? <= ?`, anno, contributo, BUDGET];
    fatto = `Approvata: ${franchi(contributo)}, seduta del ${dataCh(seduta)}, budget ${anno}`; oggetto = "approvata";
    frase = `il comitato ha approvato la tua domanda n. ${id} per «${x.corso}».\n\nContributo: ${franchi(contributo)}\n\n` +
      `Alla fine del corso carica l’attestato; poi, quando hai raggiunto almeno ${MIN_GITE} gite e ${MIN_GIORNI} giorni di attività per la Sezione, chiedi il versamento.`;
  } else if (azione === "lista") {
    nuovi = { stato: "lista" }; fatto = "Messa in lista d’attesa"; oggetto = "in lista d’attesa";
    frase = `il budget di quest’anno per la formazione è esaurito. La tua domanda n. ${id} per «${x.corso}» è in lista d’attesa, con la precedenza per l’anno prossimo.`;
  } else if (azione === "rifiuta") {
    nuovi = { stato: "rifiutata", messaggio }; fatto = `Non accolta: ${messaggio}`; oggetto = "non accolta";
    frase = `la tua domanda n. ${id} per «${x.corso}» non è stata accolta.\n\n${messaggio}`;
  } else if (azione === "convalida") {
    nuovi = { stato: "da_versare", messaggio: "" }; fatto = `Verificata: ${x.gite} gite, ${x.giorni} giorni`; oggetto = "verificata";
    frase = `abbiamo verificato l’attestato e le attività della domanda n. ${id} per «${x.corso}». Il cassiere ti verserà ${franchi(x.contributo)} sul conto indicato.`;
  } else if (azione === "rimanda") {
    nuovi = { stato: "approvata", messaggio }; fatto = `Da completare: ${messaggio}`; oggetto = "da completare";
    frase = `per versare il contributo della domanda n. ${id} manca ancora qualcosa:\n\n${messaggio}\n\nCorreggi quello che manca e chiedi di nuovo il versamento.`;
  } else {
    if (contributo > x.contributo) throw new Errore(`Il comitato ha approvato ${franchi(x.contributo)}: non si può versare di più.`);
    nuovi = { stato: "versata", contributo }; fatto = `Versati ${franchi(contributo)}`; oggetto = "contributo versato";
    frase = `abbiamo versato il contributo di ${franchi(contributo)} per «${x.corso}» (domanda n. ${id}). Grazie per il tuo impegno!`;
  }
  if (!(await passa(c, "rimborsi", x, fatto, nuovi, condizione))) throw new Errore("La domanda o il budget sono cambiati nel frattempo: ricarica la pagina.", 409);
  c.ctx.waitUntil(mail(c, x.email, x.nome, `Rimborso formazione: domanda n. ${id} ${oggetto}`,
    `Ciao ${x.nome},\n\n${frase}\n\nLe tue domande: ${c.url.origin}/rimborsi\n\nCAS Ticino`, c.io.email));
  if (azione === "convalida") await avvisaResponsabili(c, `Rimborso formazione: domanda n. ${id} da versare`,
    `${c.io.nome} ha verificato la domanda n. ${id} di ${x.nome} per «${x.corso}»: da versare ${franchi(x.contributo)}.`, ["cassiere"]);
  return vai("/gestione/rimborsi?ok=rimborso");
}

// da proiettare o stampare in seduta: niente IBAN, niente indirizzi
async function paginaComitato(c) {
  const elenco = await daDecidere(c.env);
  return pagina(c, "Elenco per la seduta", html`
    <h1>Domande da decidere</h1>
    <p>Situazione del ${dataCh(oggi())}. Prima la lista d’attesa, poi in ordine di arrivo.</p>
    ${await budget(c.env)}<br>
    <div class="scorre" tabindex="0" role="region" aria-label="Domande"><table>
      <thead><tr><th>N.</th><th>Chi</th><th>Corso</th><th>Quota</th><th>Contributo</th></tr></thead>
      <tbody>${elenco.map((x) => { const p = proposto(x.tipo, x.costo); return html`
        <tr><td>${x.id}</td><td>${x.nome}<br><span class="muted">${x.stato === "lista" ? "lista d’attesa" : giorno(x.creata)}${inRitardo(x, x.creata.slice(0, 10)) ? ", dopo il termine" : ""}</span></td>
          <td>${x.corso}<br><span class="muted">${x.ente}, ${periodo(x)}<br>${TIPI[x.tipo][0]}${x.note ? html`<br>${x.note}` : ""}</span></td>
          <td>${franchi(x.costo)}</td><td>${p === null ? "da decidere" : franchi(p)}</td></tr>`; })}</tbody>
    </table></div>
    <p>Totale secondo il regolamento: <strong>${franchi(elenco.reduce((s, x) => s + (proposto(x.tipo, x.costo) || 0), 0))}</strong></p>`);
}
