// Area riservata: promemoria per e-mail sulle pratiche in sospeso, se la spunta in Impostazioni è accesa (impostazioni.js).
// Partono di notte con le altre pulizie (worker.js). Ogni promemoria parte una volta sola: la chiave resta nella tabella «solleciti».
//   - al capogita: l'attestato di un corso con il rimborso approvato, ATTESTATO giorni dopo la fine del corso;
//   - al capogita: le gite con la tassa d'iscrizione da dichiarare o da versare, QUOTA giorni prima del termine della stagione;
//   - a tutti: i documenti di cui confermare la lettura (worker.js), la notte dopo la richiesta del redattore;
//   - a chi gestisce, il lunedì: le pratiche che aspettano un suo passo da più di FERME giorni.

import { haRuolo, mailA, oggi, piuGiorni, dataCh, franchi } from "./comune.js";
import { gite, fatta, termine, mia, vede as vedeQuota } from "./tasse.js";
import { quandoGita } from "./programma.js";

const ATTESTATO = [14, 60];
const QUOTA = 14;
const FERME = 7;
const MAX_NOTTE = 40;
export const CONSERVA_SOLLECITI = 24;   // mesi

export const REGOLA_SOLLECITI = `Ai capigita: l’attestato del corso da caricare per il rimborso, ${ATTESTATO.map((n) => `${n} giorni`).join(" e ")} dopo la fine del corso; ` +
  `le gite con la tassa d’iscrizione da dichiarare o da versare, ${QUOTA} giorni prima del termine della stagione (31.5 e 30.11). ` +
  `A tutti: i documenti importanti di cui confermare la lettura. ` +
  `A chi gestisce, il lunedì: le pratiche che aspettano un suo passo da più di ${FERME} giorni. Ogni promemoria parte una volta sola.`;

const molti = (n, uno, piu) => n === 1 ? `1 ${uno}` : `${n} ${piu}`;

// le pratiche ferme di ogni ruolo: [ruolo, SQL che le conta, testo, pagina]
const FERME_PER_RUOLO = [
  ["rimborsi", "SELECT COUNT(*) AS n FROM spese WHERE stato = 'inviata' AND aggiornata < ?1", (n) => molti(n, "richiesta di spese gite da approvare", "richieste di spese gite da approvare"), "/gestione/spese"],
  ["rimborsi", "SELECT COUNT(*) AS n FROM rimborsi WHERE stato = 'verifica' AND aggiornata < ?1", (n) => molti(n, "domanda di rimborso da verificare", "domande di rimborso da verificare"), "/gestione/rimborsi"],
  ["cassiere", "SELECT COUNT(*) AS n FROM spese WHERE stato = 'approvata' AND aggiornata < ?1", (n) => molti(n, "richiesta di spese gite da versare", "richieste di spese gite da versare"), "/gestione/spese"],
  ["cassiere", "SELECT COUNT(*) AS n FROM rimborsi WHERE stato = 'da_versare' AND aggiornata < ?1", (n) => molti(n, "rimborso formazione da versare", "rimborsi formazione da versare"), "/gestione/rimborsi"],
  ["cassiere", "SELECT COUNT(*) AS n FROM versamenti WHERE stato = 'aperto' AND aggiornata < ?1", (n) => molti(n, "versamento di tasse d’iscrizione da controllare", "versamenti di tasse d’iscrizione da controllare"), "/gestione/tassa"],
  ["formazione", "SELECT COUNT(*) AS n FROM corsi WHERE stato IN ('inviata', 'approvata') AND aggiornata < ?1", (n) => molti(n, "richiesta di corso da approvare o da iscrivere", "richieste di corso da approvare o da iscrivere"), "/gestione/formazione"],
  ["materiale", "SELECT COUNT(*) AS n FROM comande WHERE stato = 'inviata' AND aggiornata < ?1", (n) => molti(n, "comanda di materiale da accettare", "comande di materiale da accettare"), "/gestione/materiale"],
  ["materiale", "SELECT COUNT(*) AS n FROM annunci WHERE stato = 'attesa' AND creata < ?1", (n) => molti(n, "annuncio del mercatino da approvare", "annunci del mercatino da approvare"), "/gestione/mercatino"],
  ["amministrazione", "SELECT COUNT(*) AS n FROM accessi WHERE creata < ?1", (n) => molti(n, "richiesta di accesso da approvare", "richieste di accesso da approvare"), "/gestione/persone"],
];

