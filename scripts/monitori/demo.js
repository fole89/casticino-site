// Area di prova (wrangler.toml › [env.demo], variabile DEMO = "1"): la stessa area riservata con persone e dati inventati,
// per mostrarla al comitato e ai capigita. Si entra scegliendo una persona, senza codice; le e-mail non partono ma finiscono
// nella tabella «posta» (Posta inviata, /demo/posta, con quelle del noleggio di prova); la redazione scrive nella tabella
// «demo_file» invece che su GitHub (github.js). Ogni notte, e con «Riparti da capo», azzera() cancella tutto e rimette i dati di partenza.
// Niente di vero qui dentro: solo i file pubblici del sito (avvisi, guardiani, persone, capigita) sono copiati dal sito.

import { DEMO_PERSONE, Errore, html, pagina, modulo, vai, biscotto, ricordaPagina, paginaChiesta, casuale, impronta, oggi, piuGiorni, ora, haRuolo, aggiornaNoleggio } from "./comune.js";
import { passaA } from "./notifiche.js";
import { gitaProgramma } from "./programma.js";
import { xlsx } from "./xlsx.js";
import CARTA from "./demo/carta.jpg";
import VIA from "./demo/via.jpg";

const ORA = 3600e3;
const SESSIONE_ORE = 12;

export const demo = (env) => env.DEMO === "1";

// ------------------------------------------------------------------ pagine

// ingresso, cambio di persona e «Riparti da capo»; null = la pagina la fa worker.js
export async function instradaDemo(c) {
  const { url, request, env } = c, via = url.pathname, post = request.method === "POST";
  if (via === "/demo/entra" && post) return entra(c);
  if (["/accedi", "/codice", "/richiesta"].includes(via)) return vai("/");
  if (!c.io) {
    if (via === "/" && !post) return ingresso(c);
    return vai("/", ricordaPagina(c));
  }
  if (via === "/demo/iscrizioni.xlsx" && !post) return iscrizioni(c);
  if (via === "/demo/azzera" && post) {
    if (!haRuolo(c.io, "amministrazione")) throw new Errore("Può ripartire da capo solo chi ha il ruolo di amministratore.", 403);
    await azzera(env);
    return vai("/", [biscotto("sessione", "", 0)]);
  }
  return null;
}

// iscritti inventati, per provare la lista della preparazione
const ISCRITTI = [["Marta", "Colombo", "079 000 01 01", "Pietro Colombo (marito), 079 000 02 01"], ["Nicola", "Ferrari", "079 000 01 02", "Lucia Ferrari 079 000 02 02"], ["Andrea", "Galli", "079 000 01 03", "Anna (sorella) +41 79 000 02 03"], ["Sara", "Rossi", "079 000 01 04", ""],
  ["Paolo", "Conti", "079 000 01 05", "Rita Conti, 091 000 02 05"], ["Irene", "Poretti", "079 000 01 06", "Fabio Poretti 079 000 02 06"]];

// un Excel fatto come quello degli iscritti di Droptour: i capigita senza iscrizione, le domande della gita in fondo senza intestazione
async function iscrizioni({ env, url }) {
  const x = await gitaProgramma(env, Number(url.searchParams.get("gita")) || 0);
  if (!x) throw new Errore("Gita non trovata.", 404);
  const titoli = ["Vocativo", "Cognome", "Nome", "Via e no.", "NAP", "Luogo", "Paese", "E-Mail", "Telefono P", "E-Mail publik", "Mobile", "Sigla", "Anno di nascita", "Numero AVS", "Comunicazione", "Data dell’iscrizione", "Attività", "Data di inizio", "Direzione", "Status", "Tipo di gita", "", "", ""];
  const giorno = x.dal.split("-").reverse().map(Number).join(".");
  const righe = [...x.capigita.map((n) => { const [nome, ...resto] = n.split(" "); return ["", resto.join(" "), nome, "Via Inventata 1", "6500", "Bellinzona", "ch", "prova@esempio.ch", "", "", "079 000 00 09"]; }),
    ...ISCRITTI.map(([nome, cognome, tel, contatto]) => ["", cognome, nome, "Via Inventata 2", "6900", "Lugano", "ch", "prova@esempio.ch", "", "", tel, "", "1985", "", "", "1.12.2026", x.titolo, giorno, x.capigita.join(", "), "3", x.sigla, "Sì", "No", contatto])];
  return new Response(xlsx("Iscrizioni", titoli.map((titolo) => ({ titolo, larghezza: 16 })), righe), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="Iscrizioni-esempio.xlsx"' } });
}

async function ingresso(c) {
  // la prima volta il database è vuoto: si riempie da solo
  if (!(await c.env.DB.prepare("SELECT 1 FROM monitori LIMIT 1").first())) await azzera(c.env);
  return pagina(c, "Area di prova", html`
    <h1>Area di prova</h1>
    <p class="lead">Qui puoi provare tutta l’area riservata senza paura di sbagliare: persone e dati sono inventati, le e-mail non partono davvero e ogni notte si riparte da capo.</p>
    <section class="piena"><h2>Con chi vuoi entrare?</h2>
      <ul class="schede">${DEMO_PERSONE.map((p) => html`<li><form method="post" action="/demo/entra"><input type="hidden" name="persona" value="${p.id}">
        <button class="scheda-demo"><strong>${p.nome}</strong><span>${p.chi}</span></button></form></li>`)}</ul>
      <p class="muted">Puoi cambiare persona in ogni momento dalla barra gialla in cima alla pagina.</p>
    </section>`);
}

async function entra(c) {
  const { env } = c, id = Number((await modulo(c)).get("persona"));
  if (!DEMO_PERSONE.some((p) => p.id === id)) throw new Errore("Scegli una delle persone.");
  if (!(await env.DB.prepare("SELECT 1 FROM monitori WHERE id = ?").bind(id).first())) await azzera(env);
  if (c.io) await env.DB.prepare("DELETE FROM sessioni WHERE id = ?").bind(c.io.sessione).run();
  await passaA(c, id);
  const sessione = casuale();
  await env.DB.prepare("INSERT INTO sessioni (id, monitore, scade) VALUES (?, ?, ?)").bind(await impronta(sessione), id, Date.now() + SESSIONE_ORE * ORA).run();
  return vai(paginaChiesta(c, DEMO_PERSONE.find((p) => p.id === id).breve === "capanna" ? { capanna: "1" } : {}), [biscotto("sessione", sessione, SESSIONE_ORE * 3600), biscotto("verso", "", 0)]);
}

// dopo le impostazioni e i numeri del menu (worker.js), come le altre pagine
export async function paginaPosta(c) {
  const { env } = c;
  await tabelle(env);
  const [mie, noleggio] = await Promise.all([
    env.DB.prepare("SELECT * FROM posta ORDER BY quando DESC LIMIT 100").all().then((x) => x.results),
    env.NOLEGGIO.postaDemo().catch(() => []),
  ]);
  const tutte = [...mie.map((x) => ({ ...x, da: "Area riservata" })), ...noleggio.map((x) => ({ ...x, da: "Noleggio materiale" }))]
    .sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 100);
  return pagina(c, "Posta inviata", html`
    <h1>Posta inviata</h1>
    <p>Le e-mail che l’area avrebbe spedito: qui non partono, ma puoi leggere cosa riceverebbe ognuno. Le notifiche invece partono davvero, verso i telefoni dove le hai attivate. Le più recenti in cima.</p>
    ${tutte.length ? html`<section class="piena">${tutte.map((x) => html`<details class="voce"><summary><strong>${x.oggetto}</strong>
      <span class="muted">a ${x.nome || x.a} · ${ora(x.quando)} · ${x.da}</span></summary><p class="testo">${x.corpo}</p></details>`)}</section>`
      : html`<p class="muted">Ancora nessuna e-mail: prova a mandare una richiesta o a confermarne una.</p>`}`);
}

