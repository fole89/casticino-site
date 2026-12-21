// Mercatino, annunci mandati dal sito (assets/mercatino.js): arrivano qui senza accesso, restano privati (database e
// archivio R2) finché il responsabile del materiale li approva in /gestione/mercatino (redazione.js), poi diventano un file del sito.
//
//   attesa → pubblicato → tolto        (chi l'ha mandato lo toglie con il link personale ricevuto per e-mail)
//   attesa → rifiutato
//
//   POST /annuncio             modulo del sito: risponde in JSON { ok } o { errore }, solo al sito (SITO)
//   /annuncio/<gettone>        pagina «Venduto, togli l'annuncio»

import { Errore, html, pagina, modulo, testo, leggiEmail, mail, mailA, responsabili, casuale, impronta, annota } from "./comune.js";
import { leggiFile, salva } from "./github.js";

export const TIPI = ["Vendo", "Cerco", "Regalo"];
export const MAX_FOTO = 3;
const MAX_FOTO_BYTE = 3 * 1024 * 1024;       // il sito le rimpicciolisce prima: di solito 300–500 kB
const MAX_INVIO = MAX_FOTO * MAX_FOTO_BYTE + 1e5;
const MAX_PERSONA = 5;                       // annunci in attesa con la stessa e-mail
const MAX_ATTESA = 100;                      // e in tutto: oltre, qualcuno sta abusando del modulo
export const GIORNI_CHIUSI = 30;             // poi rifiutati e tolti si cancellano
export const MESI_PUBBLICATI = 12;           // poi si cancellano anche i dati di quelli pubblicati (e il link non vale più)
const LINK = /https?:|www\.|[<>]/i;

export const daApprovare = async (env) =>
  (await env.DB.prepare("SELECT id, titolo, tipo, nome, creata FROM annunci WHERE stato = 'attesa' ORDER BY id").all()).results;

// ------------------------------------------------------------------ dal sito

export async function riceviAnnuncio(c) {
  const { request, env } = c, sito = new URL(env.SITO).origin;
  const rispondi = (d, status = 200) => Response.json(d, { status, headers: { "Access-Control-Allow-Origin": sito, Vary: "Origin" } });
  if (request.method !== "POST") return rispondi({ errore: "dati" }, 405);
  if (request.headers.get("Origin") !== sito) return rispondi({ errore: "dati" }, 403);
  try {
    await ricevi(c);
    return rispondi({ ok: true });
  } catch (e) {
    if (e instanceof Errore) return rispondi({ errore: e.message }, e.stato);
    console.log("errore", e && e.stack || e);
    return rispondi({ errore: "interno" }, 500);
  }
}