export async function mandaSolleciti(env) {
  const c = { env, url: new URL(env.AREA) }, area = c.url.origin, adesso = oggi();
  const persone = (await env.DB.prepare("SELECT id, nome, email, ruoli FROM monitori WHERE attivo = 1").all()).results;
  const gia = new Set((await env.DB.prepare("SELECT chiave FROM solleciti").all()).results.map((r) => r.chiave));
  const nuove = [];
  const manda = async (tipo, chiave, p, oggetto, testo) => {
    if (gia.has(chiave) || nuove.length >= MAX_NOTTE) return;
    const partita = await mailA(c, tipo, p.email, p.nome, oggetto, `Ciao ${p.nome.split(" ")[0]},\n\n${testo}\n\nCAS Ticino`).catch((e) => console.log("sollecito", e.message));
    if (partita) { nuove.push(chiave); gia.add(chiave); }
  };

  // attestati: la tappa più lontana già raggiunta
  const { results: corsi } = await env.DB.prepare("SELECT id, persona, corso, al FROM rimborsi WHERE stato = 'approvata' AND attestato IS NULL AND al <= ?")
    .bind(piuGiorni(adesso, -ATTESTATO[0])).all();
  for (const x of corsi) {
    const p = persone.find((y) => y.id === x.persona), tappa = [...ATTESTATO].reverse().find((n) => x.al <= piuGiorni(adesso, -n));
    if (p) await manda("rimborsi", `attestato/${x.id}/${tappa}`, p, "Rimborso formazione: carica l’attestato",
      `il corso «${x.corso}» è finito il ${dataCh(x.al)}: carica l’attestato per il rimborso. Le attività per la Sezione le puoi aggiungere dopo, durante l’anno.\n\n${area}/rimborsi`);
  }

  // tassa d'iscrizione: gite da dichiarare o dichiarate e non ancora versate, con il termine vicino
  const aperte = (await gite(env, "stato = 'attesa' OR (stato = 'dichiarata' AND versamento IS NULL AND importo > 0)"))
    .filter((x) => fatta(x) && termine(x) >= adesso && termine(x) <= piuGiorni(adesso, QUOTA));
  for (const p of persone.filter(vedeQuota)) {
    const sue = aperte.filter((x) => x.stato === "attesa" ? mia(p, x) : x.persona === p.id);
    if (!sue.length) continue;
    const entro = sue.map(termine).sort()[0];
    await manda("quota", `quota/${p.id}/${entro}`, p, "Tassa d’iscrizione: il termine si avvicina",
      `entro il ${dataCh(entro)} vanno dichiarate e versate le tasse d’iscrizione di queste gite:\n\n${sue.map((x) => `- ${quandoGita(x)}: ${x.titolo}${x.stato === "attesa" ? " (da dichiarare)" : ` (${franchi(x.importo)} da versare)`}`).join("\n")}\n\n${area}/tassa`);
  }

  // il lunedì, a chi gestisce: un'e-mail sola con tutto quello che è fermo
  if (new Date(`${adesso}T12:00:00Z`).getUTCDay() === 1) {
    const prima = new Date(Date.now() - FERME * 864e5).toISOString();
    const conti = await env.DB.batch(FERME_PER_RUOLO.map(([, sql]) => env.DB.prepare(sql).bind(prima)));
    const controlli = await env.NOLEGGIO.daControllare(FERME).catch((e) => { console.log("magazzino", e.message); return 0; });   // i dati stanno nel servizio del noleggio
    const ferme = [...FERME_PER_RUOLO.map(([ruolo, , testo, via], i) => ({ ruolo, testo, via, n: conti[i].results[0].n })),
      { ruolo: "materiale", testo: (n) => molti(n, "materiale da controllare o sostituire", "materiali da controllare o sostituire"), via: "/gestione/magazzino", n: controlli }].filter((x) => x.n);
    for (const p of persone) {
      const sue = ferme.filter((x) => haRuolo(p, x.ruolo));
      if (sue.length) await manda("gestione", `ferme/${p.id}/${adesso}`, p, "Area riservata: pratiche in attesa",
        `da più di ${FERME} giorni aspettano un tuo passo:\n\n${sue.map((x) => `- ${x.testo(x.n)}: ${area}${x.via}`).join("\n")}`);
    }
  }

  // documenti da leggere: per ultimi, perché vanno a tutti; oltre MAX_NOTTE si continua le notti dopo
  const { results: leggere } = await env.DB.prepare(`SELECT d.id, d.titolo, d.conferma, m.id AS persona FROM documenti d JOIN monitori m ON m.attivo = 1
    WHERE d.conferma <> '' AND NOT EXISTS (SELECT 1 FROM letture l WHERE l.documento = d.id AND l.persona = m.id AND l.quando >= d.conferma) ORDER BY d.conferma, m.id`).all();
  for (const x of leggere) {
    const p = persone.find((y) => y.id === x.persona);
    if (p) await manda("documenti", `lettura/${x.id}/${p.id}/${x.conferma}`, p, `Da leggere: ${x.titolo}`,
      `ti chiediamo di leggere «${x.titolo}» e di confermarlo nell’area riservata, alla pagina Documenti.\n\n${area}/documenti`);
  }

  if (nuove.length) {
    const quando = new Date().toISOString();
    await env.DB.batch(nuove.map((k) => env.DB.prepare("INSERT INTO solleciti (chiave, quando) VALUES (?, ?) ON CONFLICT DO NOTHING").bind(k, quando)));
  }
}

