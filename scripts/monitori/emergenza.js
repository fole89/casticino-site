// Area riservata: «In caso d'incidente» (/emergenza, tutti tranne le capanne): chi chiamare, che cosa fare e non fare.
// Dagli stessi contatti viene «Prima e dopo ogni gita» in «Le mie gite»: a chi mandare la lista dei partecipanti e il fine gita. I nomi e i numeri stanno solo in D1 (impostazioni, «emergenza»), mai nel codice, che è pubblico:
// li cambia chi ha il ruolo «amministrazione» in Gestione › Amministrazione › Emergenza (/gestione/emergenza). Dal giorno prima della gita è in «Da fare».

import { Errore, haRuolo, html, pagina, modulo, vai, testo, oggi, piuGiorni } from "./comune.js";
import { salva as salvaImpostazione, ultima } from "./impostazioni.js";
import { gitePersona, quandoGita, guidata } from "./programma.js";
import { leggiLista } from "./preparazione.js";

const INVERNALI = ["SA", "RA", "CASC"], INCERTE = ["COR", "ESC"];   // corsi ed escursioni ci sono tutto l'anno: si mostrano tutti e due i referenti
const SENZA_LISTA = ["EVE", "SOC", "CUL"];
// i gruppi di contatti: chiave, titolo, spiegazione, quante persone
const GRUPPI = [
  ["maggiore", "Evento maggiore", "Il comitato di crisi, nell’ordine in cui i capigita devono chiamare.", 3],
  ["lieve", "Evento lieve", "Chi si informa a fine gita.", 2],
  ["inverno", "Prima e dopo ogni gita: gite invernali", "A chi si mandano la lista dei partecipanti e il fine gita.", 1],
  ["estate", "Prima e dopo ogni gita: gite estive", "A chi si mandano la lista dei partecipanti e il fine gita.", 1],
];
const VUOTI = Object.fromEntries(GRUPPI.map(([k]) => [k, []]));
export const contatti = (imp) => ({ ...VUOTI, ...(imp.emergenza && JSON.parse(imp.emergenza.valore)) });
// 079 000 00 00 → +41790000000
const internazionale = (t) => { const n = t.replace(/[^\d+]/g, ""); return n.startsWith("+") ? n : n.startsWith("00") ? `+${n.slice(2)}` : `+41${n.slice(1)}`; };
const chiama = (p) => html`<a class="bottone" href="tel:${internazionale(p.telefono)}">${p.nome} · ${p.telefono}</a>`;
const nomi = (lista) => lista.length ? lista.map((p) => p.nome).join(" o ") : "—";

// di queste gite, quelle di cui si scrive adesso: dal giorno prima (la lista si può mandare già la sera) fino a mezzogiorno del giorno dopo, per chi rientra tardi
export const vicine = (gite, giorno, ore) => gite.filter((x) => !x.annullata && !SENZA_LISTA.includes(x.sigla) && x.dal <= piuGiorni(giorno, 1) && (x.al || x.dal) >= (ore < 12 ? piuGiorni(giorno, -1) : giorno));
const finita = (x) => (x.al || x.dal) < oggi();
const oreAdesso = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
async function giteVicine(env, io) {
  const da = new Date(Date.parse(oggi()) - 20 * 864e5).toISOString().slice(0, 10);
  return vicine(await gitePersona(env, io, da), oggi(), oreAdesso());
}
// il mattino dopo no: non si sa se il fine gita è già stato comunicato
export async function emergenzaDaFare(env, io) {
  const g = (await giteVicine(env, io)).filter((x) => !finita(x)), x = g[0];
  return { n: g.length, testo: !x ? "" : x.dal > oggi() ? `Domani conduci «${x.titolo}»: puoi già mandare la lista dei partecipanti` : `Oggi conduci «${x.titolo}»: manda la lista dei partecipanti prima di partire e, al rientro, comunica il fine gita` };
}

export async function emergenza(c) {
  const { url, request } = c, via = url.pathname, post = request.method === "POST";
  if (via === "/emergenza" && !post) return paginaEmergenza(c);
  if (via === "/emergenza/contatti.vcf" && !post) return rubrica(c);
  throw new Errore("Pagina non trovata.", 404);
}

const whatsapp = (p, messaggio, nome) => html`<a class="bottone bottone--chiaro" href="https://wa.me/${internazionale(p.telefono).slice(1)}?text=${encodeURIComponent(messaggio)}" rel="noopener">${nome}</a>`;
// il messaggio con la lista caricata nella preparazione della gita; senza lista solo la prima riga, i nomi li aggiunge il capogita
const testoLista = (x, persone) => `Lista partecipanti «${x.titolo}», ${quandoGita(x)}${persone.length ? ` (${persone.length === 1 ? "1 persona" : `${persone.length} persone`})` : ""}:\n${persone.map((p, i) =>
  `\n${i + 1}. ${p.nome}${guidata({ nome: p.nome }, x.capigita) ? " (capogita)" : ""}${p.telefono ? `, ${p.telefono}` : ""}\nEmergenza: ${p.emergenza || "manca"}`).join("\n")}`;
