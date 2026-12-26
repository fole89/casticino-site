// Area riservata: Cloudflare Worker con database D1 (persone, sessioni, schede dei documenti)
// e archivio R2 (i PDF). Si entra con un codice spedito per e-mail, senza password. Le pagine le genera tutte
// il Worker, senza JavaScript nel browser (tranne nei moduli della redazione). Niente di quello che sta qui dentro va nel repository.
// Comande di materiale: materiale.js; noleggio e materiale per le gite: noleggio.js; controlli e pezzi fuori uso: magazzino.js; totali per anno: riepilogo.js; corsi dei capigita: formazione.js; rimborsi formazione: rimborsi.js; tassa d'iscrizione alle gite: tasse.js (con qr.js); spese dei capigita: spese.js; impostazioni e avviso interno: impostazioni.js; annunci mandati dal sito: annunci.js; redazione del sito: redazione.js (con
// redazione-browser.js, markdown.js e github.js); parti comuni: comune.js.
// Istruzioni per attivarlo: LEGGIMI.md nella stessa cartella; tabelle del database: schema.sql.
//
// Variabili (wrangler.toml › [vars]):
//   SITO             indirizzo del sito pubblico (logo, caratteri, link)
//   AREA             indirizzo di questo servizio (link nei promemoria notturni)
//   MAIL_MITTENTE    mittente delle e-mail (verificato su Brevo)
//   MAIL_AIUTO       a chi scrive chi non riesce a entrare (si vede nella pagina di accesso); riserva se nessuno ha il ruolo «Materiale»
//   REPO             repository del sito, dove salva la redazione
//   GITHUB_APP_ID    Client ID dell'applicazione GitHub della redazione
// Segreti (npx wrangler secret put …):
//   BREVO_API_KEY    chiave API di Brevo: senza, nessuno riceve il codice e nessuno entra
//   VAPID_PRIVATA    chiave delle notifiche sul telefono (push.js): con la coda CODA le accende
//   GITHUB_APP_KEY   chiave privata dell'applicazione GitHub (il file .pem): senza, la redazione non si apre
// Solo in .dev.vars, per le prove:
//   SVILUPPO=1       scrive le e-mail nel terminale invece di spedirle (vale solo su localhost)
//   GITHUB_PROVA     un finto GitHub su localhost, al posto di quello vero

import { WorkerEntrypoint } from "cloudflare:workers";
import { tasse, gestioneTasse, tasseDaFare, copiaGite, CONSERVA_TASSE } from "./tasse.js";
import { mandaSolleciti, CONSERVA_SOLLECITI } from "./solleciti.js";
import { chiave, CONSERVA_PROGRAMMA, paginaMieGite, paginaGitaProgramma } from "./programma.js";
import { preparazione, gestioneSicurezza, CONSERVA_PREPARAZIONI, CONSERVA_PARTECIPANTI } from "./preparazione.js";
import { sostituti, sostitutiDaFare } from "./sostituti.js";
import { annullamenti } from "./annullamenti.js";
import { instradaCapanna } from "./capanna.js";
import { FUNZIONI, attiva, perLui, spente, dentro, RUOLI, RUOLI_STATISTICHE, COSA_FANNO, Errore, haRuolo, pubblicaSulSito, eSuper, mail, mailA, responsabili, aggiornaNoleggio, crudo, html, modulo, vai, mailSospese, biscotto, leggiBiscotto, ricordaPagina, paginaChiesta, casuale, impronta, uguali, testo, leggiEmail, oggi, archivia, invia, peso, giorno, elimina, pagina, temiGestione, personali, protetta } from "./comune.js";
import { icona } from "./icone.js";
import { spese, gestioneSpese, CONSERVA_SPESE } from "./spese.js";
import { pagamenti } from "./pagamenti.js";
import { calendarioIcs } from "./calendario.js";
import { filePubblici, notifiche, dimentica } from "./notifiche.js";
import { daCoda, notifica, notificheAttive } from "./push.js";
import { preferenze } from "./preferenze.js";
import { proposte, gestioneProgramma, richiamoProposte, proposteDaFare, chiaviCapigita } from "./proposte.js";
import { statistiche } from "./statistiche.js";
import { paginaCerca } from "./cerca.js";
import { emergenza, gestioneEmergenza, emergenzaDaFare } from "./emergenza.js";
import { idee, gestioneIdee, CONSERVA_IDEE } from "./idee.js";
import { sospese, avvisoInterno, avvisoAttivo, leggiImpostazioni, acceso, salva as salvaImpostazione } from "./impostazioni.js";
import { materiale, gestioneMateriale } from "./materiale.js";
import { rimborsi, gestioneRimborsi, PROPRIE } from "./rimborsi.js";
import { formazione, gestioneFormazione, formazioneDaFare, mandaPromemoria } from "./formazione.js";
import { redazione, mercatino, personeSito, profilo } from "./redazione.js";
import { riceviAnnuncio, togliAnnuncio, pulisciAnnunci } from "./annunci.js";
import { gestioneNoleggio, materialeGite, noleggiDaConfermare } from "./noleggio.js";
import { gestioneMagazzino, materialeDaControllare } from "./magazzino.js";
import { paginaRiepilogo, conserva } from "./riepilogo.js";
import { instradaDemo, paginaPosta, azzera } from "./demo.js";

