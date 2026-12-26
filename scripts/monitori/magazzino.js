// Area riservata: magazzino (/gestione/magazzino, ruolo «materiale»). Il materiale G+S viene sostituito ogni sei mesi: si segnano solo i
// pezzi fuori uso, fino al cambio. Quello nostro ha data d'acquisto, controlli ed eventuale data di sostituzione. Lo stesso articolo
// (per esempio i ramponi) può avere pezzi G+S e pezzi nostri; quelli fuori uso escono subito dalla disponibilità del noleggio.
// Due pagine: quantità e prezzi (tutti gli articoli insieme) e, in /materiale, controlli e guasti. Il materiale G+S va solo
// a gite e corsi della sezione, quello nostro anche ai privati (CON_GS nel servizio).
// I dati stanno nel servizio del noleggio (classe Gestione in scripts/noleggio/worker.js): qui solo le pagine. Fanno eccezione i codici
// della porta (/codici), nella tabella «impostazioni» dell'area: mai nel repository, che è pubblico.

import { Errore, html, crudo, pagina, modulo, vai, testo, dataCh, dataValida, giorno, ora, oggi, piuGiorni } from "./comune.js";
import { salva as salvaImpostazione, ultima } from "./impostazioni.js";

const PRESTO = 30;   // giorni: controlli e sostituzioni in arrivo
const OGNI = [[6, "Ogni 6 mesi"], [12, "Ogni anno"], [24, "Ogni 2 anni"], [36, "Ogni 3 anni"], [0, "Nessun controllo"]];

// quanto materiale nostro ha un controllo o una sostituzione scaduti, per il menu
export const materialeDaControllare = (env) => env.NOLEGGIO.daControllare().catch((e) => { console.log("magazzino", e.message); return 0; });

