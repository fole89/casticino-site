// Area riservata: parti usate da worker.js, materiale.js, rimborsi.js e redazione.js (ruoli, e-mail, modelli HTML, pagina, utilità).

import { notificheAttive, notifica, testoNotifica } from "./push.js";
import { testaApp } from "./notifiche.js";

// ruoli oltre a quello di capogita semplice
export const RUOLI = { amministrazione: "Amministratore", materiale: "Materiale", formazione: "Formazione", rimborsi: "Rimborsi e spese", cassiere: "Cassiere", redazione: "Redattore", programma: "Programma gite", sicurezza: "Sicurezza" };
// chi vede le statistiche: chi fa il programma e chi segue capigita, formazione e rimborsi (giorni di gita per le regole dei rimborsi)
export const RUOLI_STATISTICHE = ["programma", "amministrazione", "formazione", "rimborsi"];
// cosa può fare ognuno, per Accesso e ruoli
export const COSA_FANNO = {
  amministrazione: "Dà gli accessi e i ruoli, scrive l’avviso interno, cambia le impostazioni dell’area e le persone sul sito (comitato, dicasteri, capigita).",
  materiale: "Gestisce il noleggio, il magazzino con i controlli del materiale, le comande di materiale scontato e gli annunci del mercatino.",
  formazione: "Approva le richieste di corso, iscrive i capigita e segue le scadenze.",
  rimborsi: "Riporta le decisioni del comitato sui rimborsi formazione e approva le spese dei capigita.",
  cassiere: "Conferma le tasse d’iscrizione ricevute e versa i rimborsi formazione e le spese delle gite approvati.",
  redazione: "Pubblica news, avvisi e testi delle capanne, carica i documenti interni e legge le idee mandate dalla casella delle idee.",
  programma: "Decide sulle richieste di annullare una gita, apre e chiude le proposte per il programma gite, imposta anno e chiusura, corregge tutte le gite proposte, esporta il programma e apre la proiezione.",
  sicurezza: "Vede per ogni gita se il modulo di preparazione è stato usato e ne legge i dettagli, senza poterli cambiare.",
};

// le capanne: chiave = nome dei file (data/avvisi-capanne/, data/testi/) e della pagina sul sito. Per la redazione e per gli accessi delle capanne (capanna.js)
export const CAPANNE = {
  campotencia: "Capanna Campo Tencia", cristallina: "Capanna Cristallina", adula: "Capanna Adula",
  motterascio: "Capanna Motterascio", montebar: "Capanna Monte Bar", baitadelluca: "Baita del Luca",
};
// le parti della pagina di una capanna che si scrivono da «Testi capanne», una pagina per parte (…/redazione/capanne/<capanna>/<parte>):
// nome e spiegazione; i moduli sono in redazione.js. La Baita del Luca non ne ha
const PARTI = {
  guardiani: ["Chi vi accoglie", "Foto, testo e persone che accolgono gli ospiti."],
  cucina: ["La cucina", "Cosa si mangia in capanna, orari dei pasti, specialità."],
};
export const partiCapanna = (k) => k === "baitadelluca" ? {} : PARTI;

// messaggi dopo un'azione riuscita (?ok=…): testi fissi, mai presi dall'indirizzo
const FATTO = {
  inserita: "Richiesta inserita e confermata.", quantita: "Salvato: vale da subito.", magazzino: "Magazzino aggiornato: vale da subito.", codici: "Codici salvati.", cambio_gs: "Cambio registrato: le nuove quantità valgono da subito.",
  materiale_chiesto: "Richiesta inviata: ti scriviamo appena è confermata.", materiale_ritirato: "Richiesta ritirata.",
  aggiunta: "Persona aggiunta.", scollegata: "Scollegata da tutti i dispositivi: per rientrare serve un nuovo codice.", approvata: "Accesso dato: abbiamo avvisato la persona per e-mail.", scartata: "Richiesta eliminata.", salvata: "Modifiche salvate.", eliminata: "Persona eliminata.", referenti: "Salvato: da ora le e-mail di servizio vanno ai referenti scelti.",
  caricato: "Documento caricato.", modificato: "Documento aggiornato.", tolto: "Documento eliminato.", letto: "Grazie: la tua conferma di lettura è registrata.",
  ordinata: "Comanda inviata: ti abbiamo mandato un riassunto per e-mail.", ritirata: "Comanda ritirata.",
  rimborso_approva: "Domanda approvata: ora è in «Approvate».", rimborso_lista: "Domanda messa in lista d’attesa: resta in «Da approvare».", rimborso_rifiuta: "Domanda non accolta.",
  rimborso_convalida: "Domanda verificata: ora è in «Da versare».", rimborso_rimanda: "Domanda da completare: è di nuovo in «Approvate».", rimborso_versa: "Versamento confermato: la domanda è conclusa.",
  comanda_accetta: "Comanda accettata: ora è in «In attesa del pagamento».", comanda_pagata: "Pagamento confermato: la comanda ora è in «Pagate e confermate».",
  comanda_arrivata: "Arrivo comunicato: la comanda ora è in «Da consegnare».", comanda_arrivate: "Arrivo comunicato: le comande di questo ordine ora sono in «Da consegnare».",
  comanda_consegnata: "Comanda consegnata: è conclusa.", comanda_sposta: "Comanda spostata alla prossima data d’ordine.", comanda_annulla: "Comanda annullata.",
  domanda: "Domanda inviata: ti abbiamo mandato un riassunto per e-mail.", domanda_ritirata: "Domanda ritirata.",
  conclusa: "Richiesta di versamento inviata.", attestato: "Attestato caricato.", attivita: "Attività salvate.",
  noleggio_conferma: "Richiesta confermata: ora è in «Confermate, da ritirare».", noleggio_rifiuta: "Richiesta rifiutata.", noleggio_annulla: "Noleggio annullato.",
  noleggio_ritira: "Materiale ritirato: la richiesta ora è in «Fuori, da riconsegnare».", noleggio_riconsegna: "Materiale riconsegnato: la richiesta è conclusa.", noleggio_correggi: "Importo corretto.",
  noleggio_rotti: "Materiale riconsegnato: i pezzi rotti o mancanti sono fuori uso in Magazzino.", noleggio_rotti_troppi: "Materiale riconsegnato: i pezzi rotti o mancanti sono fuori uso. Ora alcune prenotazioni superano i pezzi disponibili: guarda in Magazzino.",
  spesa_chiesta: "Richiesta inviata: ti abbiamo mandato un riassunto per e-mail.", spesa_ritirata: "Richiesta ritirata.",
  spesa_approva: "Richiesta approvata: ora è in «Approvate, da versare».", spesa_rifiuta: "Richiesta non accolta.", spesa_versa: "Versamento confermato: la richiesta è conclusa.",
  pagamenti: "Segnati come versati: ogni capogita riceve la sua e-mail.", pagamenti_parte: "Alcuni pagamenti erano già cambiati nel frattempo: controlla l’elenco.",
  conto: "Conto salvato: da ora i moduli usano questo.", conto_tolto: "Conto tolto: i moduli te lo chiedono di nuovo.", profilo: "Profilo salvato: sul sito si vede in pochi minuti.",
  preferenze: "Scelta delle e-mail salvata.", calendario: "Calendario pronto: aggiungilo con uno dei pulsanti.", calendario_tolto: "Calendario spento: l’indirizzo non funziona più.",
  ricerca_aperta: "Ricerca aperta: gli altri capigita la vedono in «Da fare».",
  ricerca_no: "Va bene: non te lo ricordiamo più.", ricerca_chiusa: "Ricerca chiusa.", offerta_fatta: "Grazie! La tua offerta è arrivata a chi cerca.", offerta_tolta: "Offerta ritirata.", sostituto_scelto: "Scelto: gli scriviamo subito. Ora aggiorna il nome su Droptour.",
  annullamento_chiesto: "Richiesta inviata: ti scriviamo appena c’è una risposta.", annullamento_ritirato: "Richiesta ritirata: la gita resta in programma.",
  annullamento_accettato: "Richiesta accettata: ora annulla la gita su Droptour.", annullamento_rifiutato: "Richiesta non accolta: la gita resta in programma.",
  idea_inviata: "Idea inviata. Grazie!", idea_anonima: "Idea inviata in forma anonima. Grazie!", idea_letta: "Idea aggiornata.", idea_eliminata: "Idea eliminata.",
  programma: "Impostazioni del programma salvate.", emergenza: "Contatti d’emergenza salvati.", preparazione: "Preparazione salvata.",
  co_offerto: "Grazie! Ora sei il co-capogita di questa gita.", co_no: "Va bene: questa gita non è più in «Da fare». Se cambi idea, puoi ancora offrirti.", co_tolto: "Il tuo nome è stato tolto: la gita cerca di nuovo un co-capogita.",
  proposta_inviata: "Gita inserita nel programma. Grazie!", corso_inviato: "Corso inserito nel programma, una voce per ogni data. Grazie!", proposta_salvata: "Modifiche salvate.", proposta_eliminata: "Gita eliminata dal programma.",
  impostazioni: "Impostazioni salvate.", funzioni: "Funzioni salvate: vale da subito.", avviso: "Avviso pubblicato: si vede da subito.", avviso_tolto: "Avviso tolto.",
  gita_dichiarata: "Gita dichiarata.", versamento_annullato: "Versamento annullato: le gite sono di nuovo da versare.", versamento_ricevuto: "Versamento confermato: ora è in «Ricevuti».", versamento_annulla: "Versamento annullato: le gite sono di nuovo da versare.",
  iscrizione_chiesta: "Richiesta inviata: ti scriviamo appena c’è una risposta.", iscrizione_ritirata: "Richiesta ritirata.",
  corso_aggiunto: "Corso aggiunto.", corso_concluso: "Corso concluso.", corso_salvato: "Salvato.", corso_tolto: "Corso eliminato.", corso_inserito: "Corso inserito.",
  corso_approva: "Richiesta approvata: ora è in «Da iscrivere».", corso_iscrivi: "Iscrizione fatta: ora è in «Iscritti e in corso».", corso_iscrivi_finito: "Iscrizione fatta: ora è in «Finiti, da concludere».",
  corso_rifiuta: "Richiesta non accolta.", corso_annulla: "Iscrizione annullata.", corso_concludi: "Corso concluso: ora è in «Tutti i corsi».", corso_correggi: "Dati del corso corretti.",
  annuncio_approvato: "Annuncio approvato: ora è in «Sul sito» e sarà online in pochi minuti. Abbiamo avvisato chi l’ha mandato.",
  annuncio_aggiunto: "Annuncio aggiunto: ora è in «Sul sito» e sarà online in pochi minuti.", annuncio_modificato: "Annuncio modificato: la nuova versione è online in pochi minuti.",
  annuncio_programmato: "Annuncio salvato: va online alla data di pubblicazione.", annuncio_chiuso: "Annuncio salvato: è concluso o scaduto, quindi sul sito non si vede.", annuncio_tolto: "Annuncio eliminato: sparisce dal sito in pochi minuti.",
  news_aggiunta: "News pubblicata: è sul sito in pochi minuti.", news_modificata: "News modificata: la nuova versione è online in pochi minuti.", news_tolta: "News eliminata: sparisce dal sito in pochi minuti.",
  avviso_sito: "Avviso pubblicato: è in cima a tutto il sito in pochi minuti.", avviso_sito_modificato: "Avviso modificato: la nuova versione è in cima a tutto il sito in pochi minuti.", avviso_sito_tolto: "Avviso eliminato: sparisce dal sito in pochi minuti.",
  avviso_capanna: "Avviso pubblicato: è sulla pagina della capanna in pochi minuti.", avviso_capanna_modificato: "Avviso modificato: la nuova versione è sulla pagina della capanna in pochi minuti.", avviso_capanna_tolto: "Avviso eliminato: sparisce dalla pagina della capanna in pochi minuti.",
  pubblicata: "Pubblicato: è sul sito in pochi minuti.", rifiutato: "Annuncio rifiutato: abbiamo avvisato chi l’ha mandato.", tolta_dal_sito: "Tolto: sparisce dal sito in pochi minuti.",
};

