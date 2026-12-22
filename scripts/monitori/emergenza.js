// Area riservata: «In caso d'incidente» (/emergenza, tutti tranne le capanne): chi chiamare, che cosa fare e non fare.
// Dagli stessi contatti viene «Prima e dopo ogni gita» in «Le mie gite»: a chi mandare la lista dei partecipanti e il fine gita. I nomi e i numeri stanno solo in D1 (impostazioni, «emergenza»), mai nel codice, che è pubblico:
// li cambia chi ha il ruolo «amministrazione» in /emergenza/contatti. Il giorno della gita è in «Da fare».

import { Errore, haRuolo, html, crudo, pagina, modulo, vai, testo, oggi } from "./comune.js";
import { salva as salvaImpostazione, ultima } from "./impostazioni.js";
import { gitePersona, quandoGita } from "./programma.js";

const RIGHE = 5, INVERNALI = ["SA", "RA", "CASC"], INCERTE = ["COR", "ESC"];   // corsi ed escursioni ci sono tutto l'anno: si mostrano tutti e due i referenti
const SENZA_LISTA = ["EVE", "SOC", "CUL"];
const SPUNTE = [["lieve", "Evento lieve"], ["inverno", "Lista gite invernali"], ["estate", "Lista gite estive"]];

// l'ordine è quello in cui si chiama il comitato di crisi
const contatti = (imp) => imp.emergenza ? JSON.parse(imp.emergenza.valore) : [];
// 079 000 00 00 → +41790000000
const internazionale = (t) => { const n = t.replace(/[^\d+]/g, ""); return n.startsWith("+") ? n : n.startsWith("00") ? `+${n.slice(2)}` : `+41${n.slice(1)}`; };
const chiama = (p) => html`<a class="bottone" href="tel:${internazionale(p.telefono)}">${p.nome} · ${p.telefono}</a>`;
const nomi = (lista) => lista.length ? lista.map((p) => p.nome).join(" o ") : "—";

// le gite della persona in corso oggi, di cui si manda la lista
async function giteOggi(env, io) {
  const da = new Date(Date.parse(oggi()) - 20 * 864e5).toISOString().slice(0, 10);
  return (await gitePersona(env, io, da)).filter((x) => !x.annullata && x.dal <= oggi() && (x.al || x.dal) >= oggi() && !SENZA_LISTA.includes(x.sigla));
}
export async function emergenzaDaFare(env, io) {
  const g = await giteOggi(env, io);
  return { n: g.length, testo: g.length ? `Oggi guidi «${g[0].titolo}»: manda la lista dei partecipanti e, alla fine, il fine gita` : "" };
}

export async function emergenza(c) {
  const { url, request } = c, via = url.pathname, post = request.method === "POST";
  if (via === "/emergenza" && !post) return paginaEmergenza(c);
  if (via === "/emergenza/contatti.vcf" && !post) return rubrica(c);
  if (via === "/emergenza/contatti") {
    if (!haRuolo(c.io, "amministrazione")) throw new Errore("Questa pagina è riservata all’amministrazione.", 403);
    return post ? salva(c) : paginaContatti(c, contatti(c.imp));
  }
  throw new Errore("Pagina non trovata.", 404);
}

const whatsapp = (p, messaggio, nome) => html`<a class="bottone bottone--chiaro" href="https://wa.me/${internazionale(p.telefono).slice(1)}?text=${encodeURIComponent(messaggio)}" rel="noopener">${nome}</a>`;
const messaggi = (p, gita) => html`<p><strong>${p.nome}</strong> · <a href="tel:${internazionale(p.telefono)}">${p.telefono}</a></p>
      <p class="em-tasti">${whatsapp(p, `Lista partecipanti${gita}:\n`, "Manda la lista")} ${whatsapp(p, `Fine gita${gita}.`, "Comunica il fine gita")}</p>`;

// in «Le mie gite» (programma.js): a chi mandare la lista e il fine gita; in cima il giorno della gita (`oggi`), se no più sotto
export async function sezioneLista({ env, io, imp }) {
  const oggiMie = await giteOggi(env, io), per = (k) => contatti(imp).filter((p) => p[k]);
  const referenti = (x) => x && !INCERTE.includes(x.sigla) ? [INVERNALI.includes(x.sigla) ? "inverno" : "estate"] : ["inverno", "estate"];
  const lista = (x) => referenti(x).map((k) => html`<h3>${k === "inverno" ? "Gite invernali" : "Gite estive"}</h3>
      ${per(k).map((p) => messaggi(p, x ? ` «${x.titolo}», ${quandoGita(x)}` : ""))}`);
  return { oggi: oggiMie.length > 0, sezione: !contatti(imp).length ? "" : html`
    <section id="gita"><h2>Prima e dopo ogni gita</h2>
      <p><strong>Al mattino</strong>, quando sai che i partecipanti sono tutti presenti, manda la lista aggiornata e l’eventuale cambio di meta, per telefono o WhatsApp. <strong>A fine gita</strong> comunica che è finita.</p>
      ${oggiMie.length ? oggiMie.map((x) => html`<div class="em-gita"><p>Oggi: <a href="/gite/${x.id}">${x.titolo}</a></p>${lista(x)}</div>`) : lista(null)}
      <p class="muted">I pulsanti aprono WhatsApp con il messaggio già cominciato: aggiungi i nomi, o una foto della lista, e invialo tu.</p>
    </section>` };
}

