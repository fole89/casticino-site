// Area riservata: materiale per le gite e i corsi (capigita) e gestione di tutte le richieste, noleggi compresi, con calendario
// (ruolo «materiale»; quantità e prezzi sono in magazzino.js). Richieste, disponibilità ed e-mail ai
// soci stanno nel servizio del noleggio (scripts/noleggio/worker.js, classe Gestione): qui solo le pagine. I due servizi
// si parlano con un collegamento interno di Cloudflare ([[services]] in wrangler.toml), che da fuori non si raggiunge.

import { Errore, html, crudo, pagina, modulo, vai, testo, leggiEmail, dataCh, dataValida, oggi, piuGiorni, ora, elimina } from "./comune.js";
import { SCRIPT } from "./noleggio-browser.js";
import { codiceEsterno } from "./magazzino.js";
import { mieGite, gitaProgramma, quandoGita } from "./programma.js";

const STATI = {
  attesa: ["Da confermare", "da_pagare"], confermata: ["Confermata", "confermata"], ritirata: ["Ritirata", "arrivata"],
  riconsegnata: ["Riconsegnata", ""], rifiutata: ["Rifiutata", ""], annullata: ["Annullata", ""], scaduta: ["Scaduta", ""],
};

// tipologie, nell'ordine in cui si scelgono (come TIPI nel servizio del noleggio)
const TIPI = { noleggio: "Privato", gita: "Gita sezionale", corso: "Corso sezionale", giovani: "Gita o corso giovani (OG)" };
const TIPI_GITE = ["gita", "corso", "giovani"];   // quelle dei capigita: possono avere il materiale G+S, i privati no (CON_GS nel servizio)

// quante richieste aspettano una conferma, per il menu; se il noleggio non risponde il resto dell'area va avanti
export const noleggiDaConfermare = (env) => env.NOLEGGIO.daConfermare().catch((e) => { console.log("noleggio", e.message); return 0; });

export async function gestioneNoleggio(c) {
  const { request, url, env, io } = c, via = url.pathname.slice("/gestione/noleggio".length), post = request.method === "POST";
  if (!via && !post) return paginaNoleggio(c);
  if (via === "/calendario" && !post) return paginaCalendario(c);
  if (via === "/quantita" && !post) return vai("/gestione/magazzino");   // la pagina di prima
  if (via === "/nuova") return post ? inserisci(c) : paginaInserisci(c);
  const m = via.match(/^\/(\d+)$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);

  const f = await modulo(c);
  const r = await env.NOLEGGIO.cambia(Number(m[1]), testo(f.get("azione"), 20), testo(f.get("messaggio"), 2000, true), io.nome, franchiInteri(f.get("totale")),
    [...f.keys()].filter((k) => k.startsWith("rotti ")).map((k) => {   // «rotti <chiave> <gs o lotto>»
      const v = testo(f.get(k), 5), [, chiave, fonte] = k.split(" ");
      return { chiave, fonte, pezzi: /^\d{0,3}$/.test(v) ? Number(v) : NaN };
    }), testo(f.get("motivo"), 300), codiceEsterno(c.imp));
  if (r.errore) throw new Errore(r.errore, 409);
  if (r.fuori) return vai(`/gestione/noleggio?ok=noleggio_${r.troppi ? "rotti_troppi" : "rotti"}`);
  return vai(`/gestione/noleggio?ok=noleggio_${testo(f.get("azione"), 20)}`);   // in cima: la scheda ha cambiato gruppo, il messaggio dice che cosa è successo
}

// come Gestione comande, rimborsi e corsi: le richieste aperte divise per stato, le concluse in fondo, richiuse
async function paginaNoleggio(c) {
  const [attesa, corso, concluse] = await Promise.all(["attesa", "corso", "concluse"].map((v) => c.env.NOLEGGIO.elenco(v).then((x) => x.richieste)));
  const gruppo = (titolo, elenco) => html`<section><h2>${titolo} (${elenco.length})</h2>${elenco.length ? "" : html`<p class="muted">Nessuna.</p>`}${elenco.map((r) => scheda(r))}</section>`;
  const ultime = concluse.slice(0, 50);
  return pagina(c, "Noleggio", html`
    <h1>Noleggio</h1>
    <p class="lead">Le richieste di noleggio del materiale della sezione: dei soci dal sito, dei capigita per le gite e quelle inserite da te.</p>
    ${sezioni("richieste")}
    <p><a class="bottone" href="/gestione/noleggio/nuova">Inserisci una richiesta</a></p>
    ${gruppo("Da confermare", attesa)}
    ${gruppo("Confermate, da ritirare", corso.filter((r) => r.stato === "confermata"))}
    ${gruppo("Fuori, da riconsegnare", corso.filter((r) => r.stato === "ritirata"))}
    ${ultime.length ? html`<section><h2>Ultime concluse</h2>${ultime.map((r) => html`<details class="voce" id="n${r.id}"><summary><strong>n. ${r.id} · ${r.nome}</strong> <span class="muted">${STATI[r.stato][0]} · ${dataCh(r.dal)}</span></summary>${scheda(r, true)}</details>`)}</section>` : ""}`);
}