// ------------------------------------------------------------------ e-mail e finto GitHub

// le stesse tabelle le crea anche mail() in comune.js, che scrive in «posta»
async function tabelle(env) {
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS posta (id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, a TEXT NOT NULL, nome TEXT NOT NULL, oggetto TEXT NOT NULL, corpo TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS demo_file (percorso TEXT PRIMARY KEY, sha TEXT NOT NULL, testo TEXT NOT NULL)"),
  ]);
}

export async function cartellaDemo(env, percorso) {
  await tabelle(env);
  const { results } = await env.DB.prepare("SELECT percorso FROM demo_file WHERE percorso LIKE ?").bind(`${percorso}/%`).all();
  return results.map((r) => r.percorso.slice(percorso.length + 1)).filter((n) => !n.includes("/"));
}

export async function leggiDemo(env, percorsi) {
  if (!percorsi.length) return [];
  await tabelle(env);
  const { results } = await env.DB.prepare(`SELECT * FROM demo_file WHERE percorso IN (${percorsi.map(() => "?").join(",")})`).bind(...percorsi).all();
  const per = new Map(results.map((r) => [r.percorso, r]));
  return percorsi.map((p) => per.has(p) ? { sha: per.get(p).sha, dati: JSON.parse(per.get(p).testo) } : null);
}

// come salva() di github.js: si ferma se il file è cambiato nel frattempo; foto e PDF caricati non si tengono
export async function salvaDemo(env, scritti, Cambiato) {
  const attuali = await leggiDemo(env, scritti.map((x) => x.percorso));
  if (scritti.some((x, i) => (attuali[i] && attuali[i].sha) !== x.sha)) throw new Cambiato();
  await env.DB.batch(scritti.map(({ percorso, testo }) => testo === null ? env.DB.prepare("DELETE FROM demo_file WHERE percorso = ?").bind(percorso) : env.DB.prepare("INSERT INTO demo_file (percorso, sha, testo) VALUES (?, ?, ?) ON CONFLICT (percorso) DO UPDATE SET sha = excluded.sha, testo = excluded.testo")
    .bind(percorso, casuale().slice(0, 40), testo)));
  return {};
}

// ------------------------------------------------------------------ dati di partenza

const TABELLE = ["preparazioni_partecipanti", "preparazioni_immagini", "preparazioni_storia", "preparazioni", "sessioni", "dispositivi", "codici", "accessi", "calendari", "mail_spente", "conti", "promemoria", "registro", "riepilogo", "solleciti", "annullamenti", "no_sostituti", "offerte_sostituti", "sostituti", "idee", "no_proposte", "proposte", "programma_schede", "programma", "storico_gite",
  "tasse", "versamenti", "spese", "rimborsi", "corsi", "comande", "annunci", "letture", "documenti", "impostazioni", "posta", "demo_file", "monitori"];

const riga = (env, tabella, o) => env.DB.prepare(`INSERT INTO ${tabella} (${Object.keys(o).join(", ")}) VALUES (${Object.keys(o).map(() => "?").join(", ")})`)
  .bind(...Object.values(o).map((v) => v !== null && typeof v === "object" ? JSON.stringify(v) : v));