// gli errori sono parole chiave: il testo nella lingua della pagina è in assets/mercatino.js
async function ricevi(c) {
  const { request, env, ctx, url } = c, ip = request.headers.get("CF-Connecting-IP") || "?";
  if (!(await env.LIMITE_ANNUNCI.limit({ key: ip })).success) throw new Errore("troppi", 429);
  if (!Number(request.headers.get("Content-Length"))) throw new Errore("dati", 411);
  const f = await modulo(c, MAX_INVIO).catch((e) => { throw new Errore(e.stato === 413 ? "foto" : "dati", e.stato); });
  const a = {
    tipo: f.get("tipo"), titolo: testo(f.get("titolo"), 100), testo: testo(f.get("testo"), 3000, true), prezzo: testo(f.get("prezzo"), 60),
    luogo: testo(f.get("luogo"), 60), nome: testo(f.get("nome"), 80), contatto: testo(f.get("contatto"), 120), email: leggiEmail(f.get("email")),
    socio: f.get("socio") === "1" ? 1 : 0, lingua: Object.hasOwn(TESTI, f.get("lingua") || "") ? f.get("lingua") : "it",
  };
  if (!TIPI.includes(a.tipo)) throw new Errore("dati");
  if (a.titolo.length < 3 || LINK.test(a.titolo)) throw new Errore("titolo");
  if (a.testo.length < 3) throw new Errore("testo");
  if (a.nome.length < 2 || LINK.test(a.nome)) throw new Errore("nome");
  if (LINK.test(a.contatto) || !(/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(a.contatto) || a.contatto.replace(/\D/g, "").length >= 7)) throw new Errore("contatto");
  if (!a.email) throw new Errore("email");
  if (f.get("consenso") !== "1") throw new Errore("consenso");
  const scelte = f.getAll("foto").filter((x) => x instanceof File && x.size);
  if (scelte.length > MAX_FOTO || scelte.some((x) => x.size > MAX_FOTO_BYTE)) throw new Errore("foto");
  const foto = [];
  for (const x of scelte) foto.push(await pulita(await x.arrayBuffer()));
  // la chiave di Turnstile l'ha il servizio del noleggio, che usa lo stesso controllo
  if (!(await env.NOLEGGIO.umano(testo(f.get("token"), 2100), ip))) throw new Errore("verifica", 403);

  const { sue, tutti } = await env.DB.prepare("SELECT COUNT(*) AS tutti, COUNT(CASE WHEN email = ? THEN 1 END) AS sue FROM annunci WHERE stato = 'attesa'").bind(a.email).first();
  if (sue >= MAX_PERSONA || tutti >= MAX_ATTESA) throw new Errore("troppi", 429);

  const chiavi = foto.map(() => `annunci/${crypto.randomUUID()}.jpg`), adesso = new Date().toISOString();
  await Promise.all(foto.map((x, i) => env.ARCHIVIO.put(chiavi[i], x)));
  const campi = Object.keys(a), { id } = await env.DB.prepare(
    `INSERT INTO annunci (stato, ${campi.join(", ")}, foto, creata, aggiornata) VALUES ('attesa', ${campi.map(() => "?").join(", ")}, ?, ?, ?) RETURNING id`
  ).bind(...campi.map((k) => a[k]), JSON.stringify(chiavi), adesso, adesso).first();

  scriviAutore(c, a, "ricevuto");
  for (const r of await responsabili(env, "materiale")) {
    ctx.waitUntil(mailA(c, "gestione", r.email, r.nome, `Mercatino: nuovo annuncio da approvare`,
      `È arrivato un annuncio per il mercatino:\n\n${a.tipo}: ${a.titolo}\n${a.prezzo ? `Prezzo: ${a.prezzo}\n` : ""}${a.luogo ? `Luogo: ${a.luogo}\n` : ""}\n${a.testo}\n\n` +
      `Foto: ${foto.length}\nNome: ${a.nome}\n\nPer controllarlo e pubblicarlo: ${url.origin}/gestione/mercatino/ricevuti/${id}`));
  }
}

// solo JPG, senza i dati nascosti (luogo e ora dello scatto, modello del telefono): una volta sul sito sarebbero pubblici
async function pulita(contenuto) {
  const b = new Uint8Array(contenuto), tieni = [b.subarray(0, 2)];
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new Errore("foto");
  let i = 2;
  while (b[i] === 0xff && b[i + 1] !== 0xda) {
    const tipo = b[i + 1], fine = i + 2 + (b[i + 2] << 8 | b[i + 3]);
    if (!(fine > i + 3 && fine < b.length)) throw new Errore("foto");
    if (!(tipo >= 0xe1 && tipo <= 0xef) && tipo !== 0xfe) tieni.push(b.subarray(i, fine));
    i = fine;
  }
  if (b[i] !== 0xff) throw new Errore("foto");
  return new Blob([...tieni, b.subarray(i)]).arrayBuffer();
}

// ------------------------------------------------------------------ e-mail a chi l'ha mandato

