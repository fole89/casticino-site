// Area riservata: collegamento al database Postgres (Neon) di cas-calendario, l'app del programma gite su Render
// (github.com/fole89/cas-calendario). Si usa l'interfaccia HTTP di Neon, la stessa del pacchetto @neondatabase/serverless:
// una richiesta per query, senza connessioni aperte. La stringa di connessione è il segreto NEON_URL
// (npx wrangler secret put NEON_URL): senza, le pagine che ne hanno bisogno dicono che il programma non è raggiungibile.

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