const ORA = 3600e3;
const CODICE_MINUTI = 10;        // validità del codice
const CODICE_TENTATIVI = 5;      // codici sbagliati prima di doverne chiedere uno nuovo
const CODICI_ORA = 5;            // codici all'ora per lo stesso indirizzo e-mail
const SESSIONE_GIORNI = 30;      // giorni senza visite dopo cui serve un nuovo codice: ogni visita li fa ripartire
const SESSIONE_REDAZIONE = 7;    // idem per chi può pubblicare sul sito: redattori e materiale (mercatino)
const SESSIONE_MASSIMA = 365;    // giorni dal codice, per tutti: poi ne serve uno nuovo anche a chi entra ogni giorno
const CONSERVA_COMANDE = 12;     // mesi: poi le comande concluse si cancellano
const CONSERVA_RIMBORSI = 24;    // mesi: idem per i rimborsi, con attestati e ricevute
const CONSERVA_CORSI = 12;       // mesi: richieste di corso non accolte o annullate; i corsi fatti restano finché la persona è nell'elenco
const CONSERVA_REDAZIONE = 12;   // mesi: elenco di chi ha pubblicato cosa sul sito
const CONSERVA_ACCESSI = 60;     // giorni: poi le richieste di accesso non approvate si cancellano
const MAX_ACCESSI = 50;          // richieste di accesso in attesa, tutte insieme: oltre non se ne accettano (e non partono e-mail)
const MAX_PDF = 20 * 1024 * 1024;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // mai in chiaro: il servizio pubblicato risponde solo in https (in locale http va bene)
    if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
      url.protocol = "https:";
      return Response.redirect(url.href, 301);
    }
    const c = { request, env, ctx, url, io: null };
    try {
      if (url.pathname === "/annuncio") return protetta(await riceviAnnuncio(c));   // dal modulo del sito, senza accesso
      return protetta(await instrada(c));
    } catch (e) {
      const noto = e instanceof Errore;
      if (!noto) console.log("errore", e && e.stack || e);
      const indietro = url.pathname.match(/^\/(gestione\/(persone-sito(?:\/persone|\/capigita|\/guardiani)?|persone|documenti|materiale|noleggio|magazzino|formazione|rimborsi|tassa|spese|pagamenti|capigita|avviso|emergenza|mercatino|idee|programma)|documenti|materiale-gite|materiale|formazione|rimborsi|tassa|spese|gite|emergenza|impostazioni|proposte|idee|redazione\/(news|avvisi|capanne))/);
      return protetta(pagina(c, "Qualcosa non va", html`
        <h1>Qualcosa non va</h1>
        <p class="errore" role="alert">${noto ? e.message : "Errore del servizio: riprova tra poco."}</p>
        <p><a href="${indietro && c.io && noto && e.stato !== 403 ? indietro[0] : "/"}">Torna indietro</a></p>`,
        noto ? e.stato : 500));
    }
  },

  // notifiche a molte persone (push.js)
  queue: daCoda,

  async scheduled(event, env) {
    if (env.DEMO === "1") return azzera(env);   // area di prova: ogni notte si riparte da capo
    if (event.cron === "0 8 * * *") return copiaGite(env);   // solo il programma aggiornato di stamattina (iscritti), wrangler.toml
    const adesso = Date.now(), mesiFa = async (n) => (await env.DB.prepare("SELECT datetime('now', ?) AS d").bind(`-${n} months`).first()).d;
    const comandePrima = await mesiFa(CONSERVA_COMANDE), rimborsiPrima = await mesiFa(CONSERVA_RIMBORSI);
    // di quello che si cancella restano i totali dell'anno (conserva())
    await env.DB.batch([
      env.DB.prepare("DELETE FROM codici WHERE creato < ?").bind(adesso - 24 * ORA),
      env.DB.prepare("DELETE FROM sessioni WHERE scade < ?").bind(adesso),
      env.DB.prepare("DELETE FROM accessi WHERE creata < ?").bind(new Date(adesso - CONSERVA_ACCESSI * 24 * ORA).toISOString()),
      env.DB.prepare("DELETE FROM registro WHERE tabella = 'redazione' AND quando < datetime('now', ?)").bind(`-${CONSERVA_REDAZIONE} months`),
      env.DB.prepare("DELETE FROM idee WHERE creata < date('now', ?)").bind(`-${CONSERVA_IDEE} months`),
      env.DB.prepare("DELETE FROM sostituti WHERE dal < ?").bind(oggi()),
      env.DB.prepare("DELETE FROM annullamenti WHERE gita NOT IN (SELECT id FROM programma WHERE dal >= ?)").bind(oggi()),
      conserva(env, "comande", "aggiornata < ?", comandePrima),
      env.DB.prepare("DELETE FROM comande WHERE stato IN ('consegnata', 'annullata') AND aggiornata < ?").bind(comandePrima),
    ]);
    await pulisciAnnunci(env);
    await aggiornaNoleggio(env);
    await copiaGite(env).catch((e) => console.log("tasse", e.message));
    const tassePrima = await mesiFa(CONSERVA_TASSE);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM tasse WHERE dal < ? AND (versamento IS NULL OR versamento IN (SELECT id FROM versamenti WHERE stato = 'versato'))").bind(tassePrima),
      env.DB.prepare("DELETE FROM versamenti WHERE stato <> 'aperto' AND aggiornata < ? AND id NOT IN (SELECT versamento FROM tasse WHERE versamento IS NOT NULL)").bind(tassePrima),
    ]);
    await env.DB.prepare("DELETE FROM corsi WHERE stato IN ('rifiutata', 'annullata') AND aggiornata < ?").bind(await mesiFa(CONSERVA_CORSI)).run();
    const spesePrima = await mesiFa(CONSERVA_SPESE);
    const [, { results }, , { results: diSpese }] = await env.DB.batch([
      conserva(env, "rimborsi", "aggiornata < ?", rimborsiPrima),
      env.DB.prepare("DELETE FROM rimborsi WHERE stato IN ('versata', 'rifiutata', 'ritirata') AND aggiornata < ? RETURNING attestato, ricevuta").bind(rimborsiPrima),
      conserva(env, "spese", "aggiornata < ?", spesePrima),
      env.DB.prepare("DELETE FROM spese WHERE stato <> 'inviata' AND aggiornata < ? RETURNING ricevute").bind(spesePrima),
      env.DB.prepare("DELETE FROM promemoria WHERE scade < ?").bind(oggi()),
    ]);
    await env.DB.prepare(
      "DELETE FROM registro WHERE (tabella = 'comande' AND riga NOT IN (SELECT id FROM comande)) OR (tabella = 'rimborsi' AND riga NOT IN (SELECT id FROM rimborsi)) OR (tabella = 'corsi' AND riga NOT IN (SELECT id FROM corsi)) OR (tabella = 'tasse' AND riga NOT IN (SELECT id FROM tasse)) OR (tabella = 'versamenti' AND riga NOT IN (SELECT id FROM versamenti)) OR (tabella = 'spese' AND riga NOT IN (SELECT id FROM spese)) OR (tabella = 'sostituti' AND riga NOT IN (SELECT id FROM sostituti)) OR (tabella = 'annullamenti' AND riga NOT IN (SELECT id FROM annullamenti))"
    ).run();
    const file = [...results.flatMap((r) => [r.attestato, r.ricevuta]), ...diSpese.flatMap((r) => JSON.parse(r.ricevute))].filter(Boolean);
    if (file.length) await env.ARCHIVIO.delete(file);
    await env.DB.prepare("DELETE FROM solleciti WHERE quando < ?").bind(await mesiFa(CONSERVA_SOLLECITI)).run();
    await env.DB.prepare("DELETE FROM programma WHERE dal < date('now', ?)").bind(`-${CONSERVA_PROGRAMMA} months`).run();
    await env.DB.prepare("DELETE FROM preparazioni WHERE dal < date('now', ?)").bind(`-${CONSERVA_PREPARAZIONI} months`).run();
    await env.DB.prepare("DELETE FROM preparazioni_storia WHERE gita NOT IN (SELECT gita FROM preparazioni)").run();
    const { results: figure } = await env.DB.prepare("DELETE FROM preparazioni_immagini WHERE gita NOT IN (SELECT gita FROM preparazioni) RETURNING chiave").all();
    // fa stato la data del programma, se la gita è stata spostata dopo l'ultimo salvataggio
    await env.DB.prepare("DELETE FROM preparazioni_partecipanti WHERE COALESCE((SELECT COALESCE(NULLIF(p.al, ''), p.dal) FROM programma p WHERE p.id = gita), fine) < date('now', ?)").bind(`-${CONSERVA_PARTECIPANTI} days`).run();
    if (figure.length) await env.ARCHIVIO.delete(figure.map((r) => r.chiave));
    const imp = await leggiImpostazioni(env);
    if (acceso(imp, "promemoria_formazione") && !spente(imp).includes("/formazione")) await mandaPromemoria({ env, url: new URL(env.AREA) });
    if (acceso(imp, "promemoria_pratiche")) await mandaSolleciti(env, imp).catch((e) => console.log("solleciti", e.message));
  },
};

// collegamento interno per il noleggio (notifica() in scripts/noleggio/worker.js): una notifica a una persona dell'area.
// chi: { persona: id } o { email }; false = non arrivata, allora il noleggio manda la sua e-mail
export class Avvisi extends WorkerEntrypoint {
  async notifica({ persona, email }, dati) {
    if (!notificheAttive(this.env)) return false;
    const a = email || (await this.env.DB.prepare("SELECT email FROM monitori WHERE id = ?").bind(persona).first())?.email;
    return a ? notifica(this.env, a, dati) : false;
  }
}

