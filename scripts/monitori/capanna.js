// Area riservata: l'accesso delle capanne. Chi entra con l'indirizzo di una capanna (colonna `capanna` di monitori, si dà in Accesso e
// ruoli) non è un capogita: vede solo l'avviso e i testi (PARTI in comune.js: guardiani e cucina) della sua capanna, con i moduli della redazione, che pubblicano subito.
// Tutto il resto dell'area è chiuso: passa solo quello che è scritto in instradaCapanna(), chiamata da worker.js prima di ogni altra pagina.

import { CAPANNE, partiCapanna, Errore, html, pagina, vai, oggi, dataCh } from "./comune.js";
import { leggiFile } from "./github.js";
import { redazione } from "./redazione.js";

export async function instradaCapanna(c) {
  const { url, request, io } = c, via = url.pathname, metodo = request.method;
  if (!Object.hasOwn(CAPANNE, io.capanna)) throw new Errore("Questo accesso non è collegato a una capanna: scrivi alla sezione.", 403);
  if (via === "/" && metodo === "GET") return inizio(c);
  // gli elenchi di tutte le capanne sono della redazione: chi pubblica o annulla torna alla sua pagina iniziale
  if (["/redazione", "/redazione/avvisi", "/redazione/capanne", `/redazione/capanne/${io.capanna}`].includes(via) && metodo === "GET") return vai("/");
  if (via === `/redazione/avvisi/${io.capanna}`) return redazione(c);
  const parti = Object.keys(partiCapanna(io.capanna));
  if (parti.some((p) => via === `/redazione/capanne/${io.capanna}/${p}`) || (parti.length && via === "/redazione/anteprima" && metodo === "POST")) return redazione(c);
  throw new Errore("Questa pagina non fa parte dell’accesso della capanna.", 403);
}

async function inizio(c) {
  const k = c.io.capanna, parti = Object.entries(partiCapanna(k));
  // se GitHub non risponde la pagina si apre lo stesso, senza lo stato dell'avviso
  const letti = await leggiFile(c.env, [`data/avvisi-capanne/${k}.json`]).catch((e) => { console.log("capanna", e.message); return null; });
  const d = letti && letti[0] ? letti[0].dati : {}, t = (d.testo || "").trim(), fino = (d.scadenza || "").slice(0, 10), scaduto = fino && fino < oggi();
  return pagina(c, "Inizio", html`
    <h1>${CAPANNE[k]}</h1>
    <p class="lead">Da qui cambi ${parti.length ? "l’avviso e i testi" : "l’avviso"} sulla <a href="${c.env.SITO}${k}.html" target="_blank" rel="noopener">pagina della capanna</a>. Quello che pubblichi è online in pochi minuti e si traduce da solo.</p>
    ${letti ? html`<section class="piena"><h2>Avviso di adesso</h2>
      ${t ? html`<p class="testo">${t}</p><p><span class="stato${scaduto ? "" : " stato--da_pagare"}">${scaduto ? "Scaduto: sul sito non si vede" : fino ? `Sul sito fino al ${dataCh(fino)}` : "Sul sito"}</span></p>` : html`<p class="muted">Nessun avviso sul sito.</p>`}
    </section>` : ""}
    <section class="piena"><h2>Cosa vuoi fare?</h2>
      <ul class="schede">
        <li><a href="/redazione/avvisi/${k}"><strong>Avviso</strong><span>Aperture, lavori, sentieri chiusi: si vede sotto la foto della capanna.</span></a></li>
        ${parti.map(([p, [nome, spiega]]) => html`<li><a href="/redazione/capanne/${k}/${p}"><strong>${nome}</strong><span>${spiega}</span></a></li>`)}
      </ul>
    </section>
    <p class="muted">Contatti, tariffe e prenotazioni li cambia la sezione: scrivi a <a href="mailto:${c.env.MAIL_AIUTO}">${c.env.MAIL_AIUTO}</a>.</p>`);
}
