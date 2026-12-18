// Area riservata: copia, una volta sola, delle proposte del programma gite dal database Postgres (Neon) di cas-calendario, la vecchia
// app su Render (github.com/fole89/cas-calendario), nella tabella «proposte» di D1, con gli stessi numeri; anche anno e chiusura.
// Parte alla prima pagina del programma aperta (daNeon()) o di notte, se c'è il segreto NEON_URL e manca la spunta «proposte_copiate».
// Si usa l'interfaccia HTTP di Neon: una richiesta per query, senza connessioni aperte.
// DA TOGLIERE, con il segreto NEON_URL, quando la copia è fatta e controllata (vedi LEGGIMI.md, «Proposte programma»).

import { Errore } from "./comune.js";

const NON_RAGGIUNGIBILE = "Il programma gite non risponde in questo momento: riprova tra poco.";

// le query si scrivono con «?», come in cas-calendario; qui diventano $1, $2…
export async function neon(env, query, params = []) {
  if (!env.NEON_URL) throw new Errore(NON_RAGGIUNGIBILE, 503);
  let n = 0;
  const sql = query.replace(/\?/g, () => `$${++n}`), host = new URL(env.NEON_URL).hostname;
  let risposta;
  try {
    risposta = await fetch(`https://${host.replace(/^[^.]+\./, "api.")}/sql`, {
      method: "POST",
      headers: { "Neon-Connection-String": env.NEON_URL, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql, params: params.map((p) => p === null || p === undefined ? null : String(p)) }),
    });
  } catch (e) {
    console.log("neon", e.message);
    throw new Errore(NON_RAGGIUNGIBILE, 503);
  }
  if (!risposta.ok) {
    console.log("neon", risposta.status, (await risposta.text()).slice(0, 300));
    throw new Errore(NON_RAGGIUNGIBILE, 503);
  }
  return (await risposta.json()).rows;
}

const COLONNE = ["id", "titolo", "capogita", "co_capogita", "data_inizio", "data_fine", "data_alternativa", "gruppi", "tipologia", "difficolta",
  "condizione", "guida", "numero_partecipanti", "descrizione", "alloggio", "ritrovo", "creata_il", "modificata_il", "autore"];

export async function copiaDaNeon(env) {
  const [gite, righe] = await Promise.all([neon(env, "SELECT * FROM gite ORDER BY id"), neon(env, "SELECT chiave, valore FROM impostazioni")]);
  const s = Object.fromEntries(righe.map((r) => [r.chiave, r.valore])), ora = new Date().toISOString();
  const imposta = (nome, valore) => env.DB.prepare(
    `INSERT INTO impostazioni (nome, valore, chi, aggiornata) VALUES (?, ?, 'cas-calendario', ?)
     ON CONFLICT (nome) DO UPDATE SET valore = excluded.valore, chi = excluded.chi, aggiornata = excluded.aggiornata`).bind(nome, valore, ora);
  // tutto insieme: o la copia intera o niente
  await env.DB.batch([
    env.DB.prepare("DELETE FROM proposte"),
    ...gite.map((g) => env.DB.prepare(`INSERT INTO proposte (${COLONNE.join(", ")}) VALUES (${COLONNE.map(() => "?").join(", ")})`)
      .bind(...COLONNE.map((k) => k === "id" ? Number(g.id) : g[k] === null || g[k] === undefined ? "" : String(g[k])))),
    ...(s.anno ? [imposta("programma_anno", String(s.anno))] : []),
    imposta("programma_chiusura", s.chiusura || ""),
    imposta("proposte_copiate", String(gite.length)),
  ]);
  console.log("proposte copiate da Neon:", gite.length);
  return gite.length;
}

// prima di ogni pagina del programma: se la copia non è ancora fatta, la fa adesso
export async function daNeon(c) {
  if (c.imp.proposte_copiate || !c.env.NEON_URL) return;
  await copiaDaNeon(c.env);
  c.imp.proposte_copiate = { valore: "1" };
}