async function instrada(c) {
  const { request, env, url } = c, via = url.pathname, metodo = request.method;
  if (metodo !== "GET" && metodo !== "POST") throw new Errore("Richiesta non prevista.", 405);
  // i moduli arrivano solo da queste pagine: un altro sito non può inviarli al posto di chi è collegato
  if (metodo === "POST" && request.headers.get("Origin") !== url.origin) throw new Errore("Richiesta non valida: ricarica la pagina e riprova.", 403);

  // il calendario personale: si legge senza accesso, con l'indirizzo segreto (calendario.js)
  const ics = metodo === "GET" && via.match(/^\/calendario\/([0-9a-f]{64})\.ics$/);
  if (ics) return calendarioIcs(c, ics[1]);

  const pubblico = metodo === "GET" && filePubblici(c);   // manifesto e service worker dell'app (notifiche.js)
  if (pubblico) return pubblico;

  const annuncio = via.match(/^\/annuncio\/([0-9a-f]{64})$/);
  if (annuncio) return togliAnnuncio(c, annuncio[1]);

  c.io = await chiSono(c);

  // area di prova: si entra scegliendo una persona, senza codice (demo.js)
  if (env.DEMO === "1") {
    const r = await instradaDemo(c);
    if (r) return r;
  }

  // senza accesso: solo le pagine del login
  if (via === "/accedi" && metodo === "POST") return accedi(c);
  if (via === "/codice") return c.io ? vai("/") : metodo === "POST" ? verifica(c) : paginaCodice(c);
  if (via === "/richiesta") return c.io ? vai("/") : metodo === "POST" ? chiediAccesso(c) : paginaRichiesta(c);
  if (!c.io) return metodo === "GET" && via === "/" ? paginaAccesso(c) : vai("/", ricordaPagina(c));

  if (via === "/esci" && metodo === "POST") {
    await env.DB.prepare("DELETE FROM sessioni WHERE id = ?").bind(c.io.sessione).run();
    await dimentica(c);
    return vai("/", [biscotto("sessione", "", 0)]);
  }
  // l'accesso di una capanna si ferma qui: vede solo le sue pagine (capanna.js), mai quelle dei capigita
  if (c.io.capanna) return env.DEMO === "1" && via === "/demo/posta" && metodo === "GET" ? paginaPosta(c) : instradaCapanna(c);

  // da qui in poi c'è una persona collegata e con l'accesso attivo
  let capigita;
  [c.imp, c.conti, c.fare, capigita] = await Promise.all([leggiImpostazioni(env), c.io.ruoli ? daElaborare(c) : {}, mieDaFare(c), chiaviCapigita(env)]);
  c.io.capogita = !capigita || capigita.has(chiave(c.io.nome));
  c.avviso = avvisoAttivo(c.imp);
  c.fare = c.fare.filter(([v]) => attiva(c.io, c.imp, v.split("#")[0]) && perLui(c.io, v.split("#")[0]));
  if (Object.keys(FUNZIONI).some((v) => dentro(c.url, v) && !attiva(c.io, c.imp, v))) throw new Errore("Questa funzione per ora non è attiva.", 403);
  if (env.DEMO === "1" && via === "/demo/posta" && metodo === "GET") return paginaPosta(c);
  if (via === "/" && metodo === "GET") return paginaIniziale(c);
  if (via === "/documenti" && metodo === "GET") return paginaDocumenti(c);
  let m = via.match(/^\/documenti\/(\d+)$/);
  if (m && metodo === "GET") return scarica(c, Number(m[1]));
  if (m && metodo === "POST") return confermaLettura(c, Number(m[1]));

  if (via === "/materiale-gite" || via.startsWith("/materiale-gite/")) return materialeGite(c);
  if (via === "/materiale" || via.startsWith("/materiale/")) return materiale(c);
  if (via === "/gestione/materiale" || via.startsWith("/gestione/materiale/")) {
    if (!haRuolo(c.io, "materiale")) throw new Errore("Questa pagina è riservata al responsabile del materiale.", 403);
    return gestioneMateriale(c);
  }
  if (via === "/gestione/noleggio" || via.startsWith("/gestione/noleggio/")) {
    if (!haRuolo(c.io, "materiale")) throw new Errore("Questa pagina è riservata al responsabile del materiale.", 403);
    return gestioneNoleggio(c);
  }
  if (via === "/gestione/magazzino" || via.startsWith("/gestione/magazzino/")) {
    if (!haRuolo(c.io, "materiale")) throw new Errore("Questa pagina è riservata al responsabile del materiale.", 403);
    return gestioneMagazzino(c);
  }
  if (via === "/formazione" || via.startsWith("/formazione/")) return formazione(c);
  if (via === "/gestione/formazione" || via.startsWith("/gestione/formazione/")) {
    if (!haRuolo(c.io, "formazione")) throw new Errore("Questa pagina è riservata al responsabile formazione.", 403);
    return gestioneFormazione(c);
  }
  if (via === "/rimborsi" || via.startsWith("/rimborsi/")) return rimborsi(c);
  if (via === "/gestione/rimborsi" || via.startsWith("/gestione/rimborsi/")) {
    if (!["rimborsi", "cassiere"].some((r) => haRuolo(c.io, r))) throw new Errore("Questa pagina è riservata ai responsabili dei rimborsi e al cassiere.", 403);
    return gestioneRimborsi(c);
  }
  if (metodo === "GET" && /^(\/gestione)?\/quota(\/|$)/.test(via)) return vai(via.replace("/quota", "/tassa") + c.url.search);   // gli indirizzi di prima, nelle e-mail già mandate
  if (via === "/tassa" || via.startsWith("/tassa/")) return tasse(c);
  if (via === "/gestione/tassa" || via.startsWith("/gestione/tassa/")) {
    if (!haRuolo(c.io, "cassiere")) throw new Errore("Questa pagina è riservata al cassiere.", 403);
    return gestioneTasse(c);
  }
  if (via === "/spese" || via.startsWith("/spese/")) return spese(c);
  if (via === "/gestione/spese" || via.startsWith("/gestione/spese/")) {
    if (!["rimborsi", "cassiere"].some((r) => haRuolo(c.io, r))) throw new Errore("Questa pagina è riservata ai responsabili di rimborsi e spese e al cassiere.", 403);
    return gestioneSpese(c);
  }
  if (via === "/gite" && metodo === "GET") return paginaMieGite(c);
  const gita = metodo === "GET" && via.match(/^\/gite\/(\d{1,9})$/);
  if (gita) return paginaGitaProgramma(c, Number(gita[1]));
  const prepara = via.match(/^\/gite\/(\d{1,9})\/preparazione(\/anteprima|\/immagine\/(\d{1,9}))?$/);
  if (prepara && (metodo === "GET" || !prepara[2])) return preparazione(c, Number(prepara[1]), !!prepara[2], Number(prepara[3]) || 0);
  if (via === "/gite/sostituto" || via.startsWith("/gite/sostituto/")) return sostituti(c);
  if (via === "/gite/annullamento" || via.startsWith("/gite/annullamento/")) return annullamenti(c);
  if (via === "/emergenza" || via.startsWith("/emergenza/")) return emergenza(c);
  if (via === "/notifiche" && metodo === "POST") return notifiche(c);
  if (via === "/impostazioni") return preferenze(c);
  if (via === "/impostazioni/profilo") return profilo(c);
  if (via === "/calendario") return vai("/impostazioni#calendario");   // la pagina di prima
  if (via === "/proposte" || via.startsWith("/proposte/")) return proposte(c);
  if (via === "/gestione/statistiche" || via.startsWith("/gestione/statistiche/")) {
    if (!RUOLI_STATISTICHE.some((r) => haRuolo(c.io, r))) throw new Errore("Questa pagina è riservata a chi gestisce.", 403);
    return statistiche(c);
  }
  if (via.startsWith("/gestione/programma/statistiche")) return vai(`/gestione/statistiche${via.slice(31)}${c.url.search}`);   // il primo indirizzo
  if (via === "/gestione/programma" || via.startsWith("/gestione/programma/")) {
    if (!haRuolo(c.io, "programma")) throw new Errore("Questa pagina è riservata a chi gestisce il programma gite.", 403);
    return gestioneProgramma(c);
  }
  if (via === "/gestione/sicurezza") {
    if (!haRuolo(c.io, "sicurezza")) throw new Errore("Questa pagina è riservata ai responsabili della sicurezza.", 403);
    return gestioneSicurezza(c);
  }
  if (via === "/cerca") return paginaCerca(c);
  if (via === "/idee") return idee(c);
  if (via === "/gestione/capigita") return vai(`/gestione/statistiche?vista=capigita${c.url.searchParams.get("anno") ? `&anno=${encodeURIComponent(c.url.searchParams.get("anno"))}` : ""}`);   // la pagina di prima
  if (via === "/gestione/pagamenti") {
    if (!haRuolo(c.io, "cassiere")) throw new Errore("Questa pagina è riservata al cassiere.", 403);
    return pagamenti(c);
  }
  if (via === "/gestione/riepilogo" && metodo === "GET") {
    if (!["materiale", "rimborsi", "amministrazione"].some((r) => haRuolo(c.io, r))) throw new Errore("Questa pagina è riservata a chi gestisce.", 403);
    return paginaRiepilogo(c);
  }
  const annunci = via === "/gestione/mercatino" || via.startsWith("/gestione/mercatino/");
  if (annunci) {
    if (!haRuolo(c.io, "materiale")) throw new Errore("Questa pagina è riservata al responsabile del materiale.", 403);
    return mercatino(c);
  }
  if (via === "/redazione" || via.startsWith("/redazione/")) {
    if (!haRuolo(c.io, "redazione")) throw new Errore("Questa pagina è riservata ai redattori del sito.", 403);
    return redazione(c);
  }
  if (via === "/gestione/idee") {
    if (!haRuolo(c.io, "redazione")) throw new Errore("Questa pagina è riservata ai redattori.", 403);
    return gestioneIdee(c);
  }
  m = via.match(/^\/gestione\/documenti(?:\/(\d+))?$/);
  if (m) {
    if (!haRuolo(c.io, "redazione")) throw new Errore("Questa pagina è riservata ai redattori.", 403);
    if (m[1]) { if (metodo === "POST") return cambiaDocumento(c, Number(m[1])); }
    else return metodo === "POST" ? caricaDocumento(c) : paginaGestioneDocumenti(c);
  }
  if (via.startsWith("/gestione/")) {
    if (!haRuolo(c.io, "amministrazione")) throw new Errore("Questa pagina è riservata all’amministrazione.", 403);
    if (via === "/gestione/impostazioni") return vai("/impostazioni#area");   // la pagina di prima: ora sta nelle impostazioni di ognuno
    if (via === "/gestione/avviso") return avvisoInterno(c);
    if (via === "/gestione/emergenza") return gestioneEmergenza(c);
    if (via === "/gestione/persone-sito" || via.startsWith("/gestione/persone-sito/")) return personeSito(c);
    if (via === "/gestione/persone") return metodo === "POST" ? aggiungiPersona(c) : paginaPersone(c);
    if (via === "/gestione/persone/referenti" && metodo === "POST") return cambiaReferenti(c);
    m = via.match(/^\/gestione\/persone\/richieste\/(\d+)$/);
    if (m && metodo === "POST") return decidiAccesso(c, Number(m[1]));
    m = via.match(/^\/gestione\/persone\/(\d+)$/);
    if (m && metodo === "POST") return cambiaPersona(c, Number(m[1]));
  }
  throw new Errore("Pagina non trovata.", 404);
}

// ------------------------------------------------------------------ accesso

// la persona collegata, o null. Si rilegge a ogni richiesta: chi viene tolto dall'elenco esce subito
const durata = (persona) => (pubblicaSulSito(persona) ? SESSIONE_REDAZIONE : SESSIONE_GIORNI) * 24 * ORA;
async function chiSono({ request, env }) {
  const gettone = leggiBiscotto(request, "sessione");
  if (!gettone) return null;
  const id = await impronta(gettone);
  const r = await env.DB.prepare(
    `SELECT m.id, m.nome, m.email, m.ruoli, m.capanna, m.ultimo_accesso, s.scade, s.creata FROM sessioni s JOIN monitori m ON m.id = s.monitore
     WHERE s.id = ? AND s.scade > ? AND m.attivo = 1`
  ).bind(id, Date.now()).first();
  if (!r) return null;
  // ultimo accesso per Accesso e ruoli: le sessioni durano giorni, quindi conta la visita, non il login; al massimo una scrittura all'ora
  const adesso = new Date().toISOString();
  if (!r.ultimo_accesso || Date.parse(r.ultimo_accesso) < Date.now() - ORA) {
    await env.DB.prepare("UPDATE monitori SET ultimo_accesso = ? WHERE id = ?").bind(adesso, r.id).run();
  }
  // la visita rinnova l'accesso, fino a SESSIONE_MASSIMA giorni dal codice; si scrive al massimo due volte al giorno. Nell'area di prova no: dura poche ore
  const { scade, creata, ...persona } = r, nuova = Math.min(Date.now() + durata(r), creata + SESSIONE_MASSIMA * 24 * ORA);
  if (env.DEMO !== "1" && nuova - scade > 12 * ORA) await env.DB.prepare("UPDATE sessioni SET scade = ? WHERE id = ?").bind(nuova, id).run();
  return { ...persona, sessione: id };
}

