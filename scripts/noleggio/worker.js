// Richieste di noleggio materiale (noleggio.html e de/, fr/, en/): Cloudflare Worker con database D1.
// La pagina chiede qui la disponibilità per le date scelte e invia le richieste; il responsabile le gestisce
// nell'area riservata (scripts/monitori/noleggio.js), attraverso la classe Gestione. I dati personali restano solo qui, mai nel repository.
// Istruzioni per attivarlo: LEGGIMI.md nella stessa cartella; tabella del database: schema.sql.
//
// Variabili (wrangler.toml › [vars]):
//   ALLOWED_ORIGINS  indirizzi del sito che possono usare il servizio, separati da virgola
//   INVENTARIO_URL   data/noleggio-inventario.json pubblicato (quantità, taglie, set, prezzi)
//   MAIL_GESTORE     di riserva: riceve le richieste se nell'area riservata nessuno ha il ruolo «Materiale» (tabella responsabili)
//   MAIL_MITTENTE    mittente delle e-mail (verificato su Brevo)
//   GESTIONE         pagina di gestione nell'area riservata, per il link nell'e-mail al responsabile
// Segreti (npx wrangler secret put …):
//   BREVO_API_KEY    chiave API di Brevo per le e-mail (senza: niente e-mail, le richieste si salvano lo stesso)
//   TURNSTILE_SECRET chiave segreta di Cloudflare Turnstile (protezione dai programmi automatici)

import { WorkerEntrypoint } from "cloudflare:workers";

const ATTIVI = ["attesa", "confermata", "ritirata"];   // stati che occupano il materiale
const MAX_GIORNI = 30;       // durata massima di un noleggio
// quanto in là si può prenotare, in mesi: soci e capigita, e chi gestisce quando inserisce una richiesta
const ANTICIPO = 3, ANTICIPO_GESTORE = 12;
const PREAVVISO = 7;         // giorni: il primo giorno è almeno una settimana dopo oggi; chi gestisce può cominciare oggi
const CONSERVA_MESI = 12;    // le richieste si cancellano 12 mesi dopo la fine del noleggio
const CONSERVA_SCARTATI = 10; // anni: la scheda del materiale nostro scartato, con i suoi controlli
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
  correggi: [["riconsegnata"], "riconsegnata", null],   // solo l'importo pagato
  annulla: [["attesa", "confermata"], "annullata", "annullata"],
};

// tipologie: dal sito arrivano solo noleggi privati, dall'area riservata tutte
const TIPI = { noleggio: "Privato", gita: "Gita sezionale", corso: "Corso sezionale", giovani: "Gita o corso giovani (OG)" };
// chi può avere il materiale G+S: le attività della sezione (gite, corsi, giovani). I noleggi privati, cioè tutto quello che arriva dal sito, solo quello nostro
const CON_GS = ["gita", "corso", "giovani"];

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
    if (env.DEMO === "1") return;   // noleggio di prova: lo azzera ogni notte l'area di prova (azzeraDemo())
    const ora = new Date(), limite = new Date(ora.getTime() - SCADE_GIORNI * 864e5).toISOString();
    const { results } = await env.DB.prepare("SELECT * FROM richieste WHERE stato = 'attesa' AND creata < ?").bind(limite).all();
    for (const r of results) {
      const nota = `${r.nota_gestore ? r.nota_gestore + "\n" : ""}${dataCh(oggi())} Scaduta: non confermata entro ${SCADE_GIORNI} giorni`;
      await env.DB.prepare("UPDATE richieste SET stato = 'scaduta', aggiornata = ?, nota_gestore = ? WHERE id = ? AND stato = 'attesa'")
        .bind(ora.toISOString(), nota, r.id).run();
      ctx.waitUntil(allaPersona(env, r, "scaduta",
        mailSocio({ ...r, righe: JSON.parse(r.righe) }, "scaduta", "")));
    }
    // prima di cancellarle, restano i totali dell'anno (senza nomi), nello stesso colpo
    const { prima } = await env.DB.prepare("SELECT date('now', ?) AS prima").bind(`-${CONSERVA_MESI} months`).first();
    const vecchie = await env.DB.prepare(`SELECT dal, tipo, righe, totale FROM richieste WHERE al < ? AND stato IN (${USCITE})`).bind(prima).all();
    const somma = env.DB.prepare(`INSERT INTO riepilogo (anno, tipo, articolo, nome, volte, pezzi, totale) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (anno, tipo, articolo) DO UPDATE SET nome = excluded.nome, volte = volte + excluded.volte, pezzi = pezzi + excluded.pezzi, totale = totale + excluded.totale`);
    await env.DB.batch([
      ...totaliAnno(vecchie.results).map((x) => somma.bind(x.anno, x.tipo, x.articolo, x.nome, x.volte, x.pezzi, x.totale)),
      env.DB.prepare("DELETE FROM richieste WHERE al < ?").bind(prima),
      env.DB.prepare("DELETE FROM lotti WHERE eliminato < date('now', ?)").bind(`-${CONSERVA_SCARTATI} years`),
      env.DB.prepare("DELETE FROM magazzino_storia WHERE (lotto IS NULL AND quando < datetime('now', '-24 months')) OR lotto NOT IN (SELECT id FROM lotti)"),
    ]);
  },
};

// richieste uscite davvero dal magazzino: solo queste contano nei riepiloghi
const USCITE = "'ritirata', 'riconsegnata'";

// totali per anno e tipo (articolo: "") e per articolo; righe: JSON come nella tabella
function totaliAnno(richieste) {
  const out = new Map();
  const piu = (anno, tipo, articolo, nome, pezzi, totale) => {
    const k = `${anno}/${tipo}/${articolo}`, x = out.get(k) || { anno, tipo, articolo, nome, volte: 0, pezzi: 0, totale: 0 };
    x.volte++; x.pezzi += pezzi; x.totale += totale; out.set(k, x);
  };
  for (const r of richieste) {
    const anno = Number(r.dal.slice(0, 4)), perArticolo = new Map();
    for (const x of JSON.parse(r.righe)) perArticolo.set(x.articolo, [x.nome, (perArticolo.get(x.articolo)?.[1] || 0) + x.quantita]);
    piu(anno, r.tipo, "", TIPI[r.tipo] || r.tipo, [...perArticolo.values()].reduce((s, [, n]) => s + n, 0), r.totale);
    for (const [id, [nome, n]] of perArticolo) piu(anno, r.tipo, id, nome, n, 0);
  }
  return [...out.values()];
}

// ------------------------------------------------------------------ inventario

let cacheInv = null;

// l'inventario del sito con le quantità e i prezzi scritti nell'area riservata, che valgono di più (chi non ne ha tiene quelli del file).
// Quelle quantità sono i pezzi G+S (restano in `gs`; `senzaGs`: quelli per chi non può avere i G+S); i pezzi che si possono noleggiare (`quantita`, `taglie`) sono G+S + nostri − fuori uso
async function inventario(env) {
  const [base, { results }, prezzi, nostri, rotti] = await Promise.all([inventarioSito(env), env.DB.prepare("SELECT chiave, quantita FROM quantita").all(), env.DB.prepare("SELECT articolo, prezzo FROM prezzi").all(),
    env.DB.prepare("SELECT chiave, SUM(pezzi - fuori) AS n FROM lotti WHERE eliminato IS NULL GROUP BY chiave").all(), env.DB.prepare("SELECT chiave, pezzi AS n FROM gs_fuori").all()]);
  const inv = Object.fromEntries(Object.entries(base).map(([id, a]) => [id, { ...a, taglie: a.taglie && { ...a.taglie } }]));
  for (const { chiave, quantita } of results) {
    const [id, taglia] = chiave.split(":"), a = Object.hasOwn(inv, id) ? inv[id] : null;
    if (!a || a.set) continue;
    if (a.taglie) { if (taglia !== undefined && Object.hasOwn(a.taglie, taglia)) a.taglie[taglia] = quantita; }
    else if (taglia === undefined) a.quantita = quantita;
  }
  for (const { articolo, prezzo } of prezzi.results) if (Object.hasOwn(inv, articolo)) inv[articolo].prezzo = prezzo;
  const nostro = Object.fromEntries(nostri.results.map((x) => [x.chiave, x.n])), rotto = Object.fromEntries(rotti.results.map((x) => [x.chiave, x.n]));
  const usabili = (chiave, gs) => Math.max(0, gs - (rotto[chiave] || 0)) + (nostro[chiave] || 0);
  for (const a of Object.values(inv)) {
    a.gs = totali({ a });
    if (a.set) continue;
    if (a.taglie) for (const t of Object.keys(a.taglie)) a.taglie[t] = usabili(`${a.id}:${t}`, a.gs[`${a.id}:${t}`]);
    else a.quantita = usabili(a.id, a.gs[a.id]);
    a.senzaGs = Object.fromEntries(Object.keys(a.gs).map((k) => [k, nostro[k] || 0]));
  }
  return inv;
}

