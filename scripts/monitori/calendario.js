// Area riservata: calendario personale (nelle «Impostazioni» di ognuno, preferenze.js) da abbonare nel telefono o nel computer (formato iCalendar). Ognuno ha un indirizzo segreto,
// senza accesso: chi lo conosce vede solo quel calendario, niente altro. Si può cambiare o spegnere quando si vuole.
// Dentro: le gite del programma guidate come capogita o co-capogita (programma.js), i termini della quota d'iscrizione (tasse.js,
// solo per chi la vede) e le scadenze delle qualifiche (formazione.js). Il gettone resta in chiaro nel database perché la pagina
// possa mostrare di nuovo l'indirizzo: apre solo date di gite e di corsi.

import { Errore, html, vai, oggi, piuGiorni, casuale, dataCh } from "./comune.js";
import { gitePersona, chiave } from "./programma.js";
import { gite, fatta, termine, mia, vede as vedeQuota } from "./tasse.js";
import { mieScadenze } from "./formazione.js";

const PASSATO = 365;   // giorni: quanto indietro si mostrano le gite
const DROPTOUR = "https://ssl.dropnet.ch/casticino/gite/index.php?page=detail&touren_nummer=";

const indirizzo = (c, gettone) => `${c.url.origin}/calendario/${gettone}.ics`;

// ------------------------------------------------------------------ nelle impostazioni personali (preferenze.js)

// i pulsanti della sezione: crea (o rifà) l'indirizzo, o lo toglie
export async function cambiaCalendario({ env, io }, azione) {
  if (azione === "crea") await env.DB.prepare("INSERT INTO calendari (persona, gettone, creato) VALUES (?, ?, ?) ON CONFLICT (persona) DO UPDATE SET gettone = excluded.gettone, creato = excluded.creato")
    .bind(io.id, casuale(), new Date().toISOString()).run();
  else if (azione === "togli") await env.DB.prepare("DELETE FROM calendari WHERE persona = ?").bind(io.id).run();
  else throw new Errore("Azione non prevista.");
  return vai(`/impostazioni?ok=${azione === "crea" ? "calendario" : "calendario_tolto"}`);
}

export async function sezioneCalendario(c) {
  const { env, io } = c;
  const r = await env.DB.prepare("SELECT gettone, creato FROM calendari WHERE persona = ?").bind(io.id).first();
  const link = r && indirizzo(c, r.gettone), webcal = link && link.replace(/^https:/, "webcal:");
  const spiega = html`<p>Le tue gite del programma, i termini della quota d’iscrizione e le scadenze delle tue qualifiche, nel calendario del telefono o del computer. Si aggiorna da solo.</p>`;
  return r ? html`
    <section id="calendario"><h2>Calendario</h2>
      ${spiega}
      <label>Indirizzo del calendario <input readonly value="${link}"></label>
      <p><a class="bottone" href="${webcal}">Aggiungi al calendario</a> <a class="bottone" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}">Google Calendar</a></p>
      <p class="muted">«Aggiungi al calendario» apre il calendario di iPhone, Mac o Outlook. Con Google Calendar si aggiunge dal computer e poi compare anche sul telefono.
        Altrimenti copia l’indirizzo e aggiungilo come «calendario da internet» o «abbonamento». I calendari lo rileggono da soli, di solito qualche volta al giorno.</p>
      <p class="muted">Creato il ${dataCh(r.creato.slice(0, 10))}. L’indirizzo è segreto: chi lo conosce vede il calendario senza entrare nell’area.</p>
    </section>
    <section><h2>Cambiarlo o spegnerlo</h2>
      <form method="post" action="/impostazioni"><button name="azione" value="crea">Crea un indirizzo nuovo</button></form>
      <p class="muted">Quello di adesso smette di funzionare: dovrai aggiungere di nuovo il calendario.</p>
      <details class="elimina"><summary>Spegni il calendario…</summary>
        <form method="post" action="/impostazioni"><p>L’indirizzo smette di funzionare. Toglilo anche dal tuo calendario.</p><button name="azione" value="togli">Sì, spegni</button></form>
      </details>
    </section>` : html`
    <section id="calendario"><h2>Calendario</h2>
      ${spiega}
      <form method="post" action="/impostazioni"><button name="azione" value="crea" class="primario">Crea il mio calendario</button></form>
    </section>`;
}