function sezioni(qui) {
  const voce = (via, nome, k) => html`<a href="/gestione/noleggio${via}"${k === qui ? crudo(' aria-current="page"') : ""}>${nome}</a>`;
  return html`<nav class="sezioni" aria-label="Noleggio">${voce("", "Richieste", "richieste")}${voce("/calendario", "Calendario", "calendario")}</nav>`;
}

// «120», «120.–», «Fr. 120.00» → 120; null se vuoto
function franchiInteri(v) {
  const s = testo(v, 20).replace(/fr\.?|chf|['’\s]/gi, "");
  if (!s) return null;
  const m = s.match(/^(\d{1,5})(?:[.,](?:00|[-–—])?)?$/);
  if (!m) throw new Errore("Controlla il prezzo: franchi interi, per esempio 120.");
  return Number(m[1]);
}

function prezzo(r) {
  if (r.tipo === "giovani") return "Gratuito: gita o corso giovani";
  if (r.stato === "riconsegnata") return html`Pagato: <strong>Fr.&nbsp;${r.totale}.–</strong>`;
  if (r.tipo === "corso" && r.stato === "attesa") return "Prezzo forfettario, deciso con la conferma";
  return html`${r.tipo === "corso" ? "Forfait" : r.stato === "attesa" || r.tipo === "noleggio" ? "Totale indicativo" : "Totale"}: <strong>Fr.&nbsp;${r.totale}.–</strong>`;
}

const contaGiorni = (r) => Math.round((Date.parse(r.al) - Date.parse(r.dal)) / 864e5) + 1;

function periodo(r) {
  const giorni = contaGiorni(r);
  return html`${r.al === r.dal ? html`<strong>${dataCh(r.dal)}</strong>` : html`Dal <strong>${dataCh(r.dal)}</strong> al <strong>${dataCh(r.al)}</strong>`} (${giorni} ${giorni === 1 ? "giorno" : "giorni"})`;
}

const elencoRighe = (r) => html`<ul>${r.righe.map((x) => html`<li>${x.quantita} × ${x.nome}${x.taglia ? ` (${x.taglia})` : ""}</li>`)}</ul>`;

// conclusa: dentro «Ultime concluse», senza la cornice e con il pulsante per eliminarla
// alla riconsegna: i pezzi rotti o mancanti vanno subito fuori uso in Magazzino
const rotture = (r) => r.rompibili?.length ? html`
        <details class="elimina rotture"><summary>Qualcosa è rotto o manca…</summary>
          <p class="muted">Scrivi quanti pezzi non si possono più usare: vanno subito fuori uso in Magazzino.</p>
          ${r.rompibili.map((v) => html`<fieldset><legend>${v.nome} <span class="muted">(${v.quantita})</span></legend>${v.fonti.map((f) => html`
            <label><span>${f.nome}</span> <input type="number" name="rotti ${v.chiave} ${f.fonte}" min="0" max="${f.max}" inputmode="numeric" placeholder="0" aria-label="${v.nome}, ${f.nome}: pezzi rotti o mancanti"></label>`)}</fieldset>`)}
          <label>Che cosa è successo <input name="motivo" maxlength="300" placeholder="Per esempio: fibbia rotta"></label>
        </details>` : "";

function scheda(r, conclusa = false) {
  const [stato, classe] = STATI[r.stato];
  const bottone = (azione, nome, tipo = "primario") => html`<button name="azione" value="${azione}" class="${tipo}">${nome}</button>`;
  const invia = (contenuto) => html`<form method="post" action="/gestione/noleggio/${r.id}">${contenuto}</form>`;
  const messaggio = (etichetta, esempio = "") => html`<label>${etichetta} <textarea name="messaggio" rows="2" maxlength="2000" placeholder="${esempio}"></textarea></label>`;
  const giorni = contaGiorni(r), pagato = (aiuto = "") => html`<label>Importo pagato in franchi <input name="totale" required inputmode="numeric" maxlength="12" value="${r.totale}">${aiuto && html`<span class="muted">${aiuto}</span>`}</label>`;
  return html`
    <article class="comanda${conclusa ? " comanda--dentro" : ""}"${conclusa ? "" : crudo(` id="n${r.id}"`)}>
      ${conclusa ? "" : html`<p class="testa"><strong>n. ${r.id} · ${r.nome}</strong> <span class="stato${classe ? ` stato--${classe}` : ""}">${stato}</span></p>`}
      ${r.tipo === "noleggio" ? "" : html`<p><strong>${TIPI[r.tipo]}${r.attivita ? `: ${r.attivita}` : ""}</strong></p>`}
      ${r.email || r.telefono ? html`<p class="muted">${r.email ? html`<a href="mailto:${r.email}">${r.email}</a>` : ""}${r.email && r.telefono ? " · " : ""}${r.telefono ? html`<a href="tel:${r.telefono.replace(/[^+0-9]/g, "")}">${r.telefono}</a>` : ""}</p>` : ""}
      <p>${periodo(r)}</p>
      ${r.stato === "ritirata" && r.al < oggi() ? html`<p class="errore">Doveva tornare il ${dataCh(r.al)}: finché non segni la riconsegna, il materiale resta occupato.</p>` : ""}
      ${elencoRighe(r)}
      ${["attesa", "confermata"].includes(r.stato) && (r.tipo === "noleggio" || r.cambio) ? html`<p class="muted">${r.tipo === "noleggio" ? "Solo materiale nostro, niente G+S." : `Attenzione: il ${dataCh(r.cambio)} cambia il materiale G+S e le quantità possono variare.`}</p>` : ""}
      <p>${prezzo(r)}</p>
      ${r.note ? html`<p class="testo muted">Osservazioni: ${r.note}</p>` : ""}
      <details class="storia"><summary>Chi ha fatto cosa</summary>
        <p class="testo">${ora(r.creata)} Inviata${r.lingua === "it" ? "" : ` (e-mail in ${{ de: "tedesco", fr: "francese", en: "inglese" }[r.lingua]})`}${r.nota_gestore ? `\n${r.nota_gestore}` : ""}</p></details>
      ${r.stato === "attesa" ? html`
        ${invia(html`${
          r.tipo === "corso" ? html`<label>Prezzo forfettario in franchi (0 se è gratis) <input name="totale" required inputmode="numeric" maxlength="12"></label>`
          : r.tipo === "gita" ? html`<label>Totale in franchi <input name="totale" required inputmode="numeric" maxlength="12" value="${r.totale}"><span class="muted">Calcolato con le tariffe del noleggio. Correggilo se serve.</span></label>` : ""}${
          messaggio(`Messaggio per ${r.persona ? "il capogita" : "il socio"} (facoltativo)`, "Per esempio quando si può ritirare. Il codice della porta si aggiunge da solo")}${bottone("conferma", "Conferma e avvisa")}`)}
        <details class="elimina"><summary>Rifiuta…</summary>${invia(html`${messaggio("Motivo (facoltativo)")}${bottone("rifiuta", "Rifiuta e avvisa", "")}`)}</details>` : ""}
      ${r.stato === "confermata" ? html`
        ${invia(bottone("ritira", "Materiale ritirato"))}
        <details class="elimina"><summary>Annulla…</summary>${invia(html`${messaggio("Motivo (facoltativo)")}${bottone("annulla", "Annulla il noleggio e avvisa", "")}`)}</details>` : ""}
      ${r.stato === "ritirata" ? invia(html`${rotture(r)}${r.tipo === "giovani" ? bottone("riconsegna", "Materiale riconsegnato") : html`${
        pagato(`Previsto: Fr. ${r.totale}.–${r.tipo !== "corso" && giorni > 1 ? ` per ${giorni} giorni` : ""}. Correggilo se il costo è diverso, per esempio per meno giorni.`)}${bottone("riconsegna", "Riconsegnato e pagato")}`}`) : ""}
      ${r.stato === "riconsegnata" && r.tipo !== "giovani" ? html`<details class="elimina"><summary>Correggi l’importo…</summary>${invia(html`${pagato()}${bottone("correggi", "Salva l’importo", "")}`)}</details>` : ""}
      ${conclusa ? elimina(`/gestione/noleggio/${r.id}`, "Eliminare la richiesta? Non si può annullare, e non conterà più nel riepilogo dell’anno.") : ""}
    </article>`;
}

// ------------------------------------------------------------------ calendario

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const meseTra = (mese, n) => { const [a, m] = mese.split("-").map(Number); return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7); };
const nomeMese = (mese) => `${MESI[Number(mese.slice(5)) - 1]} ${mese.slice(0, 4)}`;

async function paginaCalendario(c) {
  const scelto = c.url.searchParams.get("mese") || "", mese = /^20\d{2}-(0[1-9]|1[0-2])$/.test(scelto) ? scelto : oggi().slice(0, 7);
  const tutti = c.url.searchParams.get("tutti") === "1", { giorni, voci, richieste } = await c.env.NOLEGGIO.calendario(mese);
  // un articolo a taglie sta in una riga con la somma, le taglie si aprono con la casella (CSS in comune.js); una taglia esaurita si vede anche lì
  const gruppi = [...Map.groupBy(voci, (v) => v.articolo)].map(([nome, sue]) => ({ nome, sue, righe: tutti ? sue : sue.filter((v) => v.usati.some(Boolean)) })).filter((g) => g.righe.length);
  const classe = (i) => [[0, 6].includes(new Date(`${giorni[i]}T00:00:00Z`).getUTCDay()) && "festa", giorni[i] === oggi() && "oggi"].filter(Boolean).join(" ");
  const piena = (v, i) => v.usati[i] > 0 && v.usati[i] >= v.tutti;
  const riga = (v, taglia = false) => html`<tr${taglia ? crudo(' class="taglia"') : ""}><th scope="row">${v.nome} <span class="muted">${v.tutti}</span></th>${v.usati.map((n, i) => html`<td class="${classe(i)}${n ? piena(v, i) ? " pieno" : " usato" : ""}">${n || ""}</td>`)}</tr>`;
  const righe = ({ nome, sue, righe }) => {
    if (!sue[0].taglia) return righe.map((v) => riga(v));
    const somma = { tutti: sue.reduce((s, v) => s + v.tutti, 0), usati: giorni.map((_, i) => sue.reduce((s, v) => s + v.usati[i], 0)) }, quante = righe.length === 1 ? "1 taglia" : `${righe.length} taglie`;
    return html`<tr><th scope="row">${nome} <span class="muted">${somma.tutti}</span><label class="apri-taglie"><input type="checkbox" class="nascosto" aria-label="Mostra ${quante}: ${nome}">${quante}</label></th>${somma.usati.map((n, i) => {
      const esaurite = sue.filter((v) => piena(v, i)).map((v) => v.taglia), tutto = piena(somma, i);
      return html`<td class="${classe(i)}${n ? tutto ? " pieno" : " usato" : ""}${esaurite.length && !tutto ? " in-parte" : ""}"${esaurite.length && !tutto ? html` title="Esaurite: ${esaurite.join(", ")}"` : ""}>${n || ""}</td>`;
    })}</tr>${righe.map((v) => riga(v, true))}`;
  };
  // ritiri e riconsegne del mese, per giorno; chi è in ritardo sta in cima
  const movimenti = richieste.flatMap((r) => [["Ritiro", r.dal, r], ["Riconsegna", r.al, r]]).filter(([, g]) => g.startsWith(mese)).sort((a, b) => a[1].localeCompare(b[1]));
  const ritardi = richieste.filter((r) => r.stato === "ritirata" && r.al < oggi());
  const chi = (r) => html`<a href="/gestione/noleggio#n${r.id}">n. ${r.id} · ${r.nome}</a> <span class="muted">${
    TIPI[r.tipo]}${r.attivita ? `: ${r.attivita}` : ""}${r.stato === "attesa" ? " · da confermare" : ""}</span>`;
  const freccia = (n, segno) => { const m = meseTra(mese, n); return html`<a href="?mese=${m}${tutti ? "&tutti=1" : ""}" aria-label="${nomeMese(m)}">${segno}</a>`; };
  return pagina(c, "Calendario", html`
    <h1>Calendario</h1>
    <p class="lead">I pezzi occupati giorno per giorno e le richieste che li tengono.</p>
    ${sezioni("calendario")}
    <div class="mese">${freccia(-1, "←")} <h2>${nomeMese(mese)}</h2> ${freccia(1, "→")}</div>
    ${ritardi.length ? html`<div class="errore"><p>Non ancora tornati:</p><ul>${ritardi.map((r) => html`<li>${chi(r)}, entro il ${dataCh(r.al)}</li>`)}</ul></div>` : ""}
    ${gruppi.length ? html`
    <div class="scorre calendario" tabindex="0" role="region" aria-label="Materiale occupato giorno per giorno"><table>
      <thead><tr><th scope="col">Articolo</th>${giorni.map((g, i) => html`<th scope="col" class="${classe(i)}">${Number(g.slice(8))}</th>`)}</tr></thead>
      ${gruppi.map((g) => html`<tbody>${righe(g)}</tbody>`)}
    </table></div>
    <p class="muted">Pezzi occupati ogni giorno, comprese le richieste da confermare; accanto al nome, quanti ne abbiamo. In rosso: tutti occupati; con la riga rossa sotto: occupate tutte quelle di almeno una taglia.</p>` : html`<p class="muted">In questo mese non c’è niente di prenotato.</p>`}
    <p><a href="?mese=${mese}${tutti ? "" : "&tutti=1"}">${tutti ? "Mostra solo gli articoli occupati" : "Mostra tutti gli articoli"}</a></p>
    <section><h2>Ritiri e riconsegne</h2>
      ${movimenti.length ? html`<ul class="elenco">${movimenti.map(([cosa, g, r]) => html`<li><span class="lungo">${chi(r)}</span> <span>${cosa} <strong>${dataCh(g)}</strong></span></li>`)}</ul>` : html`<p class="muted">Nessuno in questo mese.</p>`}
    </section>`);
}

// ------------------------------------------------------------------ moduli: prima le date, poi il materiale libero

const MAX_RIGHE = 60;
const VUOTO = { tipo: "", attivita: "", dal: "", al: "", nome: "", email: "", telefono: "", note: "", totale: "", avvisa: false, quantita: {} };

function leggiModulo(f) {
  const quantita = {};
  for (const [k, v] of f.entries()) {
    const n = k.startsWith("q ") ? testo(v, 5) : "";
    if (n && n !== "0" && Object.keys(quantita).length < MAX_RIGHE) quantita[k.slice(2, 80)] = n;
  }
  return {
    tipo: testo(f.get("tipo"), 20), attivita: testo(f.get("attivita"), 150), dal: testo(f.get("dal"), 10), al: testo(f.get("al"), 10),
    nome: testo(f.get("nome"), 100), email: testo(f.get("email"), 200), telefono: testo(f.get("telefono"), 40),
    note: testo(f.get("note"), 2000, true), totale: testo(f.get("totale"), 12), avvisa: f.get("avvisa") === "1", quantita,
  };
}

function righeScelte({ quantita }) {
  const righe = Object.entries(quantita).map(([chiave, n]) => ({ chiave, quantita: /^\d{1,3}$/.test(n) ? Number(n) : 0 }));
  if (!righe.length) throw new Errore("Scegli almeno un articolo: scrivi quanti pezzi servono.");
  if (righe.some((r) => !r.quantita)) throw new Errore("Controlla le quantità: solo numeri interi.");
  return righe;
}

// da: prima data che si può scegliere; i capigita chiedono almeno una settimana prima (PREAVVISO nel servizio)
// la tipologia si sceglie qui perché decide quale materiale si può avere
const passoDate = (azione, d, tipi, da = oggi()) => html`
  <form method="get" action="${azione}">
    ${scegliTipo(d, tipi)}
    ${d.attivita ? html`<input type="hidden" name="attivita" value="${d.attivita}">` : ""}
    <div class="coppia">
      <label>Primo giorno <input type="date" name="dal" required min="${da}" value="${d.dal}"></label>
      <label>Ultimo giorno <input type="date" name="al" required min="${da}" value="${d.al}"></label>
    </div>
    <button class="primario">Mostra il materiale libero</button>
  </form>`;

// stessa grafica del modulo pubblico (.nol-* in assets/site.css): un riquadro per gruppo, le taglie affiancate
function passoMateriale(liberi, d) {
  const scelta = (a, v) => {
    const scelti = Math.min(Number(d.quantita[v.chiave]) || 0, v.liberi);
    return html`<select name="q ${v.chiave}" data-prezzo="${a.prezzo}" aria-label="Quantità: ${a.nome}${v.taglia ? `, taglia ${v.taglia}` : ""}"${v.liberi ? "" : crudo(" disabled")}>${
      Array.from({ length: v.liberi + 1 }, (_, n) => html`<option${n === scelti ? crudo(" selected") : ""}>${n}</option>`)}</select>`;
  };
  const quanti = (v, di = "") => html`<span class="liberi${v.liberi ? "" : " liberi--no"}">${v.liberi ? `${v.liberi} ${v.liberi === 1 ? "libero" : "liberi"}${di}` : "occupato"}</span>`;
  const nome = (a) => html`<span class="articolo">${a.nome}${a.prezzo ? html` <span class="muted">Fr. ${a.prezzo}.– al giorno</span>` : ""}</span>`;
  return html`${liberi.soloNostro ? html`<p class="muted">Per i noleggi privati c’è solo il materiale nostro: quello G+S è riservato alle gite e ai corsi della sezione.</p>` : ""}${liberi.cambio ? html`<p class="muted">Il ${dataCh(liberi.cambio)} cambia una parte del materiale: le quantità possono ancora variare.</p>` : ""}
    ${liberi.gruppi.length ? "" : html`<p>Per questa tipologia ora non c’è materiale.</p>`}<div class="materiale">${liberi.gruppi.map(([gruppo, articoli]) => html`
    <div class="gruppo-materiale" role="group" aria-label="${gruppo}"><h3>${gruppo}</h3>${articoli.map((a) => a.voci[0].taglia === null
      ? html`<label class="pezzo">${nome(a)} ${quanti(a.voci[0], a.voci[0].liberi < a.voci[0].tutti ? ` su ${a.voci[0].tutti}` : "")} ${scelta(a, a.voci[0])}</label>`
      : html`<div class="pezzo pezzo--taglie">${nome(a)}<div class="taglie">${a.voci.map((v) => html`<label><b>${v.taglia}</b> ${quanti(v)} ${scelta(a, v)}</label>`)}</div></div>`)}
    </div>`)}</div>`;
}

const scegliTipo = (d, tipi) => html`<label>Tipologia <select name="tipo" required><option value="">Scegli…</option>${tipi.map((k) => html`<option value="${k}"${d.tipo === k ? crudo(" selected") : ""}>${TIPI[k]}</option>`)}</select></label>`;

// il materiale libero nel periodo scelto, se le date vanno bene
async function periodoScelto(c, d, tipi, gestore = false) {
  if ((!d.dal && !d.al) || c.url.searchParams.has("cambia")) return {};
  if (!dataValida(d.dal) || !dataValida(d.al)) return { errore: "Indica il primo e l’ultimo giorno." };
  if (!tipi.includes(d.tipo)) return { errore: "Scegli la tipologia." };
  const liberi = await c.env.NOLEGGIO.liberi(d.dal, d.al, gestore, d.tipo);
  return liberi.errore ? { errore: liberi.errore } : { liberi };
}

const daIndirizzo = ({ url: { searchParams: p } }) => ({ ...VUOTO, dal: testo(p.get("dal"), 10), al: testo(p.get("al"), 10), tipo: testo(p.get("tipo"), 20), attivita: testo(p.get("attivita"), 150) });
const cambia = (d, via) => `${via}?${new URLSearchParams({ dal: d.dal, al: d.al, tipo: d.tipo, attivita: d.attivita, cambia: "1" })}`;
const sezioneQuando = (d, via) => html`<input type="hidden" name="dal" value="${d.dal}"><input type="hidden" name="al" value="${d.al}"><input type="hidden" name="tipo" value="${d.tipo}">
      <section><h2>1. Quando e per cosa</h2><p class="data">${TIPI[d.tipo]}. ${periodo(d)}. <a href="${cambia(d, via)}">Cambia</a></p></section>`;

// ------------------------------------------------------------------ richiesta inserita da chi gestisce (telefono, di persona)

async function paginaInserisci(c, { d = daIndirizzo(c), errore = "" } = {}) {
  const p = await periodoScelto(c, d, Object.keys(TIPI), true), via = "/gestione/noleggio/nuova", avviso = errore || p.errore;
  return pagina(c, "Inserisci una richiesta", html`
    <h1>Inserisci una richiesta</h1>
    ${avviso ? html`<p class="errore" role="alert">${avviso}</p>` : ""}
    ${!p.liberi ? html`<section><h2>1. Quando e per cosa</h2>${passoDate(via, d, Object.keys(TIPI))}</section>` : html`
    <form method="post" action="${via}" class="a-passi" data-giorni="${p.liberi.giorni}">
      ${sezioneQuando(d, via)}
      <section><h2>2. Materiale</h2><div>${passoMateriale(p.liberi, d)}</div></section>
      <section><h2>3. Dati di contatto</h2><div class="campi">
        <label>Nome della gita o del corso (facoltativo) <input name="attivita" maxlength="150" value="${d.attivita}"></label>
        <label>Nome e cognome <input name="nome" required maxlength="100" autocomplete="off" value="${d.nome}"></label>
        <div class="coppia">
          <label>Telefono (facoltativo) <input type="tel" name="telefono" maxlength="40" autocomplete="off" value="${d.telefono}"></label>
          <label>E-mail (facoltativa) <input type="email" name="email" maxlength="200" autocomplete="off" value="${d.email}"></label>
        </div>
        <label>Prezzo in franchi <input name="totale" inputmode="numeric" maxlength="12" value="${d.totale}"><span class="muted" data-prezzo-aiuto>Vuoto: si calcola con le tariffe. Per un corso scrivi il forfait.</span></label>
        <label>Osservazioni (facoltative) <textarea name="note" rows="3" maxlength="2000">${d.note}</textarea></label>
        <label class="spunta"><input type="checkbox" name="avvisa" value="1"${d.avvisa ? crudo(" checked") : ""}> Manda la conferma per e-mail</label>
        <button class="primario">Inserisci la richiesta</button>
      </div></section>
    </form>`}`, avviso ? 400 : 200, { script: SCRIPT });
}

async function inserisci(c) {
  const d = leggiModulo(await modulo(c));
  try {
    const email = d.email && leggiEmail(d.email);
    if (!d.nome) throw new Errore("Scrivi nome e cognome.");
    if (d.email && !email) throw new Errore("Controlla l’indirizzo e-mail.");
    if (d.avvisa && !email) throw new Errore("Per mandare la conferma serve l’indirizzo e-mail.");
    const r = await c.env.NOLEGGIO.crea({ ...d, email, righe: righeScelte(d), totale: franchiInteri(d.totale), gestore: c.io.nome, codice: codiceEsterno(c.imp) });
    if (r.errore) throw new Errore(r.errore);
  } catch (e) {
    if (!(e instanceof Errore)) throw e;
    return paginaInserisci(c, { d, errore: e.message });
  }
  return vai("/gestione/noleggio?ok=inserita");
}

// ------------------------------------------------------------------ capigita: materiale per gite e corsi

export async function materialeGite(c) {
  const { request, url, env, io } = c, via = url.pathname, post = request.method === "POST";
  if (via === "/materiale-gite") return post ? chiedi(c) : paginaGite(c, { d: await daGita(c) || daIndirizzo(c) });
  const m = via.match(/^\/materiale-gite\/(\d+)$/);
  if (!m || !post) throw new Errore("Pagina non trovata.", 404);
  const r = await env.NOLEGGIO.ritira(Number(m[1]), io.id, io.nome);
  if (r.errore) throw new Errore(r.errore, 409);
  return vai("/materiale-gite?ok=materiale_ritirato");
}

// ?gita=<numero Droptour>: date, nome e tipologia vengono dal programma (programma.js)
async function daGita({ env, url }) {
  const id = url.searchParams.get("gita"), g = /^\d{1,9}$/.test(id || "") && await gitaProgramma(env, Number(id));
  if (!g || g.annullata) return null;
  const soloGiovani = g.gruppi.includes("Giovani") && !g.gruppi.some((x) => ["Attivi", "Tutti"].includes(x));
  return { ...VUOTO, dal: g.dal, al: g.al || g.dal, attivita: g.titolo, tipo: soloGiovani ? "giovani" : g.sigla === "COR" ? "corso" : "gita" };
}

async function paginaGite(c, { d = daIndirizzo(c), errore = "" } = {}) {
  // le proprie gite che si possono ancora prenotare: da una settimana a tre mesi da oggi (PREAVVISO e ANTICIPO nel servizio)
  const [p, mie, prossime] = await Promise.all([periodoScelto(c, d, TIPI_GITE), c.env.NOLEGGIO.mie(c.io.id), mieGite(c.env, c.io, piuGiorni(oggi(), 7), piuGiorni(oggi(), 90))]);
  const via = "/materiale-gite", avviso = errore || p.errore;
  const nuova = p.liberi ? html`
    <form method="post" action="${via}" class="a-passi" data-giorni="${p.liberi.giorni}">
      ${sezioneQuando(d, via)}
      <section><h2>2. Materiale</h2><div>${passoMateriale(p.liberi, d)}</div></section>
      <section><h2>3. Per quale attività</h2><div class="campi">
        <label>Nome della gita o del corso <input name="attivita" required maxlength="150" value="${d.attivita}"></label>
        <label>Telefono, per accordarsi sul ritiro <input type="tel" name="telefono" required maxlength="40" autocomplete="tel" value="${d.telefono}"></label>
        <label>Osservazioni (facoltative) <textarea name="note" rows="3" maxlength="2000">${d.note}</textarea></label>
        <p class="data" data-prezzo-riga aria-live="polite" hidden></p>
        <button class="primario">Invia la richiesta</button>
      </div></section>
    </form>` : html`
    ${prossime.length ? html`
    <section><h2>Per una tua gita in programma</h2><div>
      <p>Date e nome sono già pronti: ti resta da scegliere il materiale.</p>
      <ul class="elenco">${[...prossime].reverse().map((g) => html`<li><span class="lungo"><strong>${g.titolo}</strong><br><span class="muted">${quandoGita(g)}</span></span> <a href="${via}?gita=${g.id}">Scegli il materiale</a></li>`)}</ul>
    </div></section>` : ""}
    <section><h2>${prossime.length ? "Per un’altra gita o un corso" : "Nuova richiesta"}</h2>
      <p>${prossime.length ? "Per tutto quello che non è nell’elenco qui sopra: scegli" : "Scegli"} la tipologia e le date, dal ritiro alla riconsegna, da una settimana a tre mesi prima: vedi subito cosa è libero.</p>
      ${passoDate(via, d, TIPI_GITE, piuGiorni(oggi(), 7))}
      <p class="muted">Il ritiro è al magazzino di Manno.</p>
    </section>`;
  const elenco = html`
    <section><h2>Le mie richieste</h2>
      ${mie.length ? mie.map((r) => html`
      <article class="comanda">
        <p class="testa"><strong>n. ${r.id}${r.attivita ? ` · ${r.attivita}` : ""}</strong> <span class="stato${STATI[r.stato][1] ? ` stato--${STATI[r.stato][1]}` : ""}">${r.stato === "attesa" ? "In attesa di conferma" : STATI[r.stato][0]}</span></p>
        <p class="muted">${TIPI[r.tipo]}</p>
        <p>${periodo(r)}</p>
        ${elencoRighe(r)}
        <p>${prezzo(r)}</p>
        ${r.messaggio ? html`<p class="testo nota">${r.messaggio}</p>` : ""}
        ${["confermata", "ritirata"].includes(r.stato) && codiceEsterno(c.imp) ? html`<p>Codice della porta del magazzino: <strong>${codiceEsterno(c.imp)}</strong></p>` : ""}
        ${["attesa", "confermata"].includes(r.stato) ? html`
        <details class="elimina"><summary>Ritira la richiesta…</summary>
          <form method="post" action="/materiale-gite/${r.id}"><p>Ritirare la richiesta n. ${r.id}? Non si può annullare.</p><button>Sì, ritira</button></form>
        </details>` : ""}
      </article>`) : html`<p class="muted">Non hai ancora chiesto materiale.</p>`}
    </section>`;
  const aperte = mie.some((r) => ["attesa", "confermata", "ritirata"].includes(r.stato));
  return pagina(c, "Noleggio materiale", html`
    <h1>Noleggio materiale</h1>
    <p class="lead">Il materiale della sezione per le gite e i corsi che organizzi.</p>
    ${avviso ? html`<p class="errore" role="alert">${avviso}</p>` : ""}
    ${p.liberi ? nuova : aperte && !avviso ? [elenco, nuova] : [nuova, elenco]}`, avviso ? 400 : 200, { script: SCRIPT });
}

async function chiedi(c) {
  const d = leggiModulo(await modulo(c)), { io } = c;
  try {
    if (!TIPI_GITE.includes(d.tipo)) throw new Errore("Scegli la tipologia.");
    if (!d.attivita) throw new Errore("Scrivi il nome della gita o del corso.");
    if (!/^[+0-9 ()./-]{7,40}$/.test(d.telefono)) throw new Errore("Controlla il numero di telefono.");
    const r = await c.env.NOLEGGIO.crea({ tipo: d.tipo, attivita: d.attivita, dal: d.dal, al: d.al, note: d.note, telefono: d.telefono, righe: righeScelte(d), nome: io.nome, email: io.email, persona: io.id });
    if (r.errore) throw new Errore(r.errore);
  } catch (e) {
    if (!(e instanceof Errore)) throw e;
    return paginaGite(c, { d, errore: e.message });
  }
  return vai("/materiale-gite?ok=materiale_chiesto");
}
