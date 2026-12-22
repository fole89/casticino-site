// Area riservata: formazione dei capigita. Chi vuole fare un corso lo chiede qui; il responsabile formazione approva e lo iscrive
// presso l'ente. Ognuno può aggiungere anche i corsi già fatti. Di ogni corso concluso si segue la scadenza.
// Non c'entra con i soldi: il contributo del fondo si chiede a parte (rimborsi.js), con i dati del corso già scritti.
//
//   inviata → (approva) → approvata → (iscrivi) → iscritto → (concludi) → concluso; da inviata si può iscrivere subito
//   rifiutata: con un motivo; annullata: ritirata dal capogita o tolta dal responsabile
//   un corso già fatto, o inserito dal responsabile, entra direttamente come concluso o iscritto

import {
  haRuolo, Errore, html, crudo, pagina, modulo, vai, testo, mailA, oggi, dataCh, dataValida, giorno, piuGiorni,
  responsabili, passa, registro, storia, archivia, invia, elimina,
} from "./comune.js";
import { DISCIPLINE, NOMI_DISCIPLINE, CORSI_GS, CONTINUA } from "./corsi-gs.js";

// In prova finché il comitato non approva le regole: «La mia formazione» la vede solo chi ha il ruolo «formazione», niente promemoria,
// niente scadenze in «Da fare» e nel calendario. Per toglierla dalla prova: PROVA = false
const PROVA = true;
export const vedeFormazione = (io) => !PROVA || haRuolo(io, "formazione");
const avvisoProva = () => PROVA ? html`<p class="errore">In prova: da validare con il comitato. Le richieste fatte qui non valgono ancora come iscrizioni.</p>` : "";

// le scadenze si calcolano quando servono, quindi cambiando qui cambiano anche per i corsi già inseriti. Vedi scadenze()
const VALIDITA_ANNI = 2;         // G+S, e i corsi sanitari senza una data di scadenza scritta
const CAS_ANNI = 6, CAS_GIORNI = 3;   // Capogita CAS: almeno 3 giorni di aggiornamento ogni 6 anni
const AVVISO_GIORNI = 183;       // «scade presto»
const PROMEMORIA = [61, AVVISO_GIORNI];   // giorni prima della scadenza, dal più vicino: un'e-mail per tappa, se è acceso in Impostazioni
const PROMEMORIA_NOTTE = 20;     // e-mail per notte: il resto la notte dopo (limiti di Brevo e di Cloudflare)
const MAX_APERTE = 10;           // richieste in attesa per persona
const MAX_FILE = 10 * 1024 * 1024;
const TIPI_FILE = ["pdf", "jpg", "png"];
const ACCETTA = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";

const AMBITI = { cas: "Capogita CAS", gs: "Capogita G+S", sanitario: "Sanitario" };   // i corsi sanitari non hanno una disciplina
const CORSI_SANITARI = ["BLS-AED", "Primo soccorso"];
const FUORI_ELENCO = "*";        // corso che non è in CORSI_GS o CORSI_SANITARI: il nome si scrive
export const STATI = { inviata: "Da approvare", approvata: "Approvata, da iscrivere", iscritto: "Iscritto", concluso: "Concluso", rifiutata: "Non accolta", annullata: "Annullata" };
const APERTI = ["inviata", "approvata", "iscritto"];

const SCELTA = "SELECT c.*, m.nome, m.email FROM corsi c JOIN monitori m ON m.id = c.persona";
const corso = (env, id) => env.DB.prepare(`${SCELTA} WHERE c.id = ?`).bind(id).first();
const corsi = async (env, dove, ...valori) => (await env.DB.prepare(`${SCELTA} WHERE ${dove}`).bind(...valori).all()).results;

const periodo = (x) => dataCh(x.dal) + (x.al === x.dal ? "" : ` – ${dataCh(x.al)}`);
const finito = (x) => x.stato === "iscritto" && x.al < oggi();
const stato = (x) => finito(x) ? "Finito, da concludere" : x.stato === "iscritto" && x.dal <= oggi() ? "In corso" : STATI[x.stato];

// sempre fino al 31 dicembre: con due anni, un corso finito il 10.5.2025 vale fino al 31.12.2027
const anno = (x) => Number(x.al.slice(0, 4));
const fineAnno = (x, anni) => `${anno(x) + anni}-12-31`;
const giorni = (x) => Math.round((Date.parse(x.al) - Date.parse(x.dal)) / 864e5) + 1;
const ultimo = (elenco) => elenco.reduce((a, b) => b.al > a.al ? b : a);

