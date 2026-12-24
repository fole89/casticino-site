// Area riservata: il repository del sito su GitHub, letto e cambiato dalla redazione (redazione.js) con un'applicazione
// GitHub installata solo lì. La chiave resta nel Worker: il browser non parla mai con GitHub.

import { Errore } from "./comune.js";
import { cartellaDemo, leggiDemo, salvaDemo } from "./demo.js";

const RAMO = "main";
// la redazione cambia solo questi file, qualunque cosa le si chieda
const PERCORSI = [
  /^data\/(news|mercatino)\/[a-z0-9-]+\.json$/,
  /^data\/avviso\.json$/,
  /^data\/(avvisi-capanne|testi\/capanne)\/[a-z]+\.json$/,
  /^data\/persone(\/[a-z-]+)?\.json$/,
  /^data\/testi\/contatti\/[a-z]+\.json$/,
  /^data\/capigita\.json$/,
];
const CARICATI = /^(assets\/img\/(news|mercatino|guardiani|persone\/caricate)\/[a-z0-9-]+\.(jpg|png|webp)|docs\/news\/[a-z0-9-]+\.pdf)$/;

// ------------------------------------------------------------------ lettura

// nomi dei file di una cartella
export async function cartella(env, percorso) {
  if (env.DEMO === "1") return cartellaDemo(env, percorso);   // area di prova: i file stanno in D1
  const x = await leggi(await github(env, `/repos/${env.REPO}/git/trees/${RAMO}:${encodeURIComponent(percorso)}`));
  return x.tree.filter((v) => v.type === "blob").map((v) => v.path);
}

// più file JSON in una richiesta sola (GraphQL): [{ sha, dati }], null se il file non c'è
export async function leggiFile(env, percorsi, versione = RAMO) {
  if (!percorsi.length) return [];
  if (env.DEMO === "1") return leggiDemo(env, percorsi);
  const [owner, name] = env.REPO.split("/");
  const query = `query($owner:String!,$name:String!,${percorsi.map((_, i) => `$e${i}:String!`)}){repository(owner:$owner,name:$name){${
    percorsi.map((_, i) => `f${i}:object(expression:$e${i}){...on Blob{oid text}}`).join(" ")}}}`;
  const variables = { owner, name, ...Object.fromEntries(percorsi.map((p, i) => [`e${i}`, `${versione}:${p}`])) };
  const x = await leggi(await github(env, "/graphql", { method: "POST", body: JSON.stringify({ query, variables }) }));
  if (!x.data || !x.data.repository) {
    console.log("GitHub graphql", JSON.stringify(x.errors || x).slice(0, 300));
    throw new Errore("GitHub non risponde come previsto: riprova tra poco.", 502);
  }
  return percorsi.map((_, i) => {
    const b = x.data.repository[`f${i}`];
    return b && b.oid ? { sha: b.oid, dati: JSON.parse(b.text) } : null;
  });
}

// ------------------------------------------------------------------ pubblicazione