// i pulsanti solo se c'è una gita (x) oggi o domani; il fine gita da quando è cominciata fino al mattino dopo
const messaggi = (p, x, persone) => { const gita = x && ` «${x.titolo}», ${quandoGita(x)}`; return html`<p><strong>${p.nome}</strong> · <a href="tel:${internazionale(p.telefono)}">${p.telefono}</a></p>
      ${x ? html`<p class="em-tasti">${finita(x) ? "" : whatsapp(p, testoLista(x, persone), "Manda la lista")} ${x.dal <= oggi() ? whatsapp(p, `Fine gita${gita}.`, "Comunica il fine gita") : ""}</p>` : ""}`; };

// in «Le mie gite» (programma.js): a chi mandare la lista e il fine gita; in cima dal giorno prima della gita (`vicina`), se no più sotto e senza pulsanti
export async function sezioneLista({ env, io, imp }) {
  const mie = await giteVicine(env, io), tutti = contatti(imp);
  const referenti = (x) => x && !INCERTE.includes(x.sigla) ? [INVERNALI.includes(x.sigla) ? "inverno" : "estate"] : ["inverno", "estate"];
  const liste = new Map(await Promise.all(mie.map(async (x) => [x.id, (await leggiLista(env, x.id)).lista])));
  const lista = (x) => referenti(x).map((k) => html`<h3>${k === "inverno" ? "Gite invernali" : "Gite estive"}</h3>
      ${tutti[k].map((p) => messaggi(p, x, x && liste.get(x.id)))}`);
  const contenuto = (x) => finita(x) ? "" : liste.get(x.id).length ? html`<details class="em-testo"><summary>Leggi il messaggio con la lista</summary><p class="testo">${testoLista(x, liste.get(x.id))}</p></details>`
    : html`<p class="nota">Non hai ancora caricato la lista dei partecipanti: <a href="/gite/${x.id}/preparazione#lista">caricala nella preparazione</a> e il messaggio si compila da solo.</p>`;
  return { vicina: mie.length > 0, sezione: !tutti.inverno.length && !tutti.estate.length ? "" : html`
    <section id="gita"><h2>Prima e dopo ogni gita</h2>
      <p><strong>La sera prima o al mattino</strong> manda la lista dei partecipanti e l’eventuale cambio di meta, per telefono o WhatsApp. Se alla partenza cambia qualcosa, mandala di nuovo. <strong>A fine gita</strong> comunica che è finita.</p>
      ${mie.length ? mie.map((x) => html`<div class="em-gita"><p>${x.dal > oggi() ? "Domani" : finita(x) ? "Ieri" : "Oggi"}: <a href="/gite/${x.id}">${x.titolo}</a></p>${contenuto(x)}${lista(x)}</div>`) : lista(null)}
      <p class="muted">${mie.length ? "I pulsanti aprono WhatsApp con il messaggio già scritto, con i partecipanti e i contatti d’emergenza se hai caricato la lista nel modulo di preparazione della gita: controllalo e invialo tu." : "Dal giorno prima di una tua gita qui trovi i pulsanti per mandare i messaggi con WhatsApp."}</p>
    </section>` };
}

async function paginaEmergenza(c) {
  const { io, imp } = c, tutti = contatti(imp);
  return pagina(c, "In caso d’incidente", html`
    <h1>In caso d’incidente</h1>
    ${tutti.maggiore.length ? "" : html`<p class="errore">I contatti della sezione non sono ancora stati inseriti.</p>`}
    <section><h2>Soccorso</h2>
      <p class="em-tasti"><a class="bottone" href="tel:1414">1414 · Rega</a> <a class="bottone" href="tel:144">144 · Ambulanza</a> <a class="bottone" href="tel:112">112 · Emergenza europeo</a></p>
    </section>
    <section><h2>Evento maggiore</h2>
      <p>Più persone coinvolte, ferito grave o decesso, incidente in valanga.</p>
      <p><strong>Allarma il comitato di crisi.</strong> Chiama in quest’ordine, finché qualcuno risponde:</p>
      <ol class="em-ordine">${tutti.maggiore.map((p) => html`<li>${chiama(p)}</li>`)}</ol>
    </section>
    <section><h2>Evento lieve</h2>
      <p>Una sola persona coinvolta, con un danno leggero: caviglia, ginocchio, spalla, gamba…</p>
      <p>Informa <strong>a fine gita</strong> ${nomi(tutti.lieve)}.</p>
      <p class="em-tasti">${tutti.lieve.map((p) => html`${chiama(p)} `)}</p>
    </section>
    <section><h2>Che cosa fare</h2>
      <ul><li>Raccogli le informazioni sull’accaduto.</li><li>Dai un primo supporto al gruppo.</li></ul>
      <p class="errore"><strong>Nessuna comunicazione con i media o con esterni, in nessun caso.</strong> L’unica comunicazione ammessa è quella ai familiari sulla propria situazione personale.</p>
    </section>
    ${tutti.maggiore.length ? html`<section><h2>Senza rete</h2>
      <p>In montagna questa pagina potrebbe non aprirsi: salva adesso i numeri nella rubrica del telefono.</p>
      <p><a class="bottone" href="/emergenza/contatti.vcf">Salva i contatti</a></p>
    </section>` : ""}
    ${haRuolo(io, "amministrazione") ? html`<p><a href="/gestione/emergenza">Modifica i contatti</a></p>` : ""}`, 200, { stile: STILE });
}