// errore da mostrare a chi usa la pagina
export class Errore extends Error {
  constructor(messaggio, stato = 400) { super(messaggio); this.stato = stato; }
}

// «super»: ha tutti i ruoli, anche quelli futuri, e nessuno glieli può togliere (cambiaPersona() in worker.js). Non è in
// RUOLI, quindi non compare nelle pagine e non si può dare da lì: solo dal database, vedi LEGGIMI.md
export const eSuper = (persona) => persona.ruoli.split(",").includes("super");

// chi può pubblicare sul sito: news e testi il redattore, annunci del mercatino il materiale, le persone (comitato, dicasteri,
// capigita) l'amministrazione, il suo avviso e i suoi testi l'accesso di una capanna. Le sue sessioni durano meno (worker.js)
export const pubblicaSulSito = (persona) => !!persona.capanna || ["redazione", "materiale", "amministrazione"].some((r) => haRuolo(persona, r));

export function haRuolo(persona, ruolo) {
  return eSuper(persona) || persona.ruoli.split(",").includes(ruolo);
}

// ------------------------------------------------------------------ area di prova (demo.js)

// le persone che si scelgono entrando nell'area di prova; i loro ruoli sono in demo.js
export const DEMO_PERSONE = [
  { id: 1, nome: "Laura Bianchi", breve: "capogita", chi: "Capogita: chiede materiale e corsi, propone gite, chiede rimborsi e spese." },
  { id: 2, nome: "Marco Verdi", breve: "materiale", chi: "Responsabile del materiale: noleggio, comande scontate e mercatino." },
  { id: 3, nome: "Giulia Ferrari", breve: "formazione", chi: "Responsabile della formazione: corsi dei capigita e scadenze." },
  { id: 4, nome: "Paolo Rossi", breve: "rimborsi e spese", chi: "Membro di comitato: riporta le decisioni sui rimborsi e approva le spese." },
  { id: 5, nome: "Anna Galli", breve: "cassiere", chi: "Cassiere: tasse d’iscrizione, versamenti di rimborsi e spese." },
  { id: 6, nome: "Davide Pedrazzini", breve: "redazione", chi: "Redattore: news, avvisi, testi delle capanne, documenti e idee." },
  { id: 7, nome: "Chiara Lombardi", breve: "programma gite", chi: "Programma gite: apre le proposte, esporta e proietta il calendario." },
  { id: 10, nome: "Elena Rusconi", breve: "sicurezza", chi: "Sicurezza: vede quali gite sono state preparate e legge i dettagli." },
  { id: 13, nome: "Capanna Cristallina", breve: "capanna", chi: "Accesso di una capanna: cambia solo il suo avviso, «Chi vi accoglie» e «La cucina»." },
  { id: 8, nome: "Sergio Bernasconi", breve: "tutti i ruoli", chi: "Presidente con tutti i ruoli, anche l’amministrazione delle persone." },
];

function barraDemo(io) {
  return html`<div class="avviso avviso--demo" role="note" aria-label="Area di prova"><div class="largo demo-riga">
    <p><strong>Area di prova</strong>: le e-mail non partono (<a href="/demo/posta">Posta inviata</a>).</p>
    ${io ? html`<form method="post" action="/demo/entra"><label><span>Sei</span> <select name="persona">${DEMO_PERSONE.map((p) => html`<option value="${p.id}"${p.id === io.id ? crudo(" selected") : ""}>${p.nome} · ${p.breve}</option>`)}</select></label> <button>Cambia</button></form>
    ${haRuolo(io, "amministrazione") ? html`<form method="post" action="/demo/azzera"><button>Riparti da capo</button></form>` : ""}` : ""}
  </div></div>`;
}

// ------------------------------------------------------------------ e-mail (Brevo)

// «Sospendi le e-mail» (Impostazioni › Per tutta l'area, impostazioni.js): finché è acceso le e-mail, codice compreso, partono solo verso
// gli amministratori. Si apre solo con uno «0» scritto apposta: senza la riga restano sospese. Il noleggio ne tiene una copia (aggiornaNoleggio())
export const mailSospese = async (env) =>
  !(await env.DB.prepare("SELECT 1 FROM impostazioni WHERE nome = 'email_sospese' AND valore = '0'").first());
export const amministratori = async (env) => (await env.DB.prepare(
  `SELECT nome, email FROM monitori WHERE attivo = 1 AND (',' || ruoli || ',' LIKE '%,amministrazione,%' OR ',' || ruoli || ',' LIKE '%,super,%') ORDER BY nome`).all()).results;
async function mailBloccata(env, a) {
  return await mailSospese(env) && !(await amministratori(env)).some((p) => p.email === String(a).trim().toLowerCase());
}

// true se è partita
export async function mail({ env, url }, a, nome, oggetto, corpo, rispondiA, da = "CAS Ticino – Area riservata") {
  // area di prova (demo.js): non parte niente, si legge in «Posta inviata»
  if (env.DEMO === "1") {
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS posta (id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, a TEXT NOT NULL, nome TEXT NOT NULL, oggetto TEXT NOT NULL, corpo TEXT NOT NULL)"),
      env.DB.prepare("INSERT INTO posta (quando, a, nome, oggetto, corpo) VALUES (?, ?, ?, ?, ?)").bind(new Date().toISOString(), String(a), nome || "", oggetto, corpo),
    ]);
    return true;
  }
  if (await mailBloccata(env, a)) {
    console.log("e-mail non inviata: sospese, partono solo verso gli amministratori");
    return false;
  }
  if (env.SVILUPPO === "1" && ["localhost", "127.0.0.1"].includes(url.hostname)) {
    console.log(`e-mail a ${a}: ${oggetto}\n${corpo}\n`);
    return true;
  }
  if (!env.BREVO_API_KEY) {
    console.log("e-mail non inviata: manca BREVO_API_KEY");
    return false;
  }
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: da, email: env.MAIL_MITTENTE },
      to: [{ email: a, name: nome }],
      ...(rispondiA ? { replyTo: { email: rispondiA } } : {}),
      subject: oggetto,
      textContent: corpo,
    }),
  });
  if (!r.ok) console.log("e-mail non inviata", r.status, await r.text());
  return r.ok;
}

// le e-mail che ognuno può spegnere nelle sue «Impostazioni» (preferenze.js): tipo, nome, spiegazione, la voce del menu che le fa vedere
// (null = chi ha almeno un ruolo di gestione). Il codice per entrare e l'accesso dato partono sempre; senza riga in `mail_spente` sono accese.
// Le e-mail del noleggio partono dal suo servizio, che ha una sua copia della scelta (silenzia() in scripts/noleggio)
export const TIPI_MAIL = [
  ["comande", "Acquisto materiale", "Ricevuta e ogni passo delle tue comande.", "/materiale"],
  ["noleggio", "Noleggio materiale", "Ricevuta, conferma e cambi delle tue richieste di materiale per gite e corsi.", "/materiale-gite"],
  ["formazione", "Corsi e qualifiche", "Risposte alle tue richieste di corso e iscrizioni fatte per te.", "/formazione"],
  ["scadenze", "Scadenze delle qualifiche", "Promemoria quando una tua qualifica sta per scadere.", "/formazione"],
  ["rimborsi", "Rimborsi formazione", "Ricevuta, decisioni e versamenti delle tue domande, promemoria per l’attestato.", "/rimborsi"],
  ["quota", "Tassa d’iscrizione", "Versamenti ricevuti o annullati, promemoria quando il termine si avvicina.", "/tassa"],
  ["spese", "Spese delle gite", "Ricevuta, decisioni e versamenti delle tue richieste.", "/spese"],
  ["offerte", "Cerca sostituto", "Le offerte per le tue ricerche e le risposte alle tue offerte.", "/gite"],
  ["sostituti", "Cerca sostituto: chi cerca", "Quando un altro capogita cerca un sostituto o un co-capogita. Solo come notifica sul telefono, mai per e-mail.", "/gite"],
  ["annullamenti", "Annullamento gite", "La risposta alle tue richieste di annullare una gita.", "/gite"],
  ["gestione", "Pratiche da gestire", "Le nuove richieste per i ruoli di cui sei referente e, il lunedì, quelle ferme da tempo. Le trovi comunque in «Da fare».", null],
];
export const tipiMail = (io, imp, notifiche = false) => {
  const vie = personali(io, imp).map(([via]) => via), gestisce = temiGestione(io).length > 0;
  return TIPI_MAIL.filter(([tipo, , , via]) => (tipo !== "sostituti" || notifiche) && (via ? vie.includes(via) : gestisce));
};
export const mailSpente = async (env, persona) =>
  new Set((await env.DB.prepare("SELECT tipo FROM mail_spente WHERE persona = ?").bind(persona).all()).results.map((r) => r.tipo));

// come mail(), ma non parte se chi la riceve ha spento quel tipo: allora dà true, come se fosse partita (i promemoria non la riprovano).
// A chi ha le notifiche (push.js) arriva una notifica al suo posto; le ricevute di quello che uno manda da sé restano e-mail, con i dettagli
export async function mailA(c, tipo, a, nome, oggetto, corpo, rispondiA) {
  const spenta = await c.env.DB.prepare("SELECT 1 FROM mail_spente s JOIN monitori m ON m.id = s.persona WHERE m.email = ? AND s.tipo = ?")
    .bind(String(a).toLowerCase(), tipo).first();
  if (spenta) return true;
  if (notificheAttive(c.env) && a !== c.io?.email && await notifica(c.env, a, testoNotifica(tipo, corpo, c.url.origin)).catch((e) => console.log("notifica", e.message))) return true;
  return mail(c, a, nome, oggetto, corpo, rispondiA);
}

