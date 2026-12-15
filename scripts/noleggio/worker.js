// Richieste di noleggio materiale (noleggio.html e de/, fr/, en/): Cloudflare Worker con database D1.
// La pagina chiede qui la disponibilità per le date scelte e invia le richieste; il responsabile le gestisce
// nell'area riservata (scripts/monitori/noleggio.js), attraverso la classe Gestione. I dati personali restano solo qui, mai nel repository.
// Istruzioni per attivarlo: LEGGIMI.md nella stessa cartella; tabella del database: schema.sql.
//
// Variabili (wrangler.toml › [vars]):
//   ALLOWED_ORIGINS  indirizzi del sito che possono usare il servizio, separati da virgola
//   INVENTARIO_URL   data/noleggio-inventario.json pubblicato (quantità, taglie, set, prezzi)
//   MAIL_GESTORE     chi riceve le nuove richieste
//   MAIL_MITTENTE    mittente delle e-mail (verificato su Brevo)
//   GESTIONE         pagina di gestione nell'area riservata, per il link nell'e-mail al responsabile
// Segreti (npx wrangler secret put …):
//   BREVO_API_KEY    chiave API di Brevo per le e-mail (senza: niente e-mail, le richieste si salvano lo stesso)
//   TURNSTILE_SECRET chiave segreta di Cloudflare Turnstile (protezione dai programmi automatici)

import { WorkerEntrypoint } from "cloudflare:workers";

const ATTIVI = ["attesa", "confermata", "ritirata"];   // stati che occupano il materiale
const MAX_GIORNI = 30;       // durata massima di un noleggio
const MAX_ANTICIPO = 365;    // quanto in là si può prenotare (giorni)
const CONSERVA_MESI = 12;    // le richieste si cancellano 12 mesi dopo la fine del noleggio
const SCADE_GIORNI = 7;      // una richiesta non confermata entro una settimana scade e libera il materiale
const STATI = {
  attesa: "Da confermare", confermata: "Confermata", ritirata: "Ritirata",
  riconsegnata: "Riconsegnata", rifiutata: "Rifiutata", annullata: "Annullata", scaduta: "Scaduta",
};
// azione → [stati di partenza, nuovo stato, e-mail al socio]
const AZIONI = {
  conferma: [["attesa"], "confermata", "confermata"],
  rifiuta: [["attesa"], "rifiutata", "rifiutata"],
  ritira: [["confermata"], "ritirata", null],
  riconsegna: [["ritirata"], "riconsegnata", null],
  annulla: [["attesa", "confermata"], "annullata", "annullata"],
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/admin" || url.pathname === "/admin/") return Response.redirect(env.GESTIONE, 302);   // vecchio indirizzo
      if (request.method === "OPTIONS") return cors(request, env, new Response(null, { status: 204 }));
      if (url.pathname === "/disponibilita" && request.method === "GET") return cors(request, env, await disponibilita(env, url));
      if (url.pathname === "/richiesta" && request.method === "POST") return cors(request, env, await richiesta(request, env, ctx));
      return new Response("Noleggio materiale CAS Ticino.", { status: 404 });
    } catch (e) {
      console.log("errore", e && e.stack || e);
      return cors(request, env, json({ errore: "interno" }, 500));
    }
  },

  // ogni notte: scadono le richieste non confermate da più di SCADE_GIORNI giorni (e-mail al socio),
  // poi via le richieste finite da più di CONSERVA_MESI mesi
  async scheduled(event, env, ctx) {
    const ora = new Date(), limite = new Date(ora.getTime() - SCADE_GIORNI * 864e5).toISOString();
    const { results } = await env.DB.prepare("SELECT * FROM richieste WHERE stato = 'attesa' AND creata < ?").bind(limite).all();
    for (const r of results) {
      const nota = `${r.nota_gestore ? r.nota_gestore + "\n" : ""}${dataCh(oggi())} Scaduta: non confermata entro ${SCADE_GIORNI} giorni`;
      await env.DB.prepare("UPDATE richieste SET stato = 'scaduta', aggiornata = ?, nota_gestore = ? WHERE id = ? AND stato = 'attesa'")
        .bind(ora.toISOString(), nota, r.id).run();
      ctx.waitUntil(mail(env, r.email, r.nome, (TESTI[r.lingua] || TESTI.it).oggetto("scaduta"),
        mailSocio({ ...r, righe: JSON.parse(r.righe) }, "scaduta", ""), env.MAIL_GESTORE));
    }
    await env.DB.prepare("DELETE FROM richieste WHERE al < date('now', ?)").bind(`-${CONSERVA_MESI} months`).run();
  },
};