function rubrica({ imp }) {
  const p = (t) => t.replace(/([\\,;])/g, "\\$1");
  const corpo = [...new Map(Object.values(contatti(imp)).flat().map((x) => [internazionale(x.telefono), x])).values()].map((x) => ["BEGIN:VCARD", "VERSION:3.0", `N:;${p(x.nome)} (emergenza CAS);;;`, `FN:${p(x.nome)} (emergenza CAS)`, `TEL;TYPE=CELL:${internazionale(x.telefono)}`, "END:VCARD", ""].join("\r\n")).join("");
  if (!corpo) throw new Errore("I contatti non sono ancora stati inseriti.", 404);
  return new Response(corpo, { headers: { "Content-Type": "text/vcard; charset=utf-8", "Content-Disposition": 'attachment; filename="emergenza-cas-ticino.vcf"' } });
}

// ------------------------------------------------------------------ contatti (Gestione › Amministrazione › Emergenza)

export async function gestioneEmergenza(c) {
  if (c.request.method !== "POST") return paginaContatti(c, contatti(c.imp));
  const f = await modulo(c), d = Object.fromEntries(GRUPPI.map(([k, , , n]) => [k, Array.from({ length: n }, (_, i) => ({ nome: testo(f.get(`${k}_nome${i}`), 80), telefono: testo(f.get(`${k}_telefono${i}`), 25) }))]));
  const numeri = new Map();
  for (const [k, titolo] of GRUPPI) {
    const righe = d[k].filter((p) => p.nome || p.telefono);
    if (!righe.length) return paginaContatti(c, d, `Inserisci almeno una persona per «${titolo}».`);
    for (const p of righe) {
      const n = internazionale(p.telefono), chi = p.nome.toLowerCase();
      if (!p.nome || !/^\+[1-9]\d{7,14}$/.test(n)) return paginaContatti(c, d, `«${titolo}»: controlla nome e numero di ${p.nome || p.telefono}.`);
      // la stessa persona sta di solito in più gruppi: un numero cambiato in uno solo sarebbe un errore pericoloso
      if (numeri.has(chi) && numeri.get(chi) !== n) return paginaContatti(c, d, `${p.nome} ha due numeri diversi: correggilo dappertutto.`);
      numeri.set(chi, n);
    }
  }
  await salvaImpostazione(c, "emergenza", JSON.stringify(Object.fromEntries(Object.entries(d).map(([k, r]) => [k, r.filter((p) => p.nome)]))));
  return vai("/gestione/emergenza?ok=emergenza");
}

function paginaContatti(c, d, errore = "") {
  return pagina(c, "Emergenza", html`
    <h1>Emergenza</h1>
    <p class="lead">I contatti che i capigita trovano in <a href="/emergenza">In caso d’incidente</a> e in <a href="/gite">Le mie gite</a>. Li vede solo chi entra nell’area.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="/gestione/emergenza">
      ${GRUPPI.map(([k, titolo, spiega, n]) => html`<fieldset class="scegli em-riga"><legend>${titolo}</legend>
        <p class="muted">${spiega}</p>
        ${Array.from({ length: n }, (_, i) => { const p = d[k][i] || {}, num = n > 1 ? `${i + 1}. ` : ""; return html`<div class="coppia">
          <label>${num}Nome <input name="${k}_nome${i}" maxlength="80" autocomplete="off" value="${p.nome || ""}"></label>
          <label>Telefono <input type="tel" name="${k}_telefono${i}" maxlength="25" autocomplete="off" value="${p.telefono || ""}"></label></div>`; })}
      </fieldset>`)}
      <button class="primario">Salva</button>
    </form>
    ${ultima(c.imp.emergenza)}`, errore ? 400 : 200, { stile: STILE });
}

export const STILE = `
.em-tasti{display:flex;flex-wrap:wrap;gap:10px}
.em-ordine{display:grid;gap:10px}
.bottone--chiaro{background:transparent;border-color:var(--line-strong);color:var(--ink)}
.bottone--chiaro:hover{background:transparent;border-color:var(--ink);color:var(--ink)}
.em-testo{margin:0 0 16px}.em-testo summary{cursor:pointer;font-weight:600}.em-testo .testo{margin:10px 0 0;padding:14px 16px;background:var(--surface);border-radius:var(--r)}
.em-gita+.em-gita{margin-top:28px}.em-riga{width:100%}.em-riga .coppia{margin-bottom:12px}
`;