async function paginaEmergenza(c) {
  const { io, imp } = c, tutti = contatti(imp), per = (k) => tutti.filter((p) => p[k]);
  return pagina(c, "In caso d’incidente", html`
    <h1>In caso d’incidente</h1>
    ${tutti.length ? "" : html`<p class="errore">I contatti della sezione non sono ancora stati inseriti.</p>`}
    <section><h2>Soccorso</h2>
      <p class="em-tasti"><a class="bottone" href="tel:1414">1414 · Rega</a> <a class="bottone" href="tel:144">144 · Ambulanza</a> <a class="bottone" href="tel:112">112 · Emergenza europeo</a></p>
    </section>
    <section><h2>Evento maggiore</h2>
      <p>Più persone coinvolte, ferito grave o decesso, incidente in valanga.</p>
      <p><strong>Allarma il comitato di crisi.</strong> Chiama in quest’ordine, finché qualcuno risponde:</p>
      <ol class="em-ordine">${tutti.map((p) => html`<li>${chiama(p)}</li>`)}</ol>
    </section>
    <section><h2>Evento lieve</h2>
      <p>Una sola persona coinvolta, con un danno leggero: caviglia, ginocchio, spalla, gamba…</p>
      <p>Informa <strong>a fine gita</strong> ${nomi(per("lieve"))}.</p>
      <p class="em-tasti">${per("lieve").map((p) => html`${chiama(p)} `)}</p>
    </section>
    <section><h2>Che cosa fare</h2>
      <ul><li>Raccogli le informazioni sull’accaduto.</li><li>Dai un primo supporto al gruppo.</li></ul>
      <p class="errore"><strong>Nessuna comunicazione con i media o con esterni, in nessun caso.</strong> L’unica comunicazione ammessa è quella ai familiari sulla propria situazione personale.</p>
    </section>
    ${tutti.length ? html`<section><h2>Senza rete</h2>
      <p>In montagna questa pagina potrebbe non aprirsi: salva adesso i numeri nella rubrica del telefono.</p>
      <p><a class="bottone" href="/emergenza/contatti.vcf">Salva i contatti</a></p>
    </section>` : ""}
    ${haRuolo(io, "amministrazione") ? html`<p><a href="/emergenza/contatti">Modifica i contatti</a></p>` : ""}`, 200, { stile: STILE });
}

function rubrica({ imp }) {
  const p = (t) => t.replace(/([\\,;])/g, "\\$1");
  const corpo = contatti(imp).map((x) => ["BEGIN:VCARD", "VERSION:3.0", `N:;${p(x.nome)} (emergenza CAS);;;`, `FN:${p(x.nome)} (emergenza CAS)`, `TEL;TYPE=CELL:${internazionale(x.telefono)}`, "END:VCARD", ""].join("\r\n")).join("");
  if (!corpo) throw new Errore("I contatti non sono ancora stati inseriti.", 404);
  return new Response(corpo, { headers: { "Content-Type": "text/vcard; charset=utf-8", "Content-Disposition": 'attachment; filename="emergenza-cas-ticino.vcf"' } });
}

// ------------------------------------------------------------------ contatti (ruolo «amministrazione»)

function paginaContatti(c, righe, errore = "") {
  return pagina(c, "Contatti d’emergenza", html`
    <h1>Contatti d’emergenza</h1>
    <p class="lead">Il comitato di crisi, nell’ordine in cui i capigita devono chiamare. Li vede solo chi entra nell’area.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="/emergenza/contatti">
      ${Array.from({ length: RIGHE }, (_, i) => { const p = righe[i] || {}; return html`<fieldset class="scegli em-riga"><legend>${i + 1}° da chiamare</legend>
        <div class="coppia"><label>Nome <input name="nome${i}" maxlength="80" value="${p.nome || ""}"></label>
        <label>Telefono <input type="tel" name="telefono${i}" maxlength="25" value="${p.telefono || ""}"></label></div>
        ${SPUNTE.map(([k, nome]) => html`<label class="spunta"><input type="checkbox" name="${k}${i}" value="1"${p[k] ? crudo(" checked") : ""}> <span>${nome}</span></label>`)}
      </fieldset>`; })}
      <p class="muted">«Evento lieve»: chi si informa a fine gita. «Lista»: a chi si mandano i partecipanti e il fine gita. Per togliere una persona svuota la riga.</p>
      <button class="primario">Salva</button> <a href="/emergenza">Annulla</a>
    </form>
    ${ultima(c.imp.emergenza)}`, errore ? 400 : 200, { stile: STILE });
}

async function salva(c) {
  const f = await modulo(c);
  const righe = Array.from({ length: RIGHE }, (_, i) => ({ nome: testo(f.get(`nome${i}`), 80), telefono: testo(f.get(`telefono${i}`), 25),
    ...Object.fromEntries(SPUNTE.map(([k]) => [k, f.get(`${k}${i}`) === "1"])) })).filter((p) => p.nome || p.telefono);
  if (!righe.length) return paginaContatti(c, righe, "Inserisci almeno una persona.");
  for (const p of righe) if (!p.nome || !/^\+[1-9]\d{7,14}$/.test(internazionale(p.telefono))) return paginaContatti(c, righe, `Controlla nome e numero: ${p.nome || p.telefono}.`);
  for (const [k, nome] of SPUNTE) if (!righe.some((p) => p[k])) return paginaContatti(c, righe, `Nessuno è scelto per «${nome}».`);
  await salvaImpostazione(c, "emergenza", JSON.stringify(righe));
  return vai("/emergenza?ok=emergenza");
}

export const STILE = `
.em-tasti{display:flex;flex-wrap:wrap;gap:10px}
.em-ordine{display:grid;gap:10px}
.bottone--chiaro{background:transparent;border-color:var(--line-strong);color:var(--ink)}
.bottone--chiaro:hover{background:transparent;border-color:var(--ink);color:var(--ink)}
.em-gita+.em-gita{margin-top:28px}.em-riga{width:100%}.em-riga .coppia{margin-bottom:12px}
`;