// ------------------------------------------------------------------ inventario

let cacheInv = null;

// articoli per id: { id, nome, de, en, prezzo, gruppo, taglie: {taglia: n} | null, quantita, set: [id] | null }
async function inventario(env) {
  if (cacheInv && Date.now() - cacheInv.quando < 5 * 60 * 1000) return cacheInv.articoli;
  // in cache solo le risposte riuscite: un errore (es. file non ancora pubblicato) non deve restare per 5 minuti
  const r = await fetch(env.INVENTARIO_URL, { cf: { cacheTtlByStatus: { "200-299": 300, "300-599": 0 } } });
  if (!r.ok) throw new Error(`inventario: ${r.status}`);
  const dati = await r.json();
  const articoli = {};
  for (const g of dati.gruppi || []) {
    for (const a of g.articoli || []) {
      articoli[a.id] = { ...a, gruppo: g.gruppo, taglie: a.taglie || null, set: a.set || null, quantita: Number(a.quantita) || 0 };
    }
  }
  cacheInv = { quando: Date.now(), articoli };
  return articoli;
}

// pezzi a magazzino: "casco" → 6, "imbracatura:M" → 3 (i set non hanno pezzi propri)
function totali(inv) {
  const t = {};
  for (const a of Object.values(inv)) {
    if (a.set) continue;
    if (a.taglie) for (const [tg, n] of Object.entries(a.taglie)) t[`${a.id}:${tg}`] = Number(n) || 0;
    else t[a.id] = a.quantita;
  }
  return t;
}

// pezzi usati da una riga della richiesta
function pezziRiga(inv, riga) {
  const a = inv[riga.articolo];
  if (a.set) return Object.fromEntries(a.set.map((id) => [id, riga.quantita]));
  return { [a.taglie ? `${a.id}:${riga.taglia}` : a.id]: riga.quantita };
}

// per ogni pezzo, il massimo già occupato in un giorno del periodo
async function occupati(env, dal, al) {
  const { results } = await env.DB.prepare(
    `SELECT dal, al, pezzi FROM richieste WHERE stato IN (${ATTIVI.map(() => "?").join(",")}) AND dal <= ? AND al >= ?`
  ).bind(...ATTIVI, al, dal).all();
  const giorni = elencoGiorni(dal, al);
  const perGiorno = giorni.map(() => ({}));
  for (const r of results) {
    const pezzi = JSON.parse(r.pezzi);
    giorni.forEach((g, i) => {
      if (g < r.dal || g > r.al) return;
      for (const [k, n] of Object.entries(pezzi)) perGiorno[i][k] = (perGiorno[i][k] || 0) + n;
    });
  }
  const max = {};
  for (const giorno of perGiorno) for (const [k, n] of Object.entries(giorno)) max[k] = Math.max(max[k] || 0, n);
  return max;
}

// disponibilità per articolo (e per taglia): chiave → [a magazzino, liberi]
async function calcolaLiberi(env, dal, al) {
  const inv = await inventario(env);
  const tot = totali(inv);
  const occ = await occupati(env, dal, al);
  const pezzi = {};
  for (const [k, n] of Object.entries(tot)) pezzi[k] = [n, Math.max(0, n - (occ[k] || 0))];
  const disp = { ...pezzi };
  for (const a of Object.values(inv)) {
    if (!a.set) continue;
    const parti = a.set.map((id) => pezzi[id] || [0, 0]);
    disp[a.id] = [Math.min(...parti.map((p) => p[0])), Math.min(...parti.map((p) => p[1]))];
  }
  return { inv, disp, pezzi };
}

// ------------------------------------------------------------------ servizio pubblico

async function disponibilita(env, url) {
  const periodo = controllaDate(url.searchParams.get("dal"), url.searchParams.get("al"));
  if (periodo.errore) return json(periodo, 400);
  const { disp } = await calcolaLiberi(env, periodo.dal, periodo.al);
  return json({ dal: periodo.dal, al: periodo.al, giorni: periodo.giorni, disponibili: disp });
}