// una riga per ogni qualifica della persona, con la scadenza e il corso aperto che la rinnoverà; prima chi scade prima.
//   G+S: serve un corso G+S nella disciplina; vale 2 anni, poi serve 1 giorno di aggiornamento G+S ogni 2 anni (ogni corso dura almeno
//        un giorno, quindi basta l'ultimo), che rinnova tutte le discipline G+S
//   CAS: serve un corso CAS nella disciplina (il corso G+S non dà la qualifica CAS, né viceversa); vale 6 anni, poi finché negli
//        ultimi 6 anni ci sono 3 giorni di aggiornamento, CAS o G+S
//   G+S scaduto, ma il CAS vale (corso CAS nella disciplina, o un corso G+S tenuto vivo da aggiornamenti CAS): una riga sola, quella
//        CAS, con `gsScaduto`; il primo aggiornamento G+S rimette in validità il G+S
//   sanitario: ogni corso per conto suo, riconosciuto dal nome; vale fino alla data scritta (`scadenza`), senza data 2 anni; non rinnova le altre qualifiche né viceversa
//   disciplina «Altro»: non dà una qualifica e non scade; conta solo se è un aggiornamento
// I soli aggiornamenti non danno una qualifica: manca il corso di base, vedi senzaBase()
const conDisciplina = (x) => x.ambito !== "sanitario" && x.disciplina !== "altro";
// «Aggiornamento BLS-AED» rinnova «BLS AED»: contano solo le parole che dicono quale corso è
const chiaveSanitario = (x) => {
  const parole = x.corso.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const proprie = parole.filter((p) => !["corso", "di", "del", "della", "aggiornamento", "refresh", "refresher", "rinnovo", "ripetizione"].includes(p));
  return (proprie.length ? proprie : parole).join(" ");
};
function scadenze(elenco) {
  const presto = piuGiorni(oggi(), AVVISO_GIORNI), righe = [];
  const riga = (x, ambito, disciplina, scade, rinnovo, fatti, gsScaduto) => righe.push({
    ...x, ambito, disciplina, scade, rinnovo, fatti, gsScaduto, come: scade < oggi() ? "scaduto" : scade <= presto ? "presto" : "valido" });
  for (const suoi of Map.groupBy(elenco, (x) => x.persona).values()) {
    const conclusi = suoi.filter((x) => x.stato === "concluso"), aperti = suoi.filter((x) => APERTI.includes(x.stato));
    const base = conclusi.filter((x) => !x.aggiornamento && conDisciplina(x)), aggiornamenti = conclusi.filter((x) => x.aggiornamento);
    const diGs = (x) => x.ambito === "gs", diCas = (x) => x.ambito === "cas";

    const discipline = (di) => new Set(base.filter(di).map((x) => x.disciplina));
    const dopo = aggiornamenti.toSorted((a, b) => b.al.localeCompare(a.al)), aggiornaCas = aggiornamenti.some((x) => diCas(x) && fineAnno(x, CAS_ANNI) >= oggi());

    // la qualifica CAS che parte dai corsi di base `inizio`
    const cas = (d, inizio) => {
      let scade = fineAnno(ultimo(inizio), CAS_ANNI), somma = 0;
      for (const x of dopo) if ((somma += giorni(x)) >= CAS_GIORNI) { scade = [scade, fineAnno(x, CAS_ANNI)].sort()[1]; break; }
      // giorni che contano ancora quando il periodo di adesso finisce
      const fatti = dopo.filter((x) => anno(x) + CAS_ANNI > Number(scade.slice(0, 4))).reduce((n, x) => n + giorni(x), 0);
      return [ultimo([...inizio, ...aggiornamenti]), "cas", d, scade, aperti.find((x) => x.aggiornamento || (diCas(x) && x.disciplina === d)), fatti];
    };
    const righeCas = new Map([...discipline(diCas)].map((d) => [d, cas(d, base.filter((x) => diCas(x) && x.disciplina === d))]));
    for (const d of discipline(diGs)) {
      const vale = (x) => diGs(x) && (x.aggiornamento || x.disciplina === d), x = ultimo(conclusi.filter(vale)), scade = fineAnno(x, VALIDITA_ANNI);
      const riconosciuta = scade < oggi() && (righeCas.get(d) || (aggiornaCas && cas(d, base.filter((y) => diGs(y) && y.disciplina === d))));
      if (riconosciuta && riconosciuta[3] >= oggi()) righeCas.set(d, [...riconosciuta, scade]);
      else riga(x, "gs", d, scade, aperti.find(vale));
    }
    for (const r of righeCas.values()) riga(...r);
    const sanitario = (x) => x.ambito === "sanitario";
    for (const [k, uguali] of Map.groupBy(conclusi.filter(sanitario), chiaveSanitario)) {
      const vale = (x) => x.scadenza || fineAnno(x, VALIDITA_ANNI), x = uguali.reduce((a, b) => vale(b) > vale(a) ? b : a);
      riga(x, "sanitario", "", vale(x), aperti.find((y) => sanitario(y) && chiaveSanitario(y) === k));
    }
  }
  return righe.sort((a, b) => a.scade.localeCompare(b.scade));
}

// chi ha inserito aggiornamenti ma non il corso con cui è diventato capogita: [persona, nome]
function senzaBase(elenco) {
  const fatti = elenco.filter((x) => x.stato === "concluso" && (x.aggiornamento || conDisciplina(x))), con = new Set(fatti.filter((x) => !x.aggiornamento).map((x) => x.persona));
  return [...new Map(fatti.filter((x) => !con.has(x.persona)).map((x) => [x.persona, x.nome]))];
}

// per «Da fare» della pagina iniziale: corsi finiti da concludere e scadenze vicine o passate senza un nuovo corso in vista
export async function formazioneDaFare(env, io) {
  if (!vedeFormazione(io)) return { concludere: 0, scadenze: 0 };
  const miei = await corsi(env, "c.persona = ?", io.id);
  return { concludere: miei.filter(finito).length, scadenze: scadenze(miei).filter((x) => x.come !== "valido" && !x.rinnovo).length };
}

// per il calendario personale (calendario.js): le qualifiche con la data in cui scadono
export async function mieScadenze(env, io) {
  if (!vedeFormazione(io)) return [];
  return scadenze(await corsi(env, "c.persona = ?", io.id)).map((x) => ({ titolo: qualifica(x), scade: x.scade, rinnovo: !!x.rinnovo }));
}

// ------------------------------------------------------------------ promemoria (Impostazioni)

export const REGOLA_PROMEMORIA = "Un’e-mail al capogita circa 6 mesi e 2 mesi prima che una qualifica scada, se non ha già chiesto un corso che la rinnova. Niente per quelle già scadute.";

// chi deve ricevere il prossimo promemoria: [[qualifiche in scadenza di una persona], …], ognuna con la sua tappa
export async function daRicordare(env) {
  const { results } = await env.DB.prepare("SELECT persona, scade, tappa FROM promemoria").all();
  const chiave = (x) => `${x.persona}/${x.scade}/${x.tappa}`, gia = new Set(results.map(chiave));
  const righe = scadenze(await corsi(env, "m.attivo = 1")).filter((x) => x.come === "presto" && !x.rinnovo)
    .map((x) => ({ ...x, tappa: PROMEMORIA.find((n) => x.scade <= piuGiorni(oggi(), n)) })).filter((x) => !gia.has(chiave(x)));
  return [...Map.groupBy(righe, (x) => x.persona).values()];
}