// cancella tutto e rimette i dati di partenza, con le date spostate su oggi
export async function azzera(env) {
  await tabelle(env);
  await env.DB.batch([...TABELLE.map((t) => env.DB.prepare(`DELETE FROM ${t}`)), env.DB.prepare("DELETE FROM sqlite_sequence")]);
  const listati = await env.ARCHIVIO.list();
  if (listati.objects.length) await env.ARCHIVIO.delete(listati.objects.map((o) => o.key));

  const g = (n) => piuGiorni(oggi(), n), ts = (n) => `${g(n)}T09:00:00.000Z`, adesso = new Date().toISOString(), anno = Number(oggi().slice(0, 4));
  const P = Object.fromEntries(PERSONE.map((p) => [p.id, p]));
  const chi = (id) => ({ nome: P[id].nome, email: P[id].email });
  const righe = [];

  for (const p of PERSONE) righe.push(riga(env, "monitori", { id: p.id, nome: p.nome, email: p.email, ruoli: p.ruoli, capanna: p.capanna || "", attivo: 1, creato: ts(-400) }));

  // archivio del programma: gite passate e future, con i capigita inventati
  let estate = 30;   // la gita estiva: il secondo sabato di luglio
  while (!/-07-(0[89]|1[0-4])$/.test(g(estate)) || new Date(g(estate)).getUTCDay() !== 6) estate++;
  const GITE = [
    [900101, "Pizzo Centrale", -150, -150, "SA", ["Attivi"], [1, 9]], [900102, "Traversata del Basodino", -120, -119, "SA", ["Attivi"], [1]],
    [900103, "Cascate di ghiaccio in Val Bedretto", -95, -95, "CASC", ["Attivi"], [10]], [900104, "Poncione di Braga", -60, -60, "ESC", ["Attivi", "Senior"], [1, 11]],
    [900105, "Corso valanghe base", -45, -44, "COR", ["Tutti"], [9, 12]], [900106, "Pizzo Tambò", -30, -30, "SA", ["Attivi"], [1]],
    [900107, "Ferrata del Monte San Salvatore", -20, -20, "FER", ["Giovani"], [12]], [900108, "Piz Medel", -8, -8, "SA", ["Attivi"], [1, 10]],
    [900113, "Cima di Gana Bianca", 0, 0, "SA", ["Attivi"], [1]], [900114, "Racchette al Passo del Sole", 1, 1, "RA", ["Attivi"], [10]], [900109, "Pizzo Rotondo", 12, 13, "SA", ["Attivi"], [1, 9]], [900110, "Racchette al Lucomagno", 20, 20, "RA", ["Senior"], [11]],
    [900111, "Haute Route Ticino", 45, 48, "SA", ["Attivi"], [1, 9]], [900112, "Arrampicata a Ponte Brolla", 70, 70, "ARR", ["Giovani"], [12]],
    [900115, "Poncione di Valscura, spigolo sud", estate, estate, "ALP", ["Attivi"], [1, 9]],
  ];
  for (const [id, titolo, dal, al, sigla, gruppi, capi] of GITE) righe.push(riga(env, "programma", {
    id, titolo, dal: g(dal), al: dal === al ? "" : g(al), sigla, gruppi, capigita: capi.map((x) => P[x].nome), annullata: 0, aggiornata: adesso,
    ...(dal >= 0 && { iscritti: (id % 7) + 4, posti: id % 2 ? 12 : 0 }) }));
  // storico delle statistiche: le stesse gite quest'anno e, spostate di un anno alla volta, nei tre anni prima (una su sei annullata)
  const TIPI = { SA: "Scialpinismo", CASC: "Cascate di ghiaccio", ESC: "Escursionismo", COR: "Corso di formazione", FER: "Ferrata", RA: "Racchette", ARR: "Arrampicata", ALP: "Alpinismo" };
  const DIFF = { SA: ["B", "PD"], CASC: ["C", "WI3"], ESC: ["A", "T2"], COR: ["", ""], FER: ["B", "K3"], RA: ["A", "WT2"], ARR: ["B", "5a"], ALP: ["C", "AD, 5a"] };
  for (let k = 0; k <= 3; k++) for (const [id, titolo, dal, al, sigla, gruppi, capi] of GITE) righe.push(riga(env, "storico_gite", {
    id: id + k * 1000, titolo, dal: g(dal - 365 * k), al: dal === al ? "" : g(al - 365 * k), sigla, tipo: TIPI[sigla], gruppi,
    capigita: capi.map((x) => P[x].nome), cond: DIFF[sigla][0], tecn: DIFF[sigla][1], stato: (id + k) % 6 ? "" : "annullata",
    posti: id % 2 ? 12 : null, iscritti: k === 0 && dal >= 0 ? (id % 7) + 4 : null, durata: null, aggiornata: adesso }));

  // i dettagli delle gite in programma, per la loro pagina
  for (const [id, , dal, , sigla] of GITE) if (dal >= 0) righe.push(riga(env, "programma_schede", { id, dettagli: { tipo: TIPI[sigla], stato: "", iscrizione: 1, iscrizione_dal: g(dal - 60), iscrizione_al: g(dal - 3),
    scheda: [["Ritrovo", "Ore 7:00, posteggio di Rivera, uscita dell&#x27;autostrada"], ["Esigenze", DIFF[sigla].filter(Boolean).map((x, i) => `${i ? "Tecn." : "Cond."} ${x}`).join("\n")],
      ["Percorso / Dettagli", "Salita per l&#x27;itinerario classico e discesa per lo stesso percorso. In caso di brutto tempo si sceglie una meta più bassa."],
      ["Costi", "Viaggio in auto private, spese divise tra i partecipanti."], ["Carte", "<a href=\"https://map.geo.admin.ch/\" rel=\"noopener\">Carta nazionale 1:25000</a>"]].filter((x) => x[1]) } }));

  // comande di materiale: una per stato, sulla prossima data d'ordine
  const giorno = prossimaData(g(14));
  const petzl = (nome, q, x) => ({ nome, quantita: q, link: `https://www.petzl.com/CH/it/Sport/${x}` });
  const comande = [
    [1, "inviata", [petzl("Casco Meteor", 1, "Caschi/METEOR"), petzl("Imbracatura Sitta", 1, "Imbracature/SITTA")], {}],
    [9, "da_pagare", [petzl("Piccozza Summit Evo", 1, "Piccozze/SUMMIT-EVO")], { totale: 15930, pagamento: "IBAN CH93 0076 2011 6238 5295 7, intestato a Marco Verdi (dato di prova)", paga_entro: g(10) }],
    [10, "confermata", [petzl("Frontale Swift RL", 2, "Lampade-frontali/SWIFT-RL")], { totale: 19800 }],
    [11, "arrivata", [petzl("Ramponi Vasak", 1, "Ramponi/VASAK")], { totale: 14250, messaggio: "Lo trovi in sede giovedì sera dalle 20, chiedi di Marco." }],
    [12, "consegnata", [petzl("Discensore Reverso", 3, "Assicuratori/REVERSO")], { totale: 8970 }],
  ];
  for (const [id, stato, r, extra] of comande) righe.push(riga(env, "comande", {
    monitore: id, ...chi(id), giorno: stato === "consegnata" ? g(-40) : giorno, stato, righe: r, note: id === 1 ? "Casco taglia 2, se possibile rosso." : "", ...extra, creata: ts(-20), aggiornata: ts(-3) }));

  // rimborsi della formazione
  const conto = (id) => `${P[id].nome}, Via Cantonale 1, 6500 Bellinzona`;
  righe.push(riga(env, "conti", { persona: 1, iban: "CH9300762011623852957", conto: conto(1) }));
  righe.push(
    riga(env, "rimborsi", { persona: 1, ...chi(1), tipo: "sanitario", corso: "Primo soccorso in montagna", ente: "Associazione svizzera dei samaritani", dal: g(30), al: g(31), costo: 42000,
      iban: "CH9300762011623852957", conto: conto(1), stato: "inviata", gite: 5, giorni: 7, programma: [], creata: ts(-4), aggiornata: ts(-4) }),
    riga(env, "rimborsi", { persona: 9, ...chi(9), tipo: "superiore", corso: "Capogita 2 sci alpinismo", ente: "Club Alpino Svizzero", dal: g(60), al: g(66), costo: 135000,
      iban: "CH9300762011623852957", conto: conto(9), stato: "approvata", contributo: 94500, anno, seduta: g(-10), gite: 6, giorni: 9, programma: [], creata: ts(-40), aggiornata: ts(-10) }),
    riga(env, "rimborsi", { persona: 10, ...chi(10), tipo: "agg_gs", corso: "Formazione continua G+S Alpinismo", ente: "Gioventù+Sport", dal: g(-50), al: g(-49), costo: 30000,
      iban: "CH9300762011623852957", conto: conto(10), stato: "da_versare", contributo: 12000, anno, seduta: g(-70), gite: 4, giorni: 10, programma: [], attestato: null, creata: ts(-90), aggiornata: ts(-5) }),
    riga(env, "rimborsi", { persona: 11, ...chi(11), tipo: "agg_sanitario", corso: "Aggiornamento BLS-AED", ente: "Croce Verde", dal: g(-120), al: g(-120), costo: 18000,
      iban: "CH9300762011623852957", conto: conto(11), stato: "versata", contributo: 3600, anno, seduta: g(-150), gite: 5, giorni: 11, programma: [], creata: ts(-160), aggiornata: ts(-100) }),
  );

  // corsi: Laura ha un G+S che scade a fine anno e un CAS ancora valido; gli altri chiedono di essere iscritti
  const corso = (persona, ambito, disciplina, nome, dal, al, stato, origine, agg = 0) => riga(env, "corsi", {
    persona, ambito, disciplina, aggiornamento: agg, corso: nome, ente: "", dal: g(dal), al: g(al), note: "", stato, origine, creata: ts(Math.min(dal - 30, -3)), aggiornata: ts(Math.min(al, -1)) });
  righe.push(
    corso(1, "gs", "sci", "Monitore G+S sci-escursionismo", -1060, -1055, "concluso", "dichiarata"),
    corso(1, "cas", "alpinismo", "Capogita estivo CAS", -1500, -1494, "concluso", "dichiarata"),
    corso(1, "sanitario", "", "BLS-AED", -640, -640, "concluso", "dichiarata"),
    // Sergio non aggiorna più il G+S ma il CAS sì: qualifica riconosciuta a livello CAS
    corso(8, "gs", "alpinismo", "Corso monitori", -3300, -3295, "concluso", "dichiarata"),
    corso(8, "cas", "alpinismo", "Aggiornamento capigita CAS", -500, -498, "concluso", "dichiarata", 1),
    corso(9, "gs", "alpinismo", "Formazione continua 1 alpinismo", 40, 41, "inviata", "richiesta", 1),
    corso(10, "cas", "sci", "Capogita invernale CAS", 75, 81, "approvata", "richiesta"),
    corso(12, "gs", "arrampicata", "Monitore G+S arrampicata sportiva", 25, 30, "iscritto", "richiesta"),
  );

  // tassa d'iscrizione: due gite di Laura da dichiarare, una di Luca già dichiarata e da versare
  const tassa = (id, persone) => { const x = GITE.find((y) => y[0] === id); return { id, titolo: x[1], dal: g(x[2]), al: x[2] === x[3] ? "" : g(x[3]), capigita: x[6].map((k) => P[k].nome), iscritti: persone, creata: adesso, aggiornata: adesso }; };
  righe.push(
    riga(env, "tasse", { ...tassa(900106, 8), stato: "attesa" }),
    riga(env, "tasse", { ...tassa(900108, 6), stato: "attesa" }),
    riga(env, "versamenti", { id: 1, persona: 9, ...chi(9), importo: 5000, stato: "aperto", creata: ts(-6), aggiornata: ts(-6) }),
    riga(env, "tasse", { ...tassa(900105, 10), stato: "dichiarata", partecipanti: 10, importo: 5000, persona: 9, nome: P[9].nome, versamento: 1 }),
  );

  // spese delle gite
  righe.push(
    riga(env, "spese", { persona: 1, ...chi(1), gita_id: 900108, gita: "Piz Medel", dal: g(-8), al: g(-8), km: 180, auto: 2700, mezzi: 0, pernottamento: 0, altro: 1200, totale: 3900,
      note: "Ricognizione del percorso il giorno prima.", ricevute: [], iban: "CH9300762011623852957", conto: conto(1), stato: "inviata", creata: ts(-5), aggiornata: ts(-5) }),
    riga(env, "spese", { persona: 10, ...chi(10), gita_id: 900103, gita: "Cascate di ghiaccio in Val Bedretto", dal: g(-95), al: g(-95), km: 0, auto: 0, mezzi: 4600, pernottamento: 0, altro: 0, totale: 4600,
      note: "Treno e AutoPostale.", ricevute: [], iban: "CH9300762011623852957", conto: conto(10), stato: "approvata", versato: 4600, creata: ts(-90), aggiornata: ts(-60) }),
  );

  // proposte per il prossimo programma, con l'inserimento aperto
  // le proposte si raccolgono in autunno: da novembre in poi sono già per l'anno dopo il prossimo
  const prossimo = anno + (Number(oggi().slice(5, 7)) >= 11 ? 2 : 1), d = (m, gg) => `${prossimo}-${String(m).padStart(2, "0")}-${String(gg).padStart(2, "0")}`;
  const PROPOSTE = [
    ["Pizzo Campo Tencia", 1, 9, [1, 18], [1, 18], "SA", ["Attivi"], "AD", "B"], ["Corso valanghe", 9, 12, [1, 10], [1, 11], "COR", ["Tutti"], "", ""],
    ["Cima di Gana Bianca", 10, 0, [2, 8], [2, 8], "SA", ["Attivi"], "PD", "B"], ["Racchette in Val Bavona", 11, 0, [2, 15], [2, 15], "RA", ["Senior"], "", "A"],
    ["Settimana bianca in Engadina", 1, 0, [3, 9], [3, 14], "SA", ["Attivi"], "AD", "C"], ["Cascate a Cogne", 10, 0, [1, 25], [1, 26], "CASC", ["Attivi"], "", "C"],
    ["Arrampicata a Ponte Brolla", 12, 0, [4, 19], [4, 19], "ARR", ["Giovani"], "5b", "B"], ["Ferrata del Pizzo d’Erna", 12, 0, [5, 24], [5, 24], "FER", ["Giovani"], "", "B"],
    ["Escursione al Pizzo di Claro", 11, 0, [6, 14], [6, 14], "ESC", ["Senior"], "", "B"], ["Rheinwaldhorn", 1, 10, [7, 11], [7, 12], "ALP", ["Attivi"], "PD+", "C"],
    ["Cena di fine stagione", 13, 0, [11, 20], [11, 20], "EVE", ["Tutti"], "", ""], ["Basodino per la via normale", 9, 0, [8, 22], [8, 23], "ALP", ["Attivi"], "PD", "B"],
  ];
  const CERCANO = ["Settimana bianca in Engadina", "Cascate a Cogne", "Basodino per la via normale"];
  for (const [titolo, capo, co, [m1, g1], [m2, g2], tipologia, gruppi, difficolta, condizione] of PROPOSTE) righe.push(riga(env, "proposte", {
    titolo, capogita: capo === 13 ? "Comitato" : P[capo].nome, co_capogita: co ? P[co].nome : "", data_inizio: d(m1, g1), data_fine: d(m2, g2), data_alternativa: ["COR", "EVE"].includes(tipologia) ? "" : new Date(Date.parse(d(m1, g1)) + 7 * 864e5).toISOString().slice(0, 10), gruppi, tipologia, difficolta, condizione,
    numero_partecipanti: tipologia === "EVE" ? "" : "8", descrizione: tipologia === "EVE" ? "" : "Itinerario classico, materiale da sci alpinismo o da alpinismo secondo la stagione.",
    creata_il: adesso.slice(0, 19).replace("T", " "), autore: P[capo] && capo !== 13 ? `area:${capo}` : "", cerca_co: CERCANO.includes(titolo) ? 1 : 0 }));
  const chiusura = `${g(45)}T23:59`;
  for (const [nome, valore] of [["programma_anno", String(prossimo)], ["programma_chiusura", chiusura], ["proposte_gite", "1"], ["email_sospese", "0"], ["codici_magazzino", JSON.stringify({ esterno: "1234", interno: "4321" })],
    ["emergenza", JSON.stringify(Object.fromEntries(Object.entries({ maggiore: [8, 9, 10], lieve: [8, 10], inverno: [10], estate: [8] }).map(([k, a]) => [k, a.map((p) => ({ nome: P[p].nome, telefono: `079 000 00 ${p + 10}` }))])))]]) {
    righe.push(riga(env, "impostazioni", { nome, valore, chi: P[7].nome, aggiornata: adesso }));
  }

  // le preparazioni: quella di Pizzo Rotondo è completa, fatta da Laura e Luca in più giorni (contenuto inventato); quella della Haute Route è appena cominciata, quella del Poncione di Valscura (montagna inventata) è estiva e completa, con cartina e schizzo della via
  const preparazione = (gita, dal, pronta, passi) => {
    const dati = { note: [], ultima_nota: 0 }, storia = passi.map(([giorni, persona, campi, note = []], i) => {
      const quando = ts(giorni), chi = P[persona].nome, nuove = note.map(([k, testo]) => ({ id: ++dati.ultima_nota, k, testo, quando, chi }));
      const { immagine_aggiunta, partecipanti, ...testi } = campi;   // le immagini e la lista stanno nelle loro tabelle
      Object.assign(dati, testi); dati.note.push(...nuove);
      return { gita, versione: i + 1, quando, chi, campi: { ...campi, ...(nuove.length && { nota_aggiunta: nuove }) } };
    }), ultimo = storia.at(-1);
    righe.push(riga(env, "preparazioni", { gita, dal: g(dal), versione: storia.length, dati, pronta, chi: ultimo.chi, creata: storia[0].quando, aggiornata: ultimo.quando }),
      ...storia.map((x) => riga(env, "preparazioni_storia", x)));
  };
  preparazione(900109, 12, 1, [
    [-9, 1, {
      percorso: "Esempio inventato per l’area di prova: non usarlo per una gita vera.\nDa All’Acqua per il bosco fino all’Alpe di Rotondo, poi nella conca verso nord. Canalone est (35–38° negli ultimi 150 m) fino al deposito sci, cresta a piedi fino in cima. Discesa per lo stesso percorso.",
      passaggi: "1. Uscita dal bosco a 1950 m: traversata sotto un pendio ripido, uno alla volta.\n2. Canalone est da 2750 m: distanze di 30 m, punto di raccolta sulla spalla a destra.\n3. Cresta finale: esposta, ramponi e piccozza, corda corta dove serve.",
      misure: "Sci: BS+. Cresta: PD, II. Circa 1580 m di dislivello: gruppo allenato, abituato ai ramponi.",
      carta: "Carta nazionale 1:25 000 e carta delle gite sciistiche 1:50 000, guida sci alpinismo del CAS. Ricognizione fatta da Luca fino all’Alpe di Rotondo una settimana fa.",
      partenza: "05:30", fattore: "5",
      tappe: [["All’Acqua", "1614", "", "", "", "Controllo ARTVA prima di partire"], ["Alpe di Rotondo", "2100", "3", "", "10", "Prima decisione: visibilità, neve ventata"], ["Conca a 2500 m", "2500", "2", "", "15", "Seconda decisione: canalone sì o no"],
        ["Deposito sci", "2900", "1.5", "", "15", "Canalone est, 35–38°"], ["Pizzo Rotondo", "3192", "0.4", "80", "30", "PD, cresta esposta"], ["Deposito sci", "2900", "0.4", "50", "10", "Discesa a piedi"], ["All’Acqua", "1614", "6.5", "80", "", "Discesa con gli sci"]] }],
    [-7, 9, {
      zone: "Pendio sopra la traversata a 1950 m: est, 32°.\nCanalone est: 35–38°, da 2750 a 2900 m, carico di neve dopo vento da ovest.\nConca sopra l’alpe: pendii sovrastanti a nord-est oltre i 35°, restare sul lato sinistro.",
      fauna: "Zona di tranquillità nel bosco sopra All’Acqua: si resta sulla traccia segnata fino a 1900 m, in salita e in discesa.",
      alternative: "Piano B: fermarsi alla conca a 2500 m e tornare per la stessa via.\nPiano C: altra meta con pendii sotto i 30°, se il bollettino dà grado 3 sopra i 2200 m.",
      rinuncia: "Grado 3 o più sulle esposizioni est sopra i 2400 m. Visibilità insufficiente alla conca. Deposito sci non raggiunto entro le 10:30. Vento forte in cresta: ci si ferma al deposito.",
      fuga: "Fino alla conca si può sempre rientrare per la traccia di salita. Riparo all’Alpe di Rotondo, chiusa ma con tettoia. Dal deposito sci in su nessuna via di fuga." },
    [["meteo", "Tendenza: alta pressione stabile, poi possibile passaggio di un fronte. Fonte: MeteoSvizzera."], ["neve", "Grado 3 marcato · NO–E sopra 2200 m · neve ventata\nAccumuli recenti dopo il vento da ovest degli ultimi giorni. Così il canalone non si fa."]]],
    [-4, 1, {
      gruppo: "Sei partecipanti e due capigita. Tutti con esperienza di sci alpinismo fino a BS; due sono alla prima cresta con i ramponi. Il ritmo lo dà il più lento.",
      cordate: "Laura davanti, Luca chiude.\nIn cresta: Laura con Andrea e Sara, Luca con Marta e Nicola; Paolo e Irene restano al deposito sci se non se la sentono.",
      materiale: ["ARTVA, pala e sonda per tutti", "Coltelli da neve", "Ramponi e piccozza", "Corda", "Farmacia", "Sacco bivacco o telo termico", "Carta topografica 1:25 000 su carta", "Bussola, altimetro o GPS", "Telefono carico e batteria di riserva", "Lampada frontale", "Kit di riparazione"],
      altro_materiale: "Laura: corda da 40 m, farmacia, radio.\nLuca: corda da 30 m, telo termico, kit di riparazione con pelli di riserva.\nARTVA, ramponi e caschi dal noleggio della sezione: li ritira Laura.",
      logistica: "Il primo giorno ritrovo alle 15:00 ad Airolo stazione, poi in auto (due auto) fino ad All’Acqua. Pernottamento e cena prenotati per otto, colazione alle 04:45.\nIl secondo giorno rientro ad Airolo verso le 15:00.",
      soccorso: "Campo buono fino a 1900 m e di nuovo dalla conca in su; nel vallone no: usare la radio o provare con un SMS.\nPosto adatto all’elicottero: ripiano della conca a 2500 m, senza cavi. Cavi della teleferica vicino all’alpe.",
      tre_casa_condizioni: "Bollettino e meteo ogni giorno dalla settimana prima. Partenza presto: il canalone prende il sole già alle 09:00.",
      tre_casa_terreno: "Tre passaggi chiave (traversata, canalone, cresta). Due punti di decisione: alpe e conca.",
      tre_casa_gruppo: "Otto persone, livello omogeneo sugli sci, meno in cresta. Conduzione divisa tra Laura e Luca, che conosce la zona." },
    [["neve", "Grado 2 moderato · NO–E sopra 2400 m · neve ventata\nGli accumuli si stanno assestando. Il gerente della capanna conferma la traccia fino alla conca, fatta ieri."]]],
    [-2, 9, {
      tre_posto_condizioni: "Visibilità, vento in cresta, neve fresca o ventata lungo la salita, segnali d’allarme (rumori, fessure), temperatura all’alba.",
      tre_posto_terreno: "La traccia segue il percorso previsto? Pendenza misurata alla conca. Accumuli all’entrata del canalone.",
      tre_posto_gruppo: "Controllo ARTVA alla partenza. Tempi rispettati all’alpe? Stanchezza e freddo, altri gruppi nel canalone.",
      tre_pendio_condizioni: "Canalone: accumuli freschi, sole, temperatura. Se la neve suona vuota si torna indietro.",
      tre_pendio_terreno: "Non si può aggirare. Uno alla volta, raccolta sulla spalla a destra, mai sotto l’uscita. In cresta: conseguenze di una caduta gravi, corda corta.",
      tre_pendio_gruppo: "Chi è stanco o insicuro si ferma al deposito con un’altra persona. Decide Laura, dopo aver sentito Luca.",
      luce_casa: "verde", luce_posto: "giallo", luce_pendio: "giallo" },
    [["meteo", "Soleggiato, zero termico a 1800 m, vento da nord-ovest debole, in cresta 25 km/h. Nuvole dal pomeriggio del secondo giorno, nessuna precipitazione prima di sera. Fonte: MeteoSvizzera."]]],
    [-1, 1, { controllo: ["0", "1", "2", "3", "4", "5"], decisione: "Si parte come previsto", motivo: "Pericolo sceso a moderato, meteo stabile, gruppo preparato. Il canalone si decide sul posto, alla conca. Se il bollettino della sera prima cambia, vale il piano C.", pronta: "1" },
    [["neve", "Grado 2 moderato · N–E sopra 2400 m · neve ventata\nNessuna nevicata negli ultimi cinque giorni, accumuli vecchi ben visibili. Traccia presente fino al deposito sci."]]],
  ]);
  preparazione(900113, 0, 0, [[-1, 1, { percorso: "Esempio inventato: salita classica, discesa per lo stesso percorso.", partecipanti: 7 }]]);
  preparazione(900111, 45, 0, [[-1, 1, { percorso: "Quattro giorni da capanna a capanna, da definire con Luca secondo l’innevamento.", alternative: "Due gite in giornata dalla stessa capanna, se la traversata non è in condizioni." }]]);

  const immagini = [];
  for (const [contenuto, didascalia, giorni, persona] of [[CARTA, "Salita e spigolo in rosso, discesa in blu. Carta inventata.", -6, 1], [VIA, "Spigolo sud, 6 tiri fino al 5a. Schizzo inventato.", -4, 9]]) {
    const m = { chiave: `preparazioni/${crypto.randomUUID()}.jpg`, didascalia };
    await env.ARCHIVIO.put(m.chiave, contenuto);
    righe.push(riga(env, "preparazioni_immagini", { gita: 900115, ...m, quando: ts(giorni), chi: P[persona].nome }));
    immagini.push(m);
  }
  preparazione(900115, estate, 1, [
    [-6, 1, {
      percorso: "Esempio inventato per l’area di prova: la montagna non esiste.\nDal posteggio all’Alpe di Valscura per la strada alpestre, poi traccia segnata bianco-rosso e pietraia fino all’attacco. Spigolo sud, 6 tiri, 225 m, 5a. Discesa a ovest per la bocchetta (tracce, un passaggio attrezzato) e ritorno all’alpe.",
      passaggi: "1. Pietraia sotto l’attacco: blocchi mobili, caduta sassi se c’è già qualcuno in parete. Casco dall’inizio della pietraia, si passa distanziati.\n2. Quarto tiro, 5a: 3 fix, il resto da proteggere con friend 0.5–1.\n3. Terrazzo dopo il quarto tiro: ultimo punto da cui ci si cala bene.\n4. Discesa verso la bocchetta: ripida ed esposta, corda corta o corda fissa se è bagnato.",
      misure: "AD, 5a, 6 tiri. Avvicinamento T4. Circa 1220 m di dislivello, giornata di 10 ore: gruppo allenato, che arrampica da secondo sul 5a con lo zaino.",
      carta: "Carta nazionale 1:25 000, guida di arrampicata. Via ripetuta da Luca due anni fa.",
      partenza: "05:00", fattore: "4.5",
      tappe: [["Posteggio", "1460", "", "", "", "Controllo del materiale"], ["Alpe di Valscura", "1558", "1.2", "", "5", "Ultima acqua"], ["Attacco", "2452", "2.2", "", "20", "Decisione: roccia asciutta, meteo, orario"],
        ["Poncione di Valscura", "2677", "", "180", "30", "6 tiri; al terrazzo entro le 10:30"], ["Bocchetta", "2204", "0.8", "75", "10", "Ripido, passaggio attrezzato"], ["Alpe di Valscura", "1558", "2", "", "15", ""], ["Posteggio", "1460", "1.2", "", "", ""]],
      immagine_aggiunta: [immagini[0]] }],
    [-4, 9, {
      alternative: "Piano B: solo i primi tre tiri, poi si esce a destra per la cengia e si scende a piedi.\nPiano C: falesia sopra l’alpe, se la roccia è bagnata o il tempo è incerto.",
      rinuncia: "Temporali previsti prima delle 15:00. Roccia bagnata all’attacco. Attacco non raggiunto entro le 08:30 o terrazzo non raggiunto entro le 10:30. Più di due cordate davanti.",
      fuga: "Dalla cengia (3ª sosta) a piedi verso destra. Dal terrazzo tre calate da 45 m sulla via. Più in alto conviene uscire in cima. Riparo: Alpe di Valscura, aperta da fine giugno.",
      gruppo: "Quattro partecipanti e due capigita. Tutti arrampicano da secondo sul 5a; due sono alla prima via lunga.",
      cordate: "Tre cordate da due. Laura con Marta, Luca con Nicola, Andrea con Sara: Andrea va da primo sui tiri fino al 4c, sul quarto tiro Luca gli lascia le protezioni.\nOrdine: Luca, Andrea, Laura per ultima. Ci si aspetta a ogni sosta comoda.",
      immagine_aggiunta: [immagini[1]] },
    [["meteo", "Di solito questa nota si scrive pochi giorni prima; qui serve da esempio.\nTendenza: alta pressione, dal pomeriggio possibili temporali di calore. Fonte: MeteoSvizzera."], ["neve", "Il guardiano della capanna vicina: pietraia senza neve, canale di discesa ancora con un nevaio di 30 m, aggirabile a sinistra."]]],
    [-3, 1, {
      materiale: ["Casco e imbracatura", "Corda", "Protezioni e rinvii", "Farmacia", "Sacco bivacco o telo termico", "Carta topografica 1:25 000 su carta", "Bussola, altimetro o GPS", "Telefono carico e batteria di riserva", "Lampada frontale"],
      altro_materiale: "Per cordata: due mezze corde da 50 m, 10 rinvii, friend 0.3–2, dadi, fettucce lunghe.\nLaura: farmacia, spezzone da 20 m per la discesa.\nLuca: radio, telo termico, maglie rapide e cordini per le calate.\nCaschi per due partecipanti dal noleggio della sezione.",
      logistica: "Ritrovo alle 04:00 al posteggio di Rivera, due auto. Posteggio a pagamento, servono monete.\nRientro alle auto verso le 16:00.",
      soccorso: "Campo sullo spigolo e in cima; all’alpe no, si torna cinque minuti verso il posteggio.\nElicottero: prato sotto l’alpe, attenzione al cavo della teleferica. Sullo spigolo solo con il verricello.",
      tre_casa_condizioni: "Meteo ogni giorno dal mercoledì. Spigolo a sud: asciuga in mezza giornata. Temporali di calore dal pomeriggio, quindi cima entro mezzogiorno.",
      tre_casa_terreno: "Passaggi chiave: pietraia, quarto tiro, discesa. Punti di decisione: attacco, cengia, terrazzo.",
      tre_casa_gruppo: "Sei persone, tre cordate autonome. Due alla prima via lunga: ripasso di soste e calate in falesia la settimana prima.",
      tre_posto_condizioni: "Roccia asciutta? Nuvole che crescono già al mattino? Vento in cresta. Nevaio nel canale di discesa.",
      tre_posto_terreno: "Altre cordate davanti o sopra? Sassi mobili nella pietraia. Soste in buono stato.",
      tre_posto_gruppo: "Controllo del compagno all’attacco. Tempi della prima cordata sui primi due tiri. Chi ha freddo o paura lo dice subito." },
    ],
    [-2, 9, {
      tre_pendio_condizioni: "Quarto tiro: in ombra fino alle 9, può restare umido. Tuoni o cumuli scuri: ci si cala.",
      tre_pendio_terreno: "Una caduta al quarto tiro finisce sul terrazzo: proteggere subito. In discesa niente sassi sopra chi precede.",
      tre_pendio_gruppo: "Al terrazzo ci si ferma tutti: chi è stanco scende con Luca. Decide Laura.",
      luce_casa: "verde", luce_posto: "verde", luce_pendio: "giallo",
      risk: ["1", "2", "1", "2", "3", "3", "3", "2", "2", "2", "3", "3"], risk_note: "Pesano la lunghezza e le due persone alla prima via lunga. Lo spigolo è ben protetto fino al terrazzo." }],
    [-1, 1, { controllo: ["0", "1", "2", "3", "4", "5"], decisione: "Si parte come previsto", motivo: "Roccia asciutta, temporali solo dal tardo pomeriggio, gruppo preparato. All’attacco si ricontrolla: se alle 08:30 non siamo pronti a partire, vale il piano C.", pronta: "1" },
    [["meteo", "Soleggiato, zero termico a 4200 m, vento debole. Cumuli dal primo pomeriggio, rischio di temporali basso prima delle 17. Fonte: MeteoSvizzera."]]],
  ]);

  for (const [gita, fine, quanti] of [[900113, 0, 6], [900109, 13, 6], [900115, estate, 4]]) righe.push(riga(env, "preparazioni_partecipanti", { gita, fine: g(fine), quando: ts(-1), chi: P[1].nome,
    lista: [{ nome: P[1].nome, telefono: "079 000 00 11", emergenza: "Marco Bianchi (marito), 079 000 02 11" }, ...(gita === 900113 ? [] : [{ nome: P[9].nome, telefono: "079 000 00 19", emergenza: "Giulia Moretti 079 000 02 19" }]), ...ISCRITTI.slice(0, quanti).map(([nome, cognome, telefono, emergenza]) => ({ nome: `${nome} ${cognome}`, telefono, emergenza }))] }));

  // «Cerca sostituto»: Fabio e Martina cercano; per la gita di Laura si parte da zero, per la dimostrazione
  const ricerca = (id, gita, persona, tipo, testo, quando) => { const x = GITE.find((y) => y[0] === gita); return riga(env, "sostituti", { id, gita, titolo: x[1], dal: g(x[2]), al: x[2] === x[3] ? "" : g(x[3]),
    tipo, testo, persona, ...chi(persona), stato: "aperta", creata: ts(quando), aggiornata: ts(quando) }); };
  righe.push(
    ricerca(1, 900110, 11, "sostituto", "Otto iscritti, gita facile. Il pranzo in capanna è già prenotato.", -2),
    ricerca(2, 900112, 12, "co", "Siamo in tanti: cerco una seconda persona per le corde.", -1),
    riga(env, "offerte_sostituti", { richiesta: 1, persona: 10, ...chi(10), telefono: "079 000 00 04", nota: "Conosco bene il percorso.", creata: ts(-1) }),
  );

  // una richiesta di annullamento da decidere, per chi gestisce il programma
  righe.push(riga(env, "annullamenti", { gita: 900111, persona: 9, motivo: "In quei giorni due capanne sono chiuse e non troviamo un’alternativa.", stato: "inviata", creata: ts(-1), aggiornata: ts(-1) }));

  // casella delle idee e annunci del mercatino arrivati dal sito
  righe.push(
    riga(env, "idee", { persona: 9, nome: P[9].nome, email: P[9].email, testo: "Si potrebbe aggiungere al programma una giornata di soccorso in crepaccio per tutti i capigita?", creata: g(-3) }),
    riga(env, "idee", { persona: null, nome: null, email: null, testo: "Grazie per la nuova area: molto più comoda delle e-mail!", creata: g(-1) }),
    riga(env, "annunci", { stato: "attesa", tipo: "Vendo", titolo: "Sci da alpinismo Dynafit 170 cm con attacchi", testo: "Usati due stagioni, solette sistemate a novembre. Pelli incluse.",
      prezzo: "Fr. 350.–", luogo: "Biasca", nome: "Giorgio Fontana", contatto: "079 000 00 00", email: "giorgio.fontana@esempio.ch", socio: 1, lingua: "it", foto: [], creata: ts(-2), aggiornata: ts(-2) }),
    riga(env, "annunci", { stato: "attesa", tipo: "Cerco", titolo: "Scarponi da alpinismo numero 38", testo: "Per mia figlia, anche usati purché in buono stato.",
      prezzo: "", luogo: "Lugano", nome: "Sandra Keller", contatto: "sandra.keller@esempio.ch", email: "sandra.keller@esempio.ch", socio: 0, lingua: "de", foto: [], creata: ts(-1), aggiornata: ts(-1) }),
  );

  // documenti interni: due PDF di una pagina
  for (const [titolo, categoria, testo] of [["Regolamento gite (esempio)", "Regolamenti", "Regolamento gite - documento di prova"], ["Verbale della seduta di comitato (esempio)", "Comitato", "Verbale di comitato - documento di prova"]]) {
    const chiave = `documenti/${casuale().slice(0, 16)}.pdf`, pdf = pdfSemplice(testo);
    await env.ARCHIVIO.put(chiave, pdf, { httpMetadata: { contentType: "application/pdf" } });
    righe.push(riga(env, "documenti", { titolo, categoria, chiave, dimensione: pdf.byteLength, aggiornato: ts(-30), conferma: categoria === "Regolamenti" ? ts(-3) : "" }));
  }

  // il «sito» della redazione: news e annunci inventati, gli altri file copiati da quelli pubblici
  const file = [
    [`data/news/${g(-2)}-serata-capigita.json`, { title: "Serata dei capigita", date: `${g(-2)}T20:00`, category: "Sezione", testo: "Tutti i capigita sono invitati alla serata di presentazione del programma.\n\nCi vediamo in sede alle 20." }],
    [`data/news/${g(-12)}-capanna-adula-aperta.json`, { title: "La Capanna Adula riapre", date: `${g(-12)}T10:00`, category: "Capanne", testo: "Da sabato la capanna è di nuovo custodita. Prenotazioni sul sito della capanna." }],
    [`data/news/${g(-30)}-corso-valanghe.json`, { title: "Corso valanghe: iscrizioni aperte", date: `${g(-30)}T09:00`, category: "Corsi", testo: "Il corso si tiene in due giornate. Iscrizioni su Droptour." }],
    [`data/mercatino/${g(-5)}-ramponi-grivel.json`, { tipo: "Vendo", title: "Ramponi Grivel G12", date: g(-5), testo: "Come nuovi, usati una volta.", prezzo: "Fr. 80.–", luogo: "Locarno", nome: "Paolo", contatto: "079 000 00 01" }],
    [`data/mercatino/${g(-9)}-corda-regalo.json`, { tipo: "Regalo", title: "Corda vecchia per esercizi", date: g(-9), testo: "Non più adatta all’arrampicata, va bene per esercitarsi con i nodi.", nome: "Elena", contatto: "elena@esempio.ch" }],
  ];
  const CAPANNE = ["campotencia", "cristallina", "adula", "motterascio", "montebar", "baitadelluca"];
  const pubblici = ["data/avviso.json", "data/capigita.json", "data/persone.json", ...CAPANNE.map((k) => `data/avvisi-capanne/${k}.json`), ...CAPANNE.map((k) => `data/testi/contatti/${k}.json`),
    ...CAPANNE.filter((k) => k !== "baitadelluca").map((k) => `data/testi/capanne/${k}.json`),
    ...["comitato", "infrastruttura", "sport-di-montagna", "giovani", "senior", "comunicazione"].map((k) => `data/persone/${k}.json`)];
  const letti = await Promise.all(pubblici.map((p) => fetch(env.SITO + p).then((r) => r.ok ? r.text() : null).catch(() => null)));
  pubblici.forEach((p, i) => {
    if (!letti[i]) return;
    // la capogita di prova è anche sul sito, così vede «Il mio profilo sul sito»
    if (p === "data/capigita.json") { const d = JSON.parse(letti[i]); d.capigita.push({ nome: P[1].nome, dal: anno - 4, ruoli: ["estivo", "invernale"] }); file.push([p, d]); }
    else if (p === "data/persone.json") { const d = JSON.parse(letti[i]); d.persone.push({ nome: P[1].nome }); file.push([p, d]); }
    else file.push([p, letti[i]]);
  });
  for (const [percorso, dati] of file) righe.push(env.DB.prepare("INSERT INTO demo_file (percorso, sha, testo) VALUES (?, ?, ?)")
    .bind(percorso, casuale().slice(0, 40), typeof dati === "string" ? dati : JSON.stringify(dati, null, 2) + "\n"));

  await env.DB.batch(righe);

  // il noleggio di prova ha un suo database: gli si passano le richieste di partenza
  await env.NOLEGGIO.azzeraDemo([
    { dal: g(9), al: g(10), stato: "attesa", tipo: "gita", attivita: "Pizzo Rotondo", persona: 1, ...chi(1), telefono: "", righe: [["set-arva", 6], ["casco", 6], ["ramponi", 2]] },
    { dal: g(15), al: g(17), stato: "attesa", tipo: "noleggio", attivita: "", persona: null, nome: "Roberto Sala", email: "roberto.sala@esempio.ch", telefono: "079 000 00 02", righe: [["imbracatura:M", 2], ["casco", 2], ["kit-ferrata", 2]] },
    { dal: g(3), al: g(4), stato: "confermata", tipo: "giovani", attivita: "Ferrata del Monte San Salvatore", persona: 12, ...chi(12), telefono: "", righe: [["kit-ferrata", 8], ["casco", 8], ["imbracatura:Kids", 4], ["imbracatura:S", 4]] },
    { dal: g(-2), al: g(1), stato: "ritirata", tipo: "noleggio", attivita: "", persona: null, nome: "Nadia Ghirlanda", email: "nadia.ghirlanda@esempio.ch", telefono: "079 000 00 03", righe: [["set-arva", 1], ["pelli", 1]] },
    { dal: g(-20), al: g(-19), stato: "riconsegnata", tipo: "gita", attivita: "Pizzo Tambò", persona: 1, ...chi(1), telefono: "", righe: [["set-arva", 5]] },
  ].map((r) => ({ ...r, righe: r.righe.map(([chiave, quantita]) => ({ chiave, quantita })) })), {
    // magazzino: ramponi in parte G+S e in parte nostri, un controllo scaduto, uno in arrivo, una corda G+S rotta
    quantita: { ramponi: 12, "corda-50": 10, "kit-ferrata": 0 },
    lotti: [
      { chiave: "ramponi", nome: "Petzl Vasak", pezzi: 8, acquisto: g(-800), ogni: 12, controllo: g(-120), sostituire: "" },
      { chiave: "corda-50", nome: "Corda rossa n. 1", pezzi: 1, acquisto: g(-900), ogni: 12, controllo: g(-385), sostituire: g(1500) },
      { chiave: "corda-50", nome: "Corda blu n. 2", pezzi: 1, acquisto: g(-345), ogni: 12, controllo: "", sostituire: g(2900) },
      { chiave: "casco", nome: "Petzl Boreo", pezzi: 12, acquisto: g(-420), ogni: 12, controllo: g(-50), sostituire: g(3200) },
      { chiave: "pelli", nome: "", pezzi: 1, acquisto: g(-420), ogni: 0, controllo: "", sostituire: "" },
      { chiave: "imbracatura:M", nome: "", pezzi: 6, acquisto: g(-420), ogni: 12, controllo: g(-50), sostituire: g(3200) },
      ...["arva", "sonda", "pala"].map((chiave) => ({ chiave, nome: "", pezzi: 10, acquisto: g(-700), ogni: 12, controllo: g(-40), sostituire: "" })),
      { chiave: "kit-ferrata", nome: "Petzl Scorpio", pezzi: 10, acquisto: g(-500), ogni: 12, controllo: g(-60), sostituire: g(2500) },
    ],
    fuori: [["corda-50", 1, "Calza danneggiata durante una gita"]],
  }).catch((e) => console.log("noleggio di prova", e.message));
  await aggiornaNoleggio(env);
}

