// Area riservata: redazione del sito. L'editor (Decap CMS, admin/ sul sito pubblico) entra con la sessione dell'area e
// legge e salva nel repository passando da qui. La chiave di GitHub resta nel Worker: al browser arriva solo un gettone
// che vale per queste richieste, finché dura la sessione e finché la persona ha il ruolo «redazione».
//   /redazione         pagina con il link all'editor e le ultime modifiche
//   /redazione/entra   finestra di accesso aperta dall'editor (protocollo di Decap: postMessage)
//   /redazione/api/…   le sole richieste a GitHub che servono all'editor
//
// Si può cambiare solo quello che sta in PERCORSI. Il contenuto di un salvataggio parte sempre dall'ultima versione
// pubblicata, letta qui, e ogni passo (albero → commit → pubblicazione) accetta solo il risultato del passo prima,
// fatto qui dalla stessa persona (tabella redazione_passi): non si può pubblicare un commit preparato altrove.

import { Errore, haRuolo, html, crudo, pagina, vai, biscotto, casuale, impronta, testo, ora } from "./comune.js";

const RAMO = "main";
const MAX_FILE = 30 * 1024 * 1024;       // byte di una foto o di un PDF
const ULTIME = 30;                       // modifiche elencate nella pagina
const PERCORSI = [
  /^data\/(news|mercatino)\/[^/]+\.json$/,
  /^data\/avviso\.json$/,
  /^data\/(avvisi-capanne|testi\/capanne)\/[a-z]+\.json$/,
];
const CARICATI = /^(assets\/img\/(news|mercatino)|docs\/news)\/[^/]+$/;
const TIPI_CARICATI = /\.(jpe?g|png|webp|gif|pdf)$/i;
const SHA = /^[0-9a-f]{40}$/;

// ------------------------------------------------------------------ pagina

export async function redazione(c) {
  const { env, url, request } = c;
  if (request.method !== "GET") throw new Errore("Richiesta non prevista.", 405);
  if (!haRuolo(c.io, "redazione")) throw new Errore("Questa pagina è riservata ai redattori del sito.", 403);
  if (url.pathname === "/redazione/entra") return entra(c);
  if (url.pathname !== "/redazione") throw new Errore("Pagina non trovata.", 404);
  const { results } = await env.DB.prepare("SELECT quando, chi, fatto FROM registro WHERE tabella = 'redazione' ORDER BY id DESC LIMIT ?").bind(ULTIME).all();
  return pagina(c, "Redazione", html`
    <h1>Redazione</h1>
    <section>
      <p>News, mercatino, avvisi e testi delle capanne. Quello che pubblichi è sul sito in uno o due minuti.</p>
      <p><a class="bottone" href="${env.SITO}admin/">Apri la redazione</a></p>
    </section>
    <section>
      <h2>Ultime modifiche</h2>
      ${results.length ? html`<ul class="elenco">${results.map((r) => html`
        <li><span>${r.fatto}</span> <span class="muted">${r.chi} · ${ora(r.quando)}</span></li>`)}</ul>` : html`<p class="muted">Ancora nessuna.</p>`}
    </section>`);
}

// ------------------------------------------------------------------ accesso dell'editor

// chi apre la finestra senza essere collegato fa prima l'accesso, poi torna qui
export const tornaInRedazione = (c) => /(?:^|;\s*)__Host-dopo=redazione(?:;|$)/.test(c.request.headers.get("Cookie") || "");
export const ricordaRedazione = () => biscotto("dopo", "redazione", 900);
export const scordaRedazione = () => biscotto("dopo", "", 0);

async function entra({ env, io }) {
  const gettone = casuale(), nonce = casuale();
  await env.DB.prepare("INSERT INTO redazione (id, sessione) VALUES (?, ?)").bind(await impronta(gettone), io.sessione).run();
  const js = (v) => crudo(JSON.stringify(v).replace(/</g, "\\u003c"));
  // il gettone si consegna solo a una pagina del sito
  const tutta = html`<!doctype html>
<html lang="it"><head><meta charset="utf-8"><title>Accesso · CAS Ticino</title></head>
<body><p>Accesso in corso…</p>
<script nonce="${nonce}">
(function () {
  var sito = ${js(new URL(env.SITO).origin)};
  if (!window.opener) { location.replace(${js(`${env.SITO}admin/`)}); return; }
  window.addEventListener("message", function ricevi(e) {
    if (e.origin !== sito || e.source !== window.opener) return;
    window.removeEventListener("message", ricevi);
    window.opener.postMessage(${js(`authorization:github:success:${JSON.stringify({ token: gettone, provider: "github" })}`)}, sito);
    setTimeout(function () { window.close(); }, 500);
  });
  window.opener.postMessage("authorizing:github", sito);
})();
</script></body></html>`;
  return new Response(tutta.s, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
  } });
}

