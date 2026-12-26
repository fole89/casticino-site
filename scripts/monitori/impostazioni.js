// Area riservata: impostazioni dell'area (nella pagina «Impostazioni», preferenze.js) e avviso interno, la barra in cima a tutte le pagine (ruolo «amministrazione»).
// Stanno tutti e due nella tabella «impostazioni», una riga per nome: si leggono a ogni pagina con leggiImpostazioni().

import { Errore, html, crudo, pagina, modulo, vai, testo, oggi, piuGiorni, dataCh, dataValida, giorno, amministratori, mandaNoleggio, PERSONALI, FUNZIONI, RUOLI, spente } from "./comune.js";
import { daRicordare, REGOLA_PROMEMORIA } from "./formazione.js";
import { REGOLA_SOLLECITI } from "./solleciti.js";

const MAX_AVVISO = 500;
const AVVISO_PROPOSTO = 14;      // giorni: l'ultimo giorno proposto per un avviso nuovo

export async function leggiImpostazioni(env) {
  const { results } = await env.DB.prepare("SELECT * FROM impostazioni").all();
  return Object.fromEntries(results.map((r) => [r.nome, r]));
}

// una spunta mai toccata è spenta
export const acceso = (imp, nome) => !!imp[nome] && imp[nome].valore === "1";

export const salva = ({ env, io }, nome, valore) => env.DB.prepare(
  `INSERT INTO impostazioni (nome, valore, chi, aggiornata) VALUES (?, ?, ?, ?)
   ON CONFLICT (nome) DO UPDATE SET valore = excluded.valore, chi = excluded.chi, aggiornata = excluded.aggiornata`
).bind(nome, valore, io.nome, new Date().toISOString()).run();

export const ultima = (r) => r ? html`<p class="muted">Ultima modifica: ${r.chi}, ${giorno(r.aggiornata)}</p>` : "";

// ------------------------------------------------------------------ impostazioni dell'area

// stanno in fondo alla pagina «Impostazioni» di ognuno (preferenze.js), solo per chi ha il ruolo «amministrazione»
const NOME = "promemoria_formazione", PRATICHE = "promemoria_pratiche", SOSPESE = "email_sospese";
// al contrario delle altre: senza una scelta le e-mail sono sospese (mailSospese() in comune.js)
export const sospese = (imp) => !imp[SOSPESE] || imp[SOSPESE].valore !== "0";

export async function salvaArea(c, f) {
  const { env, imp } = c, ferma = f.get(SOSPESE) === "1";
  // «email_vista»: il modulo mostrava la spunta. Senza, una pagina aperta da prima riaprirebbe le e-mail a tutti per sbaglio
  if (f.has("email_vista") && ferma !== sospese(imp)) {
    // prima il noleggio, che ha la sua copia: se non risponde non resta niente a metà
    await mandaNoleggio(env, ferma).catch((e) => {
      console.log("noleggio", e.message);
      throw new Errore("Il servizio del noleggio non risponde: non è stato salvato niente. Riprova più tardi.", 503);
    });
    await salva(c, SOSPESE, ferma ? "1" : "0");
  }
  // si salva solo quello che è cambiato, così «Ultima modifica» resta giusta per ognuna
  for (const k of [NOME, PRATICHE]) {
    const v = f.get(k) === "1" ? "1" : "0";
    if (v !== (acceso(imp, k) ? "1" : "0")) await salva(c, k, v);
  }
  return vai("/impostazioni?ok=impostazioni#area");
}

// quali funzioni vedono i capigita (FUNZIONI e attiva() in comune.js)
export async function salvaFunzioni(c, f) {
  const via = Object.keys(FUNZIONI).filter((v) => !f.getAll("funzione").includes(v));
  await salva(c, "funzioni_spente", JSON.stringify(via));
  return vai("/impostazioni?ok=funzioni#funzioni");
}

const sezioneFunzioni = (imp) => html`
    <section id="funzioni"><h2>Funzioni dell’area</h2>
      <form method="post" action="/impostazioni">
        <p>Togli la spunta a quelle che i capigita non devono vedere: spariscono da menu, pagina iniziale, calendario e promemoria. I dati restano, e chi le gestisce le vede comunque.</p>
        ${PERSONALI.filter(([via]) => FUNZIONI[via]).map(([via, nome, , titolo]) => html`
        <label class="spunta"><input type="checkbox" name="funzione" value="${via}"${spente(imp).includes(via) ? "" : crudo(" checked")}> <span>${titolo || nome}<small>Da spenta la vede solo: ${FUNZIONI[via].map((r) => RUOLI[r]).join(", ")}</small></span></label>`)}
        <p class="muted">«Proposte programma» si apre e si chiude in Gestione › Programma gite.</p>
        ${ultima(imp.funzioni_spente)}
        <p><button name="azione" value="funzioni" class="primario">Salva</button></p>
      </form>
    </section>`;