// numeri nel menu di gestione: solo quello che aspetta un'azione di chi gestisce
// (comande da accettare o col pagamento scaduto; noleggi da confermare; materiale da controllare; corsi da approvare o da iscrivere; annunci e accessi da approvare; domande da decidere, o da versare per il cassiere, esclusa la propria; spese da approvare, o da versare per il cassiere, escluse le proprie)
async function daElaborare({ env, io }) {
  const noleggio = haRuolo(io, "materiale") ? noleggiDaConfermare(env) : 0, magazzino = haRuolo(io, "materiale") ? materialeDaControllare(env) : 0;
  const conti = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM comande WHERE stato = 'inviata' OR (stato = 'da_pagare' AND paga_entro < ?)) AS materiale,
            (SELECT COUNT(*) FROM rimborsi WHERE ((stato = 'da_versare' AND ?) OR (stato IN ('inviata', 'verifica') AND ?)) AND persona IS NOT ?) AS rimborsi,
            (SELECT COUNT(*) FROM versamenti WHERE stato = 'aperto') AS tasse,
            (SELECT COUNT(*) FROM spese WHERE ((stato = 'inviata' AND ?) OR (stato = 'approvata' AND ?)) AND persona IS NOT ?) AS spese,
            (SELECT COUNT(*) FROM annunci WHERE stato = 'attesa') AS mercatino,
            (SELECT COUNT(*) FROM corsi WHERE stato IN ('inviata', 'approvata')) AS formazione,
            (SELECT COUNT(*) FROM accessi) AS accessi,
            (SELECT COUNT(*) FROM idee WHERE letta = 0) AS idee,
            (SELECT COUNT(*) FROM annullamenti a JOIN programma p ON p.id = a.gita WHERE a.stato IN ('inviata', 'accettata') AND p.annullata = 0 AND p.dal >= ?) AS annullamenti`
  ).bind(oggi(), haRuolo(io, "cassiere") ? 1 : 0, haRuolo(io, "rimborsi") ? 1 : 0, PROPRIE ? -1 : io.id, haRuolo(io, "rimborsi") ? 1 : 0, haRuolo(io, "cassiere") ? 1 : 0, io.id, oggi()).first();
  return { ...conti, noleggio: await noleggio, magazzino: await magazzino };
}

async function limite({ request, env }) {
  const { success } = await env.LIMITE_ACCESSO.limit({ key: request.headers.get("CF-Connecting-IP") || "?" });
  if (!success) throw new Errore("Troppi tentativi: riprova tra un minuto.", 429);
}

async function accedi(c) {
  const { env, ctx } = c;
  await limite(c);
  const email = leggiEmail((await modulo(c)).get("email"));
  if (!email) throw new Errore("Controlla l’indirizzo e-mail.");

  const adesso = Date.now();
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM codici WHERE email = ? AND creato > ?").bind(email, adesso - ORA).first();
  if (n >= CODICI_ORA) throw new Errore("Hai già chiesto diversi codici: riprova tra un’ora.", 429);

  // stessi passi e stessa risposta che l'indirizzo sia nell'elenco o no
  const gettone = casuale();
  const codice = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, "0");
  await env.DB.prepare("INSERT INTO codici (id, email, impronta, creato, scade) VALUES (?, ?, ?, ?, ?)")
    .bind(await impronta(gettone), email, await impronta(`${gettone}:${codice}`), adesso, adesso + CODICE_MINUTI * 60e3).run();
  const persona = await env.DB.prepare("SELECT nome FROM monitori WHERE email = ? AND attivo = 1").bind(email).first();
  if (persona) ctx.waitUntil(mandaCodice(c, email, persona.nome, codice));
  return vai("/codice", [biscotto("accesso", gettone, CODICE_MINUTI * 60)]);
}

async function mandaCodice(c, email, nome, codice) {
  const leggibile = `${codice.slice(0, 4)} ${codice.slice(4)}`;
  await mail(c, email, nome, `${leggibile} è il tuo codice per l’area riservata`,
    `Ciao ${nome},\n\nil tuo codice per entrare nell’area riservata è:\n\n${leggibile}\n\n` +
    `Vale ${CODICE_MINUTI} minuti. Non darlo a nessuno: il CAS Ticino non te lo chiederà mai.\n` +
    `Se non l’hai chiesto tu, ignora questa e-mail.\n\nCAS Ticino`);
}

async function verifica(c) {
  const { request, env } = c;
  await limite(c);
  const codice = String((await modulo(c)).get("codice") || "").replace(/\D/g, "");
  const gettone = leggiBiscotto(request, "accesso");
  if (!gettone) return paginaCodice(c, "Il codice è scaduto: chiedine uno nuovo.", 400);
  const id = await impronta(gettone), adesso = Date.now();
  // il tentativo si conta prima del confronto, in un colpo solo: più richieste insieme non ne guadagnano altri
  const r = await env.DB.prepare(
    "UPDATE codici SET tentativi = tentativi + 1 WHERE id = ? AND usato = 0 AND scade > ? AND tentativi < ? RETURNING email, impronta, tentativi"
  ).bind(id, adesso, CODICE_TENTATIVI).first();
  if (!r) return paginaCodice(c, "Il codice non vale più: chiedine uno nuovo.", 400);
  const giusto = uguali(r.impronta, await impronta(`${gettone}:${codice}`));
  const persona = giusto && await env.DB.prepare("SELECT id, ruoli, capanna FROM monitori WHERE email = ? AND attivo = 1").bind(r.email).first();
  if (!persona) {
    return paginaCodice(c, r.tentativi >= CODICE_TENTATIVI ? "Troppi codici sbagliati: chiedine uno nuovo." : "Il codice non è giusto: controllalo e riprova.", 400);
  }
  const usato = await env.DB.prepare("UPDATE codici SET usato = 1 WHERE id = ? AND usato = 0").bind(id).run();
  if (!usato.meta.changes) return paginaCodice(c, "Il codice è già stato usato: chiedine uno nuovo.", 400);

  await dimentica(c, persona.id);
  const sessione = casuale();
  await env.DB.prepare("INSERT INTO sessioni (id, monitore, scade, creata) VALUES (?, ?, ?, ?)")
    .bind(await impronta(sessione), persona.id, adesso + durata(persona), adesso).run();
  return vai(paginaChiesta(c, persona), [biscotto("sessione", sessione, SESSIONE_MASSIMA * 86400), biscotto("accesso", "", 0), biscotto("verso", "", 0)]);
}

const aiuto = ({ env }) => html`<p class="muted">Problemi di accesso? Scrivi a <a href="mailto:${env.MAIL_AIUTO}">${env.MAIL_AIUTO}</a>.</p>`;

async function paginaAccesso(c) {
  const ferme = await mailSospese(c.env);
  return pagina(c, "Accesso", ingresso(html`
      <h1>Login area riservata</h1>
      ${ferme ? html`<p class="nota">L’area è ancora in preparazione: per ora i codici per entrare non vengono spediti.</p>` : ""}
      <p>Scrivi l’indirizzo e-mail con cui sei registrato: ti mandiamo un codice per entrare.</p>
      <form method="post" action="/accedi">
        <label>E-mail <input type="email" name="email" required autocomplete="email" maxlength="200" autofocus></label>
        <button class="primario">Mandami il codice</button>
      </form>
      <p>Non hai ancora l’accesso? <a href="/richiesta">Richiedilo</a>.</p>
      ${aiuto(c)}`));
}

function paginaCodice(c, errore = "", stato = 200) {
  return pagina(c, "Codice", ingresso(html`
      <h1>Controlla la posta</h1>
      <p>Se il tuo indirizzo è nel nostro elenco, hai ricevuto un’e-mail con un codice di 8 cifre. Vale ${CODICE_MINUTI} minuti.</p>
      ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
      <form method="post" action="/codice">
        <label>Codice <input class="codice" name="codice" required inputmode="numeric" autocomplete="one-time-code" maxlength="12" autofocus></label>
        <button class="primario">Entra</button>
      </form>
      <p class="muted">Non è arrivato? Guarda nella posta indesiderata, oppure <a href="/">chiedi un nuovo codice</a>. Se non sei nell’elenco, <a href="/richiesta">richiedi l’accesso</a>.</p>
      ${aiuto(c)}`), stato);
}

const ingresso = (contenuto) => html`<div class="ingresso">${contenuto}</div>`;

// chi non è nell'elenco chiede l'accesso: l'amministrazione lo approva in Accesso e ruoli
function paginaRichiesta(c, d = {}, errore = "", stato = 200) {
  if (c.url.searchParams.has("inviata")) return pagina(c, "Richiesta inviata", ingresso(html`
      <h1>Richiesta inviata</h1>
      <p>La guardiamo appena possibile. Quando l’accesso è attivo ti scriviamo un’e-mail.</p>
      <p><a href="/">Torna al login</a></p>`));
  return pagina(c, "Richiedi l’accesso", ingresso(html`
      <h1>Richiedi l’accesso</h1>
      <p>L’area riservata è per i capigita, i monitori e chi collabora con la sezione.</p>
      ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
      <form method="post" action="/richiesta">
        <label>Nome <input name="nome" required maxlength="50" autocomplete="given-name" value="${d.nome}"></label>
        <label>Cognome <input name="cognome" required maxlength="49" autocomplete="family-name" value="${d.cognome}"></label>
        <label>E-mail <input type="email" name="email" required maxlength="200" autocomplete="email" value="${d.email}"></label>
        <label>Di cosa ti occupi nella sezione? <textarea name="motivo" required maxlength="500" rows="3">${d.motivo}</textarea></label>
        <label class="trappola" aria-hidden="true">Lascia vuoto <input name="sito" tabindex="-1" autocomplete="off"></label>
        <button class="primario">Invia la richiesta</button>
      </form>
      <p class="muted">Usiamo questi dati solo per decidere sull’accesso; se non viene dato, li cancelliamo al più tardi dopo 60 giorni. <a href="${c.env.SITO}privacy.html">Protezione dei dati</a>.</p>
      <p><a href="/">Torna al login</a></p>`), stato);
}

async function chiediAccesso(c) {
  const { env, ctx, url } = c;
  await limite(c);
  const f = await modulo(c), inviata = () => vai("/richiesta?inviata=1");
  const d = { nome: testo(f.get("nome"), 50), cognome: testo(f.get("cognome"), 49), email: testo(f.get("email"), 200), motivo: testo(f.get("motivo"), 500, true) };
  if (f.get("sito")) return inviata();   // campo nascosto: lo riempie solo un programma
  const email = leggiEmail(d.email), nome = `${d.nome} ${d.cognome}`;
  if (!d.nome || !d.cognome || !email || !d.motivo) return paginaRichiesta(c, d, "Compila tutti i campi e controlla l’indirizzo e-mail.", 400);
  // stessa risposta anche per chi è già nell'elenco o ha già chiesto: da qui non si scopre chi può entrare
  if (await env.DB.prepare("SELECT 1 FROM monitori WHERE email = ? AND attivo = 1").bind(email).first()) return inviata();
  const r = await env.DB.prepare(
    "INSERT INTO accessi (nome, email, motivo, creata) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM accessi) < ? ON CONFLICT (email) DO NOTHING"
  ).bind(nome, email, d.motivo, new Date().toISOString(), MAX_ACCESSI).run();
  if (r.meta.changes) {
    for (const x of await responsabili(env, "amministrazione")) ctx.waitUntil(mailA(c, "gestione", x.email, x.nome, `Richiesta di accesso di ${nome}`,
      `${nome} (${email}) chiede di entrare nell’area riservata.\n\n${d.motivo}\n\nApprova o elimina la richiesta: ${url.origin}/gestione/persone\n\nCAS Ticino`, email));
  } else if (!(await env.DB.prepare("SELECT 1 FROM accessi WHERE email = ?").bind(email).first())) {
    return paginaRichiesta(c, d, `Ci sono troppe richieste in attesa: scrivi a ${env.MAIL_AIUTO}.`, 429);
  }
  return inviata();
}

// ------------------------------------------------------------------ pagina iniziale

// le cose che aspettano la persona stessa: [voce del menu, quante, [testo per una, per più]]. Per i numeri sulle voci personali, nel menu e
// nella pagina iniziale; scritte per intero in «Da fare» solo quelle di IN_EVIDENZA
async function mieDaFare({ env, io }) {
  const [mie, corsi, quote, cerco, co, guida] = await Promise.all([env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM comande WHERE monitore = ?1 AND stato = 'da_pagare') AS pagare,
            (SELECT COUNT(*) FROM comande WHERE monitore = ?1 AND stato = 'arrivata') AS ritirare,
            (SELECT COUNT(*) FROM rimborsi WHERE persona = ?1 AND stato = 'approvata' AND al <= ?2 AND attestato IS NULL) AS concludere,
            (SELECT COUNT(*) FROM documenti d WHERE conferma <> '' AND NOT EXISTS (SELECT 1 FROM letture WHERE documento = d.id AND persona = ?1 AND quando >= d.conferma)) AS leggere`
  ).bind(io.id, oggi()).first(), formazioneDaFare(env, io), tasseDaFare(env, io), sostitutiDaFare(env, io), proposteDaFare(env, io), emergenzaDaFare(env, io)]);
  return [
    ["/gite#gita", guida.n, [guida.testo, "Conduci più gite tra oggi e domani: manda le liste dei partecipanti prima di partire e, al rientro, comunica il fine gita"]],
    ["/documenti", mie.leggere, ["Documento importante da leggere e confermare", "Documenti importanti da leggere e confermare"]],
    ["/materiale", mie.pagare, ["La tua comanda è da pagare", "Le tue comande da pagare"]],
    ["/materiale", mie.ritirare, ["La tua comanda è arrivata: da ritirare", "Le tue comande arrivate, da ritirare"]],
    ["/rimborsi", mie.concludere, ["Il tuo corso è finito: carica l’attestato", "I tuoi corsi finiti: carica gli attestati"]],
    ["/formazione", corsi.concludere, ["Il tuo corso è finito: segnalo come concluso", "I tuoi corsi finiti: segnali come conclusi"]],
    ["/formazione", corsi.scadenze, ["Un tuo corso è scaduto o scade presto: serve un aggiornamento", "I tuoi corsi scaduti o in scadenza: serve un aggiornamento"]],
    ["/tassa", quote, ["Tassa d’iscrizione da registrare", "Tassa d’iscrizione da registrare"]],
    ["/gite", cerco.scegliere, ["Qualcuno si offre per la tua gita: scegli", "Tue ricerche con offerte: scegli"]],
    ["/gite", cerco.droptour, ["Sostituto trovato: aggiorna il nome su Droptour", "Sostituti trovati: aggiorna i nomi su Droptour"]],
    ["/gite#cercano", cerco.altre, [cerco.chi, "Capigita che cercano un sostituto o un co-capogita"]],
    ["/proposte", co.n, [co.chi, `Gite per il programma ${co.anno} che cercano un co-capogita`]],
  ].filter(([, n]) => n);
}

