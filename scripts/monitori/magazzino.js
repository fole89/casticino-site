// Area riservata: magazzino (/gestione/magazzino, ruolo «materiale»). Il materiale G+S viene sostituito ogni sei mesi: si segnano solo i
// pezzi fuori uso, fino al cambio. Quello nostro ha data d'acquisto, controlli ed eventuale data di sostituzione. Lo stesso articolo
// (per esempio i ramponi) può avere pezzi G+S e pezzi nostri; quelli fuori uso escono subito dalla disponibilità del noleggio.
// I dati stanno nel servizio del noleggio (classe Gestione in scripts/noleggio/worker.js): qui solo le pagine.

import { Errore, html, crudo, pagina, modulo, vai, testo, dataCh, dataValida, giorno, ora, oggi, piuGiorni } from "./comune.js";

const PRESTO = 30;   // giorni: controlli e sostituzioni in arrivo
const OGNI = [[6, "Ogni 6 mesi"], [12, "Ogni anno"], [24, "Ogni 2 anni"], [36, "Ogni 3 anni"], [0, "Nessun controllo"]];

// quanto materiale nostro ha un controllo o una sostituzione scaduti, per il menu
export const materialeDaControllare = (env) => env.NOLEGGIO.daControllare().catch((e) => { console.log("magazzino", e.message); return 0; });

export async function gestioneMagazzino(c) {
  const { request, url, env, io } = c, via = url.pathname.slice("/gestione/magazzino".length), post = request.method === "POST";
  if (!via) return post ? aggiungi(c) : paginaMagazzino(c);
  const m = via.match(/^\/(\d+|gs)$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);
  const f = await modulo(c), azione = testo(f.get("azione"), 20), nota = testo(f.get("nota"), 300);
  if (m[1] === "gs") {
    const r = azione === "cambio" ? await env.NOLEGGIO.cambioGs(io.nome)
      : await env.NOLEGGIO.fuoriGs(testo(f.get("chiave"), 80), azione === "uso" ? 0 : numero(f.get("pezzi")) || NaN, nota, io.nome);
    if (r.errore) throw new Errore(r.errore, 409);
    return vai(`/gestione/magazzino?ok=${azione === "cambio" ? "cambio_gs" : "magazzino"}#gs`);
  }
  const r = await env.NOLEGGIO.cambiaLotto(Number(m[1]), azione, { ...leggi(f), fuori: numero(f.get("fuori")), data: testo(f.get("data"), 10), nota }, io.nome);
  if (r.errore) throw new Errore(r.errore, 409);
  return vai(`/gestione/magazzino?ok=magazzino${azione === "elimina" ? "" : `#m${m[1]}`}`);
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
  return r.errore ? paginaMagazzino(c, { d, errore: r.errore }) : vai(`/gestione/magazzino?ok=magazzino#m${r.id}`);
}

// ------------------------------------------------------------------ pagina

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
  const { voci, lotti, scartati, fuori, storiaGs, cambio } = await c.env.NOLEGGIO.magazzino();
  const attivo = (x) => x.scade && x.pezzi > x.fuori, limite = piuGiorni(oggi(), PRESTO);
  const scaduti = lotti.filter((x) => attivo(x) && x.scade <= oggi()), presto = lotti.filter((x) => attivo(x) && x.scade > oggi() && x.scade <= limite);
  const altri = lotti.filter((x) => !scaduti.includes(x) && !presto.includes(x)), troppi = voci.filter((v) => v.prenotati > v.tutti);
  return pagina(c, "Magazzino", html`
    <h1>Magazzino</h1>
    <p class="lead">Il materiale nostro con i suoi controlli, e i pezzi fuori uso, nostri e G+S: quelli non si possono noleggiare finché non tornano a posto.</p>
    ${troppi.length ? html`<div class="errore"><p>Sono prenotati più pezzi di quelli utilizzabili:</p><ul>${troppi.map((v) => html`<li>${v.nome}: prenotati ${v.prenotati}, utilizzabili ${v.tutti}</li>`)}</ul><p>Guarda chi li ha chiesti nel <a href="/gestione/noleggio/calendario">calendario del noleggio</a>.</p></div>` : ""}
    ${moduloNuovo(voci, d, errore)}
    ${scaduti.length ? html`<section><h2>Da controllare o sostituire (${scaduti.length})</h2>${scaduti.map((x) => scheda(x))}</section>` : ""}
    ${presto.length ? html`<section><h2>Nei prossimi ${PRESTO} giorni (${presto.length})</h2>${presto.map((x) => scheda(x))}</section>` : ""}
    <section><h2>Materiale nostro</h2>
      ${lotti.length ? "" : html`<p>Per ora tutti i pezzi del noleggio sono contati come G+S. Aggiungi qui quelli nostri, un acquisto alla volta.</p>`}
      ${lotti.length && !altri.length ? html`<p class="muted">Tutto quello che c’è è qui sopra.</p>` : ""}
      ${[...Map.groupBy(altri, (x) => x.chiave).values()].map((sue) => html`<h3>${sue[0].articolo}</h3>${sue.map((x) => html`
      <details class="voce" id="m${x.id}"><summary><strong>${nomeDi(x)}</strong> <span class="muted">${pezzi(x.pezzi)}${x.prossimo ? `, controllo entro il ${dataCh(x.prossimo)}` : ""}</span>${x.fuori ? html` <span class="stato stato--da_pagare">${x.fuori} fuori uso</span>` : ""}</summary>${dettagli(x)}</details>`)}`)}
    </section>
    <section id="gs"><h2>Materiale G+S</h2>
      <p>Viene sostituito ogni sei mesi, quindi non ha bisogno dei nostri controlli. Se un pezzo si rompe segnalo qui: resta fuori uso fino al cambio.${cambio ? html` Ultimo cambio: <strong>${giorno(cambio)}</strong>.` : ""}</p>
      ${fuori.length ? html`<ul class="elenco">${fuori.map((x) => html`<li><span class="lungo"><strong>${x.nome}: ${x.pezzi} fuori uso</strong><br><span class="muted">Dal ${dataCh(x.dal)}${x.motivo ? ` · ${x.motivo}` : ""}</span></span>
        <form method="post" action="/gestione/magazzino/gs"><input type="hidden" name="chiave" value="${x.chiave}"><button name="azione" value="uso" aria-label="${x.nome}: di nuovo in uso">Di nuovo in uso</button></form></li>`)}</ul>` : html`<p class="muted">Niente fuori uso.</p>`}
      <details class="elimina"><summary>Segna pezzi fuori uso…</summary>
        <form method="post" action="/gestione/magazzino/gs">
          ${scegliArticolo(voci.filter((v) => v.gs))}
          ${campoPezzi("pezzi", "Pezzi G+S fuori uso, in tutto", 1, 1, 999)}
          ${campoNota("Che cosa è successo", "", true)}
          <button name="azione" value="fuori" class="primario">Segna fuori uso</button>
        </form></details>
      <details class="elimina"><summary>Cambio del materiale G+S fatto…</summary>
        <form method="post" action="/gestione/magazzino/gs"><p>Tutti i pezzi G+S fuori uso tornano utilizzabili. Se sono cambiati anche i numeri, correggili poi in <a href="/gestione/noleggio/quantita">Quantità e prezzi</a>.</p><button name="azione" value="cambio">Sì, il materiale è stato cambiato</button></form></details>
      ${storiaGs.length ? html`<details class="storia"><summary>Chi ha fatto cosa</summary><ul>${storiaGs.map((s) => html`<li>${ora(s.quando)} · <strong>${s.chi}</strong> · ${s.nome ? `${s.nome}: ` : ""}${s.fatto}</li>`)}</ul></details>` : ""}
    </section>
    ${scartati.length ? html`<section><h2>Scartati</h2>${scartati.map((x) => html`<details class="voce" id="m${x.id}"><summary><strong>${x.articolo}${x.nome ? `, ${x.nome}` : ""}</strong> <span class="muted">${dataCh(x.eliminato)}</span></summary><p class="muted">Acquisto: ${dataCh(x.acquisto)}. La scheda resta 10 anni.</p>${storia(x)}</details>`)}</section>` : ""}`, errore ? 400 : 200);
}