// ------------------------------------------------------------------ richieste dell'editor

export async function apiRedazione(c) {
  const { env, request } = c, sito = new URL(env.SITO).origin;
  let r;
  try {
    if (request.headers.get("Origin") && request.headers.get("Origin") !== sito) throw new Errore("Richiesta non valida.", 403);
    r = request.method === "OPTIONS" ? new Response(null, { status: 204 }) : await rispondi(c);
  } catch (e) {
    const noto = e instanceof Errore;
    if (!noto) console.log("errore redazione", e && e.stack || e);
    r = json({ message: noto ? e.message : "Errore del servizio: riprova tra poco." }, noto ? e.stato : 500);
  }
  for (const [k, v] of Object.entries({
    "Access-Control-Allow-Origin": sito,
    "Access-Control-Allow-Methods": "GET, POST, PATCH",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin, Authorization",
  })) r.headers.set(k, v);
  return r;
}

const json = (dati, stato = 200) => Response.json(dati, { status: stato });

async function rispondi(c) {
  const { env, request, url } = c, metodo = request.method;
  const io = await redattore(c);
  const via = url.pathname.slice("/redazione/api".length), repo = `/repos/${env.REPO}`;
  if (metodo === "GET" && via === "/user") return json({ login: io.nome, name: io.nome });
  if (via !== repo && !via.startsWith(`${repo}/`)) throw new Errore("Richiesta non prevista.", 404);
  const resto = via.slice(repo.length);

  if (metodo === "GET") {
    if (resto === "") return json({ full_name: env.REPO, default_branch: RAMO, owner: { login: env.REPO.split("/")[0] }, permissions: { push: true } });
    if (resto === `/branches/${RAMO}`) return passaggio(env, via);
    if (/^\/git\/trees\/main:[^?#]*$/.test(resto)) return passaggio(env, via + (url.searchParams.get("recursive") ? "?recursive=1" : ""));
    // il contenuto di un blob non cambia mai: il browser lo può tenere
    if (/^\/git\/blobs\/[0-9a-f]{40}$/.test(resto)) return passaggio(env, via, {}, "private, max-age=31536000, immutable");
    // autore e data dell'ultima modifica: l'editor ne fa a meno, e si risparmia una richiesta a GitHub per ogni news
    if (resto === "/commits") return json([]);
  }
  if (metodo === "POST" && resto === "/git/blobs") {
    const n = Number(request.headers.get("Content-Length"));
    if (!n || n > MAX_FILE * 4 / 3 + 1000) throw new Errore("Il file è troppo grande: al massimo 30 MB.", 413);
    return passaggio(env, via, { method: "POST", body: request.body });
  }
  if (metodo === "POST" && resto === "/git/trees") return albero(c, io, via);
  if (metodo === "POST" && resto === "/git/commits") return commit(c, io, via);
  if (metodo === "PATCH" && resto === `/git/refs/heads/${RAMO}`) return pubblica(c, io, via);
  throw new Errore("Richiesta non prevista.", 404);
}

// chi scrive: si rilegge a ogni richiesta, quindi uscita, accesso tolto e ruolo tolto valgono subito
async function redattore({ env, request }) {
  const m = (request.headers.get("Authorization") || "").match(/^token ([0-9a-f]{64})$/);
  const p = m && await env.DB.prepare(
    `SELECT m.id, m.nome, m.ruoli FROM redazione r JOIN sessioni s ON s.id = r.sessione JOIN monitori m ON m.id = s.monitore
     WHERE r.id = ? AND s.scade > ? AND m.attivo = 1`
  ).bind(await impronta(m[1]), Date.now()).first();
  if (!p) throw new Errore("L’accesso è scaduto: esci dalla redazione e rientra.", 401);
  if (!haRuolo(p, "redazione")) throw new Errore("Non hai più il ruolo di redattore.", 403);
  return p;
}

async function corpo(request) {
  if (Number(request.headers.get("Content-Length")) > 1e5) throw new Errore("Richiesta troppo grande.", 413);
  const x = await request.json().catch(() => null);
  if (!x || typeof x !== "object") throw new Errore("Richiesta non valida.");
  return x;
}

async function albero({ env, request }, io, via) {
  const { base_tree: base, tree } = await corpo(request);
  if (!SHA.test(base) || !Array.isArray(tree) || !tree.length || tree.length > 100) throw new Errore("Richiesta non valida.");
  const voci = tree.map((v) => {
    const path = String(v && v.path), sha = v && v.sha;
    if (sha !== null && !SHA.test(sha)) throw new Errore("Richiesta non valida.");
    const caricato = CARICATI.test(path);
    if (!caricato && !PERCORSI.some((p) => p.test(path))) throw new Errore(`Questo file non si può cambiare dalla redazione: ${path.slice(0, 120)}`, 403);
    if (caricato && sha && !TIPI_CARICATI.test(path)) throw new Errore("Si possono caricare solo foto JPG, PNG, WebP o GIF e PDF.", 422);
    return { path, mode: "100644", type: "blob", sha };
  });
  const attuale = await leggi(await github(env, `/repos/${env.REPO}/git/ref/heads/${RAMO}`));
  if (attuale.object.sha !== base) throw new Errore("Nel frattempo il sito è cambiato: riprova a pubblicare.", 409);
  const fatto = await leggi(await github(env, via, { method: "POST", body: JSON.stringify({ base_tree: base, tree: voci }) }));
  await ricorda(env, io, fatto.sha, base);
  return json({ sha: fatto.sha }, 201);
}

async function commit({ env, request }, io, via) {
  const { message, tree, parents } = await corpo(request);
  const passo = await ricordato(env, io, tree);
  if (!passo || !Array.isArray(parents) || parents.length !== 1 || parents[0] !== passo.base) throw new Errore("Richiesta non valida.", 403);
  const messaggio = testo(message, 200) || "Redazione: modifica";
  // senza autore: su GitHub risulta l'applicazione, il nome di chi ha scritto resta nel registro dell'area
  const fatto = await leggi(await github(env, via, { method: "POST", body: JSON.stringify({ message: messaggio, tree, parents }) }));
  await ricorda(env, io, fatto.sha, passo.base, messaggio);
  return json({ sha: fatto.sha }, 201);
}

async function pubblica({ env, request }, io, via) {
  const { sha } = await corpo(request);
  const passo = await ricordato(env, io, sha);
  if (!passo || !passo.messaggio) throw new Errore("Richiesta non valida.", 403);
  // mai «force»: se nel frattempo è arrivata un'altra modifica GitHub rifiuta e non si perde niente
  const fatto = await leggi(await github(env, via, { method: "PATCH", body: JSON.stringify({ sha, force: false }) }));
  await env.DB.batch([
    env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) VALUES ('redazione', ?, ?, ?, ?)")
      .bind(io.id, new Date().toISOString(), io.nome, passo.messaggio.replace(/^Redazione: /, "").replace(/^./, (x) => x.toUpperCase())),
    env.DB.prepare("DELETE FROM redazione_passi WHERE persona = ? AND base = ?").bind(io.id, passo.base),
  ]);
  return json({ ref: fatto.ref, object: fatto.object });
}

const ricorda = (env, io, sha, base, messaggio = "") => env.DB.prepare(
  "INSERT OR REPLACE INTO redazione_passi (sha, persona, base, messaggio, creato) VALUES (?, ?, ?, ?, ?)").bind(sha, io.id, base, messaggio, Date.now()).run();
const ricordato = (env, io, sha) => SHA.test(sha) ? env.DB.prepare(
  "SELECT base, messaggio FROM redazione_passi WHERE sha = ? AND persona = ?").bind(sha, io.id).first() : null;

// ------------------------------------------------------------------ GitHub (applicazione installata sul solo repository)

const locale = (env) => env.SVILUPPO === "1" && /^http:\/\/(localhost|127\.0\.0\.1):/.test(env.GITHUB_PROVA || "");
const indirizzo = (env) => locale(env) ? env.GITHUB_PROVA : "https://api.github.com";
const INTESTAZIONI = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "cms-proxy" };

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
  if (r.status === 409 || r.status === 422) throw new Errore("Nel frattempo il sito è cambiato: riprova a pubblicare.", 409);
  throw new Errore("GitHub non risponde come previsto: riprova tra poco.", 502);
}

// la risposta di GitHub così com'è (il repository è pubblico), senza le sue intestazioni
async function passaggio(env, via, opzioni, cache = "no-store") {
  const r = await github(env, via, opzioni);
  if (!r.ok && r.status !== 404) return leggi(r);
  return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": r.ok ? cache : "no-store" } });
}