// un numero non basta: la gita di oggi o domani (lista dei partecipanti, fine gita) e i documenti da confermare
const IN_EVIDENZA = ["/gite#gita", "/documenti"];

// «Per te» in una griglia sola, per uso e non per tema come nel menu: a righe di tre. Una voce che manca qui finisce in fondo
const ORDINE = ["/gite", "/emergenza", "/proposte", "/materiale-gite", "/materiale", "/formazione", "/rimborsi", "/tassa", "/spese", "/documenti", "/idee", "/impostazioni"];
const posto = ([via]) => ORDINE.includes(via) ? ORDINE.indexOf(via) : ORDINE.length;

async function paginaIniziale(c) {
  const { io, conti } = c, gestione = temiGestione(io, conti), voci = gestione.flatMap((t) => t.voci);
  const fare = c.fare.filter(([via]) => IN_EVIDENZA.includes(via));
  // qui, non nel menu, gite e formazione stanno in una colonna sola: così i temi sono al massimo quattro
  const insieme = ["Gite", "Formazione"], uniti = insieme.every((x) => gestione.some((t) => t.tema === x));
  const colonne = [...Map.groupBy(gestione, (t) => uniti && insieme.includes(t.tema) ? "Gite e formazione" : t.tema)].map(([tema, g]) => ({ tema, voci: g.flatMap((t) => t.voci) }));
  const per = personali(io, c.imp).sort((a, b) => posto(a) - posto(b));
  // sul telefono le schede diventano icone con il nome breve e il numero di cose che aspettano; spiegazione e titolo intero si vedono solo sullo schermo largo («.icone» in comune.js)
  // cose: [indirizzo, quante, [testo per una, per più]]; i testi stanno nel numero, per chi ci passa sopra con il mouse o usa un lettore di schermo
  const scheda = (via, nome, spiega, titolo, cose) => {
    const n = cose.reduce((s, x) => s + x[1], 0), cosa = cose.map(([, k, [uno, molti]]) => k === 1 ? uno : molti).join(" · ");
    return html`<li><a href="${via}">${icona(via)}${titolo ? html`<strong class="intero">${titolo}</strong><strong class="breve">${nome}</strong>` : html`<strong>${nome}</strong>`}<span>${spiega}</span>${n ? html`<b class="numero" title="${cosa}">${n}<i class="nascosto"> ${cosa}</i></b>` : ""}</a></li>`;
  };
  const richiamo = c.io.capogita || haRuolo(io, "programma") ? await richiamoProposte(c.env, c.imp) : "";
  return pagina(c, "Inizio", html`
    <h1>Ciao ${io.nome.split(" ")[0]}</h1>
    ${richiamo}
    ${fare.length ? html`
    <section class="piena"><h2>Da fare</h2>
      <ul class="elenco da-fare">${fare.map(([via, n, [uno, molti]]) => html`<li><a href="${via}"><span><span class="numero">${n}</span>${n === 1 ? uno : molti}</span></a></li>`)}</ul>
    </section>` : !richiamo && !c.fare.length && voci.some((v) => v.attesa) && !voci.some((v) => v.n) ? html`<p class="lead">Niente in attesa: è tutto fatto.</p>` : ""}
    <section class="piena"><h2>Per te</h2>
      <div class="icone"><ul class="schede per-te">${per.map(([via, nome, spiega, titolo]) => scheda(via, nome, spiega, titolo, c.fare.filter(([v]) => v.split("#")[0] === via)))}</ul></div>
    </section>
    ${gestione.length ? html`
    <section class="piena"><h2>Gestione</h2>
      <div class="temi icone">${colonne.map((t) => html`<div><h3>${t.tema}</h3><ul class="schede">${t.voci.map((v) => scheda(v.via, v.nome, v.spiega, "", v.n ? [[v.via, v.n, v.attesa]] : []))}</ul></div>`)}</div>
    </section>` : ""}`);
}