// Un solo commit con il file (testo null = eliminato), eventuali `altri` file { percorso, sha, testo } e le foto e i PDF caricati [{ percorso, contenuto }].
// sha: versione del file da cui si è partiti, null se è nuovo. Mai «force»: se intanto il sito cambia si riparte
// dall'ultima versione, e se è cambiato proprio questo file ci si ferma, così non si perde niente.
export async function salva(env, { percorso, sha, testo, altri = [], caricati = [], messaggio }) {
  const scritti = [{ percorso, sha, testo }, ...altri];
  if (!scritti.every((x) => PERCORSI.some((p) => p.test(x.percorso))) || !caricati.every((f) => CARICATI.test(f.percorso))) {
    throw new Errore("Questo file non si può cambiare dalla redazione.", 403);
  }
  if (env.DEMO === "1") return salvaDemo(env, scritti, Cambiato);
  const repo = `/repos/${env.REPO}`, invia = (via, dati) => github(env, repo + via, { method: "POST", body: JSON.stringify(dati) });
  const file = { mode: "100644", type: "blob" }, tree = [];
  for (const f of caricati) {
    const b = await leggi(await invia("/git/blobs", { content: base64(f.contenuto), encoding: "base64" }));
    tree.push({ ...file, path: f.percorso, sha: b.sha });
  }
  for (const x of scritti) tree.push(x.testo === null ? { ...file, path: x.percorso, sha: null } : { ...file, path: x.percorso, content: x.testo });

  for (let prova = 0; prova < 3; prova++) {
    const { object: { sha: base } } = await leggi(await github(env, `${repo}/git/ref/heads/${RAMO}`));
    const attuali = await leggiFile(env, scritti.map((x) => x.percorso), base);
    if (scritti.some((x, i) => (attuali[i] && attuali[i].sha) !== x.sha)) throw new Cambiato();
    const albero = await leggi(await invia("/git/trees", { base_tree: base, tree }));
    // senza autore: su GitHub risulta l'applicazione, il nome di chi ha scritto resta nel registro dell'area
    const commit = await leggi(await invia("/git/commits", { message: messaggio, tree: albero.sha, parents: [base] }));
    const r = await github(env, `${repo}/git/refs/heads/${RAMO}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
    if (r.status !== 409 && r.status !== 422) return leggi(r);
  }
  throw new Errore("Il sito si sta aggiornando: riprova tra un minuto.", 409);
}

// il file non è più quello che si era aperto
export class Cambiato extends Errore {
  constructor() { super("Nel frattempo è stato modificato da qualcun altro.", 409); }
}

export function base64(contenuto) {
  const b = new Uint8Array(contenuto);
  if (b.toBase64) return b.toBase64();
  let s = "";
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
}

// ------------------------------------------------------------------ richieste

const locale = (env) => env.SVILUPPO === "1" && /^http:\/\/(localhost|127\.0\.0\.1):/.test(env.GITHUB_PROVA || "");
const indirizzo = (env) => locale(env) ? env.GITHUB_PROVA : "https://api.github.com";
const INTESTAZIONI = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "area-riservata" };

let chiave = null;   // { token, scade }: vale un'ora, si tiene solo in memoria

async function accessoGithub(env) {
  if (chiave && chiave.scade > Date.now() + 60e3) return chiave.token;
  if (!env.GITHUB_APP_ID || !env.GITHUB_APP_KEY) throw new Errore("La redazione non è ancora collegata a GitHub.", 503);
  const headers = { ...INTESTAZIONI, Authorization: `Bearer ${await firma(env)}` };
  const base = indirizzo(env);
  const installazione = await leggi(await fetch(`${base}/repos/${env.REPO}/installation`, { headers }));
  const x = await leggi(await fetch(`${base}/app/installations/${installazione.id}/access_tokens`, {
    method: "POST", headers, body: JSON.stringify({ repositories: [env.REPO.split("/")[1]], permissions: { contents: "write" } }),
  }));
  chiave = { token: x.token, scade: Date.parse(x.expires_at) };
  return chiave.token;
}

// JWT dell'applicazione (RS256). GitHub dà la chiave in PKCS#1, WebCrypto vuole PKCS#8: si aggiunge l'involucro
async function firma(env) {
  const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const codifica = (o) => b64(new TextEncoder().encode(JSON.stringify(o)));
  const pem = env.GITHUB_APP_KEY;
  let der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (x) => x.charCodeAt(0));
  if (pem.includes("BEGIN RSA PRIVATE KEY")) {
    const lungo = (n) => [0x82, n >> 8, n & 255];
    const alg = [0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
    der = Uint8Array.from([0x30, ...lungo(alg.length + 4 + der.length), ...alg, 0x04, ...lungo(der.length), ...der]);
  }
  const k = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const adesso = Math.floor(Date.now() / 1000);
  const dati = `${codifica({ alg: "RS256", typ: "JWT" })}.${codifica({ iat: adesso - 60, exp: adesso + 540, iss: env.GITHUB_APP_ID })}`;
  return `${dati}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, new TextEncoder().encode(dati)))}`;
}

async function github(env, via, opzioni = {}) {
  const r = await fetch(indirizzo(env) + via, { ...opzioni, headers: { ...INTESTAZIONI, "Content-Type": "application/json", Authorization: `token ${await accessoGithub(env)}` } });
  if (r.status === 401) chiave = null;   // revocata: alla prossima richiesta se ne chiede una nuova
  return r;
}

async function leggi(r) {
  if (r.ok) return r.json();
  console.log("GitHub", r.status, new URL(r.url).pathname, (await r.text()).slice(0, 300));
  throw new Errore("GitHub non risponde come previsto: riprova tra poco.", 502);
}