export async function sezioneArea(c) {
  const { env, imp } = c, si = acceso(imp, NOME), n = (await daRicordare(env)).length, admin = await amministratori(env);
  const quanti = n === 1 ? "1 persona" : `${n} persone`;
  // la spunta delle proposte del programma sta in Gestione › Programma gite (ruolo «programma», proposte.js)
  return html`${sezioneFunzioni(imp)}
    <section id="area"><h2>Per tutta l’area</h2>
      <form method="post" action="/impostazioni">
        <input type="hidden" name="email_vista" value="1">
        <label class="spunta"><input type="checkbox" name="${SOSPESE}" value="1"${sospese(imp) ? crudo(" checked") : ""}> <span>Sospendi le e-mail<small>Partono solo verso gli amministratori, codice per entrare compreso: gli altri non possono entrare con un nuovo codice. Vale anche per noleggio e mercatino del sito.</small></span></label>
        <p class="nota">${sospese(imp) ? `Adesso le e-mail arrivano solo a: ${admin.map((p) => p.nome).join(", ")}. Se togli la spunta, appena salvi ricominciano a partire per tutti; quelle saltate non si recuperano.` : "Adesso le e-mail partono per tutti."}</p>
        ${ultima(imp[SOSPESE])}
        <label class="spunta"><input type="checkbox" name="${NOME}" value="1"${si ? crudo(" checked") : ""}> <span>Promemoria per le scadenze di formazione<small>${REGOLA_PROMEMORIA}</small></span></label>
        <p class="nota">${!n ? "In questo momento non c’è nessun promemoria da mandare." : si ? `In partenza da stanotte: ${quanti}.` : `Se li attivi adesso, da stanotte partono per ${quanti}.`}</p>
        ${ultima(imp[NOME])}
        <label class="spunta"><input type="checkbox" name="${PRATICHE}" value="1"${acceso(imp, PRATICHE) ? crudo(" checked") : ""}> <span>Promemoria per le pratiche in sospeso<small>${REGOLA_SOLLECITI}</small></span></label>
        ${ultima(imp[PRATICHE])}
        <p><button name="azione" value="area" class="primario">Salva</button></p>
      </form>
    </section>`;
}

// ------------------------------------------------------------------ avviso interno

const scritto = (imp) => imp.avviso ? JSON.parse(imp.avviso.valore) : {};

// quello da mostrare adesso, o null
export function avvisoAttivo(imp) {
  const a = scritto(imp);
  return a.testo && a.scadenza >= oggi() ? a : null;
}

export async function avvisoInterno(c) {
  const { request, imp } = c;
  if (request.method !== "POST") return paginaAvviso(c, scritto(imp));
  const f = await modulo(c);
  if (f.get("azione") === "togli") {
    await salva(c, "avviso", "{}");
    return vai("/gestione/avviso?ok=avviso_tolto");
  }
  const a = { testo: testo(f.get("testo"), MAX_AVVISO, true), scadenza: testo(f.get("scadenza"), 10), importante: f.get("importante") === "1" };
  if (!a.testo) throw new Errore("Scrivi il testo dell’avviso.");
  if (!dataValida(a.scadenza) || a.scadenza < oggi()) throw new Errore("Controlla l’ultimo giorno: non può essere passato.");
  await salva(c, "avviso", JSON.stringify(a));
  return vai("/gestione/avviso?ok=avviso");
}

function paginaAvviso(c, a) {
  const attivo = avvisoAttivo(c.imp);
  return pagina(c, "Avviso interno", html`
    <h1>Avviso interno</h1>
    <p class="lead">Compare in cima a tutte le pagine dell’area. Non parte nessuna e-mail.</p>
    <p class="data">${attivo ? `Adesso si vede, fino al ${dataCh(a.scadenza)} compreso.` : a.testo ? `Non si vede più: è scaduto il ${dataCh(a.scadenza)}.` : "Adesso non c’è nessun avviso."}</p>
    <form method="post" action="/gestione/avviso">
      <label>Testo <textarea name="testo" rows="4" required maxlength="${MAX_AVVISO}">${a.testo}</textarea></label>
      <p class="muted">Gli indirizzi che cominciano con https:// diventano link.</p>
      <label>Ultimo giorno in cui si vede <input type="date" name="scadenza" required min="${oggi()}" value="${attivo ? a.scadenza : piuGiorni(oggi(), AVVISO_PROPOSTO)}"></label>
      <label class="spunta"><input type="checkbox" name="importante" value="1"${a.importante ? crudo(" checked") : ""}> Importante: in rosso</label>
      <button class="primario">Pubblica</button>
    </form>
    ${a.testo ? html`
    <details class="elimina"><summary>Togli l’avviso…</summary>
      <form method="post" action="/gestione/avviso"><p>Sparisce subito, per tutti.</p><button name="azione" value="togli">Sì, togli</button></form>
    </details>` : ""}
    ${ultima(c.imp.avviso)}`);
}
