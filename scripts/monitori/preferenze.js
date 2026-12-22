// Area riservata: le impostazioni di ognuno («Impostazioni» nel menu personale, /impostazioni; chi ha il ruolo «amministrazione»
// vede in fondo anche quelle di tutta l'area, sezioneArea() di impostazioni.js). Quali e-mail ricevere (TIPI_MAIL in comune.js: di base tutte, la tabella
// `mail_spente` tiene solo quelle spente) e il calendario personale (calendario.js).

import { Errore, html, crudo, pagina, modulo, vai, tipiMail, mailSpente, haRuolo, aggiornaNoleggio } from "./comune.js";
import { salvaArea, sezioneArea } from "./impostazioni.js";
import { sezioneApp } from "./notifiche.js";
import { SCRIPT } from "./notifiche-browser.js";
import { notificheAttive } from "./push.js";
import { sezioneCalendario, cambiaCalendario } from "./calendario.js";

export async function preferenze(c) {
  const { env, io, imp, request } = c, app = notificheAttive(env), tipi = tipiMail(io, imp, app);
  const admin = haRuolo(io, "amministrazione");
  if (request.method === "POST") {
    const f = await modulo(c), azione = f.get("azione");
    if (azione === "area") {
      if (!admin) throw new Errore("Le impostazioni dell’area sono riservate all’amministrazione.", 403);
      return salvaArea(c, f);
    }
    if (azione !== "mail") return cambiaCalendario(c, azione);
    // si cambiano solo i tipi che la persona vede: gli altri restano come sono
    const spente = tipi.filter(([tipo]) => f.get(tipo) !== "1").map(([tipo]) => tipo);
    // il noleggio tiene la sua copia: prima quella, così se non risponde non resta niente a metà
    if (tipi.some(([tipo]) => tipo === "noleggio")) {
      await env.NOLEGGIO.silenzia(io.id, spente.includes("noleggio")).catch((e) => {
        console.log("noleggio", e.message);
        throw new Errore("Il servizio del noleggio non risponde: la scelta non è stata salvata. Riprova più tardi.", 503);
      });
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM mail_spente WHERE persona = ? AND tipo IN (SELECT value FROM json_each(?))").bind(io.id, JSON.stringify(tipi.map(([tipo]) => tipo))),
      ...spente.map((tipo) => env.DB.prepare("INSERT INTO mail_spente (persona, tipo) VALUES (?, ?)").bind(io.id, tipo)),
    ]);
    if (haRuolo(io, "materiale")) c.ctx.waitUntil(aggiornaNoleggio(env));
    return vai("/impostazioni?ok=preferenze");
  }
  const spente = await mailSpente(env, io.id);
  return pagina(c, "Le mie impostazioni", html`
    <h1>Le mie impostazioni</h1>
    <p class="lead">${app ? "App sul telefono, notifiche, e-mail e calendario." : "Quali e-mail ricevere e il calendario da mettere sul telefono."}</p>
    ${await sezioneApp(c)}
    <section id="email"><h2>${app ? "Cosa ricevere" : "E-mail"}</h2>
      <form method="post" action="/impostazioni">
        <p>Scegli ${app ? "quali notifiche o e-mail" : "quali e-mail"} ricevere. Quelle spente non arrivano più, ma tutto resta da vedere qui nell’area riservata.
          Il codice per entrare arriva sempre.</p>
        <fieldset class="scegli"><legend class="nascosto">E-mail da ricevere</legend>${tipi.map(([tipo, nome, spiega]) => html`
          <label class="spunta"><input type="checkbox" name="${tipo}" value="1"${spente.has(tipo) ? "" : crudo(" checked")}> <span>${nome}<small>${spiega}</small></span></label>`)}
        </fieldset>
        <button name="azione" value="mail" class="primario">Salva</button>
      </form>
    </section>
    ${await sezioneCalendario(c)}
    ${admin ? await sezioneArea(c) : ""}`, 200, app ? { script: SCRIPT, app } : {});
}
