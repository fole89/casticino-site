// Area riservata: comanda di materiale personale a prezzo scontato (Petzl) tramite la sezione.
// Non c'entra con il noleggio. Le comande sono sempre aperte; l'ordine al fornitore parte quattro volte
// all'anno (DATE). Le gestisce chi ha il ruolo «materiale». Ogni passaggio di stato avvisa il capogita per e-mail.
//
//   inviata → (accetta: totale, pagamento, termine) → da_pagare → (pagata) → confermata → (arrivata) → arrivata → (consegnata) → consegnata
//   annullata: dal responsabile fino a «confermata», dal capogita solo finché è «inviata»

import { Errore, html, crudo, pagina, modulo, vai, testo, mailA, oggi, piuGiorni, dataCh, dataValida, franchi, centesimi, responsabili, passa, registro, storia } from "./comune.js";
import { codiceEsterno } from "./magazzino.js";

const DATE = ["01-31", "04-30", "07-31", "10-31"];   // giorni in cui parte l'ordine, mese-giorno
const CHIUDE_GIORNI = 14;    // chi ordina negli ultimi giorni prima di una data passa alla successiva: serve il tempo per pagare
const PAGA_GIORNI = 14;      // termine di pagamento proposto
const MAX_RIGHE = 30;
const MAX_APERTE = 10;       // comande ancora da accettare per persona
export const STATI = {
  inviata: "Ricevuta, da accettare", da_pagare: "In attesa del pagamento", confermata: "Pagata e confermata",
  arrivata: "Pronta per il ritiro", consegnata: "Consegnata", annullata: "Annullata",
};

// comanda con l'indirizzo attuale del capogita (quello copiato nella comanda se non è più nell'elenco)
const SCELTA = `SELECT c.*, COALESCE(m.nome, c.nome) AS nome, COALESCE(m.email, c.email) AS email
  FROM comande c LEFT JOIN monitori m ON m.id = c.monitore`;

const leggi = (r) => r && { ...r, righe: JSON.parse(r.righe) };
const comanda = async (env, id) => leggi(await env.DB.prepare(`${SCELTA} WHERE c.id = ?`).bind(id).first());

async function comande(env, dove, ...valori) {
  return (await env.DB.prepare(`${SCELTA} WHERE ${dove}`).bind(...valori).all()).results.map(leggi);
}

// prima data fissa da un certo giorno in poi
function dataDal(min) {
  const anno = Number(min.slice(0, 4));
  return [anno, anno + 1].flatMap((a) => DATE.map((d) => `${a}-${d}`)).find((d) => d >= min);
}
// data di una comanda nuova
const prossimaData = () => dataDal(piuGiorni(oggi(), CHIUDE_GIORNI));

const scaduta = (c) => c.stato === "da_pagare" && c.paga_entro < oggi();
const elencoRighe = (righe) => righe.map((r) => `${r.quantita} × ${r.nome}\n  ${r.link}`).join("\n");

// ------------------------------------------------------------------ capogita