async function richiesta(request, env, ctx) {
  let d;
  try { d = await request.json(); } catch { return json({ errore: "dati" }, 400); }
  const periodo = controllaDate(d.dal, d.al);
  if (periodo.errore) return json(periodo, 400);

  const nome = testo(d.nome, 100), email = testo(d.email, 200).toLowerCase(), telefono = testo(d.telefono, 40);
  const note = testo(d.note, 2000, true), lingua = ["it", "de", "fr", "en"].includes(d.lingua) ? d.lingua : "it";
  if (nome.length < 3 || /https?:|www\.|[@/<>]/i.test(nome)) return json({ errore: "nome" }, 400);
  if (!/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email)) return json({ errore: "email" }, 400);
  if (!/^[+0-9 ()./-]{7,40}$/.test(telefono)) return json({ errore: "telefono" }, 400);

  if (!(await turnstile(env, d.token, request.headers.get("CF-Connecting-IP")))) return json({ errore: "verifica" }, 403);

  const { inv, disp, pezzi: liberiPezzi } = await calcolaLiberi(env, periodo.dal, periodo.al);
  const righe = [];
  for (const r of Array.isArray(d.righe) ? d.righe.slice(0, 40) : []) {
    const a = inv[r && r.articolo], q = Number(r && r.quantita);
    if (!a || !Number.isInteger(q) || q < 1) return json({ errore: "materiale" }, 400);   // il massimo lo dà la disponibilità
    const taglia = a.taglie ? String(r.taglia || "") : null;
    if (a.taglie && !(taglia in a.taglie)) return json({ errore: "materiale" }, 400);
    if (righe.some((x) => x.articolo === a.id && x.taglia === taglia)) return json({ errore: "materiale" }, 400);
    righe.push({ articolo: a.id, taglia, quantita: q, nome: a.nome, de: a.de, fr: a.fr, en: a.en, prezzo: Number(a.prezzo) || 0 });
  }
  if (!righe.length) return json({ errore: "materiale" }, 400);

  // tutti i pezzi chiesti (un set usa anche i pezzi singoli) devono essere liberi
  const pezzi = {};
  for (const r of righe) for (const [k, n] of Object.entries(pezziRiga(inv, r))) pezzi[k] = (pezzi[k] || 0) + n;
  const esauriti = righe.filter((r) => {
    const own = pezziRiga(inv, r);
    return Object.keys(own).some((k) => pezzi[k] > (liberiPezzi[k] || [0, 0])[1]);
  }).map((r) => (r.taglia ? `${r.articolo}:${r.taglia}` : r.articolo));
  if (esauriti.length) return json({ errore: "esaurito", articoli: esauriti, disponibili: disp }, 409);

  const totale = righe.reduce((s, r) => s + r.prezzo * r.quantita, 0) * periodo.giorni;
  const ora = new Date().toISOString();
  const res = await env.DB.prepare(
    `INSERT INTO richieste (creata, aggiornata, dal, al, stato, nome, email, telefono, note, lingua, righe, pezzi, totale)
     VALUES (?, ?, ?, ?, 'attesa', ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(ora, ora, periodo.dal, periodo.al, nome, email, telefono, note, lingua,
    JSON.stringify(righe), JSON.stringify(pezzi), totale).run();
  const r = { id: res.meta.last_row_id, dal: periodo.dal, al: periodo.al, nome, email, telefono, note, lingua, righe, totale };

  ctx.waitUntil(Promise.all([
    mail(env, env.MAIL_GESTORE, "Responsabile noleggio", `Noleggio: nuova richiesta n. ${r.id} di ${nome}`,
      mailGestore(r, env.GESTIONE), email),
    mail(env, email, nome, TESTI[lingua].oggetto("ricevuta"), mailSocio(r, "ricevuta", ""), env.MAIL_GESTORE),
  ]));
  return json({ ok: true, numero: r.id, totale });
}

async function turnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET || typeof token !== "string" || !token) return false;
  const corpo = new FormData();
  corpo.append("secret", env.TURNSTILE_SECRET);
  corpo.append("response", token);
  if (ip) corpo.append("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: corpo });
  return r.ok && (await r.json()).success === true;
}

// ------------------------------------------------------------------ e-mail (Brevo)

async function mail(env, a, nome, oggetto, corpo, rispondiA) {
  if (!env.BREVO_API_KEY || !env.MAIL_MITTENTE || !a) return;
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "CAS Ticino – Noleggio materiale", email: env.MAIL_MITTENTE },
      to: [{ email: a, name: nome }],
      ...(rispondiA ? { replyTo: { email: rispondiA } } : {}),
      subject: oggetto,
      textContent: corpo,
    }),
  });
  if (!r.ok) console.log("e-mail non inviata", r.status, await r.text());
}

const TESTI = {
  it: {
    oggetto: (tipo) => ({ ricevuta: "Richiesta di noleggio ricevuta", confermata: "Noleggio confermato",
      rifiutata: "Noleggio: richiesta non accolta", annullata: "Noleggio annullato", scaduta: "Noleggio: richiesta scaduta" })[tipo],
    saluto: (nome) => `Ciao ${nome},`,
    apertura: {
      ricevuta: "abbiamo ricevuto la tua richiesta di noleggio. Ti scriviamo appena l’abbiamo controllata: la richiesta vale solo con la nostra conferma.",
      confermata: "la tua richiesta di noleggio è confermata.",
      rifiutata: "purtroppo non possiamo accogliere la tua richiesta di noleggio.",
      annullata: "il tuo noleggio è stato annullato.",
      scaduta: "non siamo riusciti a confermare la tua richiesta di noleggio entro una settimana, quindi è scaduta e il materiale non è riservato. Se ti serve ancora, invia una nuova richiesta dal sito.",
    },
    messaggio: "Messaggio del responsabile",
    periodo: (dal, al, g) => `Dal ${dal} al ${al} (${g} ${g === 1 ? "giorno" : "giorni"})`,
    totale: (t) => `Totale indicativo: Fr. ${t}.–, da pagare alla riconsegna in contanti o con TWINT.`,
    luogo: "Ritiro e riconsegna al magazzino di Manno.",
    rispondi: "Per domande rispondi a questa e-mail.",
    firma: "CAS Ticino, noleggio materiale",
  },
  de: {
    oggetto: (tipo) => ({ ricevuta: "Mietanfrage erhalten", confermata: "Miete bestätigt",
      rifiutata: "Miete: Anfrage nicht möglich", annullata: "Miete storniert", scaduta: "Miete: Anfrage abgelaufen" })[tipo],
    saluto: (nome) => `Hallo ${nome}`,
    apertura: {
      ricevuta: "Wir haben Ihre Mietanfrage erhalten. Wir melden uns, sobald wir sie geprüft haben: Die Anfrage gilt erst mit unserer Bestätigung.",
      confermata: "Ihre Mietanfrage ist bestätigt.",
      rifiutata: "Leider können wir Ihre Mietanfrage nicht annehmen.",
      annullata: "Ihre Miete wurde storniert.",
      scaduta: "Wir konnten Ihre Mietanfrage nicht innerhalb einer Woche bestätigen. Sie ist deshalb abgelaufen und das Material ist nicht reserviert. Falls Sie es noch brauchen, senden Sie bitte eine neue Anfrage über die Website.",
    },
    messaggio: "Nachricht der Materialvermietung",
    periodo: (dal, al, g) => `Vom ${dal} bis ${al} (${g} ${g === 1 ? "Tag" : "Tage"})`,
    totale: (t) => `Total ungefähr: Fr. ${t}.–, zu bezahlen bei der Rückgabe, bar oder mit TWINT.`,
    luogo: "Abholung und Rückgabe im Lager in Manno.",
    rispondi: "Für Fragen antworten Sie auf diese E-Mail.",
    firma: "SAC Sektion Ticino, Materialvermietung",
  },
  fr: {
    oggetto: (tipo) => ({ ricevuta: "Demande de location reçue", confermata: "Location confirmée",
      rifiutata: "Location : demande refusée", annullata: "Location annulée", scaduta: "Location : demande expirée" })[tipo],
    saluto: (nome) => `Bonjour ${nome},`,
    apertura: {
      ricevuta: "nous avons bien reçu votre demande de location. Nous vous écrivons dès que nous l’avons vérifiée : la demande n’est valable qu’avec notre confirmation.",
      confermata: "votre demande de location est confirmée.",
      rifiutata: "nous ne pouvons malheureusement pas accepter votre demande de location.",
      annullata: "votre location a été annulée.",
      scaduta: "nous n’avons pas pu confirmer votre demande de location dans un délai d’une semaine : elle a donc expiré et le matériel n’est pas réservé. Si vous en avez encore besoin, envoyez une nouvelle demande depuis le site.",
    },
    messaggio: "Message du responsable de la location",
    periodo: (dal, al, g) => `Du ${dal} au ${al} (${g} ${g === 1 ? "jour" : "jours"})`,
    totale: (t) => `Total indicatif : Fr. ${t}.–, à payer au retour en espèces ou par TWINT.`,
    luogo: "Retrait et retour au dépôt de Manno.",
    rispondi: "Pour toute question, répondez à cet e-mail.",
    firma: "CAS Ticino, location de matériel",
  },
  en: {
    oggetto: (tipo) => ({ ricevuta: "Hire request received", confermata: "Hire confirmed",
      rifiutata: "Hire: request declined", annullata: "Hire cancelled", scaduta: "Hire: request expired" })[tipo],
    saluto: (nome) => `Hello ${nome},`,
    apertura: {
      ricevuta: "we have received your hire request. We will write to you as soon as we have checked it: the request only stands once we confirm it.",
      confermata: "your hire request is confirmed.",
      rifiutata: "unfortunately we cannot accept your hire request.",
      annullata: "your hire has been cancelled.",
      scaduta: "we were unable to confirm your hire request within a week, so it has expired and the equipment is not reserved. If you still need it, please send a new request from the website.",
    },
    messaggio: "Message from the equipment manager",
    periodo: (dal, al, g) => `From ${dal} to ${al} (${g} ${g === 1 ? "day" : "days"})`,
    totale: (t) => `Approximate total: CHF ${t}, payable on return in cash or by TWINT.`,
    luogo: "Pick-up and return at the store in Manno.",
    rispondi: "If you have any questions, reply to this e-mail.",
    firma: "SAC Ticino Section, equipment hire",
  },
};

function elencoRighe(r, lingua) {
  return r.righe.map((x) => `${x.quantita} × ${(lingua !== "it" && x[lingua]) || x.nome}${x.taglia ? ` (${x.taglia})` : ""}`).join("\n");
}

function mailSocio(r, tipo, messaggio) {
  const T = TESTI[r.lingua] || TESTI.it;
  const g = elencoGiorni(r.dal, r.al).length;
  return [
    T.saluto(r.nome), "", T.apertura[tipo], "",
    ...(messaggio ? [`${T.messaggio}:`, messaggio, ""] : []),
    T.periodo(dataCh(r.dal), dataCh(r.al), g), "", elencoRighe(r, r.lingua), "",
    ...(tipo === "ricevuta" || tipo === "confermata" ? [T.totale(r.totale), T.luogo, ""] : []),
    T.rispondi, "", T.firma,
  ].join("\n");
}

function mailGestore(r, indirizzoAdmin) {
  const g = elencoGiorni(r.dal, r.al).length;
  return [
    `Nuova richiesta di noleggio n. ${r.id}`, "",
    `Dal ${dataCh(r.dal)} al ${dataCh(r.al)} (${g} ${g === 1 ? "giorno" : "giorni"})`, "",
    elencoRighe(r, "it"), "", `Totale indicativo: Fr. ${r.totale}.–`, "",
    `${r.nome}`, r.email, r.telefono, ...(r.note ? ["", "Note:", r.note] : []), "",
    "Rispondendo a questa e-mail scrivi direttamente a chi ha fatto la richiesta.",
    `Per confermarla o rifiutarla: ${indirizzoAdmin}`,
  ].join("\n");
}

// ------------------------------------------------------------------ gestione

// Usata solo dall'area riservata (scripts/monitori/noleggio.js), che controlla chi è collegato e il suo ruolo: è un
// collegamento interno tra i due servizi, nessun indirizzo pubblico porta qui.
const VISTE = {
  attesa: [["attesa"], "dal, id"],
  corso: [["confermata", "ritirata"], "dal, id"],
  concluse: [["riconsegnata", "rifiutata", "annullata", "scaduta"], "dal DESC, id DESC"],
};

export class Gestione extends WorkerEntrypoint {
  async daConfermare() {
    return (await this.env.DB.prepare("SELECT COUNT(*) AS n FROM richieste WHERE stato = 'attesa'").first()).n;
  }

  // controllo «non sono un robot» per il modulo del mercatino (scripts/monitori/annunci.js): la chiave sta solo qui
  async umano(token, ip) { return turnstile(this.env, token, ip); }

  async elenco(vista) {
    const [stati, ordine] = VISTE[vista];
    const [richieste, conti] = await this.env.DB.batch([
      this.env.DB.prepare(`SELECT * FROM richieste WHERE stato IN (${stati.map(() => "?").join(",")}) ORDER BY ${ordine} LIMIT 200`).bind(...stati),
      this.env.DB.prepare("SELECT stato, COUNT(*) AS n FROM richieste GROUP BY stato"),
    ]);
    return {
      richieste: richieste.results.map(({ pezzi, ...r }) => ({ ...r, righe: JSON.parse(r.righe) })),
      conti: Object.fromEntries(conti.results.map((c) => [c.stato, c.n])),
    };
  }

  // chi: nome di chi l'ha fatto, resta nella richiesta con la data. { errore } se non si può
  async cambia(id, nome, messaggio, chi) {
    const { env, ctx } = this;
    const r = await env.DB.prepare("SELECT * FROM richieste WHERE id = ?").bind(id).first();
    if (!r) return { errore: "Richiesta non trovata: forse è già stata eliminata." };
    if (nome === "elimina") {
      if (ATTIVI.includes(r.stato)) return { errore: "Prima annulla o chiudi la richiesta." };
      await env.DB.prepare("DELETE FROM richieste WHERE id = ?").bind(id).run();
      return {};
    }
    if (!Object.hasOwn(AZIONI, nome)) return { errore: "Azione non prevista." };
    const [da, nuovo, tipoMail] = AZIONI[nome], giaCambiata = { errore: `La richiesta n. ${id} è già cambiata: ora è «${STATI[r.stato]}».` };
    if (!da.includes(r.stato)) return giaCambiata;
    const nota = `${r.nota_gestore ? `${r.nota_gestore}\n` : ""}${dataCh(oggi())} ${STATI[nuovo]} · ${chi}${messaggio ? `: ${messaggio}` : ""}`;
    // solo se nel frattempo non è cambiata: un doppio clic non manda due e-mail
    const { meta } = await env.DB.prepare("UPDATE richieste SET stato = ?, aggiornata = ?, nota_gestore = ? WHERE id = ? AND stato = ?")
      .bind(nuovo, new Date().toISOString(), nota, id, r.stato).run();
    if (!meta.changes) return giaCambiata;
    if (tipoMail) {
      ctx.waitUntil(mail(env, r.email, r.nome, (TESTI[r.lingua] || TESTI.it).oggetto(tipoMail),
        mailSocio({ ...r, righe: JSON.parse(r.righe) }, tipoMail, messaggio), env.MAIL_GESTORE));
    }
    return {};
  }
}

// ------------------------------------------------------------------ utilità

function json(dati, status = 200) {
  return new Response(JSON.stringify(dati), { status, headers: { "content-type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}

function cors(request, env, risposta) {
  const origine = request.headers.get("Origin");
  const ammessi = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const r = new Response(risposta.body, risposta);
  if (origine && ammessi.includes(origine)) {
    r.headers.set("Access-Control-Allow-Origin", origine);
    r.headers.set("Access-Control-Allow-Methods", "GET, POST");
    r.headers.set("Access-Control-Allow-Headers", "Content-Type");
    r.headers.set("Vary", "Origin");
  }
  return r;
}

function testo(v, max, aCapo = false) {
  let s = typeof v === "string" ? v : "";
  s = aCapo ? s.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ") : s.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}

// oggi in Svizzera, AAAA-MM-GG
function oggi() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
}

function piuGiorni(data, n) {
  const d = new Date(`${data}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function elencoGiorni(dal, al) {
  const out = [];
  for (let g = dal; g <= al && out.length <= MAX_GIORNI + 1; g = piuGiorni(g, 1)) out.push(g);
  return out;
}

function controllaDate(dal, al) {
  const ok = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && piuGiorni(s, 0) === s;
  if (!ok(dal) || !ok(al)) return { errore: "date" };
  if (al < dal) return { errore: "ordine" };
  if (dal <= oggi()) return { errore: "passato" };
  if (dal > piuGiorni(oggi(), MAX_ANTICIPO)) return { errore: "lontano" };
  const giorni = elencoGiorni(dal, al).length;
  if (giorni > MAX_GIORNI) return { errore: "durata", max: MAX_GIORNI };
  return { dal, al, giorni };
}

function dataCh(s) {
  const [a, m, g] = s.split("-");
  return `${g}.${m}.${a}`;
}