// il referente di un ruolo, l'unico che riceve le e-mail di servizio e le risposte: un elenco con lui solo, vuoto se nessuno ha il ruolo.
// Si sceglie in Accesso e ruoli (tabella impostazioni, «referente_<ruolo>» = id); senza scelta, o se non ha più il ruolo, vale il primo
// dell'elenco, il super-amministratore per ultimo. avvisi: 0 = ha spento quelle e-mail. di: l'e-mail di chi ha fatto la domanda, quando
// nessuno può gestire le proprie (rimborsi, spese): se è il referente si avvisa il secondo
export async function responsabili(env, ruolo, di = "") {
  return (await env.DB.prepare(`SELECT id, nome, email, ',' || ruoli || ',' LIKE '%,super,%' AS super,
      NOT EXISTS (SELECT 1 FROM mail_spente s WHERE s.persona = m.id AND s.tipo = 'gestione') AS avvisi
    FROM monitori m WHERE attivo = 1 AND (',' || ruoli || ',' LIKE ? OR super)
    ORDER BY email = ?, id = (SELECT CAST(valore AS INTEGER) FROM impostazioni WHERE nome = ?) DESC, super, id LIMIT 1`)
    .bind(`%,${ruolo},%`, di, `referente_${ruolo}`).all()).results;
}

// il noleggio tiene una copia del referente del ruolo «Materiale», che riceve le richieste e le risposte dei soci, e delle e-mail sospese con
// gli amministratori, gli unici a riceverle. Se non risponde ci riprova la notte
export const mandaNoleggio = async (env, sospese) =>
  env.NOLEGGIO.responsabili(await responsabili(env, "materiale"), { sospese, amministratori: (await amministratori(env)).map((p) => p.email) });
export const aggiornaNoleggio = async (env) => mandaNoleggio(env, await mailSospese(env)).catch((e) => console.log("noleggio", e.message));

// ------------------------------------------------------------------ dati e file

// cambia una comanda o una domanda solo se nel frattempo non è cambiata (un doppio clic non manda due e-mail) e,
// nello stesso colpo, scrive nel registro chi l'ha fatto. tabella e nomi dei campi li scrive sempre il codice, mai chi
// usa la pagina; fatto: testo per il registro; condizione: [sql, …valori]
// altri: scritture in più nella stessa transazione (devono controllare da sole che il cambio sia avvenuto)
export async function passa({ env, io }, tabella, x, fatto, campi, [sql, ...valori] = ["1"], altri = []) {
  const k = Object.keys(campi), adesso = new Date().toISOString();
  const [r] = await env.DB.batch([
    env.DB.prepare(`UPDATE ${tabella} SET ${k.map((y) => `${y} = ?`).join(", ")}, aggiornata = ? WHERE id = ? AND stato = ? AND aggiornata = ? AND ${sql}`)
      .bind(...k.map((y) => campi[y]), adesso, x.id, x.stato, x.aggiornata, ...valori),
    env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) SELECT ?, ?, ?, ?, ? WHERE changes() > 0")
      .bind(tabella, x.id, adesso, io.nome, fatto),
    ...altri,
  ]);
  return r.meta.changes > 0;
}

// quello che succede sul sito, per «Ultime modifiche» della redazione: è già successo, quindi un guasto qui non ferma niente
export async function annota({ env }, id, chi, fatto) {
  await env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) VALUES ('redazione', ?, ?, ?, ?)")
    .bind(id, new Date().toISOString(), chi, fatto).run().catch((e) => console.log("registro", e.message));
}

// registro di più righe insieme: Map id → [{quando, chi, fatto}]
export async function registro(env, tabella, righe) {
  const { results } = await env.DB.prepare("SELECT * FROM registro WHERE tabella = ? AND riga IN (SELECT value FROM json_each(?)) ORDER BY id")
    .bind(tabella, JSON.stringify(righe.map((x) => x.id))).all();
  return Map.groupBy(results, (r) => r.riga);
}

// primo: cosa ha fatto la persona all'inizio; vuoto se la riga l'ha inserita qualcun altro
export function storia(x, passi = [], primo = "Inviata") {
  return html`
    <details class="storia"><summary>Chi ha fatto cosa</summary>
      <ul>${[...(primo ? [{ quando: x.creata, chi: x.nome, fatto: primo }] : []), ...passi].map((p) => html`
        <li>${ora(p.quando)} · <strong>${p.chi}</strong> · ${p.fatto}</li>`)}</ul>
    </details>`;
}

// tipi di file ammessi: si riconoscono dai primi byte, non dal nome
const TIPI_FILE = { pdf: ["application/pdf", "255044462d"], jpg: ["image/jpeg", "ffd8ff"], png: ["image/png", "89504e470d0a1a0a"] };

// mette il file nell'archivio con un nome casuale; null se nel modulo non c'è un file
export async function archivia(env, file, cartella, tipi, max) {
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > max) throw new Errore(`Il file è troppo grande: al massimo ${peso(max)}.`, 413);
  const contenuto = await file.arrayBuffer(), inizio = esadecimale(contenuto.slice(0, 8));
  const tipo = tipi.find((t) => inizio.startsWith(TIPI_FILE[t][1]));
  if (!tipo) throw new Errore(tipi.length > 1 ? "Il file deve essere un PDF o una foto JPG o PNG." : "Il file non è un PDF.");
  const chiave = `${cartella}/${crypto.randomUUID()}.${tipo}`;
  await env.ARCHIVIO.put(chiave, contenuto);
  return { chiave, dimensione: file.size };
}

// apre nel browser un file dell'archivio: chi chiama ha già controllato che la persona lo possa vedere
export async function invia(env, chiave, nome) {
  const file = chiave && await env.ARCHIVIO.get(chiave);
  if (!file) throw new Errore("Documento non trovato.", 404);
  const tipo = chiave.split(".").pop();
  return new Response(file.body, {
    headers: {
      "Content-Type": TIPI_FILE[tipo][0],
      "Content-Length": String(file.size),
      "Content-Disposition": `inline; filename="documento.${tipo}"; filename*=UTF-8''${codificaNome(nome)}.${tipo}`,
    },
  });
}

// ------------------------------------------------------------------ utilità

// html`…`: tutto quello che si inserisce viene reso innocuo, tranne i pezzi già fatti con html`…` o crudo()
class Html { constructor(s) { this.s = s; } }
export const crudo = (s) => new Html(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);
const inserisci = (v) => Array.isArray(v) ? v.map(inserisci).join("") : v instanceof Html ? v.s : esc(v ?? "");
export function html(parti, ...valori) {
  return crudo(parti.reduce((s, p, i) => s + inserisci(valori[i - 1]) + p));
}

export async function modulo({ request }, max = 1e5) {
  if (Number(request.headers.get("Content-Length")) > max) throw new Errore("Il contenuto inviato è troppo grande.", 413);
  try { return await request.formData(); } catch { throw new Errore("Modulo non valido."); }
}

export function vai(dove, biscotti = []) {
  const r = new Response(null, { status: 303, headers: { Location: dove } });
  for (const b of biscotti) r.headers.append("Set-Cookie", b);
  return r;
}

// __Host-: solo via https e solo per questo indirizzo; HttpOnly: nessuno script lo può leggere
export const biscotto = (nome, valore, secondi) => `__Host-${nome}=${valore}; Path=/; Max-Age=${secondi}; HttpOnly; Secure; SameSite=Lax`;