function moduloNuovo(voci, d, errore) {
  const x = d || { ogni: 12 };
  return html`
    <details class="apri"${d ? crudo(" open") : ""}><summary>Aggiungi materiale nostro</summary>
      <form method="post" action="/gestione/magazzino">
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

const nomeDi = (x) => x.nome || `Acquisto del ${dataCh(x.acquisto)}`;

// scaduta o in scadenza: un riquadro, già aperto
function scheda(x) {
  const passata = x.scade <= oggi();
  return html`
    <article class="comanda" id="m${x.id}">
      <p class="testa"><strong>${x.articolo} · ${nomeDi(x)}</strong> <span class="stato stato--${passata ? "scaduto" : "presto"}">${x.scade === x.sostituire ? "Sostituire" : "Controllo"} entro il ${dataCh(x.scade)}</span></p>
      ${dettagli(x)}
    </article>`;
}

function dettagli(x) {
  const invia = (contenuto) => html`<form method="post" action="/gestione/magazzino/${x.id}">${contenuto}</form>`;
  return html`
      <p>${pezzi(x.pezzi)}, acquisto del ${dataCh(x.acquisto)}. ${x.ogni ? html`${x.controllo ? `Ultimo controllo il ${dataCh(x.controllo)}` : "Mai controllato"}, il prossimo entro il <strong>${dataCh(x.prossimo)}</strong>.` : "Nessun controllo previsto."}${x.sostituire ? html` Da sostituire entro il <strong>${dataCh(x.sostituire)}</strong>.` : ""}</p>
      ${x.fuori ? html`<p class="errore">${x.fuori === x.pezzi ? "Fuori uso" : `${x.fuori} su ${x.pezzi} fuori uso`}${x.motivo ? `: ${x.motivo}` : ""}</p>` : ""}
      <details class="elimina"><summary>Registra un controllo…</summary>${invia(html`
        <label>Data del controllo <input type="date" name="data" required min="${x.acquisto}" max="${oggi()}" value="${oggi()}"></label>
        ${campoPezzi("fuori", "Pezzi fuori uso dopo il controllo (0 se è tutto in ordine)", x.fuori, 0, x.pezzi)}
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
      ${storia(x)}`;
}

const storia = (x) => html`<details class="storia"><summary>Controlli e modifiche</summary><ul>${x.storia.map((s) => html`<li>${ora(s.quando)} · <strong>${s.chi}</strong> · ${s.fatto}</li>`)}</ul></details>`;