const TESTI = {
  it: {
    oggetto: { ricevuto: "Annuncio ricevuto", pubblicato: "Il tuo annuncio è online", rifiutato: "Annuncio non pubblicato" },
    saluto: (n) => `Ciao ${n},`,
    ricevuto: (t) => `abbiamo ricevuto il tuo annuncio «${t}» per il mercatino. Lo controlliamo e ti scriviamo quando è online.`,
    pubblicato: (t, pagina, link) => `il tuo annuncio «${t}» è pubblicato. Tra un paio di minuti lo trovi qui:\n${pagina}\n\nQuando l’oggetto è venduto, trovato o regalato, toglilo con questo link personale:\n${link}`,
    rifiutato: (t) => `non abbiamo pubblicato il tuo annuncio «${t}».`,
    motivo: "Motivo", errore: "Non hai mandato tu questo annuncio? Rispondi a questa e-mail.", firma: "CAS Ticino, mercatino",
    pagina: { titolo: "Togli l’annuncio", domanda: (t) => `Togliere dal sito l’annuncio «${t}»? Non si può annullare.`, si: "Sì, togli l’annuncio", fatto: "L’annuncio è tolto: sparisce dal sito in uno o due minuti.", scaduto: "Questo link non vale più: l’annuncio è già stato tolto o è scaduto.", torna: "Torna al sito", riprova: "Non ci siamo riusciti: riprova tra qualche minuto." },
  },
  de: {
    oggetto: { ricevuto: "Inserat erhalten", pubblicato: "Ihr Inserat ist online", rifiutato: "Inserat nicht veröffentlicht" },
    saluto: (n) => `Hallo ${n}`,
    ricevuto: (t) => `Wir haben Ihr Inserat «${t}» für den Marktplatz erhalten. Wir prüfen es und schreiben Ihnen, sobald es online ist.`,
    pubblicato: (t, pagina, link) => `Ihr Inserat «${t}» ist veröffentlicht. In ein paar Minuten finden Sie es hier:\n${pagina}\n\nIst der Gegenstand verkauft, gefunden oder verschenkt, entfernen Sie das Inserat mit diesem persönlichen Link:\n${link}`,
    rifiutato: (t) => `Wir haben Ihr Inserat «${t}» nicht veröffentlicht.`,
    motivo: "Grund", errore: "Haben Sie dieses Inserat nicht gesendet? Antworten Sie auf diese E-Mail.", firma: "SAC-Sektion Ticino, Marktplatz",
    pagina: { titolo: "Inserat entfernen", domanda: (t) => `Das Inserat «${t}» von der Website entfernen? Das lässt sich nicht rückgängig machen.`, si: "Ja, Inserat entfernen", fatto: "Das Inserat ist entfernt: Es verschwindet in ein bis zwei Minuten von der Website.", scaduto: "Dieser Link ist nicht mehr gültig: Das Inserat wurde bereits entfernt oder ist abgelaufen.", torna: "Zurück zur Website", riprova: "Das hat nicht geklappt: Versuchen Sie es in ein paar Minuten nochmals." },
  },
  fr: {
    oggetto: { ricevuto: "Annonce reçue", pubblicato: "Votre annonce est en ligne", rifiutato: "Annonce non publiée" },
    saluto: (n) => `Bonjour ${n},`,
    ricevuto: (t) => `nous avons reçu votre annonce « ${t} ». Nous la vérifions et vous écrivons dès qu’elle est en ligne.`,
    pubblicato: (t, pagina, link) => `votre annonce « ${t} » est publiée. Dans quelques minutes, vous la trouverez ici :\n${pagina}\n\nQuand l’objet est vendu, trouvé ou donné, retirez-la avec ce lien personnel :\n${link}`,
    rifiutato: (t) => `nous n’avons pas publié votre annonce « ${t} ».`,
    motivo: "Motif", errore: "Vous n’avez pas envoyé cette annonce ? Répondez à cet e-mail.", firma: "CAS Ticino, petites annonces",
    pagina: { titolo: "Retirer l’annonce", domanda: (t) => `Retirer l’annonce « ${t} » du site ? Cette action est définitive.`, si: "Oui, retirer l’annonce", fatto: "L’annonce est retirée : elle disparaît du site dans une ou deux minutes.", scaduto: "Ce lien n’est plus valable : l’annonce a déjà été retirée ou a expiré.", torna: "Retour au site", riprova: "Cela n’a pas fonctionné : réessayez dans quelques minutes." },
  },
  en: {
    oggetto: { ricevuto: "Listing received", pubblicato: "Your listing is online", rifiutato: "Listing not published" },
    saluto: (n) => `Hello ${n},`,
    ricevuto: (t) => `we have received your listing “${t}” for the gear market. We will check it and write to you once it is online.`,
    pubblicato: (t, pagina, link) => `your listing “${t}” has been published. In a few minutes you will find it here:\n${pagina}\n\nOnce the item is sold, found or given away, remove the listing with this personal link:\n${link}`,
    rifiutato: (t) => `we have not published your listing “${t}”.`,
    motivo: "Reason", errore: "Didn’t send this listing? Reply to this e-mail.", firma: "SAC Ticino Section, gear market",
    pagina: { titolo: "Remove the listing", domanda: (t) => `Remove the listing “${t}” from the website? This cannot be undone.`, si: "Yes, remove the listing", fatto: "The listing has been removed: it will disappear from the website in a minute or two.", scaduto: "This link is no longer valid: the listing has already been removed or has expired.", torna: "Back to the website", riprova: "That didn’t work: please try again in a few minutes." },
  },
};

const paginaSito = (env, lingua) => `${env.SITO}${lingua === "it" ? "" : `${lingua}/`}mercatino.html`;

export function scriviAutore(c, a, tipo, { link = "", motivo = "" } = {}) {
  const { env, ctx } = c, t = TESTI[a.lingua], frase = t[tipo](a.titolo, paginaSito(env, a.lingua), link);
  // le risposte vanno al responsabile del materiale
  ctx.waitUntil(responsabili(env, "materiale").then(([r]) => mail(c, a.email, a.nome, t.oggetto[tipo],
    `${t.saluto(a.nome)}\n\n${frase}${motivo ? `\n\n${t.motivo}: ${motivo}` : ""}${tipo === "ricevuto" ? `\n\n${t.errore}` : ""}\n\n${t.firma}`,
    r ? r.email : env.MAIL_AIUTO, "CAS Ticino – Mercatino")));
}