// le date d'ordine delle comande (DATE in materiale.js): la prima dal giorno dato
function prossimaData(dal) {
  const anno = Number(dal.slice(0, 4));
  return [anno, anno + 1].flatMap((a) => ["01-31", "04-30", "07-31", "10-31"].map((x) => `${a}-${x}`)).find((x) => x >= dal);
}

// un PDF di una pagina con una riga di testo (solo caratteri ASCII)
function pdfSemplice(testo) {
  const flusso = `BT /F1 18 Tf 72 760 Td (${testo.replace(/[()\\]/g, "")}) Tj ET`;
  const oggetti = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${flusso.length} >>\nstream\n${flusso}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let s = "%PDF-1.4\n";
  const posizioni = oggetti.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = s.length;
  s += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n${posizioni.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}`;
  s += `trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(s);
}

// le persone: le prime otto si scelgono all'ingresso (DEMO_PERSONE in comune.js), le altre servono per i dati
const PERSONE = [
  ...[
    [1, "laura.bianchi", ""], [2, "marco.verdi", "materiale"], [3, "giulia.ferrari", "formazione"], [4, "paolo.rossi", "rimborsi"],
    [5, "anna.galli", "cassiere"], [6, "davide.pedrazzini", "redazione"], [7, "chiara.lombardi", "programma"],
    [8, "sergio.bernasconi", "amministrazione,materiale,formazione,rimborsi,cassiere,redazione,programma,sicurezza"],
  ].map(([id, email, ruoli]) => ({ id, nome: DEMO_PERSONE.find((p) => p.id === id).nome, email: `${email}@esempio.ch`, ruoli })),
  { id: 9, nome: "Luca Moretti", email: "luca.moretti@esempio.ch", ruoli: "" },
  { id: 10, nome: "Elena Rusconi", email: "elena.rusconi@esempio.ch", ruoli: "sicurezza" },
  { id: 11, nome: "Fabio Cattaneo", email: "fabio.cattaneo@esempio.ch", ruoli: "" },
  { id: 12, nome: "Martina Delcò", email: "martina.delco@esempio.ch", ruoli: "" },
  { id: 13, nome: "Capanna Cristallina", email: "cristallina@esempio.ch", ruoli: "", capanna: "cristallina" },
];
