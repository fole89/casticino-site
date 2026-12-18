// Area riservata: impostazioni e avviso interno, la barra in cima a tutte le pagine (ruolo «amministrazione»).
// Stanno tutti e due nella tabella «impostazioni», una riga per nome: si leggono a ogni pagina con leggiImpostazioni().

import { Errore, html, crudo, pagina, modulo, vai, testo, oggi, piuGiorni, dataCh, dataValida, giorno } from "./comune.js";
import { daRicordare, REGOLA_PROMEMORIA } from "./formazione.js";
import { REGOLA_SOLLECITI } from "./solleciti.js";

// le spunte: nome nella tabella, titolo, spiegazione
const PROPOSTE = "Accesa, i capigita vedono «Proposte programma»: il calendario del prossimo programma e il modulo per proporre le loro gite, " +
  "che vanno nel database di cas-calendario (anno e chiusura dell’inserimento si impostano là). Spenta, la voce sparisce.";

const MAX_AVVISO = 500;
const AVVISO_PROPOSTO = 14;      // giorni: l'ultimo giorno proposto per un avviso nuovo

export async function leggiImpostazioni(env) {
  const { results } = await env.DB.prepare("SELECT * FROM impostazioni").all();
  return Object.fromEntries(results.map((r) => [r.nome, r]));
}

// una spunta mai toccata è spenta
export const acceso = (imp, nome) => !!imp[nome] && imp[nome].valore === "1";

const salva = ({ env, io }, nome, valore) => env.DB.prepare(
  `INSERT INTO impostazioni (nome, valore, chi, aggiornata) VALUES (?, ?, ?, ?)
   ON CONFLICT (nome) DO UPDATE SET valore = excluded.valore, chi = excluded.chi, aggiornata = excluded.aggiornata`
).bind(nome, valore, io.nome, new Date().toISOString()).run();

const ultima = (r) => r ? html`<p class="muted">Ultima modifica: ${r.chi}, ${giorno(r.aggiornata)}</p>` : "";

// ------------------------------------------------------------------ impostazioni

export async function impostazioni(c) {
  const { request, env, imp } = c, nome = "promemoria_formazione", pratiche = "promemoria_pratiche", proposte = "proposte_gite";
  if (request.method === "POST") {
    const f = await modulo(c);
    // si salva solo quello che è cambiato, così «Ultima modifica» resta giusta per ognuna
    for (const k of [nome, pratiche, proposte]) {
      const v = f.get(k) === "1" ? "1" : "0";
      if (v !== (acceso(imp, k) ? "1" : "0")) await salva(c, k, v);
    }
    return vai("/gestione/impostazioni?ok=impostazioni");
  }
  const si = acceso(imp, nome), n = (await daRicordare(env)).length;
  const quanti = n === 1 ? "1 persona" : `${n} persone`;
  // due sezioni con il titolo a sinistra, un modulo solo: le caselle di «Funzioni» e «Salva» gli appartengono con form="impostazioni"
  return pagina(c, "Impostazioni dell’area", html`
    <h1>Impostazioni dell’area</h1>
    <section><h2>E-mail automatiche</h2>
      <form method="post" action="/gestione/impostazioni" id="impostazioni">
        <label class="spunta"><input type="checkbox" name="${nome}" value="1"${si ? crudo(" checked") : ""}> <span>Promemoria per le scadenze di formazione<small>${REGOLA_PROMEMORIA}</small></span></label>
        <p class="nota">${!n ? "In questo momento non c’è nessun promemoria da mandare." : si ? `In partenza da stanotte: ${quanti}.` : `Se li attivi adesso, da stanotte partono per ${quanti}.`}</p>
        ${ultima(imp[nome])}
        <label class="spunta"><input type="checkbox" name="${pratiche}" value="1"${acceso(imp, pratiche) ? crudo(" checked") : ""}> <span>Promemoria per le pratiche in sospeso<small>${REGOLA_SOLLECITI}</small></span></label>
        ${ultima(imp[pratiche])}
      </form>
    </section>
    <section><h2>Funzioni</h2>
      <label class="spunta"><input type="checkbox" name="${proposte}" value="1" form="impostazioni"${acceso(imp, proposte) ? crudo(" checked") : ""}> <span>Programma gite e proposte<small>${PROPOSTE}${env.NEON_URL ? "" : " Manca il segreto NEON_URL: per ora non funzionerebbe."}</small></span></label>
      ${ultima(imp[proposte])}
      <p><button class="primario" form="impostazioni">Salva</button></p>
    </section>`);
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
    <p class="lead">Compare in cima a tutte le pagine dell’area riservata, solo per chi è entrato. Non parte nessuna e-mail.</p>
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