// ------------------------------------------------------------------ «Venduto, togli l'annuncio»

// il link apre solo la domanda: a togliere è il pulsante, perché certi programmi di posta aprono i link da soli
export async function togliAnnuncio(c, gettone) {
  const { env, request } = c;
  const x = await env.DB.prepare("SELECT * FROM annunci WHERE gettone = ? AND stato = 'pubblicato'").bind(await impronta(gettone)).first();
  const t = TESTI[x ? x.lingua : "it"].pagina;
  const mostra = (corpo, stato = 200) => pagina({ ...c, io: null }, t.titolo, html`<div class="stretta"><h1>${t.titolo}</h1>${corpo}</div>`, stato,
    { pubblica: { lingua: x ? x.lingua : "it", nome: "Mercatino", torna: t.torna, dove: paginaSito(env, x ? x.lingua : "it") } });
  if (!x) return mostra(html`<p>${t.scaduto}</p>`, 404);
  if (request.method !== "POST") return mostra(html`<p>${t.domanda(x.titolo)}</p><form method="post"><button class="primario">${t.si}</button></form>`);

  const percorso = `data/mercatino/${x.voce}.json`;
  try {
    const [letto] = await leggiFile(env, [percorso]);
    if (letto) await salva(env, { percorso, sha: letto.sha, testo: null, messaggio: `Mercatino: tolto annuncio «${x.titolo}»` });
  } catch (e) {
    console.log("togli annuncio", e.message);
    return mostra(html`<p class="errore" role="alert">${t.riprova}</p><form method="post"><button class="primario">${t.si}</button></form>`, 503);
  }
  await env.DB.prepare("UPDATE annunci SET stato = 'tolto', aggiornata = ? WHERE id = ?").bind(new Date().toISOString(), x.id).run();
  await annota(c, 0, "Chi l’ha pubblicato", `Tolto annuncio «${x.titolo}»`);
  return mostra(html`<p class="fatto" role="status">${t.fatto}</p>`);
}

// ------------------------------------------------------------------ approvato o rifiutato (redazione.js)

// mette da parte l'annuncio per chi lo sta pubblicando: un doppio clic o due persone insieme non lo pubblicano due volte
export async function prenota(env, x, versione) {
  const adesso = new Date().toISOString();
  const { meta } = await env.DB.prepare("UPDATE annunci SET aggiornata = ? WHERE id = ? AND stato = 'attesa' AND aggiornata = ?").bind(adesso, x.id, versione).run();
  if (!meta.changes) throw new Errore("Qualcun altro se ne sta occupando, o se n’è già occupato: torna all’elenco.", 409);
  return adesso;
}

// d: l'annuncio come è stato pubblicato; voce: nome del suo file
export async function approvato(c, x, d, voce) {
  const gettone = casuale();
  await c.env.DB.prepare("UPDATE annunci SET stato = 'pubblicato', titolo = ?, voce = ?, gettone = ?, foto = '[]', aggiornata = ? WHERE id = ?")
    .bind(d.title, voce, await impronta(gettone), new Date().toISOString(), x.id).run();
  await viaFoto(c.env, x);
  scriviAutore(c, { ...x, titolo: d.title }, "pubblicato", { link: `${c.url.origin}/annuncio/${gettone}` });
}

export async function rifiutato(c, x, motivo) {
  await c.env.DB.prepare("UPDATE annunci SET stato = 'rifiutato', messaggio = ?, foto = '[]', aggiornata = ? WHERE id = ?")
    .bind(motivo, new Date().toISOString(), x.id).run();
  await viaFoto(c.env, x);
  await annota(c, c.io.id, c.io.nome, `Rifiutato annuncio «${x.titolo}»`);
  scriviAutore(c, x, "rifiutato", { motivo });
}

async function viaFoto(env, x) { if (x.foto.length) await env.ARCHIVIO.delete(x.foto); }

// ogni notte (worker.js)
export async function pulisciAnnunci(env) {
  await env.DB.prepare("DELETE FROM annunci WHERE (stato IN ('rifiutato', 'tolto') AND aggiornata < datetime('now', ?)) OR (stato = 'pubblicato' AND aggiornata < datetime('now', ?))")
    .bind(`-${GIORNI_CHIUSI} days`, `-${MESI_PUBBLICATI} months`).run();
}