// di notte: c = { env, url } con l'indirizzo dell'area
export async function mandaPromemoria(c) {
  if (PROVA) return;
  const { env, url } = c, [resp] = await responsabili(env, "formazione"), fatti = [];
  for (const righe of (await daRicordare(env)).slice(0, PROMEMORIA_NOTTE)) {
    const { nome, email } = righe[0];
    const partita = await mailA(c, "scadenze", email, nome, "Formazione: una tua qualifica scade presto",
      `Ciao ${nome},\n\nqueste qualifiche hanno bisogno di un aggiornamento:\n\n${righe.map((x) => `- ${qualifica(x)}: scade il ${dataCh(x.scade)}${x.ambito === "cas" ? ` (giorni di aggiornamento fatti: ${Math.min(x.fatti, CAS_GIORNI)} su ${CAS_GIORNI})` : ""}`).join("\n")}\n\n` +
      `Chiedi l’iscrizione a un corso, o aggiungi quello che hai già fatto: ${url.origin}/formazione\n\nCAS Ticino`, resp && resp.email).catch((e) => console.log("promemoria", e.message));
    if (partita) fatti.push(...righe);
  }
  if (fatti.length) await env.DB.batch(fatti.map((x) => env.DB.prepare("INSERT INTO promemoria (persona, scade, tappa) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(x.persona, x.scade, x.tappa)));
}

const segnoScadenza = (x) => html`<span class="stato stato--${x.come}">${{ scaduto: "Scaduto il", presto: "Scade il", valido: "Valido fino al" }[x.come]} ${dataCh(x.scade)}</span>`;
const tipo = (x) => AMBITI[x.ambito] + (x.disciplina ? ` · ${DISCIPLINE[x.disciplina]}` : "");
const qualifica = (x) => x.ambito === "sanitario" ? `${AMBITI.sanitario} · ${x.corso}` : tipo(x);
const rinnovo = (x) => html`${x.gsScaduto ? html`<br>Il G+S non è più valido (scaduto il ${dataCh(x.gsScaduto)}), ma la qualifica è riconosciuta a livello CAS. Con un aggiornamento G+S torna valido anche il G+S.` : ""}${x.ambito === "cas" ? html`<br>Per il prossimo rinnovo: ${Math.min(x.fatti, CAS_GIORNI)} giorni su ${CAS_GIORNI}` : ""}${x.rinnovo ? html`<br>Nuovo corso: ${x.rinnovo.corso}, ${periodo(x.rinnovo)} (${stato(x.rinnovo).toLowerCase()})` : ""}`;
const regola = html`<p class="muted"><strong>G+S:</strong> serve 1 giorno di aggiornamento ogni ${VALIDITA_ANNI} anni, che rinnova tutte le discipline.<br>
  <strong>CAS:</strong> servono ${CAS_GIORNI} giorni di aggiornamento ogni ${CAS_ANNI} anni, anche separati.<br>
  <strong>G+S scaduto:</strong> chi continua ad aggiornarsi con il CAS resta riconosciuto a livello CAS; il G+S torna valido con un aggiornamento G+S.</p>`;

// ------------------------------------------------------------------ moduli

// `tutti`: filtro facoltativo, altrimenti bisogna scegliere
const scelta = (nome, voci, v, tutti = "") => html`<select name="${nome}"${tutti ? "" : crudo(" required")}><option value="">${tutti || "Scegli…"}</option>${voci.map(([k, t]) => html`
  <option value="${k}"${String(v) === String(k) ? crudo(" selected") : ""}>${t}</option>`)}</select>`;

const campoScadenza = (v, classe = "") => html`<label class="${classe}">Valido fino al (facoltativo: senza data contano ${VALIDITA_ANNI} anni) <input type="date" name="scadenza" value="${v}"></label>`;

// `scadenza`: no per le richieste, si sa solo a corso fatto
function campi(d, fatto = false, scadenza = true) {
  const max = fatto ? html` max="${oggi()}"` : "";
  // Ambito › Disciplina › Corso: i campi che non servono li nasconde il foglio di stile (.corso in comune.js), per questo non
  // sono «required»: li controlla leggi()
  const inElenco = (k) => Object.values(CORSI_GS[k]).some((g) => g.includes(d.corso));
  const sanitario = d.ambito === "sanitario", sanitarioNoto = sanitario && CORSI_SANITARI.includes(d.corso);
  const opzione = (v, t, si) => html`<option value="${v}"${si ? crudo(" selected") : ""}>${t}</option>`;
  return html`
  <div class="corso">
    <label>Ambito ${scelta("ambito", Object.entries(AMBITI), d.ambito)}</label>
    <label class="c-disciplina">Disciplina ${scelta("disciplina", Object.entries(NOMI_DISCIPLINE), d.disciplina, "Scegli…")}</label>
    ${Object.entries(CORSI_GS).map(([k, gruppi]) => html`
    <label class="c-${k}">Corso <select name="corso_${k}"><option value="">Scegli…</option>${Object.entries(gruppi).map(([g, nomi]) => html`
      <optgroup label="${g}">${nomi.map((n) => opzione(n, n, d.disciplina === k && d.corso === n))}</optgroup>`)}
      ${opzione(FUORI_ELENCO, "Altro corso, non in elenco", d.disciplina === k && d.ambito === "gs" && d.corso && !inElenco(k))}</select></label>`)}
    <label class="c-sanitario">Corso <select name="corso_sanitario"><option value="">Scegli…</option>${CORSI_SANITARI.map((n) => opzione(n, n, sanitario && d.corso === n))}
      ${opzione(FUORI_ELENCO, "Altro", sanitario && d.corso && !sanitarioNoto)}</select></label>
    <label class="c-nome">Nome o numero del corso <input name="corso" maxlength="200" value="${sanitarioNoto || d.ambito === "gs" && d.disciplina && CORSI_GS[d.disciplina] && inElenco(d.disciplina) ? "" : d.corso}"></label>
    <p class="muted c-rinnovo">Se rinnovi un corso che hai già nell’elenco, scrivi lo stesso nome.</p>
    <label class="spunta c-aggiornamento"><input type="checkbox" name="aggiornamento" value="1"${d.aggiornamento ? crudo(" checked") : ""}> È un aggiornamento, non il corso con cui si diventa capogita</label>
  <div class="coppia">
    <label>Dal <input type="date" name="dal" required${max} value="${d.dal}"></label>
    <label>Al <input type="date" name="al" required${max} value="${d.al}"></label>
  </div>
  ${scadenza ? campoScadenza(d.scadenza, "c-scadenza") : ""}
  </div>`;
}
const campoAttestato = html`<label>Attestato (PDF o foto, facoltativo, al massimo 10 MB) <input type="file" name="attestato" accept="${ACCETTA}"></label>`;

function erroreScadenza(scadenza, al) {
  return scadenza && (!dataValida(scadenza) || scadenza < al || scadenza > "2100") ? "Controlla la data di scadenza: non può essere prima della fine del corso." : "";
}

function leggi(f) {
  const d = Object.fromEntries([["ambito", 20], ["disciplina", 20], ["corso", 200], ["dal", 10], ["al", 10]].map(([k, n]) => [k, testo(f.get(k), n)]));
  d.note = testo(f.get("note"), 1000, true);
  let daScegliere = false;
  const sanitario = d.ambito === "sanitario";
  if (sanitario) d.disciplina = "";
  d.scadenza = sanitario ? testo(f.get("scadenza"), 10) : "";
  d.aggiornamento = !sanitario && f.get("aggiornamento") === "1" ? 1 : 0;
  if (sanitario) {
    const scelto = testo(f.get("corso_sanitario"), 200);
    if (scelto !== FUORI_ELENCO) {
      d.corso = CORSI_SANITARI.includes(scelto) ? scelto : "";
      daScegliere = !d.corso;
    }
  }
  if (d.ambito === "gs" && Object.hasOwn(CORSI_GS, d.disciplina)) {
    const scelto = testo(f.get(`corso_${d.disciplina}`), 200);
    if (scelto !== FUORI_ELENCO) {
      d.corso = Object.values(CORSI_GS[d.disciplina]).flat().includes(scelto) ? scelto : "";
      daScegliere = !d.corso;
      d.aggiornamento = Object.entries(CORSI_GS[d.disciplina]).some(([g, nomi]) => g.startsWith(CONTINUA) && nomi.includes(d.corso)) ? 1 : 0;
    }
  }
  const errore = !Object.hasOwn(AMBITI, d.ambito) ? "Scegli l’ambito del corso." :
    !sanitario && !Object.hasOwn(DISCIPLINE, d.disciplina) ? "Scegli la disciplina." :
    daScegliere ? "Scegli il corso dall’elenco." :
    !d.corso ? "Scrivi il nome del corso." :
    !dataValida(d.dal) || !dataValida(d.al) || d.al < d.dal || d.dal < "1950" || d.al > "2100" ? "Controlla le date del corso." : erroreScadenza(d.scadenza, d.al);
  return [d, errore];
}

// origine: richiesta, dichiarata (già fatto, lo dice il capogita) o responsabile. Un corso concluso può avere subito l'attestato
async function aggiungi({ env, io }, persona, d, st, origine, f) {
  const adesso = new Date().toISOString(), file = f ? await archivia(env, f.get("attestato"), "formazione", TIPI_FILE, MAX_FILE) : null;
  try {
    const inserisci = env.DB.prepare(
      "INSERT INTO corsi (persona, ambito, disciplina, aggiornamento, corso, ente, dal, al, scadenza, note, stato, origine, attestato, creata, aggiornata) VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(persona, d.ambito, d.disciplina, d.aggiornamento, d.corso, d.dal, d.al, d.scadenza, d.note, st, origine, file && file.chiave, adesso, adesso);
    const firma = env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) VALUES ('corsi', last_insert_rowid(), ?, ?, ?)")
      .bind(adesso, io.nome, st === "concluso" ? "Inserito come concluso" : "Inserita l’iscrizione");
    await env.DB.batch(origine === "responsabile" ? [inserisci, firma] : [inserisci]);
  } catch (e) {
    if (file) await env.ARCHIVIO.delete(file.chiave);
    throw e;
  }
}

const riassunto = (x) => `${x.corso}\n${tipo(x)}\nData: ${periodo(x)}`;

async function avvisaResponsabili(c, oggetto, frase) {
  for (const r of await responsabili(c.env, "formazione")) {
    c.ctx.waitUntil(mailA(c, "gestione", r.email, r.nome, oggetto, `${frase}\n\nPer gestirla: ${c.url.origin}/gestione/formazione\n\nCAS Ticino`, c.io.email));
  }
}
const avvisa = (c, x, oggetto, frase) => c.ctx.waitUntil(mailA(c, "formazione", x.email, x.nome, `Formazione: ${oggetto}`,
  `Ciao ${x.nome},\n\n${frase}\n\n${riassunto(x)}\n\nLa tua formazione: ${c.url.origin}/formazione\n\nCAS Ticino`, c.io.email));

// cambia il corso e, se c'è, sostituisce l'attestato: restano solo i file in uso
async function conAttestato(c, x, f, fatto, nuovi) {
  const { env } = c, file = await archivia(env, f.get("attestato"), "formazione", TIPI_FILE, MAX_FILE);
  let ok = false;
  try {
    ok = await passa(c, "corsi", x, fatto + (file ? ", con attestato" : ""), { ...nuovi, ...(file ? { attestato: file.chiave } : {}) });
  } finally {
    const via = file && (ok ? x.attestato : file.chiave);
    if (via) await env.ARCHIVIO.delete(via);
  }
  if (!ok) throw new Errore("Il corso è già cambiato: ricarica la pagina.", 409);
}

async function cancella({ env }, x) {
  const [r] = await env.DB.batch([
    env.DB.prepare("DELETE FROM corsi WHERE id = ? AND aggiornata = ?").bind(x.id, x.aggiornata),
    env.DB.prepare("DELETE FROM registro WHERE tabella = 'corsi' AND riga = ? AND riga NOT IN (SELECT id FROM corsi)").bind(x.id)]);
  if (!r.meta.changes) throw new Errore("Il corso è già cambiato: ricarica la pagina.", 409);
  if (x.attestato) await env.ARCHIVIO.delete(x.attestato);
}

// ------------------------------------------------------------------ capogita

export async function formazione(c) {
  const { request, url, env, io } = c, via = url.pathname, post = request.method === "POST";
  if (!vedeFormazione(io)) throw new Errore("Pagina non trovata.", 404);
  if (via === "/formazione") return post ? chiedi(c) : paginaMia(c);
  const m = via.match(/^\/formazione\/(\d{1,9})(\/attestato)?$/);
  if (!m || post === !!m[2]) throw new Errore("Pagina non trovata.", 404);
  const x = await corso(env, Number(m[1]));
  // la stessa risposta se non esiste o se è di un'altra persona
  if (!x || (x.persona !== io.id && !(m[2] && haRuolo(io, "formazione")))) throw new Errore("Corso non trovato.", 404);
  return m[2] ? invia(env, x.attestato, `attestato-${x.id}`) : cambiaMio(c, x);
}

const dettagli = (x) => html`
  <p>${tipo(x)}${x.aggiornamento ? " · aggiornamento" : ""}<br>${periodo(x)}${x.scadenza ? html`<br>Valido fino al ${dataCh(x.scadenza)}` : ""}</p>
  ${x.note ? html`<p class="testo muted">Osservazioni: ${x.note}</p>` : ""}
  ${x.messaggio ? html`<p class="testo nota">${x.messaggio}</p>` : ""}
  ${x.stato === "concluso" ? html`<p>${x.attestato ? html`<a href="/formazione/${x.id}/attestato">Attestato</a>` : html`<span class="muted">Senza attestato</span>`}</p>` : ""}`;

async function paginaMia(c, { d = {}, quale = "", errore = "" } = {}) {
  const miei = await corsi(c.env, "c.persona = ? ORDER BY c.dal DESC, c.id DESC", c.io.id), valide = scadenze(miei);
  const aperti = miei.filter((x) => APERTI.includes(x.stato)), fatti = miei.filter((x) => x.stato === "concluso");
  const altri = miei.filter((x) => ["rifiutata", "annullata"].includes(x.stato));
  const dati = (q) => quale === q ? d : {}, apri = (q) => quale === q ? crudo(" open") : "", errato = (q) => quale === q ? html`<p class="errore" role="alert">${errore}</p>` : "";
  return pagina(c, "La mia formazione", html`
    <h1>La mia formazione</h1>
    ${avvisoProva()}
    <p class="lead">Tieni traccia dei tuoi corsi e delle scadenze. Per i corsi a cui ci si iscrive tramite la sezione usa il modulo apposito: dell’iscrizione si occupa il coach.</p>
    <p>I corsi che hai già fatto li puoi consultare, con il tuo accesso personale, nella <a href="https://www.nds.baspo.admin.ch/#/startpage/dashboard" target="_blank" rel="noopener noreferrer">banca dati G+S</a> e nel <a href="https://portal.sac-cas.ch/it/" target="_blank" rel="noopener noreferrer">portale del CAS</a>.</p>
    <details class="apri"${apri("richiesta")}><summary>Chiedi un’iscrizione</summary>
      <form method="post" action="/formazione">
        ${errato("richiesta")}
        ${campi(dati("richiesta"), false, false)}
        <label>Osservazioni (link al corso, seconda scelta…) <textarea name="note" rows="3" maxlength="1000">${dati("richiesta").note}</textarea></label>
        <button name="azione" value="richiesta" class="primario">Invia la richiesta</button>
      </form>
    </details>
    <details class="apri apri--secondo"${apri("fatta")}><summary>Aggiungi un corso già fatto</summary>
      <form method="post" action="/formazione" enctype="multipart/form-data">
        ${errato("fatta")}
        ${campi(dati("fatta"), true)}
        ${campoAttestato}
        <button name="azione" value="fatta" class="primario">Aggiungi</button>
      </form>
    </details>
    ${valide.length ? html`
    <section><h2>Le tue qualifiche</h2><div>
      <ul class="elenco">${valide.map((x) => html`<li><span class="lungo"><strong>${qualifica(x)}</strong><br><span class="muted">Ultimo corso: ${x.corso}, ${dataCh(x.al)}${rinnovo(x)}</span></span> ${segnoScadenza(x)}</li>`)}</ul>
      ${regola}
    </div></section>` : ""}
    ${senzaBase(miei).length ? html`<p class="nota">Hai inserito degli aggiornamenti, ma non il corso con cui sei diventato capogita: aggiungilo tra quelli già fatti e vedrai fino a quando sei in regola.</p>` : ""}
    ${aperti.length ? html`
    <section><h2>Richieste e iscrizioni</h2><div>${aperti.map((x) => html`
      <article class="comanda">
        <p class="testa"><strong>${x.corso}</strong><span class="stato stato--${x.stato}">${stato(x)}</span></p>
        ${dettagli(x)}
        <p><a href="/rimborsi?corso=${x.id}#nuova">Chiedi il rimborso</a></p>
        ${x.stato === "iscritto" && x.al <= oggi() ? html`
        <form method="post" action="/formazione/${x.id}" enctype="multipart/form-data">
          ${x.ambito === "sanitario" ? campoScadenza(x.scadenza) : ""}
          ${campoAttestato}
          <button name="azione" value="concludi" class="primario">Ho concluso il corso</button>
        </form>` : ""}
        ${x.stato === "iscritto" ? html`<p class="muted">Non puoi partecipare? Scrivi subito al responsabile formazione.</p>` : html`
        <details class="elimina"><summary>Ritira la richiesta…</summary>
          <form method="post" action="/formazione/${x.id}"><p>Ritirare la richiesta per «${x.corso}»?</p><button name="azione" value="ritira">Sì, ritira</button></form>
        </details>`}
      </article>`)}</div>
    </section>` : ""}
    <section><h2>Corsi fatti</h2><div>${fatti.length ? fatti.map((x) => html`
      <details class="voce"><summary><strong>${x.corso}</strong> <span class="muted">${tipo(x)} · ${dataCh(x.al)}</span></summary>
        ${dettagli(x)}
        <form method="post" action="/formazione/${x.id}" enctype="multipart/form-data">
          <label>${x.attestato ? "Sostituisci l’attestato" : "Aggiungi l’attestato"} (PDF o foto, al massimo 10 MB) <input type="file" name="attestato" required accept="${ACCETTA}"></label>
          <button name="azione" value="attestato">Carica</button>
        </form>
        ${x.ambito === "sanitario" ? html`
        <form method="post" action="/formazione/${x.id}">
          ${campoScadenza(x.scadenza)}
          <button name="azione" value="scadenza">Salva la scadenza</button>
        </form>` : ""}
        ${x.origine === "dichiarata" ? elimina(`/formazione/${x.id}`, "Eliminare il corso dal tuo elenco, con l’attestato? Non si può annullare.") : ""}
      </details>`) : html`<p class="muted">Ancora nessuno: aggiungi quelli che hai già fatto, anche senza attestato.</p>`}</div>
    </section>
    ${altri.length ? html`
    <section><h2>Non accolte o annullate</h2><div>${altri.map((x) => html`
      <details class="voce"><summary><strong>${x.corso}</strong> <span class="muted">${STATI[x.stato]}</span></summary>${dettagli(x)}</details>`)}</div>
    </section>` : ""}`, errore ? 400 : 200);
}

async function chiedi(c) {
  const { env, io } = c, f = await modulo(c, MAX_FILE + 1e5), quale = f.get("azione");
  if (!["richiesta", "fatta"].includes(quale)) throw new Errore("Azione non prevista.");
  const [d, sbaglio] = leggi(f);
  const errore = sbaglio ||
    (quale === "fatta" && d.al > oggi() ? "Il corso non è ancora finito: chiedi l’iscrizione." :
    quale === "richiesta" && d.al < oggi() ? "Il corso è già finito: aggiungilo ai corsi già fatti." : "");
  if (errore) return paginaMia(c, { d, quale, errore });
  if (quale === "fatta") {
    await aggiungi(c, io.id, d, "concluso", "dichiarata", f);
    return vai("/formazione?ok=corso_aggiunto");
  }
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM corsi WHERE persona = ? AND stato = 'inviata'").bind(io.id).first();
  if (n >= MAX_APERTE) return paginaMia(c, { d, quale, errore: "Hai già diverse richieste in attesa: aspetta una risposta o ritirane una." });
  await aggiungi(c, io.id, d, "inviata", "richiesta");
  await avvisaResponsabili(c, `Formazione: ${io.nome} chiede un’iscrizione`,
    `${io.nome} (${io.email}) chiede l’iscrizione a un corso:\n\n${riassunto(d)}${d.note ? `\n\nOsservazioni: ${d.note}` : ""}`);
  return vai("/formazione?ok=iscrizione_chiesta");
}

// la scadenza scritta in un modulo che ha solo quella; se il campo non c'è resta com'era
function leggiScadenza(f, x) {
  if (x.ambito !== "sanitario" || !f.has("scadenza")) return x.scadenza;
  const scadenza = testo(f.get("scadenza"), 10), errore = erroreScadenza(scadenza, x.al);
  if (errore) throw new Errore(errore);
  return scadenza;
}

async function cambiaMio(c, x) {
  const f = await modulo(c, MAX_FILE + 1e5), azione = f.get("azione");
  if (azione === "ritira") {
    if (!["inviata", "approvata"].includes(x.stato) || !(await passa(c, "corsi", x, "Ritirata", { stato: "annullata" }))) {
      throw new Errore("Questa richiesta non si può più ritirare: scrivi al responsabile formazione.", 409);
    }
    if (x.stato === "approvata") await avvisaResponsabili(c, `Formazione: ${x.nome} ha ritirato la richiesta`, `${x.nome} ha ritirato la richiesta, già approvata, per questo corso:\n\n${riassunto(x)}`);
    return vai("/formazione?ok=iscrizione_ritirata");
  }
  if (azione === "concludi") {
    if (x.stato !== "iscritto") throw new Errore(`Il corso è «${stato(x)}».`, 409);
    if (x.al > oggi()) throw new Errore(`Il corso finisce il ${dataCh(x.al)}: torna quando è concluso.`);
    await conAttestato(c, x, f, "Concluso", { stato: "concluso", messaggio: "", scadenza: leggiScadenza(f, x) });
    return vai("/formazione?ok=corso_concluso");
  }
  if (azione === "scadenza") {
    if (x.stato !== "concluso" || x.ambito !== "sanitario") throw new Errore("La scadenza si scrive solo per i corsi sanitari conclusi.", 409);
    if (!(await passa(c, "corsi", x, "Scadenza aggiornata", { stato: "concluso", scadenza: leggiScadenza(f, x) }))) throw new Errore("Il corso è già cambiato: ricarica la pagina.", 409);
    return vai("/formazione?ok=corso_salvato");
  }
  if (azione === "attestato") {
    if (x.stato !== "concluso") throw new Errore("L’attestato si carica quando il corso è concluso.", 409);
    if (!(f.get("attestato") instanceof File) || !f.get("attestato").size) throw new Errore("Scegli il file dell’attestato.");
    await conAttestato(c, x, f, "Aggiornato", { stato: "concluso" });
    return vai("/formazione?ok=corso_salvato");
  }
  if (azione === "elimina") {
    if (x.origine !== "dichiarata") throw new Errore("Questo corso è passato dal responsabile formazione: chiedi lì di toglierlo.", 409);
    await cancella(c, x);
    return vai("/formazione?ok=corso_tolto");
  }
  throw new Errore("Azione non prevista.");
}

// ------------------------------------------------------------------ responsabile

const VISTE = { "": ["Iscrizioni", iscrizioni], scadenze: ["Scadenze", vistaScadenze], elenco: ["Tutti i corsi", tutti], inserisci: ["Inserisci", moduloInserisci] };

export async function gestioneFormazione(c) {
  const { request, url } = c, via = url.pathname.slice("/gestione/formazione".length), post = request.method === "POST";
  if (!via) return post ? inserisciPerAltri(c) : mostra(c, url.searchParams.get("vista") || "");
  const m = via.match(/^\/(\d{1,9})$/);
  if (m && post) return cambia(c, Number(m[1]));
  throw new Errore("Pagina non trovata.", 404);
}

async function mostra(c, vista, opzioni = {}) {
  if (!Object.hasOwn(VISTE, vista)) throw new Errore("Pagina non trovata.", 404);
  return pagina(c, "Corsi", html`
    <h1>Corsi</h1>
    <p class="lead">Le richieste di corso dei capigita: approvale, iscrivi chi parte e segui le scadenze delle qualifiche.</p>
    ${avvisoProva()}
    <nav class="sezioni" aria-label="Formazione">${Object.entries(VISTE).map(([k, [nome]]) => html`
      <a href="/gestione/formazione${k ? `?vista=${k}` : ""}"${k === vista ? crudo(' aria-current="page"') : ""}>${nome}</a>`)}</nav>
    ${await VISTE[vista][1](c, opzioni)}`, opzioni.errore ? 400 : 200);
}

async function iscrizioni(c) {
  const aperti = await corsi(c.env, "c.stato IN ('inviata', 'approvata', 'iscritto') ORDER BY c.dal, c.id"), passi = await registro(c.env, "corsi", aperti);
  const gruppo = (titolo, elenco, vuoto = "") => elenco.length || vuoto ? html`
    <section><h2>${titolo} (${elenco.length})</h2><div>${elenco.length ? elenco.map((x) => scheda(x, passi.get(x.id))) : html`<p class="muted">${vuoto}</p>`}</div></section>` : "";
  return [
    gruppo("Da approvare", aperti.filter((x) => x.stato === "inviata"), "Nessuna richiesta."),
    gruppo("Da iscrivere", aperti.filter((x) => x.stato === "approvata")),
    gruppo("Iscritti e in corso", aperti.filter((x) => x.stato === "iscritto" && !finito(x)), "Nessuno."),
    gruppo("Finiti, da concludere", aperti.filter(finito)),
  ];
}

function scheda(x, passi = [], conNome = true) {
  const form = (contenuto) => html`<form method="post" action="/gestione/formazione/${x.id}">${contenuto}</form>`;
  const bottone = (azione, nome, classe = "primario") => html`<button name="azione" value="${azione}" class="${classe}">${nome}</button>`;
  const nuova = x.stato === "inviata", aperto = APERTI.includes(x.stato);
  return html`
    <article class="comanda" id="n${x.id}">
      ${conNome ? html`
      <p class="testa"><strong>${x.nome}</strong><span class="stato stato--${x.stato}">${stato(x)}</span></p>` : ""}
      <p class="muted"><a href="mailto:${x.email}">${x.email}</a> · ${{ richiesta: "richiesta del", dichiarata: "aggiunto dal capogita il", responsabile: "inserito il" }[x.origine]} ${giorno(x.creata)}</p>
      ${conNome ? html`<p><strong>${x.corso}</strong></p>` : ""}
      ${dettagli(x)}
      ${storia(x, passi, { richiesta: "Richiesta", dichiarata: "Aggiunto come già fatto" }[x.origine] || "")}
      ${nuova ? form(bottone("approva", "Approva e avvisa")) : ""}
      ${nuova || x.stato === "approvata" ? form(bottone("iscrivi", "Iscrizione fatta: avvisa", nuova ? "" : "primario")) : ""}
      ${x.stato === "iscritto" && x.al <= oggi() ? form(html`${x.ambito === "sanitario" ? campoScadenza(x.scadenza) : ""}${bottone("concludi", "Corso concluso")}`) : ""}
      ${aperto ? html`
      <details class="elimina"><summary>${nuova ? "Non accogliere…" : "Annulla…"}</summary>${form(html`
        <label>Messaggio per il capogita <textarea name="messaggio" rows="3" required maxlength="1000"></textarea></label>
        ${nuova ? bottone("rifiuta", "Non accolta: avvisa", "") : bottone("annulla", "Annulla e avvisa", "")}`)}
      </details>` : ""}
      ${aperto || x.stato === "concluso" ? html`<details class="elimina"><summary>Correggi…</summary>${form(html`${campi(x)}${bottone("correggi", "Salva")}`)}</details>` : ""}
      ${elimina(`/gestione/formazione/${x.id}`, "Eliminare il corso, con l’attestato? La persona non riceve nessun avviso e non si può annullare.")}
    </article>`;
}

async function vistaScadenze(c) {
  const elenco = await corsi(c.env, "m.attivo = 1"), tutte = scadenze(elenco), incompleti = senzaBase(elenco);
  const gruppo = (titolo, come) => {
    const suoi = tutte.filter((x) => x.come === come);
    return html`
    <section><h2>${titolo} (${suoi.length})</h2>${suoi.length ? html`<ul class="elenco">${suoi.map((x) => html`
      <li><span class="lungo"><a href="/gestione/formazione?vista=elenco&persona=${x.persona}">${x.nome}</a> · ${qualifica(x)}<br><span class="muted">${x.corso}, ${dataCh(x.al)}${rinnovo(x)}</span></span> ${segnoScadenza(x)}</li>`)}</ul>` : html`<p class="muted">Nessuno.</p>`}</section>`;
  };
  return html`${regola}${incompleti.length ? html`<p class="nota">Hanno solo aggiornamenti, manca il corso di base: ${incompleti.map(([id, nome], i) => html`${i ? ", " : ""}<a href="/gestione/formazione?vista=elenco&persona=${id}">${nome}</a>`)}.</p>` : ""}${gruppo("Scaduti", "scaduto")}${gruppo("Scadono entro 6 mesi", "presto")}${gruppo("Validi", "valido")}`;
}

const persone = async (env) => (await env.DB.prepare("SELECT id, nome FROM monitori WHERE attivo = 1 AND capanna = '' ORDER BY nome COLLATE NOCASE").all()).results.map((p) => [p.id, p.nome]);

async function tutti(c) {
  const q = (k) => testo(c.url.searchParams.get(k), 20), persona = q("persona"), ambito = q("ambito"), disciplina = q("disciplina"), anno = q("anno");
  const elenco = await corsi(c.env, `(?1 = '' OR c.persona = ?1) AND (?2 = '' OR c.ambito = ?2) AND (?3 = '' OR substr(c.al, 1, 4) = ?3) AND (?4 = '' OR c.disciplina = ?4)
    ORDER BY m.nome COLLATE NOCASE, c.persona, c.dal DESC`, persona, ambito, anno, disciplina);
  const passi = await registro(c.env, "corsi", elenco), gruppi = [...Map.groupBy(elenco, (x) => x.persona).values()];
  const anni = (await c.env.DB.prepare("SELECT DISTINCT substr(al, 1, 4) AS a FROM corsi ORDER BY a DESC").all()).results.map((r) => [r.a, r.a]);
  return html`
    <form class="filtri" method="get" action="/gestione/formazione"><input type="hidden" name="vista" value="elenco">
      <label>Persona ${scelta("persona", await persone(c.env), persona, "Tutte")}</label>
      <label>Ambito ${scelta("ambito", Object.entries(AMBITI), ambito, "Tutti")}</label>
      <label>Disciplina ${scelta("disciplina", Object.entries(DISCIPLINE), disciplina, "Tutte")}</label>
      <label>Anno ${scelta("anno", anni, anno, "Tutti")}</label>
      <button>Mostra</button>
    </form>
    ${gruppi.length ? gruppi.map((g) => html`
    <section><h2>${g[0].nome}</h2><div>${g.map((x) => html`
      <details class="voce" id="n${x.id}"><summary><strong>${x.corso}</strong> <span class="muted">${tipo(x)} · ${dataCh(x.al)}</span> <span class="stato stato--${x.stato}">${stato(x)}</span></summary>${scheda(x, passi.get(x.id), false)}</details>`)}</div>
    </section>`) : html`<p class="muted">Nessun corso.</p>`}`;
}

async function moduloInserisci(c, { d = {}, errore = "" }) {
  return html`
    <p>Per un’iscrizione già fatta o per un corso passato, al posto del capogita.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form method="post" action="/gestione/formazione" enctype="multipart/form-data">
      <label>Persona ${scelta("persona", await persone(c.env), d.persona)}</label>
      ${campi(d)}
      ${campoAttestato}
      <button class="primario">Inserisci</button>
    </form>
    <p class="muted">Se il corso è già finito entra tra quelli conclusi, senza avvisi. Altrimenti la persona risulta iscritta e riceve un’e-mail.</p>`;
}

async function inserisciPerAltri(c) {
  const f = await modulo(c, MAX_FILE + 1e5), [d, errore] = leggi(f);
  d.persona = testo(f.get("persona"), 12);
  const p = /^\d+$/.test(d.persona) && await c.env.DB.prepare("SELECT id, nome, email FROM monitori WHERE id = ? AND attivo = 1 AND capanna = ''").bind(Number(d.persona)).first();
  if (!p || errore) return mostra(c, "inserisci", { d, errore: p ? errore : "Scegli la persona." });
  const fatto = d.al < oggi();
  await aggiungi(c, p.id, d, fatto ? "concluso" : "iscritto", "responsabile", fatto ? f : null);
  if (!fatto) avvisa(c, { ...d, nome: p.nome, email: p.email }, "iscrizione a un corso", "abbiamo fatto la tua iscrizione a questo corso:");
  return vai(`/gestione/formazione?ok=corso_inserito${fatto ? "&vista=elenco" : ""}`);
}

async function cambia(c, id) {
  const f = await modulo(c), x = await corso(c.env, id), azione = f.get("azione"), messaggio = testo(f.get("messaggio"), 1000, true);
  if (!x) throw new Errore("Corso non trovato.", 404);
  // i corsi già chiusi si aprono dall'elenco di tutti: si resta lì
  const torna = (ok) => vai(`/gestione/formazione?ok=${ok}${APERTI.includes(x.stato) ? "" : "&vista=elenco"}`);
  if (azione === "elimina") { await cancella(c, x); return torna("corso_tolto"); }
  const da = { approva: ["inviata"], iscrivi: ["inviata", "approvata"], rifiuta: ["inviata"], annulla: ["approvata", "iscritto"], concludi: ["iscritto"], correggi: [...APERTI, "concluso"] };
  if (!Object.hasOwn(da, azione)) throw new Errore("Azione non prevista.");
  if (!da[azione].includes(x.stato)) throw new Errore(`Il corso è già cambiato: ora è «${stato(x)}».`, 409);
  if (["rifiuta", "annulla"].includes(azione) && !messaggio) throw new Errore("Scrivi il messaggio per il capogita.");
  let nuovi, fatto, posta;

  if (azione === "approva") {
    nuovi = { stato: "approvata" }; fatto = "Approvata";
    posta = ["richiesta approvata", "la tua richiesta è stata approvata. All’iscrizione pensiamo noi: ti scriviamo appena è fatta."];
  } else if (azione === "iscrivi") {
    nuovi = { stato: "iscritto" }; fatto = "Iscrizione fatta";
    posta = ["iscrizione a un corso", "abbiamo fatto la tua iscrizione a questo corso:"];
  } else if (azione === "rifiuta") {
    nuovi = { stato: "rifiutata", messaggio }; fatto = `Non accolta: ${messaggio}`;
    posta = ["richiesta non accolta", `la tua richiesta non è stata accolta.\n\n${messaggio}`];
  } else if (azione === "annulla") {
    nuovi = { stato: "annullata", messaggio }; fatto = `Annullata: ${messaggio}`;
    posta = ["iscrizione annullata", `la tua iscrizione è stata annullata.\n\n${messaggio}`];
  } else if (azione === "concludi") {
    if (x.al > oggi()) throw new Errore(`Il corso finisce il ${dataCh(x.al)}.`);
    nuovi = { stato: "concluso", scadenza: leggiScadenza(f, x) }; fatto = "Concluso";
  } else {
    const [d, errore] = leggi(f);
    if (errore) throw new Errore(errore);
    if (x.stato === "concluso" && d.al > oggi()) throw new Errore("Il corso è concluso: la data di fine non può essere nel futuro.");
    nuovi = { stato: x.stato, ambito: d.ambito, disciplina: d.disciplina, aggiornamento: d.aggiornamento, corso: d.corso, dal: d.dal, al: d.al, scadenza: d.scadenza }; fatto = "Dati corretti";
  }
  if (!(await passa(c, "corsi", x, fatto, nuovi))) throw new Errore("Il corso è già cambiato: ricarica la pagina.", 409);
  if (posta) avvisa(c, x, ...posta);
  return torna(`corso_${azione}${azione === "iscrivi" && finito({ ...x, ...nuovi }) ? "_finito" : ""}`);
}