// ------------------------------------------------------------------ documenti

async function elencoDocumenti(env) {
  const { results } = await env.DB.prepare("SELECT * FROM documenti ORDER BY categoria COLLATE NOCASE, titolo COLLATE NOCASE").all();
  return results;
}

async function paginaDocumenti(c) {
  const [documenti, { results: letture }] = await Promise.all([elencoDocumenti(c.env), c.env.DB.prepare("SELECT documento, quando FROM letture WHERE persona = ?").bind(c.io.id).all()]);
  const gruppi = Map.groupBy(documenti, (d) => d.categoria), mie = new Map(letture.map((x) => [x.documento, x.quando]));
  const letto = (d) => d.conferma && mie.get(d.id) >= d.conferma, leggere = documenti.filter((d) => d.conferma && !letto(d));
  return pagina(c, "Documenti", html`
    <h1>Documenti</h1>
    ${leggere.length ? html`
      <section>
        <h2>Da leggere</h2>
        ${leggere.map((d) => html`
        <article class="comanda">
          <p><strong><a href="/documenti/${d.id}" target="_blank" rel="noopener">${d.titolo}</a></strong> <span class="muted">PDF, ${peso(d.dimensione)} · ${giorno(d.aggiornato)}</span></p>
          <form method="post" action="/documenti/${d.id}"><input type="hidden" name="conferma" value="${d.conferma}"><button class="primario" aria-label="Ho letto «${d.titolo}»">Ho letto il documento</button></form>
        </article>`)}
      </section>` : ""}
    ${gruppi.size ? [...gruppi].map(([categoria, documenti]) => html`
      <section>
        <h2>${categoria}</h2>
        <ul class="elenco">${documenti.map((d) => html`
          <li><a href="/documenti/${d.id}" target="_blank" rel="noopener">${d.titolo}</a> <span class="muted">PDF, ${peso(d.dimensione)} · ${giorno(d.aggiornato)}${letto(d) ? ` · letto il ${giorno(mie.get(d.id))}` : ""}</span></li>`)}
        </ul>
      </section>`) : html`<p class="muted">Non c’è ancora nessun documento.</p>`}`);
}

async function scarica({ env }, id) {
  const d = await env.DB.prepare("SELECT titolo, chiave FROM documenti WHERE id = ?").bind(id).first();
  return invia(env, d && d.chiave, d && d.titolo);
}

// «conferma» è la richiesta che la persona ha visto: se nel frattempo il documento è stato sostituito, va letto quello nuovo
async function confermaLettura(c, id) {
  const f = await modulo(c), { meta } = await c.env.DB.prepare(
    `INSERT INTO letture (documento, persona, quando) SELECT id, ?, ? FROM documenti WHERE id = ? AND conferma <> '' AND conferma = ?
     ON CONFLICT (documento, persona) DO UPDATE SET quando = excluded.quando WHERE letture.quando < ?4`
  ).bind(c.io.id, new Date().toISOString(), id, testo(f.get("conferma"), 40)).run();
  if (!meta.changes && !(await c.env.DB.prepare("SELECT 1 FROM letture l JOIN documenti d ON d.id = l.documento WHERE d.id = ? AND l.persona = ? AND d.conferma <> '' AND l.quando >= d.conferma").bind(id, c.io.id).first())) {
    throw new Errore("Nel frattempo il documento è cambiato: torna alla pagina Documenti e apri la versione nuova.", 409);
  }
  return vai("/documenti?ok=letto");
}

async function paginaGestioneDocumenti(c) {
  const [documenti, { results: persone }, { results: letture }] = await Promise.all([elencoDocumenti(c.env),
    c.env.DB.prepare("SELECT id, nome FROM monitori WHERE attivo = 1 AND capanna = '' ORDER BY nome COLLATE NOCASE").all(), c.env.DB.prepare("SELECT * FROM letture").all()]);
  const quando = new Map(letture.map((x) => [`${x.documento}/${x.persona}`, x.quando]));
  const stato = (d) => {
    const si = persone.filter((p) => quando.get(`${d.id}/${p.id}`) >= d.conferma), no = persone.filter((p) => !si.includes(p));
    return { si, no };
  };
  const chi = (d) => {
    const { si, no } = stato(d);
    return html`
        <p>Lettura chiesta il ${giorno(d.conferma)}: ${si.length === 1 ? "ha confermato 1 persona" : `hanno confermato ${si.length} persone`} su ${persone.length}.</p>
        ${no.length ? html`<details class="storia"><summary>Chi manca (${no.length})</summary><p>${no.map((p) => p.nome).join(", ")}</p></details>` : ""}
        ${si.length ? html`<details class="storia"><summary>Chi ha confermato (${si.length})</summary><p>${si.map((p) => `${p.nome} (${giorno(quando.get(`${d.id}/${p.id}`))})`).join(", ")}</p></details>` : ""}`;
  };
  return pagina(c, "Documenti interni", html`
    <h1>Documenti interni</h1>
    <p class="lead">Li vede chiunque può entrare nell’area riservata.</p>
    <datalist id="categorie">${[...new Set(documenti.map((d) => d.categoria))].map((x) => html`<option value="${x}"></option>`)}</datalist>
    <details class="apri"><summary>Carica un documento</summary>
      <form method="post" action="/gestione/documenti" enctype="multipart/form-data">
        ${campiDocumento()}
        <label>PDF (al massimo ${peso(MAX_PDF)}) <input type="file" name="file" accept="application/pdf,.pdf" required></label>
        <button class="primario">Carica</button>
      </form>
    </details>
    <section>
      <h2>Documenti caricati (${documenti.length})</h2>
      ${documenti.map((d) => html`
      <details class="voce">
        <summary><strong>${d.titolo}</strong> <span class="muted">${d.categoria} · ${giorno(d.aggiornato)}${d.conferma ? ` · letto da ${stato(d).si.length} su ${persone.length}` : ""}</span></summary>
        ${d.conferma ? chi(d) : ""}
        <form method="post" action="/gestione/documenti/${d.id}" enctype="multipart/form-data">
          ${campiDocumento(d)}
          <label>Sostituisci il PDF (facoltativo) <input type="file" name="file" accept="application/pdf,.pdf"></label>
          <button name="azione" value="salva" class="primario">Salva</button>
        </form>
        ${elimina(`/gestione/documenti/${d.id}`, "Eliminare il documento? Non si può annullare.")}
      </details>`)}
    </section>`);
}

function campiDocumento(d = {}) {
  return html`
    <label>Titolo <input name="titolo" required maxlength="150" value="${d.titolo || ""}"></label>
    <label>Categoria <input name="categoria" required maxlength="60" list="categorie" value="${d.categoria || ""}" placeholder="per esempio Formazione"></label>
    <label class="spunta"><input type="checkbox" name="leggere" value="1"${d.conferma ? crudo(" checked") : ""}> <span>Chiedi a tutti di confermare la lettura<small>Resta in «Da fare» di ognuno finché non conferma. Usalo solo per i documenti importanti.</small></span></label>
    ${d.conferma ? html`<label class="spunta"><input type="checkbox" name="ancora" value="1"> <span>Chiedila di nuovo a chi ha già confermato<small>Per esempio se sostituisci il PDF con una versione che cambia qualcosa di importante.</small></span></label>` : ""}`;
}

function datiDocumento(f) {
  const titolo = testo(f.get("titolo"), 150), categoria = testo(f.get("categoria"), 60);
  if (!titolo || !categoria) throw new Errore("Servono titolo e categoria.");
  return { titolo, categoria };
}