// articoli per id: { id, nome, de, en, prezzo, gruppo, taglie: {taglia: n} | null, quantita, set: [id] | null }
async function inventarioSito(env) {
  if (cacheInv && Date.now() - cacheInv.quando < 5 * 60 * 1000) return cacheInv.articoli;
  // in cache solo le risposte riuscite: un errore (es. file non ancora pubblicato) non deve restare per 5 minuti
  const r = await fetch(env.INVENTARIO_URL, { cf: { cacheTtlByStatus: { "200-299": 300, "300-599": 0 } } });
  if (!r.ok) throw new Error(`inventario: ${r.status}`);
  const dati = await r.json();
  const articoli = {};
  for (const g of dati.gruppi || []) {
    for (const a of g.articoli || []) {
      articoli[a.id] = { ...a, gruppo: g.gruppo, solo_gite: Boolean(g.solo_gite), taglie: a.taglie || null, set: a.set || null, quantita: Number(a.quantita) || 0 };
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

const senzaGs = (inv) => Object.assign({}, ...Object.values(inv).map((a) => a.senzaGs));

// pezzi usati da una riga della richiesta
function pezziRiga(inv, riga) {
  const a = inv[riga.articolo];
  if (a.set) return Object.fromEntries(a.set.map((id) => [id, riga.quantita]));
  return { [a.taglie ? `${a.id}:${riga.taglia}` : a.id]: riga.quantita };
}

// pezzi occupati giorno per giorno (perSenza: solo dalle richieste che non possono avere i G+S); quello che è fuori e non è ancora tornato resta occupato fino a oggi
async function perGiorni(env, dal, al) {
  const { results } = await env.DB.prepare(
    `SELECT dal, CASE WHEN stato = 'ritirata' THEN max(al, ?) ELSE al END AS al, pezzi, tipo FROM richieste
     WHERE stato IN (${ATTIVI.map(() => "?").join(",")}) AND dal <= ? AND (al >= ? OR stato = 'ritirata')`
  ).bind(oggi(), ...ATTIVI, al, dal).all();
  const giorni = elencoGiorni(dal, al);
  const perGiorno = giorni.map(() => ({})), perSenza = giorni.map(() => ({}));
  for (const r of results) {
    const pezzi = JSON.parse(r.pezzi);
    giorni.forEach((g, i) => {
      if (g < r.dal || g > r.al) return;
      for (const conto of CON_GS.includes(r.tipo) ? [perGiorno] : [perGiorno, perSenza])
        for (const [k, n] of Object.entries(pezzi)) conto[i][k] = (conto[i][k] || 0) + n;
    });
  }
  return { giorni, perGiorno, perSenza };
}

// per ogni pezzo, il massimo già occupato in un giorno del periodo: { tutti, senza }
async function occupati(env, dal, al) {
  const { perGiorno, perSenza } = await perGiorni(env, dal, al);
  const massimo = (conti) => { const max = {}; for (const giorno of conti) for (const [k, n] of Object.entries(giorno)) max[k] = Math.max(max[k] || 0, n); return max; };
  return { tutti: massimo(perGiorno), senza: massimo(perSenza) };
}

// disponibilità per articolo (e per taglia): chiave → [a magazzino, liberi], per la tipologia data. Giovani e corsi possono avere tutti i
// pezzi (prima i G+S, poi i nostri); gli altri solo i nostri, meno quelli già presi da loro e meno quelli che servono ai giovani oltre ai G+S
async function calcolaLiberi(env, dal, al, tipo) {
  const inv = await inventario(env);
  const tot = totali(inv), nostri = senzaGs(inv), gs = CON_GS.includes(tipo);
  const { tutti, senza } = await occupati(env, dal, al);
  const pezzi = {};
  for (const [k, n] of Object.entries(tot)) {
    const liberi = n - (tutti[k] || 0);
    pezzi[k] = gs ? [n, Math.max(0, liberi)] : [nostri[k], Math.max(0, Math.min(liberi, nostri[k] - (senza[k] || 0)))];
  }
  const disp = { ...pezzi };
  for (const a of Object.values(inv)) {
    if (!a.set) continue;
    const parti = a.set.map((id) => pezzi[id] || [0, 0]);
    disp[a.id] = [Math.min(...parti.map((p) => p[0])), Math.min(...parti.map((p) => p[1]))];
  }
  return { inv, disp, pezzi };
}

// ------------------------------------------------------------------ magazzino: materiale nostro (lotti) e G+S fuori uso

const nomePezzo = (inv, chiave) => { const [id, taglia] = chiave.split(":"); return `${inv[id] ? inv[id].nome : id}${taglia ? `, ${taglia}` : ""}`; };
// il materiale G+S viene sostituito il 1° giugno e il 1° dicembre, di solito con quantità diverse. Il cambio si registra nell'area riservata
// (cambioGs), anche fino a 30 giorni prima della data; quello di dicembre 2026 è già nelle quantità inserite allora
const CAMBI_GS = ["06-01", "12-01"], PRIMO_CAMBIO = "2027-06-01", ANTICIPO_CAMBIO = 30;
// registrato: giorno dell'ultimo cambio registrato, o "". data: il cambio ancora da registrare (daFare) o il prossimo
function statoCambio(registrato, giorno) {
  const anno = Number(giorno.slice(0, 4)), fatto = (d) => d < PRIMO_CAMBIO || registrato >= piuGiorni(d, -ANTICIPO_CAMBIO);
  const date = [anno - 1, anno, anno + 1].flatMap((a) => CAMBI_GS.map((x) => `${a}-${x}`));
  const ultimo = date.findLast((d) => d <= giorno);
  return fatto(ultimo) ? { data: date.find((d) => d > giorno && !fatto(d)), daFare: false } : { data: ultimo, daFare: true };
}
const cambioGs = async (env) => statoCambio((await env.DB.prepare("SELECT MAX(quando) AS q FROM magazzino_storia WHERE lotto IS NULL AND chiave = ''").first()).q?.slice(0, 10) || "", oggi());

const intero = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const dataBuona = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && piuGiorni(s, 0) === s;

// il prossimo controllo (dall'ultimo, o dall'acquisto) e la prima cosa che scade: controllo o sostituzione
function conScadenze(x) {
  const prossimo = x.ogni ? piuMesi(x.controllo || x.acquisto, x.ogni) : null;
  return { ...x, prossimo, scade: [prossimo, x.sostituire].filter(Boolean).sort()[0] || null };
}

const scriviStoria = (env, lotto, chiave, chi, fatto) =>
  env.DB.prepare("INSERT INTO magazzino_storia (lotto, chiave, quando, chi, fatto) VALUES (?, ?, ?, ?, ?)").bind(lotto, chiave, new Date().toISOString(), chi, fatto);
const scriviQuantita = (env, chiave, n, chi) => env.DB.prepare(
  "INSERT INTO quantita (chiave, quantita, chi, quando) VALUES (?, ?, ?, ?) ON CONFLICT (chiave) DO UPDATE SET quantita = excluded.quantita, chi = excluded.chi, quando = excluded.quando")
  .bind(chiave, n, chi, new Date().toISOString());

// per ogni pezzo, il massimo già prenotato in un giorno da oggi in poi: { tutti, senza } come occupati()
async function prenotati(env) {
  const tutti = {}, senza = {};
  const { results } = await env.DB.prepare(`SELECT dal, al, pezzi, tipo FROM richieste WHERE stato IN (${ATTIVI.map(() => "?").join(",")}) AND (al >= ? OR stato = 'ritirata')`).bind(...ATTIVI, oggi()).all();
  // il massimo si raggiunge sempre nel primo giorno di una richiesta (o oggi)
  const attive = results.map((r) => ({ dal: r.dal < oggi() ? oggi() : r.dal, al: r.al < oggi() ? oggi() : r.al, gs: CON_GS.includes(r.tipo), pezzi: JSON.parse(r.pezzi) }));
  for (const g of new Set(attive.map((r) => r.dal))) for (const [massimo, quali] of [[tutti, attive], [senza, attive.filter((r) => !r.gs)]]) {
    const giorno = {};
    for (const r of quali) if (r.dal <= g && r.al >= g) for (const [k, n] of Object.entries(r.pezzi)) giorno[k] = (giorno[k] || 0) + n;
    for (const [k, n] of Object.entries(giorno)) massimo[k] = Math.max(massimo[k] || 0, n);
  }
  return { tutti, senza };
}

// da dove può venire ogni pezzo di una richiesta: (tipo, pezzi) → [{ chiave, nome, quantita, fonti: [{ fonte: "gs" o id del lotto, nome, max }] }]
async function fontiPezzi(env) {
  const [inv, [lotti, rotti]] = await Promise.all([inventario(env), env.DB.batch([
    env.DB.prepare("SELECT id, chiave, nome, pezzi, fuori, acquisto FROM lotti WHERE eliminato IS NULL AND pezzi > fuori ORDER BY acquisto, id"), env.DB.prepare("SELECT chiave, pezzi FROM gs_fuori")])]);
  const fuori = new Map(rotti.results.map((x) => [x.chiave, x.pezzi]));
  return (tipo, pezzi) => Object.entries(pezzi).map(([chiave, quantita]) => {
    const gs = CON_GS.includes(tipo) ? (inv[chiave.split(":")[0]]?.gs?.[chiave] || 0) - (fuori.get(chiave) || 0) : 0;
    return { chiave, nome: nomePezzo(inv, chiave), quantita, fonti: [
      ...(gs > 0 ? [{ fonte: "gs", nome: "G+S", max: Math.min(gs, quantita) }] : []),
      ...lotti.results.filter((x) => x.chiave === chiave).map((x) => ({ fonte: String(x.id), nome: `nostro${x.nome ? `, ${x.nome}` : ""}, acquisto ${dataCh(x.acquisto)}`, max: Math.min(x.pezzi - x.fuori, quantita) })),
    ] };
  }).filter((x) => x.fonti.length);
}

// articoli prenotati oltre i pezzi che ci sono, da mostrare a chi gestisce: [testo]
function troppiPrenotati(inv, max) {
  const tot = totali(inv), nostri = senzaGs(inv);
  return Object.keys(tot).map((k) => (max.tutti[k] || 0) > tot[k] ? `${nomePezzo(inv, k)}: prenotati ${max.tutti[k]}, utilizzabili ${tot[k]}`
    : (max.senza[k] || 0) > nostri[k] ? `${nomePezzo(inv, k)}: ${max.senza[k]} prenotati per noleggi privati, ma di nostri ce ne sono ${nostri[k]}` : "").filter(Boolean);
}

// ------------------------------------------------------------------ servizio pubblico

// prezzi al giorno di oggi: la pagina del sito li usa al posto di quelli con cui è stata generata
const prezziSito = (inv) => Object.fromEntries(Object.values(inv).filter((a) => !a.solo_gite).map((a) => [a.id, Number(a.prezzo) || 0]));

async function disponibilita(env, url) {
  const periodo = controllaDate(url.searchParams.get("dal"), url.searchParams.get("al"));
  if (periodo.errore) return json(periodo, 400);
  const { inv, disp } = await calcolaLiberi(env, periodo.dal, periodo.al, "noleggio");   // dal sito solo noleggi privati
  for (const k of Object.keys(disp)) if (inv[k.split(":")[0]].solo_gite) delete disp[k];
  return json({ dal: periodo.dal, al: periodo.al, giorni: periodo.giorni, disponibili: disp, prezzi: prezziSito(inv) });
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
  const tipo = "noleggio";   // le gite e i corsi si chiedono nell'area riservata

  if (!(await turnstile(env, d.token, request.headers.get("CF-Connecting-IP")))) return json({ errore: "verifica" }, 403);

  const x = await componi(env, periodo, d.righe, tipo);
  if (x.errore) return json({ errore: x.errore, articoli: x.articoli, disponibili: x.disponibili }, x.errore === "esaurito" ? 409 : 400);
  const { righe, totale } = x;
  const id = await inserisci(env, { ...periodo, ...x, stato: "attesa", tipo, attivita: "", persona: null, nome, email, telefono, note, lingua, nota: null });
  if (id === null) return json({ errore: "esaurito", articoli: [], disponibili: (await calcolaLiberi(env, periodo.dal, periodo.al, tipo)).disp }, 409);
  const r = { id, tipo, attivita: "", persona: null, dal: periodo.dal, al: periodo.al, nome, email, telefono, note, lingua, righe, totale };

  ctx.waitUntil(Promise.all([
    aiResponsabili(env, `Noleggio: nuova richiesta n. ${r.id} di ${nome}`,
      mailGestore(r, env.GESTIONE), email),
    allaPersona(env, r, "ricevuta", mailSocio(r, "ricevuta", "")),
  ]));
  return json({ ok: true, numero: r.id, totale });
}

// controlla gli articoli chiesti ([{articolo, taglia, quantita}]) e che siano liberi: { righe, pezzi, totale } o { errore, … }
// gite: anche gli articoli riservati alle gite (le corde)
async function componi(env, periodo, chiesti, tipo, gite = false) {
  const { inv, disp, pezzi: liberiPezzi } = await calcolaLiberi(env, periodo.dal, periodo.al, tipo);
  const righe = [];
  for (const r of Array.isArray(chiesti) ? chiesti.slice(0, 60) : []) {
    const id = r && r.articolo, a = typeof id === "string" && Object.hasOwn(inv, id) ? inv[id] : null, q = Number(r && r.quantita);
    if (!a || (a.solo_gite && !gite) || !Number.isInteger(q) || q < 1) return { errore: "materiale" };   // il massimo lo dà la disponibilità
    const taglia = a.taglie ? String(r.taglia || "") : null;
    if (a.taglie && !Object.hasOwn(a.taglie, taglia)) return { errore: "materiale" };
    if (righe.some((x) => x.articolo === a.id && x.taglia === taglia)) return { errore: "materiale" };
    righe.push({ articolo: a.id, taglia, quantita: q, nome: a.nome, de: a.de, fr: a.fr, en: a.en, prezzo: Number(a.prezzo) || 0 });
  }
  if (!righe.length) return { errore: "materiale" };

  // tutti i pezzi chiesti (un set usa anche i pezzi singoli) devono essere liberi
  const pezzi = {};
  for (const r of righe) for (const [k, n] of Object.entries(pezziRiga(inv, r))) pezzi[k] = (pezzi[k] || 0) + n;
  const esauriti = righe.filter((r) => {
    const own = pezziRiga(inv, r);
    return Object.keys(own).some((k) => pezzi[k] > (liberiPezzi[k] || [0, 0])[1]);
  }).map((r) => (r.taglia ? `${r.articolo}:${r.taglia}` : r.articolo));
  if (esauriti.length) {
    const nomi = esauriti.map((k) => { const [id, taglia] = k.split(":"); return `${inv[id].nome}${taglia ? ` ${taglia}` : ""}`; }).join(", ");
    return { errore: "esaurito", articoli: esauriti, disponibili: disp, righe_esaurite: nomi };
  }

  const totale = righe.reduce((s, r) => s + r.prezzo * r.quantita, 0) * periodo.giorni;
  return { righe, pezzi, totale };
}

// i pezzi di una richiesta che in qualche giorno del periodo superano quelli a magazzino, contando tutte le richieste attive
// (lei compresa, se è già attiva): nomi da mostrare, vuoto se va tutto bene
async function sovraccarichi(env, { dal, al, tipo }, pezzi) {
  const inv = await inventario(env), tot = totali(inv), nostri = senzaGs(inv), { tutti, senza } = await occupati(env, dal, al);
  return Object.keys(pezzi).filter((k) => (tutti[k] || 0) > (tot[k] || 0) || (!CON_GS.includes(tipo) && (senza[k] || 0) > (nostri[k] || 0)))
    .map((k) => { const [id, taglia] = k.split(":"); return `${inv[id] ? inv[id].nome : id}${taglia ? ` ${taglia}` : ""}`; });
}

// scrive la richiesta e poi ricontrolla: se nel frattempo un'altra ha preso gli stessi pezzi la toglie e restituisce null.
// Così due richieste arrivate insieme non prenotano mai lo stesso pezzo (al peggio una delle due va rifatta)
async function inserisci(env, r) {
  const id = await scrivi(env, r);
  if (!(await sovraccarichi(env, r, r.pezzi)).length) return id;
  await env.DB.prepare("DELETE FROM richieste WHERE id = ?").bind(id).run();
  return null;
}

async function scrivi(env, r) {
  const ora = new Date().toISOString();
  const res = await env.DB.prepare(
    `INSERT INTO richieste (creata, aggiornata, dal, al, stato, nome, email, telefono, note, lingua, righe, pezzi, totale, nota_gestore, tipo, attivita, persona)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(ora, ora, r.dal, r.al, r.stato, r.nome, r.email, r.telefono, r.note, r.lingua, JSON.stringify(r.righe), JSON.stringify(r.pezzi), r.totale,
    r.nota, r.tipo, r.attivita, r.persona).run();
  return res.meta.last_row_id;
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

// chi ha il ruolo «Materiale» nell'area riservata, che ne manda qui l'elenco (responsabili() di Gestione); il primo riceve le risposte dei soci
async function gestori(env) {
  const { results } = await env.DB.prepare("SELECT nome, email, avvisi FROM responsabili ORDER BY posto").all();
  return results.length ? results : [{ nome: "Responsabile materiale", email: env.MAIL_GESTORE, avvisi: 1 }];
}
async function aiResponsabili(env, oggetto, corpo, rispondiA) {
  for (const g of await gestori(env)) {
    if (g.avvisi && !await notifica(env, { email: g.email }, "Novità su una richiesta di materiale.", "/gestione/noleggio")) await mail(env, g.email, g.nome, oggetto, corpo, rispondiA);
  }
}

// notifica sul telefono al posto dell'e-mail, a chi l'ha attivata nell'area riservata (Avvisi in scripts/monitori/worker.js). false: non è
// arrivata, o le notifiche qui non ci sono (manca il collegamento AREA in wrangler.toml): allora parte l'e-mail
async function notifica(env, chi, testo, via) {
  if (!env.AREA) return false;
  return env.AREA.notifica(chi, { titolo: "Noleggio materiale", testo, via }).catch((e) => { console.log("notifica", e.message); return false; });
}

// a chi ha fatto la richiesta; se l'ha fatta dall'area riservata, solo se non ha spento le e-mail del noleggio nelle sue Impostazioni
// (silenzia() di Gestione). La ricevuta resta un'e-mail: è l'unica copia dei dettagli che la persona si può tenere
async function allaPersona(env, r, tipo, corpo) {
  if (r.persona != null && await env.DB.prepare("SELECT 1 FROM senza_mail WHERE persona = ?").bind(r.persona).first()) return;
  if (r.persona != null && tipo !== "ricevuta" && await notifica(env, { persona: r.persona }, "Novità su una tua richiesta.", "/materiale-gite")) return;
  return mail(env, r.email, r.nome, testi(r).oggetto(tipo), corpo, (await gestori(env))[0].email);
}


const POSTA = "CREATE TABLE IF NOT EXISTS posta (id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, a TEXT NOT NULL, nome TEXT NOT NULL, oggetto TEXT NOT NULL, corpo TEXT NOT NULL)";

async function mail(env, a, nome, oggetto, corpo, rispondiA) {
  // noleggio di prova: non parte niente, l'area di prova la mostra in «Posta inviata» (postaDemo())
  if (env.DEMO === "1") {
    await env.DB.batch([env.DB.prepare(POSTA), env.DB.prepare("INSERT INTO posta (quando, a, nome, oggetto, corpo) VALUES (?, ?, ?, ?, ?)")
      .bind(new Date().toISOString(), String(a || ""), nome || "", oggetto, corpo)]);
    return;
  }
  // e-mail sospese dall'area riservata (Impostazioni › Per tutta l'area): solo verso gli amministratori. Senza la riga restano sospese
  const blocco = await env.DB.prepare("SELECT sospese, amministratori FROM blocco_mail WHERE id = 1").first();
  if ((!blocco || blocco.sospese) && !(blocco && JSON.parse(blocco.amministratori).includes(String(a || "").trim().toLowerCase()))) return console.log("e-mail non inviata: sospese, partono solo verso gli amministratori");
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
    codice: (k) => `Codice della porta del magazzino: ${k}`,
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
    codice: (k) => `Türcode des Materiallagers: ${k}`,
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
    codice: (k) => `Code de la porte du dépôt : ${k}`,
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
    codice: (k) => `Equipment store door code: ${k}`,
    rispondi: "If you have any questions, reply to this e-mail.",
    firma: "SAC Ticino Section, equipment hire",
  },
};

// le richieste dall'area riservata (gite, corsi): solo in italiano
const GITA = {
  oggetto: (tipo) => ({ ricevuta: "Materiale: richiesta ricevuta", confermata: "Materiale confermato",
    rifiutata: "Materiale: richiesta non accolta", annullata: "Materiale: richiesta annullata", scaduta: "Materiale: richiesta scaduta" })[tipo],
  apertura: {
    ricevuta: "abbiamo ricevuto la tua richiesta di materiale. Vale solo con la conferma del responsabile: ti scriviamo appena l’ha controllata.",
    confermata: "la tua richiesta di materiale è confermata.",
    rifiutata: "purtroppo non possiamo accogliere la tua richiesta di materiale.",
    annullata: "la tua richiesta di materiale è stata annullata.",
    scaduta: "la tua richiesta di materiale non è stata confermata entro una settimana: è scaduta e il materiale non è riservato. Se ti serve ancora, inviane una nuova dall’area riservata.",
  },
  firma: "CAS Ticino, materiale",
};
const dallArea = (r) => Boolean(r.tipo) && r.tipo !== "noleggio";
const testi = (r) => dallArea(r) ? { ...TESTI.it, ...GITA } : TESTI[r.lingua] || TESTI.it;

// quanto costa, per le richieste dall'area riservata
function prezzoGita(r, tipo) {
  if (r.tipo === "giovani") return "Per le gite e i corsi dei giovani il materiale è gratuito.";
  if (r.tipo === "corso") return tipo === "ricevuta" ? "Per i corsi vale un prezzo forfettario: te lo scriviamo con la conferma." : `Prezzo forfettario: Fr. ${r.totale}.–`;
  return `Totale${tipo === "ricevuta" ? " indicativo" : ""}: Fr. ${r.totale}.–`;
}

function elencoRighe(r, lingua) {
  return r.righe.map((x) => `${x.quantita} × ${(lingua !== "it" && x[lingua]) || x.nome}${x.taglia ? ` (${x.taglia})` : ""}`).join("\n");
}

// codice: quello esterno della porta, che l'area riservata passa con la conferma (qui non si salva)
function mailSocio(r, tipo, messaggio, codice = "") {
  const T = testi(r);
  const g = elencoGiorni(r.dal, r.al).length;
  return [
    T.saluto(r.nome), "", T.apertura[tipo], "",
    ...(messaggio ? [`${T.messaggio}:`, messaggio, ""] : []),
    ...(r.attivita ? [`${TIPI[r.tipo]}: ${r.attivita}`] : []),
    T.periodo(dataCh(r.dal), dataCh(r.al), g), "", elencoRighe(r, r.lingua), "",
    ...(tipo === "ricevuta" || tipo === "confermata" ? [dallArea(r) ? prezzoGita(r, tipo) : T.totale(r.totale), T.luogo, ...(tipo === "confermata" && codice ? [T.codice(codice)] : []), ""] : []),
    T.rispondi, "", T.firma,
  ].join("\n");
}

function mailGestore(r, indirizzoAdmin) {
  const g = elencoGiorni(r.dal, r.al).length;
  return [
    `Nuova richiesta di ${r.tipo === "noleggio" ? "noleggio" : "materiale"} n. ${r.id}`, "",
    ...(r.attivita ? [`${TIPI[r.tipo]}: ${r.attivita}`] : []),
    `Dal ${dataCh(r.dal)} al ${dataCh(r.al)} (${g} ${g === 1 ? "giorno" : "giorni"})`, "",
    elencoRighe(r, "it"), "", r.tipo === "noleggio" ? `Totale indicativo: Fr. ${r.totale}.–` : r.tipo === "corso" ? "Corso: il forfait lo scrivi tu con la conferma." : prezzoGita(r, "ricevuta"), "",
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
  // ---- solo nel noleggio di prova (DEMO = "1"), chiamati dall'area di prova (scripts/monitori/demo.js)

  async postaDemo() {
    if (this.env.DEMO !== "1") return [];
    await this.env.DB.prepare(POSTA).run();
    return (await this.env.DB.prepare("SELECT * FROM posta ORDER BY quando DESC LIMIT 100").all()).results;
  }

  // cancella tutto e inserisce le richieste date: [{ dal, al, stato, tipo, attivita, persona, nome, email, telefono, righe: [{ chiave, quantita }] }]
  // magazzino: { quantita: { chiave: pezzi G+S }, lotti: [{ chiave, nome, pezzi, acquisto, ogni, controllo, sostituire }], fuori: [[chiave, pezzi, motivo]] }
  async azzeraDemo(richieste, magazzino = {}) {
    const { env } = this;
    if (env.DEMO !== "1") return { errore: "Solo nel noleggio di prova." };
    await env.DB.prepare(POSTA).run();
    await env.DB.batch(["richieste", "riepilogo", "quantita", "prezzi", "senza_mail", "responsabili", "lotti", "gs_fuori", "magazzino_storia", "posta", "sqlite_sequence"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
    for (const [k, n] of Object.entries(magazzino.quantita || {})) await scriviQuantita(env, k, n, "Marco Verdi").run();
    for (const d of magazzino.lotti || []) await this.aggiungiLotto(d, "Marco Verdi");
    for (const [k, n, motivo] of magazzino.fuori || []) await this.fuoriGs(k, n, motivo, "Marco Verdi");
    for (const d of richieste) {
      const giorni = Math.round((Date.parse(d.al) - Date.parse(d.dal)) / 864e5) + 1;
      const x = await componi(env, { dal: d.dal, al: d.al, giorni }, d.righe.map(({ chiave, quantita }) => { const [articolo, taglia] = chiave.split(":"); return { articolo, taglia, quantita }; }), d.tipo, true);
      if (x.errore) { console.log("richiesta di prova", x.errore, x.righe_esaurite || ""); continue; }
      await inserisci(env, { ...d, note: "", lingua: "it", righe: x.righe, pezzi: x.pezzi, totale: d.tipo === "giovani" ? 0 : x.totale,
        nota: d.stato === "attesa" ? null : `${dataCh(d.dal)} ${STATI[d.stato]} · Marco Verdi` });
    }
    return {};
  }

  // la scelta di una persona dell'area riservata sulle e-mail del noleggio (preferenze.js là): spento = non le riceve
  async silenzia(persona, spento) {
    const q = spento ? "INSERT INTO senza_mail (persona) VALUES (?) ON CONFLICT DO NOTHING" : "DELETE FROM senza_mail WHERE persona = ?";
    await this.env.DB.prepare(q).bind(Number(persona)).run();
    return {};
  }

  // chi ha il ruolo «Materiale» (aggiornaNoleggio() in comune.js dell'area): [{ nome, email, avvisi }], per primo chi riceve le risposte dei soci
  // posta: { sospese, amministratori: [e-mail] }, vedi mail()
  async responsabili(elenco, posta) {
    const { env } = this;
    await env.DB.batch([env.DB.prepare("DELETE FROM responsabili"),
      ...elenco.map((x, i) => env.DB.prepare("INSERT INTO responsabili (posto, nome, email, avvisi) VALUES (?, ?, ?, ?)").bind(i, x.nome, x.email, x.avvisi ? 1 : 0)),
      ...(posta ? [env.DB.prepare("INSERT INTO blocco_mail (id, sospese, amministratori) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET sospese = excluded.sospese, amministratori = excluded.amministratori")
        .bind(posta.sospese ? 1 : 0, JSON.stringify(posta.amministratori))] : [])]);
    return {};
  }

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
    // cambio: la richiesta arriva al cambio del materiale G+S, dopo il quale le quantità possono variare
    const { data } = await cambioGs(this.env), fonti = richieste.results.some((r) => r.stato === "ritirata") ? await fontiPezzi(this.env) : null;
    return {
      // rompibili: per le richieste fuori, da dove può venire ogni pezzo, per segnare alla riconsegna quelli rotti o mancanti
      richieste: richieste.results.map(({ pezzi, ...r }) => ({ ...r, ...(r.stato === "ritirata" ? { rompibili: fonti(r.tipo, JSON.parse(pezzi)) } : {}), righe: JSON.parse(r.righe), cambio: CON_GS.includes(r.tipo) && r.al >= data ? data : "" })),
      conti: Object.fromEntries(conti.results.map((c) => [c.stato, c.n])),
    };
  }

  // chi: nome di chi l'ha fatto, resta nella richiesta con la data. { errore } se non si può
  // totale: franchi scritti da chi conferma una gita o un corso (null: resta quello calcolato), poi quelli pagati davvero alla
  // riconsegna, che possono essere diversi dal preventivo (meno giorni); le gite giovani sono gratis
  // rotti: solo alla riconsegna, i pezzi rotti o mancanti [{ chiave, fonte: "gs" o id del lotto, pezzi }], motivo: che cosa è successo;
  // vanno fuori uso nel magazzino nella stessa transazione. Dà { fuori: pezzi, troppi: true se ora le prenotazioni superano i pezzi }
  async cambia(id, nome, messaggio, chi, totale = null, rotti = [], motivo = "", codice = "") {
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
    const deciso = nome === "conferma" && ["gita", "corso"].includes(r.tipo);
    if (deciso && r.tipo === "corso" && totale === null) return { errore: "Scrivi il prezzo forfettario del corso (0 se è gratis)." };
    const saldo = ["riconsegna", "correggi"].includes(nome) && r.tipo !== "giovani", prima = r.totale;
    if (saldo && totale === null) return { errore: "Scrivi l’importo pagato (0 se non è stato pagato niente)." };
    const fuori = nome === "riconsegna" ? rotti.filter((x) => x.pezzi !== 0) : [];
    if (fuori.length) {
      const posti = new Map((await fontiPezzi(env))(r.tipo, JSON.parse(r.pezzi)).flatMap((v) => v.fonti.map((f) => [`${v.chiave} ${f.fonte}`, { ...f, voce: v }])));
      for (const x of fuori) {
        const f = posti.get(`${x.chiave} ${x.fonte}`);
        if (!f || !intero(x.pezzi, 1, f.max)) return { errore: "Controlla i pezzi rotti o mancanti: nel frattempo il magazzino può essere cambiato. Ricarica la pagina e riprova." };
        x.dove = f; f.voce.scelti = (f.voce.scelti || 0) + x.pezzi;
        if (f.voce.scelti > f.voce.quantita) return { errore: `${f.voce.nome}: ne erano fuori solo ${f.voce.quantita}.` };
      }
      if (!motivo) return { errore: "Scrivi che cosa è successo ai pezzi rotti o mancanti." };
    }
    // confermando si ricontrolla: le quantità a magazzino possono essere scese da quando è arrivata
    if (nome === "conferma") {
      const troppi = await sovraccarichi(env, r, JSON.parse(r.pezzi));
      if (troppi.length) return { errore: `Non ci sono abbastanza pezzi${CON_GS.includes(r.tipo) ? "" : " nostri"} per confermarla: ${troppi.join(", ")}. Controlla quantità e altre richieste di quei giorni.` };
    }
    if ((deciso || saldo) && totale !== null) r.totale = totale;
    const cosa = `${nome === "correggi" ? "Importo corretto" : STATI[nuovo]}${saldo ? `, pagati Fr. ${r.totale}.–${r.totale !== prima ? ` (prima Fr. ${prima}.–)` : ""}` : ""}`;
    const nota = `${r.nota_gestore ? `${r.nota_gestore}\n` : ""}${dataCh(oggi())} ${cosa} · ${chi}${messaggio ? `: ${messaggio}` : ""}${
      fuori.length ? `\nRotti o mancanti: ${fuori.map((x) => `${x.pezzi} × ${x.dove.voce.nome} (${x.dove.nome})`).join(", ")}: ${motivo}` : ""}`;
    // solo se nel frattempo non è cambiata: un doppio clic non manda due e-mail
    // (i pezzi rotti si scrivono solo se la riga della richiesta porta la nota di questa riconsegna)
    const perche = `${motivo} (noleggio n. ${id})`, fatta = "EXISTS (SELECT 1 FROM richieste WHERE id = ? AND stato = 'riconsegnata' AND nota_gestore = ? AND aggiornata = ?)", adesso = new Date().toISOString();
    const [{ meta }] = await env.DB.batch([
      env.DB.prepare("UPDATE richieste SET stato = ?, aggiornata = ?, nota_gestore = ?, totale = ?, messaggio = ? WHERE id = ? AND stato = ?").bind(nuovo, adesso, nota, r.totale, tipoMail ? messaggio : r.messaggio, id, r.stato),
      ...fuori.flatMap((x) => [
        x.fonte === "gs"
          ? env.DB.prepare(`INSERT INTO gs_fuori (chiave, pezzi, motivo, dal) SELECT ?, ?, ?, ? WHERE ${fatta}
              ON CONFLICT (chiave) DO UPDATE SET pezzi = pezzi + excluded.pezzi, motivo = CASE motivo WHEN '' THEN excluded.motivo ELSE motivo || '; ' || excluded.motivo END`)
            .bind(x.chiave, x.pezzi, perche, oggi(), id, nota, adesso)
          : env.DB.prepare(`UPDATE lotti SET fuori = MIN(pezzi, fuori + ?), motivo = CASE motivo WHEN '' THEN ? ELSE motivo || '; ' || ? END WHERE id = ? AND ${fatta}`)
            .bind(x.pezzi, perche, perche, Number(x.fonte), id, nota, adesso),
        env.DB.prepare(`INSERT INTO magazzino_storia (lotto, chiave, quando, chi, fatto) SELECT ?, ?, ?, ?, ? WHERE ${fatta}`)
          .bind(x.fonte === "gs" ? null : Number(x.fonte), x.chiave, adesso, chi, `${x.pezzi} fuori uso alla riconsegna: ${perche}`, id, nota, adesso),
      ]),
    ]);
    if (!meta.changes) return giaCambiata;
    if (tipoMail) {
      ctx.waitUntil(allaPersona(env, r, tipoMail,
        mailSocio({ ...r, righe: JSON.parse(r.righe) }, tipoMail, messaggio, codice)));
    }
    if (fuori.length) return { fuori: fuori.reduce((s, x) => s + x.pezzi, 0), troppi: troppiPrenotati(await inventario(env), await prenotati(env)).length > 0 };
    return {};
  }

  // materiale libero per un periodo, per i moduli dell'area riservata; { errore } se le date non vanno
  // tipo: decide se si può avere anche il materiale G+S (soloNostro: no). gestore: chi gestisce può prenotare più in là
  async liberi(dal, al, gestore = false, tipo = "noleggio") {
    const periodo = controllaDate(dal, al, gestore);
    if (periodo.errore) return { errore: erroreDate(periodo.errore, gestore) };
    const [{ inv, disp }, { data }] = await Promise.all([calcolaLiberi(this.env, dal, al, tipo), cambioGs(this.env)]), gruppi = new Map();
    for (const a of Object.values(inv)) {
      const voci = (a.taglie ? Object.keys(a.taglie) : [null]).map((taglia) => {
        const chiave = taglia === null ? a.id : `${a.id}:${taglia}`, [tutti, liberi] = disp[chiave];
        return { chiave, taglia, tutti, liberi };
      }).filter((v) => v.tutti);
      if (voci.length) gruppi.set(a.gruppo, [...(gruppi.get(a.gruppo) || []), { nome: a.nome, prezzo: Number(a.prezzo) || 0, voci }]);
    }
    return { giorni: periodo.giorni, gruppi: [...gruppi], soloNostro: !CON_GS.includes(tipo), cambio: CON_GS.includes(tipo) && al >= data ? data : "" };
  }

  // richiesta dall'area riservata. d: { tipo, attivita, dal, al, nome, email, telefono, note, righe: [{chiave, quantita}], persona };
  // se la inserisce chi gestisce anche { gestore: nome, totale, avvisa, codice }: nasce già confermata
  async crea(d) {
    const { env, ctx } = this, periodo = controllaDate(d.dal, d.al, Boolean(d.gestore));
    if (periodo.errore) return { errore: erroreDate(periodo.errore, d.gestore) };
    if (!Object.hasOwn(TIPI, d.tipo)) return { errore: "Scegli la tipologia." };
    const x = await componi(env, periodo, d.righe.map(({ chiave, quantita }) => { const [articolo, taglia] = chiave.split(":"); return { articolo, taglia, quantita }; }), d.tipo, d.tipo !== "noleggio" || Boolean(d.gestore));
    if (x.errore === "esaurito") return { errore: `Non ci sono abbastanza pezzi liberi: ${x.righe_esaurite}. Controlla le quantità.` };
    if (x.errore) return { errore: "Scegli almeno un articolo e controlla le quantità." };
    const calcolato = d.tipo === "giovani" || d.tipo === "corso" ? 0 : x.totale;
    if (d.gestore && d.tipo === "corso" && d.totale === null) return { errore: "Scrivi il prezzo forfettario del corso (0 se è gratis)." };
    const r = {
      dal: d.dal, al: d.al, tipo: d.tipo, attivita: d.attivita, nome: d.nome, email: d.email, telefono: d.telefono, note: d.note, lingua: "it", persona: d.persona ?? null,
      righe: x.righe, pezzi: x.pezzi, totale: d.gestore && d.totale !== null ? d.totale : calcolato,
      stato: d.gestore ? "confermata" : "attesa", nota: d.gestore ? `${dataCh(oggi())} Inserita e confermata · ${d.gestore}` : null,
    };
    r.id = await inserisci(env, r);
    if (r.id === null) return { errore: "Nel frattempo un’altra richiesta ha preso lo stesso materiale: controlla le quantità e riprova." };
    if (d.gestore) {
      if (d.avvisa && r.email) ctx.waitUntil(allaPersona(env, r, "confermata", mailSocio(r, "confermata", "", d.codice)));
    } else {
      ctx.waitUntil(Promise.all([
        aiResponsabili(env, `Materiale: nuova richiesta n. ${r.id} di ${r.nome}`, mailGestore(r, env.GESTIONE), r.email),
        allaPersona(env, r, "ricevuta", mailSocio(r, "ricevuta", "")),
      ]));
    }
    return { id: r.id };
  }

  // per la ricerca dell'area riservata (cerca.js): per numero, nome, e-mail o attività; le più recenti, al massimo 20
  async cerca(q) {
    const n = /^\d{1,9}$/.test(q) ? Number(q) : -1, simile = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const { results } = await this.env.DB.prepare(
      `SELECT id, nome, email, attivita, tipo, dal, al, stato FROM richieste
       WHERE id = ?1 OR nome LIKE ?2 ESCAPE '\\' OR email LIKE ?2 ESCAPE '\\' OR attivita LIKE ?2 ESCAPE '\\' ORDER BY id DESC LIMIT 20`
    ).bind(n, simile).all();
    return results.map((r) => ({ ...r, stato: STATI[r.stato] || r.stato }));
  }

  // le richieste di una persona, dalla più recente
  async mie(persona) {
    const { results } = await this.env.DB.prepare("SELECT * FROM richieste WHERE persona = ? ORDER BY id DESC LIMIT 50").bind(persona).all();
    return results.map(({ pezzi, ...r }) => ({ ...r, righe: JSON.parse(r.righe) }));
  }

  // chi l'ha chiesta la ritira, finché il materiale non è uscito. Se era già confermata il responsabile riceve un'e-mail
  async ritira(id, persona, chi) {
    const { env, ctx } = this;
    const r = await env.DB.prepare(
      `UPDATE richieste SET stato = 'annullata', aggiornata = ?1, nota_gestore = COALESCE(nota_gestore || char(10), '') || ?2
       WHERE id = ?3 AND persona = ?4 AND stato IN ('attesa', 'confermata') RETURNING *`
    ).bind(new Date().toISOString(), `${dataCh(oggi())} Ritirata · ${chi}`, id, persona).first();
    if (!r) return { errore: "Questa richiesta non si può più ritirare: scrivi al responsabile del materiale." };
    ctx.waitUntil(aiResponsabili(env, `Materiale: richiesta n. ${id} ritirata`,
      `${r.nome} ha ritirato la richiesta n. ${id}${r.attivita ? ` per «${r.attivita}»` : ""}, dal ${dataCh(r.dal)} al ${dataCh(r.al)}. Il materiale è di nuovo libero.`, r.email));
    return {};
  }

  // prezzi e quantità per gruppo (set senza pezzi: sono fatti di altri articoli). gs e nostri: tutti i pezzi, fuori: di questi quelli fuori uso,
  // tutti: quelli utilizzabili. scaduti: materiale nostro da controllare
  async quantita() {
    const { env } = this, inv = await inventario(env), tot = totali(inv), gruppi = new Map(), massimo = await prenotati(env);
    const [lotti, rotti] = (await env.DB.batch([env.DB.prepare("SELECT * FROM lotti WHERE eliminato IS NULL ORDER BY acquisto, id"), env.DB.prepare("SELECT * FROM gs_fuori")])).map((x) => x.results);
    const somma = (chiave, campo) => lotti.reduce((s, x) => s + (x.chiave === chiave ? x[campo] : 0), 0);
    for (const a of Object.values(inv)) {
      const chiavi = Object.keys(tot).filter((k) => k.split(":")[0] === a.id);
      gruppi.set(a.gruppo, [...(gruppi.get(a.gruppo) || []), { id: a.id, nome: a.nome, prezzo: a.solo_gite ? null : Number(a.prezzo) || 0,
        pezzi: chiavi.map((chiave) => ({ chiave, taglia: chiave.split(":")[1] || "", gs: a.gs[chiave], nostri: somma(chiave, "pezzi"),
          fuori: somma(chiave, "fuori") + Math.min(a.gs[chiave], rotti.find((x) => x.chiave === chiave)?.pezzi || 0), tutti: tot[chiave] })) }]);
    }
    return {
      gruppi: [...gruppi], troppi: troppiPrenotati(inv, massimo), cambio: await cambioGs(env),
      scaduti: lotti.map(conScadenze).filter((x) => x.scade && x.scade <= oggi() && x.pezzi > x.fuori).map((x) => ({ id: x.id, nome: x.nome, articolo: nomePezzo(inv, x.chiave) })),
    };
  }

  // nuove: { chiave: pezzi G+S }, prezzi: { articolo: franchi al giorno }; si scrive solo quello che cambia
  async salvaQuantita(nuove, prezzi, chi) {
    const { env } = this, inv = await inventario(env), adesso = new Date().toISOString(), gs = Object.assign({}, ...Object.values(inv).map((a) => a.gs));
    const cambi = [
      ...Object.entries(nuove).filter(([k, n]) => Object.hasOwn(gs, k) && intero(n, 0, 999) && n !== gs[k]).map(([k, n]) => scriviQuantita(env, k, n, chi)),
      ...Object.entries(prezzi).filter(([id, n]) => Object.hasOwn(inv, id) && !inv[id].solo_gite && intero(n, 0, 999) && n !== Number(inv[id].prezzo)).map(([id, n]) => env.DB.prepare(
        "INSERT INTO prezzi (articolo, prezzo, chi, quando) VALUES (?, ?, ?, ?) ON CONFLICT (articolo) DO UPDATE SET prezzo = excluded.prezzo, chi = excluded.chi, quando = excluded.quando").bind(id, n, chi, adesso)),
    ];
    if (cambi.length) await env.DB.batch(cambi);
    return cambi.length;
  }

  // ---- magazzino (scripts/monitori/magazzino.js)

  // quanto materiale nostro ha il controllo o la sostituzione scaduti da almeno `giorni` giorni
  async daControllare(giorni = 0) {
    const limite = piuGiorni(oggi(), -giorni), { results } = await this.env.DB.prepare("SELECT * FROM lotti WHERE eliminato IS NULL AND pezzi > fuori").all();
    const cambio = await cambioGs(this.env);
    return results.map(conScadenze).filter((x) => x.scade && x.scade <= limite).length + (cambio.daFare && cambio.data <= limite ? 1 : 0);
  }

  async magazzino() {
    const { env } = this, inv = await inventario(env), tot = totali(inv);
    const [lotti, fuori, storia] = (await env.DB.batch([
      env.DB.prepare("SELECT * FROM lotti ORDER BY acquisto, id"), env.DB.prepare("SELECT * FROM gs_fuori"), env.DB.prepare("SELECT * FROM magazzino_storia ORDER BY id DESC"),
    ])).map((x) => x.results);
    const per = Map.groupBy(storia, (x) => x.lotto), ordine = Object.keys(tot), posto = (x) => (ordine.indexOf(x.chiave) + 1) || 999;
    const completi = lotti.map((x) => ({ ...conScadenze(x), articolo: nomePezzo(inv, x.chiave), storia: per.get(x.id) || [] })).sort((a, b) => posto(a) - posto(b));
    return {
      voci: ordine.map((chiave) => { const a = inv[chiave.split(":")[0]]; return { chiave, nome: nomePezzo(inv, chiave), gruppo: a.gruppo, gs: a.gs[chiave] }; }),
      lotti: completi.filter((x) => !x.eliminato), scartati: completi.filter((x) => x.eliminato).sort((a, b) => b.eliminato.localeCompare(a.eliminato)),
      fuori: fuori.map((x) => ({ ...x, nome: nomePezzo(inv, x.chiave) })).sort((a, b) => posto(a) - posto(b)),
      storiaGs: (per.get(null) || []).slice(0, 30).map((x) => ({ ...x, nome: x.chiave && x.chiave !== "regola" ? nomePezzo(inv, x.chiave) : "" })), ultimoCambio: (per.get(null) || []).find((x) => !x.chiave)?.quando || null, cambio: await cambioGs(env),
    };
  }

  // d: { nome, acquisto, ogni, controllo, sostituire }: cosa non va, o ""
  #controllaLotto(d) {
    if (!dataBuona(d.acquisto) || d.acquisto > oggi()) return "Controlla la data d’acquisto: non può essere futura.";
    if (d.controllo && (!dataBuona(d.controllo) || d.controllo > oggi() || d.controllo < d.acquisto)) return "Controlla la data dell’ultimo controllo: tra l’acquisto e oggi.";
    if (d.sostituire && (!dataBuona(d.sostituire) || d.sostituire <= d.acquisto)) return "Controlla la data di sostituzione: deve venire dopo l’acquisto.";
    return intero(d.ogni, 0, 60) ? "" : "Scegli ogni quanto va controllato.";
  }

  // materiale nostro nuovo in elenco. contati: questi pezzi erano già tra quelli G+S (com'era all'inizio per tutti), quindi si tolgono da lì
  async aggiungiLotto(d, chi) {
    const { env } = this, inv = await inventario(env), gs = Object.assign({}, ...Object.values(inv).map((a) => a.gs));
    if (!Object.hasOwn(gs, d.chiave)) return { errore: "Scegli l’articolo." };
    if (!intero(d.pezzi, 1, 999)) return { errore: "Scrivi quanti pezzi sono." };
    const errore = this.#controllaLotto(d);
    if (errore) return { errore };
    if (d.contati && d.pezzi > gs[d.chiave]) return { errore: `Non possono essere già contati: ${nomePezzo(inv, d.chiave)} ha solo ${gs[d.chiave]} pezzi in «Quantità e prezzi».` };
    const [r] = await env.DB.batch([
      env.DB.prepare("INSERT INTO lotti (chiave, nome, pezzi, acquisto, ogni, controllo, sostituire) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(d.chiave, d.nome, d.pezzi, d.acquisto, d.ogni, d.controllo || null, d.sostituire || null),
      env.DB.prepare("INSERT INTO magazzino_storia (lotto, chiave, quando, chi, fatto) VALUES (last_insert_rowid(), ?, ?, ?, ?)").bind(d.chiave, new Date().toISOString(), chi, `Messo in elenco: ${d.pezzi} ${d.pezzi === 1 ? "pezzo" : "pezzi"}`),
      ...(d.contati ? [scriviQuantita(env, d.chiave, gs[d.chiave] - d.pezzi, chi)] : []),
    ]);
    return { id: r.meta.last_row_id };
  }

  // azione: controllo { data, fuori, nota }, fuori { fuori, nota }, scarta { pezzi, nota }, salva { nome, pezzi, acquisto, ogni, sostituire }, elimina (messo per errore)
  async cambiaLotto(id, azione, d, chi) {
    const { env } = this, x = await env.DB.prepare("SELECT * FROM lotti WHERE id = ?").bind(id).first();
    if (!x) return { errore: "Non è più in elenco." };
    if (azione === "elimina") {
      await env.DB.batch([env.DB.prepare("DELETE FROM lotti WHERE id = ?").bind(id), env.DB.prepare("DELETE FROM magazzino_storia WHERE lotto = ?").bind(id)]);
      return {};
    }
    if (x.eliminato) return { errore: "È già stato scartato." };
    const nota = d.nota ? `: ${d.nota}` : "", campi = {};
    let fatto;
    if (azione === "controllo" || azione === "fuori") {
      if (!intero(d.fuori, 0, x.pezzi)) return { errore: `I pezzi fuori uso vanno da 0 a ${x.pezzi}.` };
      if (azione === "controllo") {
        if (!dataBuona(d.data) || d.data > oggi() || d.data < x.acquisto) return { errore: "Controlla la data del controllo: tra l’acquisto e oggi." };
        if (!x.controllo || d.data > x.controllo) campi.controllo = d.data;
      }
      Object.assign(campi, { fuori: d.fuori, motivo: d.fuori ? d.nota || (d.fuori === x.fuori ? x.motivo : "") : "" });
      const esito = d.fuori ? `${d.fuori} su ${x.pezzi} fuori uso` : azione === "controllo" ? "tutto in ordine" : "di nuovo in uso";
      fatto = azione === "controllo" ? `Controllo del ${dataCh(d.data)}, ${esito}${nota}` : `${esito[0].toUpperCase()}${esito.slice(1)}${nota}`;
    } else if (azione === "scarta") {
      if (!intero(d.pezzi, 1, x.pezzi)) return { errore: `I pezzi da scartare vanno da 1 a ${x.pezzi}.` };
      // si scartano prima quelli già fuori uso
      const restano = x.pezzi - d.pezzi, fuori = Math.max(0, x.fuori - d.pezzi);
      Object.assign(campi, { pezzi: restano, fuori, motivo: fuori ? x.motivo : "", ...(restano ? {} : { eliminato: oggi() }) });
      fatto = `${d.pezzi === 1 ? "Scartato 1 pezzo" : `Scartati ${d.pezzi} pezzi`}${nota}`;
    } else if (azione === "salva") {
      const errore = !intero(d.pezzi, Math.max(1, x.fuori), 999) ? "Controlla il numero di pezzi: non può essere più basso di quelli fuori uso." : this.#controllaLotto(d);
      if (errore) return { errore };
      if (x.controllo && d.acquisto > x.controllo) return { errore: "La data d’acquisto viene dopo l’ultimo controllo." };
      Object.assign(campi, { nome: d.nome, pezzi: d.pezzi, acquisto: d.acquisto, ogni: d.ogni, sostituire: d.sostituire || null });
      fatto = `Dati corretti${d.pezzi === x.pezzi ? "" : `, pezzi da ${x.pezzi} a ${d.pezzi}`}`;
    } else return { errore: "Azione non prevista." };
    const k = Object.keys(campi);
    // solo se nel frattempo non è cambiato
    const { meta } = await env.DB.prepare(`UPDATE lotti SET ${k.map((c) => `${c} = ?`).join(", ")} WHERE id = ? AND pezzi = ? AND fuori = ? AND eliminato IS NULL`)
      .bind(...k.map((c) => campi[c]), id, x.pezzi, x.fuori).run();
    if (!meta.changes) return { errore: "Nel frattempo è cambiato: ricarica la pagina e riprova." };
    await scriviStoria(env, id, x.chiave, chi, fatto).run();
    return {};
  }

  // pezzi G+S fuori uso di un articolo, fino al prossimo cambio; 0 = di nuovo in uso
  async fuoriGs(chiave, pezzi, motivo, chi) {
    const { env } = this, inv = await inventario(env), gs = Object.assign({}, ...Object.values(inv).map((a) => a.gs));
    if (!Object.hasOwn(gs, chiave)) return { errore: "Scegli l’articolo." };
    if (pezzi !== 0 && !intero(pezzi, 1, gs[chiave])) return { errore: gs[chiave] ? `I pezzi G+S fuori uso di ${nomePezzo(inv, chiave)} vanno da 1 a ${gs[chiave]}.` : `${nomePezzo(inv, chiave)}: non ci sono pezzi G+S.` };
    await env.DB.batch([
      pezzi ? env.DB.prepare("INSERT INTO gs_fuori (chiave, pezzi, motivo, dal) VALUES (?, ?, ?, ?) ON CONFLICT (chiave) DO UPDATE SET pezzi = excluded.pezzi, motivo = excluded.motivo").bind(chiave, pezzi, motivo, oggi())
        : env.DB.prepare("DELETE FROM gs_fuori WHERE chiave = ?").bind(chiave),
      scriviStoria(env, null, chiave, chi, pezzi ? `${pezzi} fuori uso${motivo ? `: ${motivo}` : ""}` : "di nuovo in uso"),
    ]);
    return {};
  }

  // il materiale G+S è stato sostituito: niente è più fuori uso
  // cambio del materiale G+S. nuove: { chiave: pezzi G+S } di tutti gli articoli; i pezzi fuori uso tornano utilizzabili
  async cambioGs(nuove, chi) {
    const { env } = this, inv = await inventario(env), gs = Object.assign({}, ...Object.values(inv).map((a) => a.gs));
    if (Object.keys(gs).some((k) => !intero(nuove[k], 0, 999))) return { errore: "Scrivi quanti pezzi G+S ci sono per ogni articolo, da 0 a 999." };
    const diversi = Object.keys(gs).filter((k) => nuove[k] !== gs[k]);
    await env.DB.batch([
      ...diversi.map((k) => scriviQuantita(env, k, nuove[k], chi)), env.DB.prepare("DELETE FROM gs_fuori"),
      scriviStoria(env, null, "", chi, `Cambio del materiale G+S: ${diversi.map((k) => `${nomePezzo(inv, k)} da ${gs[k]} a ${nuove[k]}`).join("; ") || "stesse quantità"}`),
    ]);
    return {};
  }

  // un mese (AAAA-MM): pezzi occupati per giorno e richieste attive che lo toccano
  async calendario(mese) {
    const { env } = this, dal = `${mese}-01`, al = piuGiorni(piuGiorni(dal, 31).slice(0, 8) + "01", -1);
    const inv = await inventario(env), tot = totali(inv), { giorni, perGiorno } = await perGiorni(env, dal, al);
    const { results } = await env.DB.prepare(
      `SELECT id, dal, al, stato, nome, tipo, attivita FROM richieste
       WHERE stato IN (${ATTIVI.map(() => "?").join(",")}) AND dal <= ? AND (al >= ? OR stato = 'ritirata') ORDER BY dal, id`).bind(...ATTIVI, al, dal).all();
    const voci = Object.entries(tot).map(([chiave, tutti]) => {
      const [id, taglia] = chiave.split(":");
      return { articolo: inv[id].nome, taglia: taglia || "", nome: `${inv[id].nome}${taglia ? `, ${taglia}` : ""}`, tutti, usati: perGiorno.map((g) => g[chiave] || 0) };
    }).filter((v) => v.tutti || v.usati.some(Boolean));
    return { giorni, voci, richieste: results };
  }

  // totali per anno: quelli già archiviati più le richieste ancora presenti
  async riepilogo() {
    const [archivio, vive] = await this.env.DB.batch([
      this.env.DB.prepare("SELECT * FROM riepilogo"),
      this.env.DB.prepare(`SELECT dal, tipo, righe, totale FROM richieste WHERE stato IN (${USCITE})`),
    ]);
    const tutti = new Map(archivio.results.map((x) => [`${x.anno}/${x.tipo}/${x.articolo}`, x]));
    for (const x of totaliAnno(vive.results)) {
      const k = `${x.anno}/${x.tipo}/${x.articolo}`, y = tutti.get(k);
      tutti.set(k, y ? { ...y, volte: y.volte + x.volte, pezzi: y.pezzi + x.pezzi, totale: y.totale + x.totale } : x);
    }
    return [...tutti.values()];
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

// gli errori di controllaDate(), per l'area riservata
const DATE = {
  date: "Indica il primo e l’ultimo giorno.", ordine: "L’ultimo giorno viene prima del primo.", passato: "Il primo giorno è già passato.",
  presto: "Il materiale si chiede almeno una settimana prima.",
  lontano: `Si può prenotare al massimo ${ANTICIPO} mesi prima.`, durata: `Al massimo ${MAX_GIORNI} giorni.`,
};

const erroreDate = (errore, gestore) => errore === "lontano" && gestore ? `Si può prenotare al massimo ${ANTICIPO_GESTORE} mesi prima.` : DATE[errore];

// lo stesso giorno n mesi dopo, o l'ultimo del mese se non c'è (31 gennaio → 28 febbraio)
function piuMesi(data, n) {
  const [a, m, g] = data.split("-").map(Number), ultimo = new Date(Date.UTC(a, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(g, ultimo))).toISOString().slice(0, 10);
}

function controllaDate(dal, al, gestore = false) {
  const ok = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && piuGiorni(s, 0) === s;
  if (!ok(dal) || !ok(al)) return { errore: "date" };
  if (al < dal) return { errore: "ordine" };
  if (dal < oggi()) return { errore: "passato" };
  if (!gestore && dal < piuGiorni(oggi(), PREAVVISO)) return { errore: "presto" };
  if (dal > piuMesi(oggi(), gestore ? ANTICIPO_GESTORE : ANTICIPO)) return { errore: "lontano" };
  const giorni = elencoGiorni(dal, al).length;
  if (giorni > MAX_GIORNI) return { errore: "durata", max: MAX_GIORNI };
  return { dal, al, giorni };
}

function dataCh(s) {
  const [a, m, g] = s.split("-");
  return `${g}.${m}.${a}`;
}