// ------------------------------------------------------------------ il file .ics, senza accesso

export async function calendarioIcs({ env }, gettone) {
  const p = await env.DB.prepare("SELECT m.id, m.nome, m.ruoli FROM calendari k JOIN monitori m ON m.id = k.persona WHERE k.gettone = ? AND m.attivo = 1").bind(gettone).first();
  if (!p) return new Response("Calendario non trovato.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const adesso = oggi(), eventi = [];

  for (const g of await gitePersona(env, p, piuGiorni(adesso, -PASSATO))) {
    const altri = g.capigita.filter((n) => chiave(n) !== chiave(p.nome));
    eventi.push({ uid: `gita-${g.id}`, dal: g.dal, al: g.al || g.dal, titolo: g.titolo, annullato: !!g.annullata,
      testo: altri.length ? `Con ${altri.join(", ")}` : "", url: `${DROPTOUR}${g.id}` });
  }
  if (vedeQuota(p)) {
    const aperte = (await gite(env, "stato = 'attesa' OR (stato = 'dichiarata' AND versamento IS NULL AND importo > 0)"))
      .filter((x) => fatta(x) && (x.stato === "attesa" ? mia(p, x) : x.persona === p.id));
    for (const [entro, sue] of Map.groupBy(aperte, termine)) {
      eventi.push({ uid: `quota-${p.id}-${entro}`, dal: entro, al: entro, titolo: "Quota d’iscrizione: termine per dichiarare e versare",
        testo: sue.map((x) => `- ${x.titolo}`).join("\n"), url: new URL("/quota", env.AREA).href });
    }
  }
  for (const x of await mieScadenze(env, p)) {
    eventi.push({ uid: `scadenza-${p.id}-${chiave(x.titolo).replace(/ /g, "-")}-${x.scade}`, dal: x.scade, al: x.scade, titolo: `Scade: ${x.titolo}`,
      testo: x.rinnovo ? "Hai già chiesto un corso che la rinnova." : "Serve un aggiornamento.", url: new URL("/formazione", env.AREA).href });
  }
  return new Response(ics(`CAS Ticino – ${p.nome}`, eventi), { headers: {
    "content-type": "text/calendar; charset=utf-8", "content-disposition": 'inline; filename="cas-ticino.ics"',
  } });
}

// ------------------------------------------------------------------ formato iCalendar (RFC 5545): eventi di tutta la giornata

const scappa = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const giorno = (d) => d.replace(/-/g, "");

// righe di al massimo 75 byte: le successive cominciano con uno spazio
function piega(riga) {
  const enc = new TextEncoder(), parti = [];
  let pezzo = "", byte = 0;
  for (const ch of riga) {
    const n = enc.encode(ch).length;
    if (byte + n > (parti.length ? 74 : 75)) { parti.push(pezzo); pezzo = ""; byte = 0; }
    pezzo += ch; byte += n;
  }
  parti.push(pezzo);
  return parti.join("\r\n ");
}

function ics(nome, eventi) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const righe = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CAS Ticino//Area riservata//IT", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${scappa(nome)}`, "X-WR-TIMEZONE:Europe/Zurich", "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H"];
  for (const e of eventi) {
    righe.push("BEGIN:VEVENT", `UID:${e.uid}@casticino.ch`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${giorno(e.dal)}`,
      `DTEND;VALUE=DATE:${giorno(piuGiorni(e.al, 1))}`, `SUMMARY:${scappa(e.annullato ? `${e.titolo} (annullata)` : e.titolo)}`,
      ...(e.testo ? [`DESCRIPTION:${scappa(e.testo)}`] : []), ...(e.url ? [`URL:${e.url}`] : []),
      `STATUS:${e.annullato ? "CANCELLED" : "CONFIRMED"}`, "TRANSP:TRANSPARENT", "END:VEVENT");
  }
  righe.push("END:VCALENDAR");
  return righe.map(piega).join("\r\n") + "\r\n";
}