export function leggiBiscotto(request, nome) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)__Host-${nome}=([0-9a-f]{64})(?:;|$)`));
  return m ? m[1] : null;
}

// chi apre un link senza essere collegato: la pagina chiesta resta mezz'ora in un biscotto, e dopo il codice si va lì. Solo pagine aperte da una
// persona (non le richieste in sottofondo) e, al ritorno, solo indirizzi di quest'area; una capanna solo le sue pagine
export function ricordaPagina({ request, url }) {
  const via = url.pathname + url.search, dest = request.headers.get("Sec-Fetch-Dest");
  if (request.method !== "GET" || (dest && dest !== "document") || via.length > 500 || /^\/(esci|demo)?(\/|$)|\.json$/.test(url.pathname)) return [];
  return [biscotto("verso", encodeURIComponent(via), 1800)];
}
export function paginaChiesta({ request, url }, persona) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-verso=([^;\s]{1,2000})/);
  try {
    const u = new URL(decodeURIComponent(m[1]), url.origin), via = u.pathname + u.search;
    if (u.origin !== url.origin || via.startsWith("//") || (persona.capanna && !/^\/redazione\/(avvisi|capanne)\//.test(via))) return "/";
    return via;
  } catch { return "/"; }   // nessun biscotto, o scritto male
}

const esadecimale = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const casuale = () => esadecimale(crypto.getRandomValues(new Uint8Array(32)));
export const impronta = async (s) => esadecimale(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
export const uguali = (a, b) => crypto.subtle.timingSafeEqual(new TextEncoder().encode(a), new TextEncoder().encode(b)); // stessa lunghezza: sono impronte

// una riga sola, oppure con gli a capo
export function testo(v, max, aCapo = false) {
  const s = typeof v === "string" ? v : "";
  return (aCapo ? s.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ") : s.replace(/\s+/g, " ")).trim().slice(0, max);
}

export function leggiEmail(v) {
  const s = testo(v, 201).toLowerCase();
  return s.length <= 200 && /^[^\s@<>"(),;:\\]+@[^\s@<>"(),;:\\]+\.[a-z0-9-]{2,}$/.test(s) ? s : null;
}

// nome del file nell'intestazione: encodeURIComponent lascia stare '()* che lì non sono ammessi
export const codificaNome = (s) => encodeURIComponent(s.toWellFormed().replace(/[\\/:*?"<>|]+/g, "-")).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`);
export const peso = (b) => b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} kB` : `${(b / 1048576).toFixed(1).replace(".0", "")} MB`;
export const ora = (iso) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
export const giorno = (iso) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(iso));

// date AAAA-MM-GG, oggi in Svizzera
export const oggi = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
export const dataCh = (s) => s.split("-").reverse().join(".");
export function piuGiorni(data, n) {
  const d = new Date(`${data}T00:00:00Z`);
  if (isNaN(d)) return "";
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && piuGiorni(s, 0) === s;

// importi in centesimi: «1'234.50», «1234,5» → 123450; null se non si capisce o è zero
export function centesimi(v) {
  const m = testo(v, 12).replace(/['’ ]/g, "").match(/^(\d{1,6})(?:[.,](\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0")) || null : null;
}
// cosa non va in un IBAN senza spazi, o "" se è giusto
export function controllaIban(s) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) return "L’IBAN deve cominciare con due lettere e due cifre, per esempio CH93, e contenere solo lettere e cifre.";
  if (/^(CH|LI)/.test(s) && s.length !== 21) return `Un IBAN svizzero ha 21 caratteri, spazi esclusi: qui sono ${s.length}.`;
  if (s.length < 15 || s.length > 34) return `La lunghezza dell’IBAN non è giusta: qui sono ${s.length} caratteri.`;
  // le due cifre dopo il paese sono di controllo (modulo 97): scoprono gli errori di battitura
  let resto = 0;
  for (const n of (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (l) => l.charCodeAt(0) - 55)) resto = (resto * 10 + Number(n)) % 97;
  return resto === 1 ? "" : "L’IBAN contiene un errore di battitura: le cifre di controllo non tornano. Ricopialo dalla banca o dalla carta del conto.";
}
export const iban4 = (iban) => iban.replace(/(.{4})(?=.)/g, "$1 ");

// il conto su cui la persona riceve rimborsi e spese, salvato nelle sue Impostazioni (preferenze.js): i moduli non lo chiedono più.
// Ogni domanda ne tiene una copia: cambiarlo non tocca quelle già mandate
export const contoSalvato = (env, io) => env.DB.prepare("SELECT iban, conto FROM conti WHERE persona = ?").bind(io.id).first();
export const campiConto = (d) => html`
        <label>IBAN <input name="iban" required maxlength="42" autocomplete="off" placeholder="CH…" value="${d.iban}"></label>
        <label>Intestatario del conto e indirizzo <textarea name="conto" rows="3" required maxlength="300" placeholder="Nome e cognome, via, NAP e luogo">${d.conto}</textarea></label>`;
export const sceltaConto = (salvato, d) => salvato ? html`
        <p class="testo nota">Il versamento arriva sul tuo conto:\n${iban4(salvato.iban)}\n${salvato.conto}\n<a href="/impostazioni#conto">Cambialo nelle impostazioni</a></p>` : html`${campiConto(d)}
        <p class="muted">Per non riscriverlo ogni volta, salvalo nelle <a href="/impostazioni#conto">impostazioni</a>.</p>`;
// dal modulo, o quello salvato se il modulo non lo chiedeva; errore: cosa non va, o ""
export async function leggiConto(env, io, f) {
  const d = !f.has("iban") && await contoSalvato(env, io) || { iban: testo(f.get("iban"), 42).replace(/\s/g, "").toUpperCase(), conto: testo(f.get("conto"), 300, true) };
  return { ...d, errore: controllaIban(d.iban) || (d.conto ? "" : "Serve l’intestatario del conto, con l’indirizzo.") };
}
// una pagina di gestione senza niente in sospeso: le fasi vuote non si mostrano
export const NIENTE = html`<p class="muted">Nessuna pratica aperta.</p>`;
export const franchi = (c) => `Fr.\u00a0${(c / 100).toFixed(2)}`;   // spazio unificatore: l’importo non va a capo da solo

// ------------------------------------------------------------------ pagina

export function elimina(azione, domanda, altro = "") {
  return html`
    <details class="elimina"><summary>Elimina…</summary>
      <form method="post" action="${azione}">${altro}<p>${domanda}</p><button name="azione" value="elimina">Sì, elimina</button></form>
    </details>`;
}

// sotto il logo, come sul sito (`logo_sotto` in shared.py); il logo porta al sito senza uscire dall’area
const CLUB = { it: "Club Alpino Svizzero", de: "Schweizer Alpen-Club", fr: "Club Alpin Suisse", en: "Swiss Alpine Club" };

// voci del menu: indirizzo, nome, spiegazione per la pagina iniziale. PERSONALI: poi il titolo intero, se è diverso dal nome, e il
// tema sotto cui stanno nel menu (voci vicine). GESTIONE: poi ruolo (o ruoli: ne basta uno), conteggio in `conti` e cosa aspetta (uno, molti)
export const PERSONALI = [
  ["/documenti", "Documenti", "Manuali, moduli e regolamenti da consultare e scaricare."],
  ["/materiale-gite", "Noleggio", "Chiedi corde, caschi e altro materiale della sezione per le tue gite e i tuoi corsi.", "Noleggio materiale", "Materiale"],
  ["/materiale", "Acquisto", "Ordina per te materiale Petzl a prezzo scontato e segui le tue comande.", "Acquisto materiale", "Materiale"],
  ["/gite", "Le mie gite", "Preparazione, lista dei partecipanti, fine gita, sostituti e annullamento.", "", "Gite"],
  ["/emergenza", "Emergenza", "Chi chiamare e che cosa fare in caso d’incidente.", "", "Gite"],
  ["/tassa", "Tassa d’iscrizione", "Dichiara le tasse raccolte nelle tue gite e versale alla sezione.", "", "Gite"],
  ["/spese", "Spese", "Chiedi il rimborso delle spese avute come capogita.", "Spese delle gite", "Gite"],
  ["/proposte", "Proposte programma", "Il calendario del prossimo programma: vedi cosa c’è già e proponi le tue gite.", "", "Gite"],
  ["/formazione", "Corsi e qualifiche", "Tieni traccia dei tuoi corsi e delle scadenze, chiedi l’iscrizione a un corso.", "", "Formazione"],
  ["/rimborsi", "Rimborsi", "Chiedi un contributo per un corso e segui le tue domande.", "Rimborsi formazione", "Formazione"],
  ["/idee", "Idee", "Manda alla sezione un’idea o un suggerimento, con il tuo nome o in forma anonima.", "Idee e suggerimenti"],
  ["/impostazioni", "Impostazioni", "Profilo sul sito, notifiche, conto per i rimborsi e calendario.", "Le mie impostazioni"],
];
// le funzioni che l'amministrazione può spegnere (Impostazioni › Funzioni dell'area, impostazioni.js) e i ruoli che le vedono anche da spente, perché le gestiscono.
// «Proposte programma» non c'è: ha la sua spunta in Gestione › Programma gite
export const FUNZIONI = {
  "/gite": ["programma", "sicurezza"], "/emergenza": ["amministrazione"], "/materiale-gite": ["materiale"], "/materiale": ["materiale"],
  "/tassa": ["cassiere"], "/spese": ["rimborsi", "cassiere"], "/formazione": ["formazione"], "/rimborsi": ["rimborsi", "cassiere"],
  "/documenti": ["redazione"], "/idee": ["redazione"],
};
// si salvano quelle spente: una funzione nuova parte accesa
export const spente = (imp) => imp.funzioni_spente ? JSON.parse(imp.funzioni_spente.valore) : [];
export const attiva = (io, imp, via) => !spente(imp).includes(via) || FUNZIONI[via].some((r) => haRuolo(io, r));
// le voci che la persona vede: quelle attive;
// «Proposte programma» solo con la spunta accesa in Gestione › Programma gite, o per chi ha il ruolo «programma» (proposte.js)
// l'accesso di una capanna ha solo le sue voci (capanna.js)
export const personali = (io, imp = {}) => io.capanna ? vociCapanna(io.capanna) : PERSONALI.filter(([via]) =>
  via === "/proposte" ? haRuolo(io, "programma") || !!imp.proposte_gite && imp.proposte_gite.valore === "1" : attiva(io, imp, via));
const vociCapanna = (k) => [
  [`/redazione/avvisi/${k}`, "Avviso", "L’avviso sulla pagina della capanna."],
  ...Object.entries(partiCapanna(k)).map(([p, [nome, spiega]]) => [`/redazione/capanne/${k}/${p}`, nome, spiega]),
];
// la gestione per temi; un tema con `unica` ha una pagina sola e nel menu porta subito lì
const GESTIONE = [
  { tema: "Materiale", voci: [
    ["/gestione/noleggio", "Noleggio", "Richieste dei soci e per le gite, da confermare e seguire, con il calendario.", "materiale", "noleggio", ["Richiesta di materiale da confermare", "Richieste di materiale da confermare"]],
    ["/gestione/magazzino", "Magazzino", "Quantità e prezzi di tutto il materiale, controlli, pezzi fuori uso e codici della porta.", "materiale", "magazzino", ["Materiale da controllare o sostituire", "Materiali da controllare o sostituire"]],
    ["/gestione/materiale", "Comande", "Accetta le comande, conferma i pagamenti e prepara gli ordini.", "materiale", "materiale", ["Comanda di materiale da elaborare", "Comande di materiale da elaborare"]],
    ["/gestione/mercatino", "Mercatino", "Approva gli annunci ricevuti e gestisci quelli sul sito.", "materiale", "mercatino", ["Annuncio del mercatino da approvare", "Annunci del mercatino da approvare"]],
  ] },
  { tema: "Gite", voci: [
    ["/gestione/tassa", "Tassa d’iscrizione", "Versamenti dei capigita e gite ancora da dichiarare.", "cassiere", "tasse", ["Versamento di tasse d’iscrizione da controllare", "Versamenti di tasse d’iscrizione da controllare"]],
    ["/gestione/spese", "Spese", "Approva e versa le spese dei capigita.", ["rimborsi", "cassiere"], "spese", ["Richiesta di spese gite da elaborare", "Richieste di spese gite da elaborare"]],
    ["/gestione/programma", "Programma gite", "Rispondi a chi chiede di annullare una gita, apri e chiudi le proposte, esporta in Excel e proietta il calendario.", "programma", "annullamenti", ["Annullamento di una gita da decidere o da fare su Droptour", "Annullamenti di gite da decidere o da fare su Droptour"]],
    ["/gestione/sicurezza", "Sicurezza", "Quali gite hanno una preparazione, con i dettagli.", "sicurezza"],
    ["/gestione/statistiche", "Statistiche", "Le gite dal 2017: tipologie, andamento per anno, lista in Excel, attività dei capigita.", ["programma", "amministrazione", "formazione", "rimborsi"]],
  ] },
  { tema: "Formazione", voci: [
    ["/gestione/formazione", "Corsi e qualifiche", "Approva le richieste, iscrivi i capigita e segui le scadenze.", "formazione", "formazione", ["Richiesta di corso da elaborare", "Richieste di corso da elaborare"]],
    ["/gestione/rimborsi", "Rimborsi", "Budget, decisioni del comitato e versamenti.", ["rimborsi", "cassiere"], "rimborsi", ["Domanda di rimborso da elaborare", "Domande di rimborso da elaborare"]],
  ] },
  { tema: "Redazione", voci: [
    ["/gestione/documenti", "Documenti interni", "Carica, sostituisci o togli i documenti dell’area riservata.", "redazione"],
    ["/redazione/news", "News", "Scrivi e correggi le news del sito.", "redazione"],
    ["/redazione/avvisi", "Avvisi", "La barra in cima al sito e gli avvisi delle capanne.", "redazione"],
    ["/gestione/idee", "Idee", "Le idee e i suggerimenti mandati dalla casella delle idee.", "redazione", "idee", ["Idea da leggere", "Idee da leggere"]],
    ["/redazione/capanne", "Testi capanne", "I guardiani («Chi vi accoglie») e la cucina, per ogni capanna.", "redazione"],
  ] },
  { tema: "Amministrazione", voci: [
    ["/gestione/persone", "Accesso e ruoli", "Chi può entrare e con quali ruoli.", "amministrazione", "accessi", ["Richiesta di accesso da approvare", "Richieste di accesso da approvare"]],
    ["/gestione/persone-sito", "Persone sul sito", "Le persone delle pagine del sito, con foto e presentazione, e chi fa cosa: comitato, dicasteri, capigita.", "amministrazione"],
    ["/gestione/avviso", "Avviso interno", "La barra in cima all’area riservata.", "amministrazione"],
    ["/gestione/emergenza", "Emergenza", "Chi chiamare in caso d’incidente e a chi mandare la lista dei partecipanti.", "amministrazione"],
    ["/gestione/pagamenti", "Pagamenti", "Spese e rimborsi da versare, in un file per l’e-banking.", "cassiere"],
  ] },
];
// solo i temi e le voci che la persona può aprire; n: quante cose aspettano
export const temiGestione = (io, conti = {}) => GESTIONE.map(({ tema, unica, voci }) => {
  const sue = voci.filter(([, , , ruolo]) => [ruolo].flat().some((r) => haRuolo(io, r))).map(([via, nome, spiega, , conto, attesa]) => ({ via, nome, spiega, n: conto && conti[conto] || 0, attesa }));
  return { tema, unica, voci: sue, n: sue.reduce((s, v) => s + v.n, 0) };
}).filter((t) => t.voci.length);

export const dentro = (url, via) => url.pathname === via || url.pathname.startsWith(`${via}/`);

// pagine con un elenco proprio dentro una voce del menu: nel percorso fanno da passo intermedio
const INTERMEDI = [["/gestione/persone-sito/persone", "Persone"], ["/gestione/persone-sito/capigita", "Capigita"], ["/gestione/persone-sito/guardiani", "Guardiani"]];
// pagine fuori dal menu, con il percorso lo stesso
const FUORI_MENU = ["/cerca", "/gestione/riepilogo", "/redazione/modifiche"];

// il percorso in cima alle pagine, come sul sito
function percorso(url, titolo, gestione, io) {
  const mia = (io.capanna ? vociCapanna(io.capanna) : PERSONALI).find(([via]) => dentro(url, via)), tema = !mia && gestione.find((t) => t.voci.some((v) => dentro(url, v.via)));
  const fuori = !mia && !tema;
  if (fuori && !FUORI_MENU.includes(url.pathname)) return "";
  const sua = tema && tema.voci.find((v) => dentro(url, v.via));
  const passi = [["/", "Area riservata"], ...(fuori ? [] : mia ? [...(mia[4] ? [["", mia[4]]] : []), [mia[0], mia[1]]] : tema.unica ? [[sua.via, tema.tema]] : [["", tema.tema], [sua.via, sua.nome]])];
  if (!io.capanna) for (const [via, nome] of INTERMEDI) if (url.pathname.startsWith(`${via}/`) && !passi.some(([v]) => v === via)) passi.push([via, nome]);
  const fondo = passi.at(-1)[0];
  if (url.pathname !== fondo) passi.push(["", titolo]);
  else passi.at(-1)[0] = "";
  return html`<nav class="crumbs" aria-label="Percorso">${passi.map(([via, nome], i) => html`${i ? html`<span aria-hidden="true">/</span>` : ""}${via ? html`<a href="${via}">${nome}</a>` : html`<span>${nome}</span>`}`)}</nav>`;
}

// l'avviso interno (impostazioni.js): gli indirizzi https diventano link
const barra = (a) => html`<div class="avviso${a.importante ? " avviso--importante" : ""}" role="note" aria-label="Avviso"><p class="largo testo">${a.testo.split(/(https:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((s, i) => i % 2 ? html`<a href="${s}">${s}</a>` : s)}</p></div>`;

// script e stile in più: solo per i moduli della redazione e del noleggio, gli unici con JavaScript
// pubblica { lingua, nome, torna, dove }: pagina per chi non ha accesso (annunci.js)
export function pagina({ env, url, io, avviso, conti = {}, fare = [], imp = {} }, titolo, corpo, stato = 200, { script = "", stile: altro = "", pubblica, app } = {}) {
  const nonce = script && casuale(), lingua = pubblica ? pubblica.lingua : "it", nome = pubblica ? pubblica.nome : "Area riservata";
  // fare: le cose che aspettano la persona stessa (mieDaFare() in worker.js), contate sulla loro voce del menu
  const mieN = (via) => fare.reduce((s, [v, n]) => s + (v.split("#")[0] === via ? n : 0), 0);   // «/gite#gita» conta su «/gite»
  const gestione = io ? temiGestione(io, conti) : [], attesa = gestione.reduce((s, t) => s + t.n, 0) + fare.reduce((s, [, n]) => s + n, 0);
  const numero = (n) => n ? html` <span class="numero">${n}<span class="nascosto"> da elaborare</span></span>` : "";
  const voce = (via, testo, n) => html`<a href="${via}"${dentro(url, via) ? crudo(' aria-current="page"') : ""}>${testo}${numero(n)}</a>`;
  const sue = (t) => t.voci.map((v) => voce(v.via, t.unica ? t.tema : v.nome, v.n));
  // i temi si aprono senza JavaScript: il browser chiude da solo quello aperto con un clic fuori o con Esc
  const apre = (t, id) => html`<div class="tema"><button type="button" popovertarget="${id}"${t.voci.some((v) => dentro(url, v.via)) ? crudo(' class="attivo"') : ""}>${t.tema}${numero(t.n)}</button><div class="sotto" id="${id}" popover>${sue(t)}</div></div>`;
  const temi = () => gestione.map((t, i) => t.unica ? sue(t) : apre(t, `tema-${i}`));
  // le voci personali: quelle con lo stesso tema stanno insieme; nel menu del telefono (tutte = true) si vedono già aperte
  const miei = [...Map.groupBy(io ? personali(io, imp) : [], (v) => v[4] || v[0]).values()].map((g) => {
    const voci = g.map(([via, nome]) => ({ via, nome, n: mieN(via) }));
    return { tema: g[0][4], voci, n: voci.reduce((s, v) => s + v.n, 0) };
  });
  // nella barra larga «Impostazioni» è la rotella accanto al nome (rotella()); nel menu stretto resta una voce
  const mie = (tutte) => miei.map((t, i) => !t.tema ? (tutte || t.voci[0].via !== "/impostazioni" ? sue(t) : "") : tutte ? html`<p>${t.tema}</p><div class="dentro">${sue(t)}</div>` : apre(t, `mio-${i}`));
  const rotella = () => html`<a class="rotella" href="/impostazioni" title="Le mie impostazioni"${dentro(url, "/impostazioni") ? crudo(' aria-current="page"') : ""}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg><span class="nascosto">Le mie impostazioni</span></a>`;
  const lente = () => html`<a class="rotella" href="/cerca" title="Cerca"${dentro(url, "/cerca") ? crudo(' aria-current="page"') : ""}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg><span class="nascosto">Cerca</span></a>`;
  const esci = () => html`<form class="esci" method="post" action="/esci"><span>${io.nome}</span><button>Esci</button></form>`;
  const ok = url.searchParams.get("ok") || "", fatto = stato === 200 && io && Object.hasOwn(FATTO, ok) ? FATTO[ok] : "";
  const tutta = html`<!doctype html>
<html lang="${lingua}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${titolo} · ${nome} · CAS Ticino</title>
<link rel="icon" href="${env.SITO}assets/logo-cas.webp">${testaApp(env)}
<style>${crudo(stile(env.SITO) + altro)}</style>
</head>
<body>
<header class="cima">
<div class="largo testata">
  <a class="marchio" href="${env.SITO}${lingua === "it" ? "" : `${lingua}/`}"><img src="${env.SITO}assets/logo-cas-stemma.webp" width="37" height="44" alt=""><span><strong>CAS Ticino</strong><small>${CLUB[lingua]}</small></span></a>
  ${pubblica ? html`<span class="qui">${nome}</span><a class="torna" href="${pubblica.dove}">${pubblica.torna}</a>`
    : io ? html`<a class="qui" href="/"${url.pathname === "/" ? crudo(' aria-current="page"') : ""}>${nome}</a>` : html`<span class="qui">${nome}</span><a class="torna torna--area" href="${env.SITO}">Torna al sito</a>`}
  ${io ? html`<nav class="voci" aria-label="Area riservata">${mie(false)}</nav>
  <div class="uscita">${io.capanna ? "" : html`${lente()}${rotella()}`}${esci()}</div>
  <details class="menu"><summary><span class="riga-menu">Menu</span>${numero(attesa)}</summary>
    <div class="tendina"><nav aria-labelledby="menu-mio"><p class="capo" id="menu-mio">${io.capanna ? io.nome : "Per te"}</p>${io.capanna ? "" : voce("/cerca", "Cerca", 0)}${mie(true)}</nav>
    ${gestione.length ? html`<nav aria-labelledby="menu-gestione"><p class="capo" id="menu-gestione">Gestione</p>${gestione.map((t) => t.unica ? sue(t) : html`<p>${t.tema}</p><div class="dentro">${sue(t)}</div>`)}</nav>` : ""}
    ${esci()}</div>
  </details>` : ""}
</div>
</header>
${gestione.length ? html`<div class="gestione"><nav class="largo voci" aria-labelledby="gestione"><span id="gestione">Gestione</span>${temi()}</nav></div>` : ""}
${env.DEMO === "1" ? barraDemo(io) : ""}${avviso ? barra(avviso) : ""}
<main class="largo">
${io ? percorso(url, titolo, gestione, io) : ""}
${fatto ? html`<p class="fatto" role="status">${fatto}</p>` : ""}
${corpo}
</main>
${script ? html`<script nonce="${nonce}">${crudo(script)}</script>` : ""}
</body>
</html>`;
  return new Response(tutta.s, { status: stato, headers: {
    "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `${politica(env)}${nonce ? `; script-src 'nonce-${nonce}'` : ""}${nonce && app ? "; connect-src 'self'; worker-src 'self'" : ""}`,
  } });
}

export function politica(env) {
  const sito = new URL(env.SITO).origin;
  return `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' ${sito}; font-src ${sito}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'${notificheAttive(env) ? "; manifest-src 'self'" : ""}`;
}

// intestazioni di sicurezza su ogni risposta. Referrer-Policy: con «no-referrer» il browser manderebbe
// «Origin: null» con i moduli e il controllo in instrada() li rifiuterebbe. Valgono se la risposta non ne ha già di sue
export function protetta(r) {
  for (const [k, v] of Object.entries({
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Strict-Transport-Security": "max-age=31536000",
  })) if (!r.headers.has(k)) r.headers.set(k, v);
  return r;
}

// aspetto del sito (assets/site.css): stessi colori, caratteri, misure, pulsanti e angoli arrotondati
const stile = (sito) => `
@font-face{font-family:Geist;font-weight:100 900;font-display:swap;src:url(${sito}assets/fonts/geist-latin.woff2) format("woff2")}
:root{--bg:#fff;--surface:#F0F2F0;--surface-2:#E2E6E2;--ink:#121816;--ink-2:#36403C;--muted:#5B6661;--line:rgba(18,24,22,.14);--line-strong:rgba(18,24,22,.32);--accent:#EF1C24;--accent-hover:#C9141B;--ok:#2F7A4A;--shadow:0 22px 44px -24px rgba(18,30,26,.45);--font:Geist,system-ui,-apple-system,"Segoe UI",sans-serif;--ease:cubic-bezier(.16,1,.3,1);--gutter:clamp(20px,4vw,48px);--fascia:clamp(44px,5vw,72px);color-scheme:light}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:88px}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 var(--font);-webkit-font-smoothing:antialiased;overflow-wrap:anywhere}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:.22em}
a:hover{color:var(--accent)}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
::selection{background:var(--accent);color:#fff}
h1{margin:0 0 clamp(24px,3vw,40px);font-size:clamp(38px,5.4vw,76px);font-weight:720;line-height:.98;letter-spacing:-.045em;text-wrap:balance}
h2{margin:0 0 16px;font-size:clamp(24px,2.2vw,32px);font-weight:700;line-height:1.08;letter-spacing:-.03em;text-wrap:balance}
p{margin:0 0 16px;text-wrap:pretty}
.largo{width:100%;max-width:1320px;margin:0 auto;padding-left:var(--gutter);padding-right:var(--gutter)}
.lead{max-width:56ch;margin:calc(-1*clamp(8px,1vw,16px)) 0 clamp(28px,3vw,44px);font-size:clamp(18px,1.5vw,21px);line-height:1.5;color:var(--ink-2)}

.cima{position:sticky;top:0;z-index:50;background:var(--bg);border-bottom:1px solid var(--line)}
.testata{display:flex;align-items:center;gap:16px;min-height:72px;overflow-wrap:normal}
.marchio{display:flex;flex-shrink:0;align-items:center;gap:10px;text-decoration:none;line-height:1}
.marchio:hover{color:var(--ink)}
.marchio>span{display:grid;gap:2px}
.marchio strong{font-size:20px;font-weight:700;letter-spacing:-.03em}
.marchio small{font-size:12px;font-weight:450;color:var(--ink-2);white-space:nowrap}
.qui{display:flex;align-items:center;min-height:36px;padding-left:16px;border-left:1px solid var(--line-strong);font-size:15px;font-weight:650;line-height:1.15;letter-spacing:-.01em;text-decoration:none}
.torna{margin-left:auto;font-size:15px;font-weight:550}
.voci{display:flex;align-items:center;gap:0 4px}
.voci a{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;font-size:15px;font-weight:550;white-space:nowrap;text-decoration:none;color:var(--ink-2);transition:color .2s var(--ease)}
.voci a:hover{color:var(--ink)}
.voci a[aria-current],.tendina a[aria-current]{color:var(--accent)}
.testata .voci{margin-left:8px}
.uscita{display:flex;align-items:center;gap:6px;min-width:0;margin-left:auto}
.rotella{display:inline-flex;flex:none;align-items:center;justify-content:center;width:44px;height:44px;color:var(--ink-2);transition:color .2s var(--ease)}
.rotella:hover{color:var(--ink)}
.rotella[aria-current]{color:var(--accent)}
.rotella svg{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.esci span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.esci{display:flex;min-width:0;align-items:center;gap:14px;font-size:15px;color:var(--muted)}
.esci button{flex:none;min-height:44px}
.gestione{background:var(--surface);border-bottom:1px solid var(--line)}
.gestione .voci{min-height:52px}
.tema button{display:inline-flex;align-items:center;min-height:44px;padding:0 12px;border:0;background:none;font-size:15px;font-weight:550;color:var(--ink-2);white-space:nowrap}
.tema button:hover{background:none;color:var(--ink)}
.tema button.attivo{color:var(--accent)}
.tema button::after{content:"";width:6px;height:6px;margin:-3px 2px 0 9px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.tema:has(:popover-open) button::after{margin-top:3px;transform:rotate(225deg)}
/* sotto il suo pulsante; i browser che non lo sanno fare lo mostrano a sinistra, sotto la barra */
.tema{anchor-scope:--tema}
.tema button{anchor-name:--tema}
.sotto{position:absolute;inset:126px auto auto var(--gutter);min-width:210px;margin:0;padding:8px 0;border:1px solid var(--line-strong);background:var(--bg);box-shadow:var(--shadow)}
@supports (top:anchor(bottom)){.sotto{position-anchor:--tema;top:calc(anchor(bottom) + 4px);left:anchor(left)}}
.sotto a{display:flex;justify-content:space-between;padding:0 16px}
.sotto a:hover{background:var(--surface)}
#gestione{margin-right:8px;font-size:14px;font-weight:600;color:var(--muted)}
.avviso{background:var(--ink);color:#fff;font-weight:550}
.avviso--importante{background:var(--accent-hover)}
.avviso p{max-width:1320px;margin:0 auto;padding-block:12px}
.avviso a:hover{color:inherit;text-decoration-thickness:2px}
.numero{display:inline-block;min-width:22px;margin-left:6px;padding:0 7px;background:var(--accent);color:#fff;font-size:13px;font-weight:600;line-height:22px;text-align:center}
.nascosto{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.menu{display:none;margin-left:auto}
.menu>summary{display:flex;align-items:center;min-height:48px;padding:0 14px;border:1.5px solid var(--line-strong);font-size:15px;font-weight:600;cursor:pointer;list-style:none;user-select:none}
.menu>summary::-webkit-details-marker{display:none}
.menu[open]>summary{border-color:var(--ink)}
.tendina{position:absolute;top:100%;left:0;right:0;max-height:calc(100dvh - 72px);overflow-y:auto;padding:12px var(--gutter) 24px;background:var(--bg);border-bottom:1px solid var(--line);box-shadow:var(--shadow)}
.tendina nav{display:grid;padding:8px 0}
.tendina nav+nav{margin-top:8px;padding-top:20px;border-top:1px solid var(--line)}
.tendina a+p{margin-top:18px}
.tendina .dentro{display:grid;margin-bottom:8px;padding-left:14px;border-left:1px solid var(--line-strong)}
.tendina p{margin:0 0 4px;font-size:14px;font-weight:600;color:var(--muted)}
.tendina .capo{margin-bottom:10px;font-size:13px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink)}
.tendina a{display:flex;align-items:center;min-height:46px;font-size:18px;font-weight:550;text-decoration:none}
.tendina .esci{justify-content:space-between;margin-top:12px;padding-top:16px;border-top:1px solid var(--line)}
@media (max-width:1240px){.testata .voci,.uscita,.gestione{display:none}.menu{display:block}}
@media (max-width:560px){.testata{gap:10px}.qui{padding-left:10px;font-size:14px}a.qui,.qui:has(+.torna--area){max-width:78px}.qui:has(+.torna:not(.torna--area)),.torna--area{display:none}}
/* telefono: il pulsante del menu diventa le tre righe, con il numero nell'angolo */
@media (max-width:480px){.menu>summary{position:relative;justify-content:center;width:48px;padding:0}.riga-menu{width:18px;height:12px;overflow:hidden;text-indent:40px;background:linear-gradient(currentColor 0 0) top/100% 1.5px no-repeat,linear-gradient(currentColor 0 0) center/100% 1.5px no-repeat,linear-gradient(currentColor 0 0) bottom/100% 1.5px no-repeat}.menu .numero{flex:none}.menu>summary .numero{position:absolute;top:-8px;right:-8px;margin:0}}
@media (max-width:380px){.largo.testata{padding-left:14px;padding-right:14px}.marchio{gap:7px}.marchio img{width:34px;height:40px}.marchio strong{font-size:18px}.marchio small{font-size:10.5px}}

main{padding-top:clamp(28px,3.4vw,48px);padding-bottom:clamp(72px,8vw,120px)}
.crumbs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:clamp(18px,2.4vw,30px);font-size:14px;color:var(--muted)}
.crumbs a:hover{color:var(--accent)}
.crumbs span[aria-hidden]{opacity:.6}
main>:is(p,form,.elenco,.elimina,.comanda,.pagine,.scorre,.errore,.fatto){max-width:860px}
/* sezioni separate dallo spazio: le linee solo tra una voce e l'altra di un elenco o di una tabella */
section{padding-block:clamp(20px,2.4vw,32px)}
section>:last-child{margin-bottom:0}
/* come nel sito: a sinistra il titolo, a destra il contenuto */
@media (min-width:960px){
  section:has(>h2){display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);column-gap:clamp(32px,5vw,80px)}
  section>*{grid-column:2}
  section>h2{grid-column:1;grid-row:1/span 60;align-self:start;margin:0}
}
p:has(>.bottone){margin-bottom:24px}
main>p:has(+section){margin-bottom:clamp(28px,3vw,44px)}
.stretta{max-width:460px}
/* moduli a passi e materiale da scegliere */
main>form.a-passi{max-width:none;gap:0;justify-items:stretch}
.campi{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;justify-items:start}
.materiale{display:grid;gap:20px;padding:clamp(12px,2vw,24px);background:var(--surface)}
.gruppo-materiale{display:grid;min-width:0;padding:clamp(14px,2vw,24px);background:var(--bg)}
.gruppo-materiale h3{margin:0;padding-bottom:10px;border-bottom:1px solid var(--line-strong);font-size:13px;font-weight:550;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.pezzo{display:grid;grid-template-columns:minmax(0,1fr) auto 76px;align-items:center;gap:8px 16px;padding:8px 0;border-bottom:1px solid var(--line);font-size:16px;font-weight:400;color:var(--ink)}
.pezzo:last-child{border-bottom:0}
.pezzo--taglie{grid-template-columns:minmax(0,1fr);padding:12px 0 16px}
.articolo{display:grid;overflow-wrap:break-word;hyphens:auto}
.articolo .muted{font-size:14px}
.liberi{font-size:14px;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap;color:var(--ok)}
.liberi--no{color:var(--muted)}
.materiale select{padding:0 8px}
.taglie{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:12px}
.taglie label{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:baseline;gap:4px 8px;width:auto;font-size:15px;color:var(--ink)}
.taglie b{font-weight:600}
.taglie span{font-size:13px;text-align:right}
.taglie select,.taglie input{grid-column:1/-1}
@media (max-width:560px){
.materiale{padding:0;background:none}
.gruppo-materiale{border:1px solid var(--line-strong)}
.pezzo:not(.pezzo--taglie){grid-template-columns:minmax(0,1fr) 76px;gap:0 16px}
.pezzo>.liberi{grid-row:2;text-align:left}
.pezzo>select{grid-column:2;grid-row:1/3}
}
/* calendario */
.mese{display:flex;align-items:center;gap:12px;margin-bottom:20px}
.mese h2{flex:0 1 8.5em;font-size:clamp(20px,2.4vw,28px);margin:0;text-align:center}
.mese h2::first-letter{text-transform:uppercase}
.mese a{display:inline-flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;border:1.5px solid var(--line-strong);font-weight:600;text-decoration:none}
.mese a:hover{border-color:var(--ink);color:var(--ink)}
main>.scorre.calendario{max-width:none;margin-bottom:16px}
.scorre.calendario table{min-width:1080px;margin:0;border-collapse:separate;border-spacing:0;font-size:14px;font-variant-numeric:tabular-nums}
.calendario td,.calendario thead th{width:29px;height:34px;padding:0;border-right:1px solid var(--line);text-align:center;vertical-align:middle}
.calendario :is(th,td){overflow-wrap:normal}
.calendario tr>th:first-child{position:sticky;left:0;z-index:1;width:auto;min-width:120px;padding:4px 10px 4px 0;background:var(--bg);border-right:1px solid var(--line-strong);text-align:left;font-size:14px;font-weight:550;line-height:1.25;color:var(--ink)}
.calendario .festa{background:var(--surface)}
.calendario thead .oggi{box-shadow:inset 0 -3px var(--ink);color:var(--ink)}
.calendario td.usato{background:var(--surface-2);font-weight:600}
.calendario td.pieno{background:var(--accent);color:#fff;font-weight:700}
.calendario td.in-parte{box-shadow:inset 0 -4px var(--accent)}
.calendario .taglia th:first-child{padding-left:14px;font-weight:450}
.calendario .apri-taglie{display:flex;width:max-content;margin:3px 0 0;min-height:32px;font-size:13px}
/* tabelle con articoli a taglie (Magazzino, calendario del noleggio): taglie chiuse finché non si apre la casella; restano aperte se un numero è sbagliato, se no il browser non potrebbe mostrarlo */
tbody:not(:has(.apri-taglie :checked)):not(:has(.taglia input:invalid)) .taglia{display:none}
.apri-taglie{position:relative;display:inline-flex;align-items:center;gap:8px;width:auto;min-height:36px;margin-left:10px;padding:0 12px;border:1.5px solid var(--line-strong);border-radius:var(--r);font-size:14px;color:var(--ink);white-space:nowrap;cursor:pointer}
.apri-taglie:hover{border-color:var(--ink)}
.apri-taglie:has(:focus-visible){outline:2px solid var(--accent);outline-offset:3px}
.apri-taglie::after{content:"";width:7px;height:7px;margin-top:-4px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.apri-taglie:has(:checked)::after{margin-top:4px;transform:rotate(225deg)}
.apri-taglie input{width:1px;min-height:0;height:1px;margin:0}
@media (max-width:600px){.apri-taglie{display:flex;width:max-content;margin:4px 0 0}}
.errore ul{margin:6px 0 0;padding-left:20px;font-weight:400}
.errore>p:has(+ul){margin:0}
.totali th[scope=row]{font-size:16px;font-weight:550;color:var(--ink)}
.totali :is(td,th):nth-child(n+2){width:1%;padding-left:20px;text-align:right;font-variant-numeric:tabular-nums}
.totali :is(td,th){overflow-wrap:normal}
@media (max-width:520px){.totali :is(td,th):nth-child(n+2){padding-left:10px}}
.ingresso{max-width:460px;margin-inline:auto}
.ingresso h1{font-size:clamp(36px,4vw,48px)}
.ingresso form+p{margin-top:24px}
.trappola{position:absolute;left:-9999px}

/* pagina iniziale: titolo sopra e schede basse su tutta la larghezza */
section.piena{display:block;padding-block:clamp(24px,2.6vw,36px)}
section.richiamo{margin-block:8px clamp(16px,2vw,28px);padding:clamp(20px,2.4vw,32px);background:var(--surface);border-left:4px solid var(--accent)}
.richiamo h2{margin-top:0}
.richiamo p{max-width:64ch}
.richiamo p:last-child{display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;margin-bottom:0}
section.piena>h2{margin-bottom:16px}
.schede{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:10px;margin:0;padding:0;list-style:none}
@media (min-width:900px){.schede.per-te{grid-template-columns:repeat(3,minmax(0,1fr))}}
.schede li{display:grid;margin:0}
.schede a{display:grid;grid-template-columns:minmax(0,1fr) auto;align-content:start;gap:4px 12px;padding:16px 18px;background:var(--surface);text-decoration:none;transition:background-color .2s var(--ease)}
.schede a:hover{background:var(--surface-2);color:var(--ink)}
.schede strong{font-size:18px;font-weight:650;line-height:1.25;letter-spacing:-.02em}
.schede span{grid-column:1/-1;font-size:15px;line-height:1.4;color:var(--ink-2)}
.schede a::after{content:"→";grid-area:1/2;line-height:1.3;font-weight:600;transition:transform .25s var(--ease)}
.schede form{display:grid;margin:0}
/* pagina iniziale sul telefono: icone (icone.js) al posto delle schede con la spiegazione */
.ico{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.ico path+path{stroke:var(--accent)}
.icone :is(.ico,.breve,.numero),.mostra-tutto{display:none}
@media (max-width:600px){
  /* «Da fare»: con più di cinque righe se ne vedono quattro, le altre con «Mostra tutto» (una casella, senza JavaScript) */
  .da-fare:has(+.mostra-tutto>input:not(:checked))>li:nth-child(n+5){display:none}
  .mostra-tutto{display:flex;align-items:center;position:relative;width:fit-content;min-height:48px;margin-top:8px;font-weight:600;color:var(--ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
  .mostra-tutto input{width:1px;min-height:0;margin:0}
  .mostra-tutto:has(:focus-visible){outline:2px solid var(--accent);outline-offset:2px}
  .mostra-tutto :checked+span,.mostra-tutto :not(:checked)+span+span{display:none}
  .icone .schede{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .icone .schede :is(span,.intero),.icone a::after{display:none}
  .icone .schede a{position:relative;grid-template-columns:minmax(0,1fr);justify-items:center;gap:8px;min-height:92px;padding:14px 4px 10px;text-align:center}
  .icone :is(.ico,.breve){display:block}
  .icone .schede strong{font-size:13px;font-weight:600;line-height:1.2;letter-spacing:-.01em;hyphens:auto}
  .icone .numero{display:block;position:absolute;top:6px;right:6px;margin:0}
}
.scheda-demo{display:grid;grid-template-columns:minmax(0,1fr);justify-content:stretch;align-content:start;gap:4px;min-height:0;height:100%;padding:16px 18px;border:0;background:var(--surface);color:var(--ink);text-align:left;font-weight:400}
.scheda-demo:hover{background:var(--surface-2)}
.avviso--demo{background:#FFE27A;color:var(--ink);font-weight:450}
.demo-riga{display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px;padding-block:8px}
.demo-riga p{margin:0;padding:0;flex:1 1 320px}
.demo-riga form{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0}
.demo-riga label{display:flex;align-items:center;gap:8px;width:auto;margin:0;font-weight:550}
.demo-riga select{min-height:40px;width:auto}
.demo-riga button{min-height:40px;padding:0 14px;background:var(--bg);border-color:var(--ink);color:var(--ink)}
.demo-riga button:hover{background:var(--ink);color:#fff}
.temi{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:24px 10px}
.temi h3{margin:0 0 10px;font-size:16px;font-weight:600;letter-spacing:-.01em;color:var(--muted)}
.elenco.da-fare li:first-child{padding-top:0}
.elenco.da-fare li:last-child{padding-bottom:0}
.da-fare a{display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;font-weight:600;text-decoration:none}
.da-fare a::after{content:"→";color:var(--accent);transition:transform .25s var(--ease)}
.da-fare .numero{margin:0 12px 0 0}
.da-fare a>span:first-child{display:flex;align-items:center}
@media (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference){.schede a:hover::after,.da-fare a:hover::after{transform:translateX(4px)}}

form{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;justify-items:start}
label{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;width:100%;min-width:0;font-size:15px;font-weight:550;color:var(--ink-2)}
input,textarea,select{width:100%;min-width:0;min-height:48px;padding:10px 12px;border:1.5px solid var(--line-strong);border-radius:0;background:var(--bg);color:var(--ink);font:500 16px/1.5 var(--font)}
textarea{resize:vertical}
input:focus,textarea:focus,select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(239,28,36,.18)}
.codice{font-size:26px;letter-spacing:.12em}
.spunta{display:flex;align-items:center;gap:10px}
.spunta small{display:block;font-size:14px;font-weight:400;line-height:1.4;color:var(--muted)}
.spunta input{flex:none;width:22px;min-height:22px;height:22px;margin:0;accent-color:var(--accent)}
.scegli{margin:0 0 8px;padding:0;border:0}
.scegli legend{margin-bottom:10px;padding:0;font-weight:600}
.scegli .spunta{margin-bottom:12px;align-items:flex-start}
.spunta:has(:disabled),input:disabled{color:var(--muted);cursor:not-allowed}
input:disabled{background:var(--surface);opacity:1}
button,.bottone,.apri>summary{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border:1.5px solid var(--line-strong);border-radius:0;background:transparent;color:var(--ink);font:600 15px/1.2 var(--font);text-decoration:none;cursor:pointer;transition:background-color .2s var(--ease),color .2s var(--ease),border-color .2s var(--ease),transform .2s var(--ease)}
button:hover{border-color:var(--ink)}
button:active,.bottone:active{transform:scale(.97)}
button.primario,.bottone,.apri>summary{background:var(--accent);border-color:var(--accent);color:#fff}
button.primario:hover,.bottone:hover,.apri>summary:hover{background:var(--accent-hover);border-color:var(--accent-hover);color:#fff}
@media (prefers-reduced-motion:reduce){*,*::after{transition-property:color,background-color,border-color!important}button:active,.bottone:active{transform:none}}
.coppia{display:grid;grid-template-columns:1fr 1fr;gap:12px;width:100%}
.riga{display:grid;grid-template-columns:1fr 110px;gap:12px;width:100%;min-width:0;margin:0;padding:14px 18px 20px;border:1px solid var(--line-strong)}
.riga label:last-child{grid-column:1/-1}
.riga label{align-content:end}
@media (max-width:520px){.riga,.coppia{grid-template-columns:1fr}}
legend{padding:0 6px;font-size:15px;font-weight:700}
/* un modulo da aprire con un pulsante: prima viene l'elenco */
.apri{max-width:860px;margin-bottom:clamp(28px,3vw,44px)}
.apri>summary{list-style:none}
.apri>summary::-webkit-details-marker{display:none}
.apri[open]>summary{background:transparent;border-color:var(--ink);color:var(--ink)}
.corso{display:contents}
.corso:has([value=sanitario]:checked) .c-disciplina,
.corso:not(:has([value=sanitario]:checked)) :is(.c-sanitario,.c-scadenza),
.corso:has([value=sanitario]:checked):not(:has(.c-sanitario [value="*"]:checked)) .c-nome,
.corso:not(:has([value=sanitario]:checked):has(.c-sanitario [value="*"]:checked)) .c-rinnovo,
.corso:not(:has([value=cas]:checked,[value=gs]:checked)) .c-aggiornamento,
.corso:not(:has([value=gs]:checked):has(.c-disciplina [value=alpinismo]:checked)) .c-alpinismo,
.corso:not(:has([value=gs]:checked):has(.c-disciplina [value=sci]:checked)) .c-sci,
.corso:not(:has([value=gs]:checked):has(.c-disciplina [value=arrampicata]:checked)) .c-arrampicata,
.corso:has([value=gs]:checked) :is(.c-nome,.c-aggiornamento){display:none}
.corso:has([value=gs]:checked):has(.c-disciplina [value=alpinismo]:checked):has(.c-alpinismo [value="*"]:checked) .c-nome,
.corso:has([value=gs]:checked):has(.c-disciplina [value=sci]:checked):has(.c-sci [value="*"]:checked) .c-nome,
.corso:has([value=gs]:checked):has(.c-disciplina [value=arrampicata]:checked):has(.c-arrampicata [value="*"]:checked) .c-nome,
.corso:has([value=gs]:checked):has(.c-disciplina [value=altro]:checked) .c-nome{display:grid}
.corso:has([value=gs]:checked):has(.c-disciplina [value=alpinismo]:checked):has(.c-alpinismo [value="*"]:checked) .c-aggiornamento,
.corso:has([value=gs]:checked):has(.c-disciplina [value=sci]:checked):has(.c-sci [value="*"]:checked) .c-aggiornamento,
.corso:has([value=gs]:checked):has(.c-disciplina [value=arrampicata]:checked):has(.c-arrampicata [value="*"]:checked) .c-aggiornamento,
.corso:has([value=gs]:checked):has(.c-disciplina [value=altro]:checked) .c-aggiornamento{display:flex}
.apri>form{margin-top:16px;padding:clamp(18px,2.4vw,28px);background:var(--surface)}
.cerca{display:flex;gap:8px;margin-bottom:24px}
.cerca label{flex:1}
form.filtri{grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));align-items:end;gap:12px;margin-bottom:clamp(24px,3vw,40px)}
.apri--secondo>summary{background:transparent;border-color:var(--line-strong);color:var(--ink)}
.apri--secondo>summary:hover{background:transparent;border-color:var(--ink);color:var(--ink)}
.apri:has(+.apri){margin-bottom:12px}

.muted{color:var(--muted);font-size:15px;font-weight:400}
form+.muted{margin-top:20px}.elenco+.muted{margin-top:14px}
.errore,.fatto{margin-bottom:24px;padding:14px 18px;border-left:4px solid var(--accent);background:var(--surface);font-weight:550}
.fatto{border-color:var(--ok)}
.nota{padding:14px 18px;background:var(--surface)}
.data{padding:14px 18px;border-left:4px solid var(--ink);background:var(--surface)}
.testo{white-space:pre-line}
.elenco{list-style:none;margin:0;padding:0}
.elenco li{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 20px;padding:14px 0;border-bottom:1px solid var(--line)}
.elenco>li:first-child{padding-top:4px}.elenco>li:last-child{border-bottom:0}
.elenco a{font-weight:600}
.elenco .stato{align-self:flex-start}
.lungo{flex:1 1 320px;min-width:0}
.referenti label{width:auto;flex:0 1 260px}
.referenti .tutta{flex-basis:100%}
ol{margin:0 0 20px;padding-left:22px}
li+li{margin-top:6px}
.elenco li+li{margin-top:0}
.sezioni{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:clamp(28px,3vw,44px)}
.sezioni a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1.5px solid var(--line-strong);font-size:15px;font-weight:550;text-decoration:none;color:var(--ink-2);transition:border-color .2s var(--ease),color .2s var(--ease)}
.sezioni a:hover{border-color:var(--ink);color:var(--ink)}
.sezioni a[aria-current]{background:var(--ink);border-color:var(--ink);color:#fff}
.pagine{display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px 20px;margin-top:20px}

.voce+.voce{border-top:1px solid var(--line)}
.voce>summary{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;position:relative;padding:14px 32px 14px 0;cursor:pointer;list-style:none}
.voce>summary::-webkit-details-marker{display:none}
.voce>summary::after{content:"";position:absolute;right:8px;top:24px;width:8px;height:8px;border-right:1.5px solid;border-bottom:1.5px solid;transform:translateY(-3px) rotate(45deg);transition:transform .2s var(--ease)}
.voce[open]>summary::after{transform:rotate(225deg)}
.voce>summary:hover strong{color:var(--accent)}
.voce>form{padding:8px 0 20px}
.ruoli{display:inline-flex;flex-wrap:wrap;gap:6px}
.ruoli:empty{display:none}
.comanda{margin-bottom:16px;padding:clamp(18px,2.2vw,26px) clamp(18px,2.2vw,26px) 8px;border:1px solid var(--line-strong)}
.comanda>form{margin-bottom:20px}
/* spese.js: nome e date si scrivono solo per una gita fuori programma */
.campi.altra-gita{width:100%}
form:has([name=gita_id]):not(:has([name=gita_id] option[value=""]:checked)) .altra-gita{display:none}
/* «Mi offro» e «Non posso» affiancati (sostituti.js); il modulo aperto prende tutta la riga */
.risposte{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px;margin-bottom:16px}
.cerca-co{margin-block:20px 24px}.cerca-co .risposte{margin-bottom:0}.cerca-co>.muted{margin:12px 0 0}
#calendario .risposte{margin-top:20px}@media (max-width:480px){#calendario .bottone{padding-inline:12px}}
.risposte>*{margin:0}.risposte>[open],.risposte>p{flex:1 0 100%}
.comanda--dentro{margin:0;padding:4px 0 8px;border:0}
.comanda ul{margin:0 0 16px;padding-left:20px}
.passo{margin-bottom:16px;padding-top:12px;border-top:1px solid var(--line)}
.passo h3{margin:0 0 6px;font-size:17px;font-weight:650}
.passo form{margin-bottom:12px}
.testa{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 16px;margin:0 0 4px}
.testa strong{font-size:19px;font-weight:650;line-height:1.25;letter-spacing:-.015em}
.stato{padding:3px 10px;background:var(--surface-2);font-size:14px;font-weight:600;line-height:1.5}
.stato--presto{box-shadow:inset 0 0 0 1.5px var(--accent);background:var(--bg);color:var(--accent)}
.stato--da_pagare,.stato--da_versare,.stato--scaduto{background:var(--accent);color:#fff}
.stato--confermata,.stato--arrivata,.stato--approvata,.stato--versata,.stato--iscritto,.stato--concluso,.stato--valido{background:var(--ok);color:#fff}
.elimina,.storia{margin-bottom:16px;font-size:15px}
.elimina>summary,.storia>summary{width:fit-content;padding:4px 0;cursor:pointer;color:var(--muted)}
.elimina>summary:hover,.storia>summary:hover{color:var(--ink)}
.storia ul{margin:8px 0 0;padding-left:20px}
.elimina form{padding-top:10px}
.elimina p{margin:0}
.rotture fieldset{margin:10px 0;padding:0;border:0}
.rotture legend{padding:0;font-weight:600}
.rotture fieldset label{display:flex;align-items:center;gap:12px;margin:6px 0;font-weight:400}
.rotture fieldset label span{flex:1;min-width:0}
.rotture fieldset input{flex:none;width:84px;margin:0}
.elimina form+form{margin-top:16px;padding-top:16px;border-top:1px solid var(--line)}
table{width:100%;margin-bottom:16px;border-collapse:collapse;font-size:16px}
th,td{padding:10px 12px 10px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
tbody:last-child>tr:last-child>:is(th,td){border-bottom:0}
th{overflow-wrap:normal;font-size:14px;color:var(--muted)}
.scorre{overflow-x:auto}
.qr{display:block;width:min(100%,300px);height:auto;margin-bottom:24px;border:1px solid var(--line)}
.scorre table{min-width:640px}
.scorre.stretta table{min-width:0}   /* tabelle piccole (totali): scorrono solo se proprio non ci stanno */
/* angoli arrotondati, stesse misure del sito (fondo di assets/site.css); dritte le fasce larghe come lo schermo e le griglie dei calendari */
:root{--r-s:6px;--r:12px;--r-l:20px}
button,.bottone,.apri>summary,.menu>summary,input:not([type=checkbox],[type=radio]),textarea,select,.mese a,.sezioni a,
.errore,.fatto,.nota,.data,.qr{border-radius:var(--r)}
.sotto{border-radius:16px;overflow:hidden}
.stato{border-radius:var(--r-s)}
.numero{border-radius:99px}
section.richiamo,.schede a,.scheda-demo,.materiale,.gruppo-materiale,.riga,.apri>form,.comanda{border-radius:var(--r-l)}
.comanda--dentro{border-radius:0}
/* dritto il lato con la barretta colorata */
section.richiamo,.errore,.fatto,.data{border-top-left-radius:0;border-bottom-left-radius:0}
@media (max-width:600px){:root{--r-l:16px}}
`;