async function caricaDocumento(c) {
  const f = await modulo(c, MAX_PDF + 1e5), { titolo, categoria } = datiDocumento(f);
  const file = await archivia(c.env, f.get("file"), "documenti", ["pdf"], MAX_PDF);
  if (!file) throw new Errore("Scegli il PDF da caricare.");
  await c.env.DB.prepare("INSERT INTO documenti (titolo, categoria, chiave, dimensione, aggiornato, conferma) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(titolo, categoria, file.chiave, file.dimensione, new Date().toISOString(), f.get("leggere") === "1" ? new Date().toISOString() : "").run();
  return vai("/gestione/documenti?ok=caricato");
}

async function cambiaDocumento(c, id) {
  const { env } = c, f = await modulo(c, MAX_PDF + 1e5);
  const d = await env.DB.prepare("SELECT * FROM documenti WHERE id = ?").bind(id).first();
  if (!d) throw new Errore("Documento non trovato.", 404);
  if (f.get("azione") === "elimina") {
    await env.DB.prepare("DELETE FROM documenti WHERE id = ?").bind(id).run();
    await env.ARCHIVIO.delete(d.chiave);
    return vai("/gestione/documenti?ok=tolto");
  }
  const { titolo, categoria } = datiDocumento(f), file = await archivia(env, f.get("file"), "documenti", ["pdf"], MAX_PDF);
  await env.DB.prepare("UPDATE documenti SET titolo = ?, categoria = ?, chiave = ?, dimensione = ?, aggiornato = ?, conferma = ? WHERE id = ?")
    .bind(titolo, categoria, file ? file.chiave : d.chiave, file ? file.dimensione : d.dimensione, file ? new Date().toISOString() : d.aggiornato,
      f.get("leggere") !== "1" ? "" : d.conferma && f.get("ancora") !== "1" ? d.conferma : new Date().toISOString(), id).run();
  if (file) await env.ARCHIVIO.delete(d.chiave);
  return vai("/gestione/documenti?ok=modificato");
}

// ------------------------------------------------------------------ persone

// nessuno approva le proprie pratiche (spese.js, rimborsi.js), quindi per questi ruoli servono almeno due persone. Il cassiere no:
// fa solo il cassiere e non chiede rimborsi
const IN_DUE = ["rimborsi"];
const pocheDue = (persone) => IN_DUE.filter((k) => persone.filter((p) => p.attivo && haRuolo(p, k)).length < 2).map((k) => RUOLI[k]);

// ruolo → il referente (responsabili() in comune.js), o undefined
const leggiReferenti = async (env) =>
  Object.fromEntries(await Promise.all(Object.keys(RUOLI).map(async (k) => [k, (await responsabili(env, k))[0]])));

async function cambiaReferenti(c) {
  const { env, ctx } = c, f = await modulo(c), ora = await leggiReferenti(env);
  // solo quelle cambiate; chi nel frattempo ha perso il ruolo non si può più scegliere
  const nuove = Object.keys(RUOLI).map((k) => [k, Number(f.get(k))]).filter(([k, id]) => id && ora[k] && id !== ora[k].id);
  const { results } = await env.DB.prepare("SELECT id, ruoli FROM monitori WHERE attivo = 1").all();
  if (nuove.some(([k, id]) => !results.some((p) => p.id === id && haRuolo(p, k)))) throw new Errore("Una delle persone scelte non ha più il suo ruolo: ricarica la pagina.", 409);
  for (const [k, id] of nuove) await salvaImpostazione(c, `referente_${k}`, String(id));
  ctx.waitUntil(aggiornaNoleggio(env));
  return vai("/gestione/persone?ok=referenti");
}

async function paginaPersone(c) {
  const { results: tutti } = await c.env.DB.prepare("SELECT * FROM monitori ORDER BY attivo DESC, nome COLLATE NOCASE").all();
  const results = tutti.filter((p) => !p.capanna), capanne = tutti.filter((p) => p.capanna);   // le capanne hanno un elenco loro, senza ruoli
  const attivi = results.filter((p) => p.attivo).length;
  const cerca = testo(c.url.searchParams.get("cerca"), 100), piano = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const trovate = cerca ? results.filter((p) => piano(`${p.nome} ${p.email}`).includes(piano(cerca))) : [...results];
  // ?ordina=accesso: prima chi è entrato più di recente, chi non è mai entrato in fondo (le date ISO si ordinano come testo)
  const perAccesso = c.url.searchParams.get("ordina") === "accesso";
  if (perAccesso) trovate.sort((a, b) => (b.ultimo_accesso || "").localeCompare(a.ultimo_accesso || ""));
  const ordina = (accesso, nome) => (accesso === perAccesso ? html`<strong>${nome}</strong>`
    : html`<a href="/gestione/persone?${new URLSearchParams({ ...(cerca && { cerca }), ...(accesso && { ordina: "accesso" }) }).toString()}">${nome}</a>`);
  // il super-amministratore vede bloccata la propria scheda, che comunque non si può cambiare (cambiaPersona())
  const ferma = (p) => p.id === c.io.id && eSuper(p), blocco = (p) => (ferma(p) ? crudo(" disabled") : "");
  const richieste = (await c.env.DB.prepare("SELECT * FROM accessi ORDER BY id").all()).results;
  const referenti = await leggiReferenti(c.env), conRuolo = (k) => results.filter((p) => p.attivo && haRuolo(p, k));
  const daScegliere = Object.keys(RUOLI).some((k) => conRuolo(k).length > 1);
  return pagina(c, "Accesso e ruoli", html`
    <h1>Accesso e ruoli</h1>
    ${sospese(c.imp) ? html`<p class="nota">Le e-mail sono sospese: partono solo verso gli amministratori, codice per entrare compreso. Gli altri per ora non possono entrare e non ricevono avvisi, anche dove una pagina dice «abbiamo avvisato». Si cambia in <a href="/impostazioni#area">Impostazioni › Per tutta l’area</a>.</p>` : ""}
    <details class="apri"><summary>Aggiungi una persona</summary>
      <form method="post" action="/gestione/persone">
        <div class="coppia">
          <label>Nome <input name="nome" required maxlength="50" autocomplete="off"></label>
          <label>Cognome <input name="cognome" required maxlength="49" autocomplete="off"></label>
        </div>
        <label>Indirizzo e-mail <input type="email" name="email" required maxlength="200" autocomplete="off"></label>
        <button class="primario">Aggiungi</button>
      </form>
    </details>
    ${richieste.length ? html`
    <section>
      <h2>Richieste di accesso (${richieste.length})</h2>
      ${richieste.map((r) => html`
      <article class="comanda">
        <p><strong>${r.nome}</strong><br><span class="muted"><a href="mailto:${r.email}">${r.email}</a> · ${giorno(r.creata)}</span></p>
        <p class="testo">${r.motivo}</p>
        ${results.some((p) => p.email === r.email && !p.attivo) ? html`<p class="errore">A questa persona l’accesso era stato tolto. Se approvi, rientra senza i ruoli di prima.</p>` : ""}
        <form method="post" action="/gestione/persone/richieste/${r.id}"><button name="azione" value="approva" class="primario">Approva e avvisa</button></form>
        ${elimina(`/gestione/persone/richieste/${r.id}`, "Eliminare la richiesta? La persona non riceve nessun avviso.")}
      </article>`)}
    </section>` : ""}
    <section>
      <h2>Chi ha un ruolo</h2>
      ${pocheDue(results).map((nome) => html`<p class="errore">«${nome}»: serve almeno una seconda persona. Nessuno approva le proprie spese o i propri rimborsi, quindi quelli di chi ha questo ruolo resterebbero bloccati.</p>`)}
      <p>Tutti quelli che hanno un ruolo possono fare le stesse cose. Le e-mail di servizio arrivano solo al referente; gli altri vedono il numero delle pratiche in Gestione.</p>
      <form method="post" action="/gestione/persone/referenti"><ul class="elenco referenti">${Object.entries(RUOLI).map(([k, nome]) => {
        const chi = conRuolo(k);
        const p = referenti[k];
        return html`<li><span class="lungo"><strong>${nome}</strong><br><span class="muted">${COSA_FANNO[k]}</span>${
          p && !p.avvisi ? html`<br><span class="errore">${p.nome} ha spento le e-mail «Pratiche da gestire»: gli avvisi di questo ruolo non arrivano a nessuno.</span>` : ""}</span>
          ${chi.length > 1 ? html`<label>Referente <select name="${k}">${chi.map((x) => html`<option value="${x.id}"${x.id === p.id ? crudo(" selected") : ""}>${x.nome}</option>`)}</select></label>
          <span class="muted tutta">Con questo ruolo: ${chi.map((x) => x.nome).join(", ")}</span>`
          : html`<span${chi.length ? "" : crudo(' class="muted"')}>${chi.length ? chi[0].nome : "Nessuno"}</span>`}</li>`;
      })}</ul>
      ${daScegliere ? html`<button class="primario">Salva i referenti</button>` : ""}</form>
    </section>
    ${capanne.length ? html`
    <section>
      <h2>Capanne (${capanne.length})</h2>
      <p>Quando cambia il guardiano: prima si cambia la password della casella e-mail, poi qui «Scollega tutti i dispositivi».</p>
      ${capanne.map((p) => html`
      <details class="voce">
        <summary><strong>${p.nome}</strong> <span class="muted">${p.email}${p.attivo ? "" : " · accesso tolto"} · ${p.ultimo_accesso ? `ultimo accesso ${giorno(p.ultimo_accesso)}` : "mai entrato"}</span></summary>
        <form method="post" action="/gestione/persone/${p.id}">
          <label>E-mail <input type="email" name="email" required maxlength="200" value="${p.email}"></label>
          <label class="spunta"><input type="checkbox" name="attivo" value="1"${p.attivo ? crudo(" checked") : ""}> Può entrare nell’area riservata</label>
          <button name="azione" value="salva" class="primario">Salva</button>
          <button name="azione" value="scollega" formnovalidate>Scollega tutti i dispositivi</button>
        </form>
      </details>`)}
    </section>` : ""}
    <section>
      <h2>Con accesso: ${attivi}${results.length > attivi ? ` · senza: ${results.length - attivi}` : ""}</h2>
      ${results.length > 10 ? html`
      <form class="cerca" method="get" action="/gestione/persone"><label><span class="nascosto">Cerca per nome o e-mail</span><input type="search" name="cerca" maxlength="100" placeholder="Cerca per nome o e-mail" value="${cerca}"></label>${perAccesso ? html`<input type="hidden" name="ordina" value="accesso">` : ""}<button>Cerca</button></form>` : ""}
      <p class="muted">Ordina: ${ordina(false, "per nome")} · ${ordina(true, "per ultimo accesso")}</p>
      ${cerca ? html`<p>${trovate.length === 1 ? "1 persona trovata" : `${trovate.length} persone trovate`} per «${cerca}». <a href="/gestione/persone">Mostra tutte</a></p>` : ""}
      ${trovate.map((p) => html`
      <details class="voce">
        <summary><strong>${p.nome}</strong> <span class="muted">${p.email}${p.attivo ? "" : " · accesso tolto"} · ${p.ultimo_accesso ? `ultimo accesso ${giorno(p.ultimo_accesso)}` : "mai entrato"}</span> <span class="ruoli">${
          p.ruoli.split(",").filter((r) => RUOLI[r]).map((r) => html`<span class="stato">${RUOLI[r]}</span>`)}</span></summary>
        <form method="post" action="/gestione/persone/${p.id}">
          <label>Nome <input name="nome" required maxlength="100" value="${p.nome}"${blocco(p)}></label>
          <label>E-mail <input type="email" name="email" required maxlength="200" value="${p.email}"${blocco(p)}></label>
          <label class="spunta"><input type="checkbox" name="attivo" value="1"${p.attivo ? crudo(" checked") : ""}${blocco(p)}> Può entrare nell’area riservata</label>
          ${Object.entries(RUOLI).map(([k, nome]) => html`
          <label class="spunta"><input type="checkbox" name="ruoli" value="${k}"${haRuolo(p, k) ? crudo(" checked") : ""}${blocco(p)}> <span>${nome}<small>${COSA_FANNO[k]}</small></span></label>`)}
          ${ferma(p) ? "" : html`<button name="azione" value="salva" class="primario">Salva</button>`}
        </form>
        ${ferma(p) ? "" : elimina(`/gestione/persone/${p.id}`, "Eliminare la persona dall’elenco, con i corsi e gli attestati della sua formazione? Non si può annullare.")}
      </details>`)}
    </section>`);
}

async function aggiungiPersona(c) {
  const f = await modulo(c);
  const nome = testo(f.get("nome"), 50), cognome = testo(f.get("cognome"), 49), email = leggiEmail(f.get("email"));
  if (!nome || !cognome || !email) throw new Errore("Servono nome, cognome e un indirizzo e-mail valido.");
  const r = await c.env.DB.prepare("INSERT INTO monitori (nome, email, creato) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING")
    .bind(`${nome} ${cognome}`, email, new Date().toISOString()).run();
  if (!r.meta.changes) throw new Errore("Questo indirizzo e-mail è già nell’elenco.", 409);
  return vai("/gestione/persone?ok=aggiunta");
}

// approva: entra nell'elenco senza ruoli, che si danno poi dalla sua scheda
async function decidiAccesso(c, id) {
  const { env, ctx, url } = c, azione = (await modulo(c)).get("azione");
  if (!["approva", "elimina"].includes(azione)) throw new Errore("Richiesta non prevista.");
  const via = env.DB.prepare("DELETE FROM accessi WHERE id = ? RETURNING nome, email").bind(id);
  const r = (await env.DB.batch(azione === "elimina" ? [via] : [
    env.DB.prepare(
      `INSERT INTO monitori (nome, email, creato) SELECT nome, email, ? FROM accessi WHERE id = ?
       ON CONFLICT (email) DO UPDATE SET attivo = 1, ruoli = '' WHERE attivo = 0`).bind(new Date().toISOString(), id), via])).at(-1).results[0];
  if (!r) throw new Errore("Questa richiesta è già stata elaborata.", 409);
  if (azione === "elimina") return vai("/gestione/persone?ok=scartata");
  ctx.waitUntil(mail(c, r.email, r.nome, "Ora puoi entrare nell’area riservata",
    `Ciao ${r.nome},\n\nil tuo accesso all’area riservata del CAS Ticino è attivo.\n\nEntra da ${url.origin} con questo indirizzo e-mail: ricevi un codice, non serve una password.\n\nCAS Ticino`, env.MAIL_AIUTO));
  return vai("/gestione/persone?ok=approvata");
}

async function cambiaPersona(c, id) {
  const { env, ctx } = c, f = await modulo(c);
  const p = await env.DB.prepare("SELECT * FROM monitori WHERE id = ?").bind(id).first();
  if (!p) throw new Errore("Persona non trovata.", 404);
  if (p.capanna && f.get("azione") === "scollega") {
    await env.DB.prepare("DELETE FROM sessioni WHERE monitore = ?").bind(id).run();
    return vai("/gestione/persone?ok=scollegata");
  }
  const via = f.get("azione") === "elimina";
  // le capanne non si aggiungono né si eliminano da qui: per sospenderne una si toglie la spunta «Può entrare»
  if (via && p.capanna) throw new Errore("L’accesso di una capanna non si elimina: togli la spunta «Può entrare nell’area riservata».", 403);
  // il super-amministratore si cambia solo dal database
  if (eSuper(p)) throw new Errore("Questa persona non si può modificare né eliminare.", 403);
  const attivo = !via && f.get("attivo") === "1";
  const ruoli = via || p.capanna ? "" : f.getAll("ruoli").filter((r) => Object.hasOwn(RUOLI, r)).join(",");

  // deve sempre restare qualcuno che può gestire l'elenco
  if (!attivo || !haRuolo({ ruoli }, "amministrazione")) {
    const { n } = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM monitori WHERE id <> ? AND attivo = 1 AND ',' || ruoli || ',' LIKE '%,amministrazione,%'").bind(id).first();
    if (!n) throw new Errore("È l’unica persona con il ruolo «Amministratore»: prima dai questo ruolo a qualcun altro.", 409);
  }
  const esci = env.DB.prepare("DELETE FROM sessioni WHERE monitore = ?").bind(id);
  if (via) {
    // i suoi corsi vanno via con la persona, attestati compresi
    const [, { results }] = await env.DB.batch([esci, env.DB.prepare("DELETE FROM corsi WHERE persona = ? RETURNING attestato").bind(id), env.DB.prepare("DELETE FROM monitori WHERE id = ?").bind(id)]);
    const file = results.map((r) => r.attestato).filter(Boolean);
    if (file.length) await env.ARCHIVIO.delete(file);
    ctx.waitUntil(env.NOLEGGIO.silenzia(id, false).catch((e) => console.log("noleggio", e.message)));   // la sua scelta sulle e-mail del noleggio
    ctx.waitUntil(aggiornaNoleggio(env));
    return vai("/gestione/persone?ok=eliminata");
  }
  const nome = p.capanna ? p.nome : testo(f.get("nome"), 100), email = leggiEmail(f.get("email"));
  if (!nome || !email) throw new Errore("Servono nome e un indirizzo e-mail valido.");
  const doppia = await env.DB.prepare("SELECT 1 FROM monitori WHERE email = ? AND id <> ?").bind(email, id).first();
  if (doppia) throw new Errore("Questo indirizzo e-mail è già di un’altra persona.", 409);
  // un ruolo nuovo non toglie il posto al referente di adesso, anche se non era stato scelto (il super-amministratore sì, lo lascia)
  for (const k of ruoli.split(",").filter((r) => r && !haRuolo(p, r))) {
    const [ora] = await responsabili(env, k);
    if (ora && !ora.super && ora.id !== id) await salvaImpostazione(c, `referente_${k}`, String(ora.id));
  }
  const salva = env.DB.prepare("UPDATE monitori SET nome = ?, email = ?, ruoli = ?, attivo = ? WHERE id = ?").bind(nome, email, ruoli, attivo ? 1 : 0, id);
  // accesso tolto o indirizzo cambiato: fuori da tutti i dispositivi. Da ora può pubblicare sul sito: si accorciano le sessioni aperte
  const accorcia = env.DB.prepare("UPDATE sessioni SET scade = MIN(scade, ?) WHERE monitore = ?").bind(Date.now() + SESSIONE_REDAZIONE * 24 * ORA, id);
  await env.DB.batch(!attivo || email !== p.email ? [salva, esci] : pubblicaSulSito({ ruoli }) && !pubblicaSulSito(p) ? [salva, accorcia] : [salva]);
  ctx.waitUntil(aggiornaNoleggio(env));
  return vai("/gestione/persone?ok=salvata");
}