export async function gestioneMagazzino(c) {
  const { request, url, env, io } = c, via = url.pathname.slice("/gestione/magazzino".length), post = request.method === "POST";
  if (!via) return post ? salvaQuantita(c) : paginaQuantita(c);
  if (via === "/cambio") return post ? registraCambio(c) : paginaCambio(c);
  if (via === "/codici") return post ? salvaCodici(c) : paginaCodici(c);
  if (via === "/materiale") return post ? aggiungi(c) : paginaMagazzino(c);
  const m = via.match(/^\/materiale\/(\d+|gs)$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);
  const f = await modulo(c), azione = testo(f.get("azione"), 20), nota = testo(f.get("nota"), 300);
  if (m[1] === "gs") {
    const r = await env.NOLEGGIO.fuoriGs(testo(f.get("chiave"), 80), azione === "uso" ? 0 : numero(f.get("pezzi")) || NaN, nota, io.nome);
    if (r.errore) throw new Errore(r.errore, 409);
    return vai(`/gestione/magazzino/materiale?ok=magazzino#gs`);
  }
  const r = await env.NOLEGGIO.cambiaLotto(Number(m[1]), azione, { ...leggi(f), fuori: numero(f.get("fuori")), data: testo(f.get("data"), 10), nota }, io.nome);
  if (r.errore) throw new Errore(r.errore, 409);
  return vai(`/gestione/magazzino/materiale?ok=magazzino${azione === "elimina" ? "" : `&apri=${m[1]}#m${m[1]}`}`);
}

const numero = (v) => /^\d{1,3}$/.test(testo(v, 5)) ? Number(testo(v, 5)) : NaN;
const leggi = (f) => ({
  chiave: testo(f.get("chiave"), 80), nome: testo(f.get("nome"), 100), pezzi: numero(f.get("pezzi")), acquisto: testo(f.get("acquisto"), 10),
  ogni: numero(f.get("ogni")), controllo: testo(f.get("controllo"), 10), sostituire: testo(f.get("sostituire"), 10), contati: f.get("contati") === "1",
});

async function aggiungi(c) {
  const f = await modulo(c), d = leggi(f);
  if (!["0", "1"].includes(f.get("contati"))) return paginaMagazzino(c, { d, errore: "Indica se questi pezzi erano già contati." });
  const r = await c.env.NOLEGGIO.aggiungiLotto(d, c.io.nome);
  return r.errore ? paginaMagazzino(c, { d, errore: r.errore }) : vai(`/gestione/magazzino/materiale?ok=magazzino&apri=${r.id}#m${r.id}`);
}

function sezioni(qui) {
  const voce = (via, nome) => html`<a href="/gestione/magazzino${via}"${via === qui ? crudo(' aria-current="page"') : ""}>${nome}</a>`;
  return html`<nav class="sezioni" aria-label="Magazzino">${voce("", "Quantità e prezzi")}${voce("/materiale", "Controlli e guasti")}${voce("/codici", "Codici della porta")}</nav>`;
}

const avvisoTroppi = (troppi) => troppi.length ? html`<div class="errore"><p>Sono prenotati più pezzi di quelli disponibili:</p><ul>${troppi.map((t) => html`<li>${t}</li>`)}</ul><p>Guarda chi li ha chiesti nel <a href="/gestione/noleggio/calendario">calendario del noleggio</a>.</p></div>` : "";

// ------------------------------------------------------------------ quantità e prezzi

async function paginaQuantita(c, errore = "") {
  const { gruppi, troppi, scaduti, cambio } = await c.env.NOLEGGIO.quantita();
  const campo = (nome, valore, di) => html`<input type="number" name="${nome}" required min="0" max="999" inputmode="numeric" value="${valore}" aria-label="${di}">`;
  const righe = (a) => {
    const prezzo = html`<td>${a.prezzo === null ? "" : campo(`p ${a.id}`, a.prezzo, `Franchi al giorno: ${a.nome}`)}</td>`;
    if (!a.pezzi.length) return html`<tr><th scope="row">${a.nome}</th><td colspan="2" class="muted">Pezzi singoli</td><td class="nostri"></td><td class="fuori"></td>${prezzo}</tr>`;
    const conTaglie = a.pezzi.length > 1, numeri = (p) => html`<td class="nostri">${p.nostri || ""}</td><td class="fuori${p.fuori ? " rotti" : ""}">${p.fuori || ""}</td><td><strong>${p.tutti}</strong></td>`;
    const pezzi = a.pezzi.map((p) => {
      const nome = a.nome + (p.taglia ? `, ${p.taglia}` : "");
      return html`<tr${conTaglie ? crudo(' class="taglia"') : ""}><th scope="row">${nome}</th><td>${campo(`q ${p.chiave}`, p.gs, `Pezzi G+S: ${nome}`)}</td>${numeri(p)}${conTaglie ? html`<td></td>` : prezzo}</tr>`;
    });
    if (!conTaglie) return pezzi;
    // articolo a taglie: una riga con i totali, le taglie si aprono con la casella (solo CSS, in comune.js)
    const somma = (k) => a.pezzi.reduce((s, p) => s + p[k], 0);
    return html`<tr><th scope="row">${a.nome}<label class="apri-taglie"><input type="checkbox" class="nascosto" aria-label="Mostra le ${a.pezzi.length} taglie: ${a.nome}">${a.pezzi.length} taglie</label></th><td>${somma("gs")}</td>${
      numeri({ nostri: somma("nostri"), fuori: somma("fuori"), tutti: somma("tutti") })}${prezzo}</tr>${pezzi}`;
  };
  return pagina(c, "Magazzino", html`
    <h1>Magazzino</h1>
    <p class="lead">Quello che cambi vale subito, anche sul sito.</p>
    ${sezioni("")}
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    ${scaduti.length ? html`<div class="errore"><p>Da controllare o sostituire:</p><ul>${scaduti.slice(0, 5).map((x) => html`<li><a href="/gestione/magazzino/materiale?apri=${x.id}#m${x.id}">${x.articolo}${x.nome ? ` · ${x.nome}` : ""}</a></li>`)}${scaduti.length > 5 ? html`<li><a href="/gestione/magazzino/materiale">e altri ${scaduti.length - 5}</a></li>` : ""}</ul></div>` : ""}
    ${avvisoTroppi(troppi)}
    ${avvisoCambio(cambio)}
    <form method="post" action="/gestione/magazzino" class="a-passi">
      ${gruppi.map(([gruppo, voci]) => html`
      <section class="piena"><h2>${gruppo}</h2>
        <div class="scorre inventario quantita" tabindex="0" role="region" aria-label="${gruppo}"><table>
          <thead><tr><th scope="col">Articolo</th><th scope="col">G+S</th><th scope="col" class="nostri">Nostri</th><th scope="col" class="fuori">Fuori uso</th><th scope="col">Utilizzabili</th><th scope="col">Fr. al giorno</th></tr></thead>
          ${voci.map((a) => html`<tbody>${righe(a)}</tbody>`)}</table></div>
      </section>`)}
      <section class="piena"><p class="muted">Utilizzabili = G+S + nostri − fuori uso. Nostri e fuori uso si cambiano in <a href="/gestione/magazzino/materiale">Controlli e guasti</a>.</p><button class="primario">Salva</button></section>
    </form>`, errore ? 400 : 200, { stile: STILE });
}

const STILE = `
.inventario table{min-width:630px;font-size:15px;font-variant-numeric:tabular-nums}
.cambio table{min-width:0;max-width:560px}
.inventario :is(td,thead th:nth-child(n+2)){width:92px;padding:8px 10px;text-align:center;vertical-align:middle}
.inventario th[scope=row]{padding:8px 10px 8px 0;vertical-align:middle;font-size:15px;font-weight:550;color:var(--ink)}
.inventario tr>th:first-child{position:sticky;left:0;z-index:1;min-width:130px;background:var(--bg)}
.inventario input{width:72px;min-height:44px;padding:0 6px;text-align:center}
.inventario .rotti{color:var(--accent);font-weight:700}
.lotti .voce>summary{gap:2px 16px;padding-block:9px}
.lotti .voce>summary::after{top:16px}
.lotti .voce>summary>strong{flex:0 0 320px}
.lotti .voce>summary>strong .muted{font-weight:400}
.lotti .voce>summary>span:nth-of-type(1){flex:0 0 72px}
.lotti .voce>summary>span:nth-of-type(2){flex:0 0 170px}
.lotti .scaduto{color:var(--accent);font-weight:600}
.lotti .voce[open]{padding-bottom:12px}
.lotti .voce>p{margin:4px 0 6px}
.azioni{display:flex;flex-wrap:wrap;gap:0 24px;max-width:860px}
.azioni>details{margin:0}
.azioni>details[open]{flex:1 1 100%;order:1;margin:6px 0 10px}
@media (max-width:820px){.lotti .voce>summary>strong{flex-basis:100%}.lotti .voce>summary>span:nth-of-type(n){flex:none}}
.inventario .taglia th[scope=row]{padding-left:18px;font-weight:450}
.inventario .apri-taglie input{width:1px;min-height:0}
/* telefono: restano G+S, utilizzabili e prezzo; nostri e fuori uso si cambiano comunque in «Controlli e guasti» */
@media (max-width:600px){.quantita table{min-width:0}.quantita :is(td,th):is(.nostri,.fuori){display:none}
.quantita :is(td,thead th:nth-child(n+2)){width:68px;padding-inline:4px}.quantita thead th:nth-child(n+2){font-size:12px}.quantita tr>th:first-child{min-width:0}.quantita input{width:60px}}
@media (max-width:360px){.quantita th[scope=row]{hyphens:auto}.quantita :is(td,thead th:nth-child(n+2)){width:56px;padding-inline:2px}.quantita thead th:nth-child(n+2){font-size:11px}.quantita input{width:52px}}`;

async function salvaQuantita(c) {
  const f = await modulo(c), nuove = {}, prezzi = {};
  for (const [k, v] of f.entries()) {
    const dove = k.startsWith("q ") ? nuove : k.startsWith("p ") ? prezzi : null;
    if (!dove) continue;
    if (!/^\d{1,3}$/.test(testo(v, 5))) return paginaQuantita(c, "Controlla i numeri: servono interi da 0 a 999, senza centesimi. Non è stato salvato niente.");
    dove[k.slice(2, 80)] = Number(v);
  }
  await c.env.NOLEGGIO.salvaQuantita(nuove, prezzi, c.io.nome);
  return vai("/gestione/magazzino?ok=quantita");
}

// ------------------------------------------------------------------ codici della porta

const CODICI = [["esterno", "Codice esterno", "Per chi ritira il materiale: si aggiunge da solo alla conferma del noleggio e all’avviso che una comanda è arrivata."],
  ["interno", "Codice interno", "Solo per chi gestisce il materiale: non va dato a nessun altro."]];

// quello esterno, da mettere nei messaggi di ritiro (noleggio.js, materiale.js); vuoto se non è ancora stato scritto
export const codiceEsterno = (imp) => imp.codici_magazzino ? JSON.parse(imp.codici_magazzino.valore).esterno : "";

function paginaCodici(c, d = null, errore = "") {
  const riga = c.imp.codici_magazzino, codici = d || (riga ? JSON.parse(riga.valore) : {});
  return pagina(c, "Codici della porta", html`
    <h1>Codici della porta</h1>
    <p class="lead">Se cambi il codice esterno, avvisa chi deve ancora ritirare: nell’e-mail ha quello vecchio.</p>
    ${sezioni("/codici")}
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="/gestione/magazzino/codici">
      ${CODICI.map(([k, nome, spiega]) => html`
      <label>${nome} <input name="${k}" required maxlength="10" inputmode="numeric" autocomplete="off" value="${codici[k] || ""}"><small>${spiega}</small></label>`)}
      <button class="primario">Salva</button>
    </form>
    ${ultima(riga)}`, errore ? 400 : 200);
}

async function salvaCodici(c) {
  const f = await modulo(c), d = Object.fromEntries(CODICI.map(([k]) => [k, testo(f.get(k), 11)]));
  if (!Object.values(d).every((v) => /^\d{3,10}$/.test(v))) return paginaCodici(c, d, "Scrivi tutti e due i codici, solo cifre (da 3 a 10). Non è stato salvato niente.");
  if (d.esterno === d.interno) return paginaCodici(c, d, "I due codici sono uguali: chi ritira il materiale conoscerebbe anche quello interno. Non è stato salvato niente.");
  await salvaImpostazione(c, "codici_magazzino", JSON.stringify(d));
  return vai("/gestione/magazzino/codici?ok=codici");
}

// ------------------------------------------------------------------ controlli e guasti

const pezzi = (n) => n === 1 ? "1 pezzo" : `${n} pezzi`;
const mostraData = (s) => dataValida(s || "") ? s : "";
const scegliOgni = (valore) => html`<label>Controllo <select name="ogni" required>${OGNI.map(([n, nome]) => html`<option value="${n}"${n === valore ? crudo(" selected") : ""}>${nome}</option>`)}</select></label>`;
const scegliArticolo = (voci, valore = "") => html`<label>Articolo <select name="chiave" required><option value="">Scegli…</option>${
  [...Map.groupBy(voci, (v) => v.gruppo)].map(([g, sue]) => html`<optgroup label="${g}">${sue.map((v) => html`<option value="${v.chiave}"${v.chiave === valore ? crudo(" selected") : ""}>${v.nome}</option>`)}</optgroup>`)}</select></label>`;
const campoPezzi = (nome, etichetta, valore, min, max) => html`<label>${etichetta} <input type="number" name="${nome}" required min="${min}" max="${max}" inputmode="numeric" value="${Number.isInteger(valore) ? valore : ""}"></label>`;
const campoNome = (valore) => html`<label>Come si riconosce (facoltativo) <input name="nome" maxlength="100" value="${valore}" placeholder="Per esempio: corda rossa n. 3"></label>`;
const campoSostituire = (valore) => html`<label>Da sostituire entro (facoltativo) <input type="date" name="sostituire" value="${mostraData(valore)}"><span class="muted">La durata massima è nelle istruzioni del produttore.</span></label>`;
const campoNota = (etichetta, valore = "", obbligo = false) => html`<label>${etichetta} <input name="nota" maxlength="300" value="${valore}"${obbligo ? crudo(" required") : ""}></label>`;

async function paginaMagazzino(c, { d = null, errore = "" } = {}) {
  const { voci, lotti, scartati, fuori, storiaGs, ultimoCambio, cambio } = await c.env.NOLEGGIO.magazzino();
  const attivo = (x) => x.scade && x.pezzi > x.fuori, limite = piuGiorni(oggi(), PRESTO);
  const scaduti = lotti.filter((x) => attivo(x) && x.scade <= oggi()), presto = lotti.filter((x) => attivo(x) && x.scade > oggi() && x.scade <= limite);
  const apri = Number(c.url.searchParams.get("apri")), righe = (elenco) => html`<div class="lotti">${elenco.map((x) => rigaLotto(x, x.id === apri))}</div>`;
  const altri = lotti.filter((x) => !scaduti.includes(x) && !presto.includes(x));
  return pagina(c, "Controlli e guasti", html`
    <h1>Controlli e guasti</h1>
    <p class="lead">I pezzi fuori uso non si possono noleggiare.</p>
    ${sezioni("/materiale")}
    ${moduloNuovo(voci, d, errore)}
    ${scaduti.length ? html`<section class="piena"><h2>Da controllare o sostituire (${scaduti.length})</h2>${righe(scaduti)}</section>` : ""}
    ${presto.length ? html`<section class="piena"><h2>Nei prossimi ${PRESTO} giorni (${presto.length})</h2>${righe(presto)}</section>` : ""}
    ${lotti.length ? "" : html`<section class="piena"><h2>Materiale nostro</h2><p>Per ora tutti i pezzi del noleggio sono contati come G+S. Aggiungi qui quelli nostri, un acquisto alla volta.</p></section>`}
    ${altri.length ? html`<section class="piena"><h2>${scaduti.length || presto.length ? "Altro materiale nostro" : "Materiale nostro"} (${altri.length})</h2>${righe(altri)}</section>` : ""}
    <section id="gs"><h2>Materiale G+S</h2>
      <p>Segna qui i pezzi rotti: restano fuori uso fino al cambio (1° giugno e 1° dicembre).${ultimoCambio ? html` Ultimo cambio registrato: <strong>${giorno(ultimoCambio)}</strong>.` : ""}</p>
      ${avvisoCambio(cambio)}
      ${fuori.length ? html`<ul class="elenco">${fuori.map((x) => html`<li><span class="lungo"><strong>${x.nome}: ${x.pezzi} fuori uso</strong><br><span class="muted">Dal ${dataCh(x.dal)}${x.motivo ? ` · ${x.motivo}` : ""}</span></span>
        <form method="post" action="/gestione/magazzino/materiale/gs"><input type="hidden" name="chiave" value="${x.chiave}"><button name="azione" value="uso" aria-label="${x.nome}: di nuovo in uso">Di nuovo in uso</button></form></li>`)}</ul>` : html`<p class="muted">Niente fuori uso.</p>`}
      <details class="elimina"><summary>Segna pezzi fuori uso…</summary>
        <form method="post" action="/gestione/magazzino/materiale/gs">
          ${scegliArticolo(voci.filter((v) => v.gs))}
          ${campoPezzi("pezzi", "Pezzi G+S fuori uso, in tutto", 1, 1, 999)}
          ${campoNota("Che cosa è successo", "", true)}
          <button name="azione" value="fuori" class="primario">Segna fuori uso</button>
        </form></details>
      ${storiaGs.length ? html`<details class="storia"><summary>Chi ha fatto cosa</summary><ul>${storiaGs.map((s) => html`<li>${ora(s.quando)} · <strong>${s.chi}</strong> · ${s.nome ? `${s.nome}: ` : ""}${s.fatto}</li>`)}</ul></details>` : ""}
    </section>
    ${scartati.length ? html`<section class="piena"><h2>Scartati</h2>${scartati.map((x) => html`<details class="voce" id="m${x.id}"><summary><strong>${x.articolo}${x.nome ? `, ${x.nome}` : ""}</strong> <span class="muted">${dataCh(x.eliminato)}</span></summary><p class="muted">Acquisto: ${dataCh(x.acquisto)}. La scheda resta 10 anni.</p>${storia(x)}</details>`)}</section>` : ""}`, errore ? 400 : 200, { stile: STILE });
}

const avvisoCambio = (cambio) => cambio.daFare
  ? html`<div class="errore"><p>Il ${dataCh(cambio.data)} è cambiato il materiale G+S. <a href="/gestione/magazzino/cambio">Registra le nuove quantità</a></p></div>`
  : html`<p>Prossimo cambio del materiale G+S: <strong>${dataCh(cambio.data)}</strong>. <a href="/gestione/magazzino/cambio">Registra il cambio</a></p>`;

// il cambio del materiale G+S: le nuove quantità di tutti gli articoli in una volta sola
async function paginaCambio(c, { scritte = {}, errore = "" } = {}) {
  const { voci, fuori, cambio } = await c.env.NOLEGGIO.magazzino();
  const tabella = (elenco) => html`<div class="scorre inventario cambio" tabindex="0" role="region" aria-label="Quantità G+S"><table>
      <thead><tr><th scope="col">Articolo</th><th scope="col">Finora</th><th scope="col">Adesso</th></tr></thead>
      <tbody>${elenco.map((v) => html`<tr><th scope="row">${v.nome}</th><td>${v.gs}</td><td><input type="number" name="q ${v.chiave}" required min="0" max="999" inputmode="numeric" value="${scritte[v.chiave] ?? v.gs}" aria-label="Pezzi G+S adesso: ${v.nome}"></td></tr>`)}</tbody></table></div>`;
  const con = voci.filter((v) => v.gs), senza = voci.filter((v) => !v.gs);
  return pagina(c, "Cambio del materiale G+S", html`
    <h1>Cambio del materiale G+S</h1>
    <p class="lead">${cambio.daFare ? `Cambio del ${dataCh(cambio.data)}.` : `Prossimo cambio: ${dataCh(cambio.data)}. Registralo quando il materiale nuovo è in magazzino.`} Scrivi quanti pezzi G+S ci sono adesso: valgono subito.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="/gestione/magazzino/cambio" class="a-passi">
      ${con.length ? html`<section class="piena"><h2>Materiale G+S</h2>${tabella(con)}</section>` : ""}
      ${senza.length ? html`<section class="piena"><details${con.length && !senza.some((v) => scritte[v.chiave]) ? "" : crudo(" open")}><summary>Altri articoli, finora senza pezzi G+S</summary>${tabella(senza)}</details></section>` : ""}
      <section class="piena">${fuori.length ? html`<p>Tornano utilizzabili i pezzi G+S fuori uso: ${fuori.map((x) => `${x.nome} (${x.pezzi})`).join(", ")}.</p>` : ""}<p class="muted">Il materiale nostro non cambia.</p><button class="primario">Registra il cambio</button></section>
    </form>`, errore ? 400 : 200, { stile: STILE });
}

async function registraCambio(c) {
  const f = await modulo(c), nuove = Object.fromEntries([...f.keys()].filter((k) => k.startsWith("q ")).map((k) => [k.slice(2), numero(f.get(k))]));
  const r = await c.env.NOLEGGIO.cambioGs(nuove, c.io.nome);
  return r.errore ? paginaCambio(c, { scritte: Object.fromEntries(Object.entries(nuove).filter(([, n]) => n >= 0)), errore: r.errore }) : vai("/gestione/magazzino?ok=cambio_gs");
}

function moduloNuovo(voci, d, errore) {
  const x = d || { ogni: 12 };
  return html`
    <details class="apri"${d ? crudo(" open") : ""}><summary>Aggiungi materiale nostro</summary>
      <form method="post" action="/gestione/magazzino/materiale">
        ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
        ${scegliArticolo(voci, x.chiave)}
        ${campoNome(x.nome)}
        ${campoPezzi("pezzi", "Pezzi uguali, comprati insieme", x.pezzi, 1, 999)}
        <label>Questi pezzi <select name="contati" required><option value="">Scegli…</option>
          <option value="1"${d && d.contati ? crudo(" selected") : ""}>Erano già contati nel noleggio: il totale non cambia</option>
          <option value="0">Sono in più: si aggiungono al totale</option></select></label>
        <div class="coppia">
          <label>Data d’acquisto, anche indicativa <input type="date" name="acquisto" required max="${oggi()}" value="${mostraData(x.acquisto)}"></label>
          <label>Ultimo controllo (se c’è stato) <input type="date" name="controllo" max="${oggi()}" value="${mostraData(x.controllo)}"></label>
        </div>
        ${scegliOgni(x.ogni)}
        ${campoSostituire(x.sostituire)}
        <button class="primario">Aggiungi</button>
      </form>
    </details>`;
}

// una riga per acquisto, con l'articolo davanti; aperta mostra dati e azioni
function rigaLotto(x, aperta) {
  const scaduta = x.scade && x.scade <= oggi() && x.pezzi > x.fuori, sostituire = x.scade && x.scade === x.sostituire;
  return html`
      <details class="voce" id="m${x.id}"${aperta ? crudo(" open") : ""}><summary>
        <strong>${x.articolo}${x.nome ? html` <span class="muted">${x.nome}</span>` : ""}</strong> <span>${pezzi(x.pezzi)}</span> <span class="muted">acquisto ${dataCh(x.acquisto)}</span>
        <span class="${scaduta ? "scaduto" : "muted"}">${!x.scade ? "nessun controllo" : `${sostituire ? "sostituire" : "controllo"} entro ${dataCh(x.scade)}`}</span>
        ${x.fuori ? html`<span class="stato stato--da_pagare">${x.fuori} fuori uso</span>` : ""}</summary>${dettagli(x)}</details>`;
}

function dettagli(x) {
  const invia = (contenuto) => html`<form method="post" action="/gestione/magazzino/materiale/${x.id}">${contenuto}</form>`;
  return html`
      <p>${x.ogni ? html`${x.controllo ? `Ultimo controllo il ${dataCh(x.controllo)}` : "Mai controllato"}, ${x.controllo ? "il prossimo" : "da controllare"} entro il <strong>${dataCh(x.prossimo)}</strong>.` : "Nessun controllo previsto."}${x.sostituire ? html` Da sostituire entro il <strong>${dataCh(x.sostituire)}</strong>.` : ""}</p>
      ${x.fuori ? html`<p class="errore">${x.fuori === x.pezzi ? "Fuori uso" : `${x.fuori} su ${x.pezzi} fuori uso`}${x.motivo ? `: ${x.motivo}` : ""}</p>` : ""}
      <div class="azioni"><details class="elimina"><summary>Registra un controllo…</summary>${invia(html`
        <div class="coppia"><label>Data del controllo <input type="date" name="data" required min="${x.acquisto}" max="${oggi()}" value="${oggi()}"></label>
        ${campoPezzi("fuori", "Pezzi fuori uso (0 = tutto in ordine)", x.fuori, 0, x.pezzi)}</div>
        ${campoNota("Osservazioni (facoltative)", x.fuori ? x.motivo : "")}
        <button name="azione" value="controllo" class="primario">Salva il controllo</button>`)}</details>
      <details class="elimina"><summary>${x.fuori ? "Cambia i pezzi fuori uso…" : "Segna fuori uso…"}</summary>${invia(html`
        ${campoPezzi("fuori", "Pezzi fuori uso, in tutto (0 = di nuovo in uso)", x.fuori || 1, 0, x.pezzi)}
        ${campoNota("Che cosa è successo", x.motivo)}
        <button name="azione" value="fuori" class="primario">Salva</button>`)}</details>
      <details class="elimina"><summary>Scarta…</summary>${invia(html`
        <p>Per i pezzi buttati o sostituiti: non tornano più in uso.</p>
        ${campoPezzi("pezzi", "Pezzi da scartare", x.fuori || x.pezzi, 1, x.pezzi)}
        ${campoNota("Motivo (facoltativo)")}
        <button name="azione" value="scarta">Scarta</button>`)}</details>
      <details class="elimina"><summary>Correggi i dati…</summary>
        ${invia(html`
        ${campoNome(x.nome)}
        ${campoPezzi("pezzi", "Pezzi", x.pezzi, Math.max(1, x.fuori), 999)}
        <label>Data d’acquisto <input type="date" name="acquisto" required max="${x.controllo || oggi()}" value="${x.acquisto}"></label>
        ${scegliOgni(x.ogni)}
        ${campoSostituire(x.sostituire)}
        <button name="azione" value="salva" class="primario">Salva</button>`)}
        ${invia(html`<p>Messo in elenco per errore? Sparisce con i suoi controlli e i pezzi escono dal totale.</p><button name="azione" value="elimina">Elimina</button>`)}
      </details>
      ${storia(x)}</div>`;
}

const storia = (x) => html`<details class="storia"><summary>Controlli e modifiche</summary><ul>${x.storia.map((s) => html`<li>${ora(s.quando)} · <strong>${s.chi}</strong> · ${s.fatto}</li>`)}</ul></details>`;