export async function materiale(c) {
  const { request, url } = c, via = url.pathname, metodo = request.method;
  if (via === "/materiale") return metodo === "POST" ? ordina(c) : paginaMateriale(c);
  const m = via.match(/^\/materiale\/(\d+)$/);
  if (m && metodo === "POST") return ritira(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

async function paginaMateriale(c, { righe = [{}, {}, {}], note = "", errore = "" } = {}) {
  const { env, io } = c, data = prossimaData();
  const mie = await comande(env, "c.monitore = ? ORDER BY c.id DESC", io.id);
  const nuova = html`
    <section>
      <h2>Nuova comanda</h2>
      ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
      <p>Puoi ordinare in ogni momento dal catalogo <a href="https://www.petzl.com" target="_blank" rel="noopener noreferrer">Petzl</a>, a prezzo scontato. La sezione raccoglie le comande e le manda tutte insieme quattro volte all’anno: a fine gennaio, aprile, luglio e ottobre.</p>
      <p class="data">Se ordini oggi, la tua comanda parte il <strong>${dataCh(data)}</strong>.</p>
      <p>Ti scriviamo il totale e come pagare. La comanda è confermata solo quando riceviamo il pagamento.</p>
      <form method="post" action="/materiale">
        ${righe.map((r, i) => html`
        <fieldset class="riga">
          <legend>Articolo ${i + 1}</legend>
          <label>Nome, con taglia e colore <input name="nome" maxlength="200" value="${r.nome || ""}"${i ? "" : crudo(" required")}></label>
          <label>Quantità <input type="number" name="quantita" min="1" max="50" inputmode="numeric" value="${r.quantita || ""}"${i ? "" : crudo(" required")}></label>
          <label>Link all’articolo <input type="url" name="link" maxlength="500" placeholder="https://www.petzl.com/…" value="${r.link || ""}"${i ? "" : crudo(" required")}></label>
        </fieldset>`)}
        ${righe.length < MAX_RIGHE ? html`<button name="azione" value="righe" formnovalidate>Aggiungi altri articoli</button>` : ""}
        <label>Osservazioni (facoltative) <textarea name="note" rows="3" maxlength="1000">${note}</textarea></label>
        <button name="azione" value="ordina" class="primario">Invia la comanda</button>
      </form>
    </section>`;
  const elenco = html`
    <section>
      <h2>Le mie comande</h2>
      ${mie.length ? mie.map((x) => html`
      <article class="comanda">
        ${testata(x)}
        ${corpo(x)}
        ${x.stato === "arrivata" && codiceEsterno(c.imp) ? html`<p>${conCodice(codiceEsterno(c.imp))}</p>` : ""}
        ${x.stato === "inviata" ? html`
        <details class="elimina"><summary>Ritira la comanda…</summary>
          <form method="post" action="/materiale/${x.id}"><p>Ritirare la comanda n. ${x.id}? Non si può annullare.</p><button name="azione" value="ritira">Sì, ritira</button></form>
        </details>` : ""}
      </article>`) : html`<p class="muted">Non hai ancora inviato comande.</p>`}
    </section>`;
  // prima le comande in corso, se ce ne sono: si torna qui per vedere a che punto sono
  return pagina(c, "Acquisto materiale", html`
    <h1>Acquisto materiale</h1>
    <p class="lead">Materiale Petzl per te a prezzo scontato: ordinalo qui e segui le tue comande fino alla consegna.</p>
    ${mie.some((x) => !["consegnata", "annullata"].includes(x.stato)) ? [elenco, nuova] : [nuova, elenco]}`, errore ? 400 : 200);
}

async function ordina(c) {
  const { env, ctx, io, url } = c, f = await modulo(c);
  const [nomi, quantita, link] = ["nome", "quantita", "link"].map((k) => f.getAll(k));
  const righe = nomi.slice(0, MAX_RIGHE).map((n, i) => ({ nome: testo(n, 200), quantita: testo(quantita[i], 10), link: testo(link[i], 501) }));
  const note = testo(f.get("note"), 1000, true);
  // senza JavaScript: il modulo torna con più righe e tutto quello che era già scritto
  if (f.get("azione") === "righe") return paginaMateriale(c, { righe: [...righe, {}, {}, {}].slice(0, MAX_RIGHE), note });

  const piene = righe.filter((r) => r.nome || r.quantita || r.link);
  const ridai = (errore) => paginaMateriale(c, { righe: righe.length ? righe : undefined, note, errore });
  if (!piene.length) return ridai("Aggiungi almeno un articolo.");
  for (const r of piene) {
    const n = `Articolo ${righe.indexOf(r) + 1}: `;
    if (!r.nome || !r.quantita || !r.link) return ridai(n + "servono nome, quantità e link.");
    if (!/^\d{1,2}$/.test(r.quantita) || +r.quantita < 1 || +r.quantita > 50) return ridai(n + "la quantità va da 1 a 50.");
    if (!linkValido(r.link)) return ridai(n + "il link deve cominciare con https://.");
  }
  const data = prossimaData();
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM comande WHERE monitore = ? AND stato = 'inviata'").bind(io.id).first();
  if (n >= MAX_APERTE) return ridai("Hai già diverse comande in attesa: aspetta che vengano accettate.");

  const ordine = piene.map((r) => ({ ...r, quantita: Number(r.quantita) })), adesso = new Date().toISOString();
  const { id } = await env.DB.prepare(
    "INSERT INTO comande (monitore, nome, email, giorno, stato, righe, note, creata, aggiornata) VALUES (?, ?, ?, ?, 'inviata', ?, ?, ?, ?) RETURNING id"
  ).bind(io.id, io.nome, io.email, data, JSON.stringify(ordine), note, adesso, adesso).first();

  ctx.waitUntil(mailA(c, "comande", io.email, io.nome, `Comanda n. ${id} ricevuta`,
    `Ciao ${io.nome},\n\nabbiamo ricevuto la tua comanda n. ${id}:\n\n${elencoRighe(ordine)}\n\n` +
    `L’ordine parte il ${dataCh(data)}. Prima ti scriviamo il totale e come pagare: la comanda è confermata solo quando riceviamo il pagamento.\n\n` +
    `Le tue comande: ${url.origin}/materiale\n\nCAS Ticino`));
  for (const r of await responsabili(env, "materiale")) {
    ctx.waitUntil(mailA(c, "gestione", r.email, r.nome, `Nuova comanda n. ${id} di ${io.nome}`,
      `${io.nome} (${io.email}) ha inviato la comanda n. ${id} per l’ordine del ${dataCh(data)}:\n\n${elencoRighe(ordine)}\n` +
      `${note ? `\nOsservazioni: ${note}\n` : ""}\nPer accettarla: ${url.origin}/gestione/materiale`, io.email));
  }
  return vai("/materiale?ok=ordinata");
}

function linkValido(s) {
  if (s.length > 500) return false;
  try { return ["https:", "http:"].includes(new URL(s).protocol); } catch { return false; }
}

async function ritira(c, id) {
  const x = await comanda(c.env, id);
  if (!x || x.monitore !== c.io.id || x.stato !== "inviata" || !(await passa(c, "comande", x, "Ritirata", { stato: "annullata", messaggio: "Ritirata da chi l’ha inviata." }))) {
    throw new Errore("Questa comanda non si può più ritirare: scrivi al responsabile del materiale.", 409);
  }
  return vai("/materiale?ok=ritirata");
}

// ------------------------------------------------------------------ parti comuni alle due pagine

function testata(x, conNome = false) {
  return html`
    <p class="testa"><strong>n. ${x.id}${conNome ? html` · ${x.nome}` : ""}</strong>
      <span class="stato stato--${x.stato}">${scaduta(x) ? "Pagamento scaduto" : STATI[x.stato]}</span></p>
    <p class="muted">${conNome ? html`<a href="mailto:${x.email}">${x.email}</a> · ` : ""}ordine del ${dataCh(x.giorno)}</p>`;
}

function corpo(x) {
  return html`
    <ul>${x.righe.map((r) => html`<li>${r.quantita} × <a href="${r.link}" target="_blank" rel="noopener noreferrer">${r.nome}</a></li>`)}</ul>
    ${x.note ? html`<p class="testo muted">Osservazioni: ${x.note}</p>` : ""}
    ${x.totale ? html`<p>Totale: <strong>${franchi(x.totale)}</strong>${x.stato === "da_pagare" ? html`, da pagare entro il <strong>${dataCh(x.paga_entro)}</strong> con il riferimento «Comanda ${x.id}»` : ""}</p>` : ""}
    ${x.stato === "da_pagare" ? html`<p class="testo nota">${x.pagamento}</p>` : ""}
    ${x.messaggio ? html`<p class="testo nota">${x.messaggio}</p>` : ""}`;
}

// ------------------------------------------------------------------ responsabile

export async function gestioneMateriale(c) {
  const { request, url } = c, via = url.pathname.slice("/gestione/materiale".length), post = request.method === "POST";
  let m;
  if (!via && !post) return paginaGestione(c);
  if ((m = via.match(/^\/ordine\/(\d{4}-\d{2}-\d{2})$/)) && dataValida(m[1])) return post ? arrivate(c, m[1]) : paginaOrdine(c, m[1]);
  if ((m = via.match(/^\/(\d+)$/)) && post) return cambiaComanda(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

async function paginaGestione(c) {
  const { env } = c;
  const aperte = await comande(env, "c.stato NOT IN ('consegnata', 'annullata') ORDER BY c.giorno, c.id");
  const concluse = await comande(env, "c.stato IN ('consegnata', 'annullata') ORDER BY c.aggiornata DESC LIMIT 50");
  const passi = await registro(env, "comande", [...aperte, ...concluse]);
  // le prossime quattro date e quelle passate con comande ancora aperte
  let d = oggi();
  const date = [...new Set([...aperte.map((x) => x.giorno), ...DATE.map(() => { const g = dataDal(d); d = piuGiorni(g, 1); return g; })])].sort();
  // si ripropone l'ultimo testo usato
  const ultimo = await env.DB.prepare("SELECT pagamento FROM comande WHERE pagamento <> '' ORDER BY aggiornata DESC LIMIT 1").first();
  const gruppo = (stato, titolo) => {
    const x = aperte.filter((y) => y.stato === stato);
    return html`<section><h2>${titolo} (${x.length})</h2>${x.length ? "" : html`<p class="muted">Nessuna.</p>`}${x.map((y) => scheda(y, ultimo ? ultimo.pagamento : "", passi.get(y.id)))}</section>`;
  };
  return pagina(c, "Comande", html`
    <h1>Comande</h1>
    <p class="lead">Le comande di materiale personale a prezzo scontato dei capigita: partono verso il fornitore nelle date degli ordini, in fondo alla pagina.</p>
    ${gruppo("inviata", "Da accettare")}
    ${gruppo("da_pagare", "In attesa del pagamento")}
    ${gruppo("confermata", "Pagate e confermate")}
    ${gruppo("arrivata", "Da consegnare")}
    <section>
      <h2>Date degli ordini</h2>
      <p class="muted">Le comande nuove vanno alla prima data che dista almeno ${CHIUDE_GIORNI} giorni, così c’è il tempo per pagare.</p>
      <ul class="elenco">${date.map((g) => { const x = aperte.filter((y) => y.giorno === g); return html`
        <li><a href="/gestione/materiale/ordine/${g}">${dataCh(g)}</a> <span class="muted">comande aperte: ${x.length} · confermate: ${x.filter((y) => y.stato === "confermata").length}</span></li>`; })}</ul>
    </section>
    ${concluse.length ? html`<section><h2>Ultime concluse</h2>${concluse.map((x) => html`<details class="voce" id="n${x.id}"><summary><strong>n. ${x.id} · ${x.nome}</strong> <span class="muted">${STATI[x.stato]}</span></summary>${corpo(x)}${storia(x, passi.get(x.id))}</details>`)}</section>` : ""}`);
}

function scheda(x, pagamento, passi) {
  const bottone = (azione, nome, classe = "primario") => html`<button name="azione" value="${azione}" class="${classe}">${nome}</button>`;
  const modulo = (contenuto) => html`<form method="post" action="/gestione/materiale/${x.id}">${contenuto}</form>`;
  const proposto = [piuGiorni(oggi(), PAGA_GIORNI), x.giorno].sort()[0];
  return html`
    <article class="comanda" id="n${x.id}">
      ${testata(x, true)}
      ${corpo(x)}
      ${storia(x, passi)}
      ${x.giorno < oggi() && ["inviata", "da_pagare"].includes(x.stato) ? html`<p class="errore">La data di questo ordine è passata: sposta la comanda alla prossima.</p>` : ""}
      ${x.stato === "inviata" ? modulo(html`
        <label>Totale in franchi <input name="totale" required inputmode="decimal" maxlength="12" placeholder="123.45"></label>
        <label>Come pagare <textarea name="pagamento" rows="4" required maxlength="1000" placeholder="IBAN e intestatario, oppure il numero TWINT">${pagamento}</textarea></label>
        <label>Da pagare entro il <input type="date" name="paga_entro" required min="${oggi()}" value="${proposto < oggi() ? oggi() : proposto}"></label>
        ${bottone("accetta", "Accetta e chiedi il pagamento")}`) : ""}
      ${x.stato === "da_pagare" ? modulo(bottone("pagata", "Pagamento ricevuto: conferma")) : ""}
      ${x.stato === "confermata" ? modulo(html`
        <label>Consegna o ritiro <textarea name="messaggio" rows="3" required maxlength="1000" placeholder="Dove e quando si ritira il materiale. Il codice della porta si aggiunge da solo"></textarea></label>
        ${bottone("arrivata", "Il materiale è arrivato: avvisa")}`) : ""}
      ${x.stato === "arrivata" ? modulo(bottone("consegnata", "Consegnata")) : ""}
      ${x.stato !== "arrivata" ? html`
      <details class="elimina"><summary>Sposta o annulla…</summary>
        ${modulo(bottone("sposta", "Sposta alla prossima data e avvisa", ""))}
        ${modulo(html`
          <label>Motivo dell’annullamento <textarea name="messaggio" rows="2" required maxlength="1000">${scaduta(x) ? "Il pagamento non è arrivato entro il termine." : ""}</textarea></label>
          ${x.stato === "confermata" ? html`<p>È già pagata: il rimborso va fatto a parte.</p>` : ""}
          ${bottone("annulla", "Annulla la comanda e avvisa", "")}`)}
      </details>` : ""}
    </article>`;
}

// il ritiro può essere anche altrove: lo dice il messaggio di chi gestisce
const conCodice = (codice) => `Se ritiri al magazzino di Manno, il codice della porta è ${codice}.`;

// azione → [stati di partenza, campi da cambiare, testo per il registro, oggetto e testo dell'e-mail]
const AZIONI = {
  accetta: [["inviata"], (x, f) => {
    const totale = centesimi(f.get("totale")), pagamento = testo(f.get("pagamento"), 1000, true), entro = testo(f.get("paga_entro"), 10);
    if (!totale) throw new Errore("Controlla il totale: scrivilo per esempio così: 123.45");
    if (!pagamento) throw new Errore("Scrivi come pagare.");
    if (!dataValida(entro) || entro < oggi()) throw new Errore("Controlla il termine di pagamento.");
    return { stato: "da_pagare", totale, pagamento, paga_entro: entro };
  }, (x) => `Accettata: ${franchi(x.totale)}, da pagare entro il ${dataCh(x.paga_entro)}`, "da pagare", (x) => `la tua comanda n. ${x.id} è stata accettata.\n\n${elencoRighe(x.righe)}\n\nTotale: ${franchi(x.totale)}\nDa pagare entro il: ${dataCh(x.paga_entro)}\n` +
    `Riferimento del pagamento: Comanda ${x.id}\n\n${x.pagamento}\n\nL’ordine parte il ${dataCh(x.giorno)}. Senza il pagamento entro il termine, la comanda viene annullata.`],
  pagata: [["da_pagare"], () => ({ stato: "confermata" }), (x) => `Pagamento confermato: ${franchi(x.totale)}`, "confermata",
    (x) => `abbiamo ricevuto il pagamento di ${franchi(x.totale)}: la tua comanda n. ${x.id} è confermata.\n\n${elencoRighe(x.righe)}\n\nL’ordine parte il ${dataCh(x.giorno)}. Ti scriviamo quando il materiale arriva.`],
  arrivata: [["confermata"], (x, f) => ({ stato: "arrivata", messaggio: messaggio(f) }), () => "Arrivo comunicato", "arrivata",
    (x, codice) => `il materiale della tua comanda n. ${x.id} è arrivato.\n\n${x.messaggio}\n\n${codice ? `${conCodice(codice)}\n\n` : ""}${elencoRighe(x.righe)}`],
  consegnata: [["arrivata"], () => ({ stato: "consegnata" }), () => "Consegnata"],
  annulla: [["inviata", "da_pagare", "confermata"], (x, f) => ({ stato: "annullata", messaggio: messaggio(f) }), (x) => `Annullata: ${x.messaggio}`, "annullata",
    (x) => `la tua comanda n. ${x.id} è stata annullata.\n\n${x.messaggio}\n\n${elencoRighe(x.righe)}`],
};

function messaggio(f) {
  const m = testo(f.get("messaggio"), 1000, true);
  if (!m) throw new Errore("Scrivi il messaggio per il capogita.");
  return m;
}

function avvisa(c, x, oggetto, frase) {
  c.ctx.waitUntil(mailA(c, "comande", x.email, x.nome, `Comanda n. ${x.id} ${oggetto}`,
    `Ciao ${x.nome},\n\n${frase}\n\nLe tue comande: ${c.url.origin}/materiale\n\nCAS Ticino`, c.io.email));
}

async function cambiaComanda(c, id) {
  const { env } = c, f = await modulo(c), x = await comanda(env, id), nome = f.get("azione");
  if (!x) throw new Errore("Comanda non trovata.", 404);
  if (nome === "sposta") return sposta(c, x);
  if (!Object.hasOwn(AZIONI, nome)) throw new Errore("Azione non prevista.");
  const [da, campi, fatto, oggetto, frase] = AZIONI[nome];
  const giaFatta = new Errore(`La comanda n. ${id} è già cambiata: ora è «${STATI[x.stato]}».`, 409);
  if (!da.includes(x.stato)) throw giaFatta;
  const nuovi = campi(x, f);
  if (!(await passa(c, "comande", x, fatto({ ...x, ...nuovi }), nuovi))) throw giaFatta;
  if (frase) avvisa(c, { ...x, ...nuovi }, oggetto, frase({ ...x, ...nuovi }, codiceEsterno(c.imp)));
  return vai(`/gestione/materiale?ok=comanda_${nome}`);
}

async function sposta(c, x) {
  const { env } = c;
  if (!["inviata", "da_pagare", "confermata"].includes(x.stato)) throw new Errore("Questa comanda non si può più spostare.", 409);
  const data = dataDal([piuGiorni(x.giorno, 1), oggi()].sort()[1]);
  if (!(await passa(c, "comande", x, `Spostata all’ordine del ${dataCh(data)}`, { giorno: data }))) throw new Errore("La comanda è già cambiata: ricarica la pagina.", 409);
  avvisa(c, x, "spostata", `la tua comanda n. ${x.id} passa all’ordine del ${dataCh(data)} (prima era il ${dataCh(x.giorno)}).`);
  return vai("/gestione/materiale?ok=comanda_sposta");
}

// ------------------------------------------------------------------ riepilogo per il fornitore

async function paginaOrdine(c, data) {
  const tutte = await comande(c.env, "c.giorno = ? AND c.stato <> 'annullata' ORDER BY c.id", data);
  const pronte = tutte.filter((x) => x.stato === "confermata"), sospese = tutte.filter((x) => ["inviata", "da_pagare"].includes(x.stato));
  // stesso link e stesso nome = stesso articolo; con un nome diverso può cambiare taglia o colore
  const articoli = Map.groupBy(pronte.flatMap((x) => x.righe.map((r) => ({ ...r, chi: x.nome, id: x.id }))), (r) => `${r.link}\n${r.nome.toLowerCase()}`);
  return pagina(c, `Ordine del ${dataCh(data)}`, html`
    <h1>Ordine del ${dataCh(data)}</h1>
    ${sospese.length ? html`<p class="errore">Comande non ancora pagate, escluse da questo elenco: ${sospese.map((x) => `n. ${x.id}`).join(", ")}.</p>` : ""}
    <section>
      <h2>Da ordinare</h2>
      ${articoli.size ? html`
      <table><thead><tr><th>Pezzi</th><th>Articolo</th><th>Per</th></tr></thead><tbody>
        ${[...articoli.values()].sort((a, b) => a[0].nome.localeCompare(b[0].nome)).map((r) => html`
        <tr><td>${r.reduce((s, y) => s + y.quantita, 0)}</td><td><a href="${r[0].link}" target="_blank" rel="noopener noreferrer">${r[0].nome}</a></td><td>${r.map((y) => `${y.chi} (n. ${y.id}): ${y.quantita}`).join(", ")}</td></tr>`)}
      </tbody></table>
      <p>Comande: ${pronte.length} · totale pagato: <strong>${franchi(pronte.reduce((s, x) => s + x.totale, 0))}</strong></p>` : html`<p class="muted">Nessuna comanda pagata e ancora da consegnare per questa data.</p>`}
    </section>
    ${pronte.length ? html`
    <section>
      <h2>È arrivato tutto?</h2>
      <p>Avvisa insieme tutte le persone di questo ordine. Se manca qualcosa, usa invece le singole comande.</p>
      <form method="post" action="/gestione/materiale/ordine/${data}">
        <label>Consegna o ritiro <textarea name="messaggio" rows="3" required maxlength="1000" placeholder="Dove e quando si ritira il materiale. Il codice della porta si aggiunge da solo"></textarea></label>
        <button name="azione" value="arrivate" class="primario">Avvisa tutti (${pronte.length})</button>
      </form>
    </section>` : ""}`);
}

async function arrivate(c, data) {
  const { env } = c, f = await modulo(c);
  if (f.get("azione") !== "arrivate") throw new Errore("Azione non prevista.");
  const [, campi, fatto, oggetto, frase] = AZIONI.arrivata;
  for (const x of await comande(env, "c.giorno = ? AND c.stato = 'confermata'", data)) {
    const nuovi = campi(x, f);
    if (await passa(c, "comande", x, fatto(nuovi), nuovi)) avvisa(c, { ...x, ...nuovi }, oggetto, frase({ ...x, ...nuovi }, codiceEsterno(c.imp)));
  }
  return vai("/gestione/materiale?ok=comanda_arrivate");
}
