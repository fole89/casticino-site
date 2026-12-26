// Notifiche sul telefono (Web Push): cifratura (RFC 8291, aes128gcm), firma VAPID (RFC 8292) e invio, solo con le funzioni di Cloudflare.
// Le usa mailA() in comune.js: a chi le ha attivate la notifica arriva al posto dell'e-mail; se nessun suo dispositivo la riceve parte
// l'e-mail. I testi sono generici, mai importi o nomi: si leggono anche con il telefono bloccato. Pagina e app: notifiche.js.
//
// Accese solo dove ci sono la coda CODA (wrangler.toml) e il segreto VAPID_PRIVATA (chiave P-256 in JWK, LEGGIMI.md): area vera e area di prova, ognuna con la sua chiave.

export const notificheAttive = (env) => !!(env.CODA && env.VAPID_PRIVATA);

const MAX_DISPOSITIVI = 10;   // per persona: oltre, si toglie il più vecchio
const A_GRUPPO = 10;          // dispositivi per messaggio della coda, ognuno un’esecuzione a sé: circa 0,7 ms di calcolo l’uno, nel piano gratuito il limite è 10 ms
const DURATA = 24 * 3600;     // secondi: se il telefono resta spento più a lungo la notifica si perde, il numero nel menu no

// tipo di e-mail (TIPI_MAIL in comune.js) → cosa dice la notifica e che pagina apre
const TESTI = {
  comande: ["Acquisto materiale", "Novità su una tua comanda.", "/materiale"],
  formazione: ["Formazione", "Novità su un tuo corso.", "/formazione"],
  scadenze: ["Formazione", "Una tua qualifica scade presto.", "/formazione"],
  rimborsi: ["Rimborsi formazione", "Novità su una tua domanda.", "/rimborsi"],
  quota: ["Tassa d’iscrizione", "Novità sulla tassa delle tue gite.", "/tassa"],
  spese: ["Spese delle gite", "Novità su una tua richiesta.", "/spese"],
  offerte: ["Cerca sostituto", "C’è una risposta.", "/gite"],
  annullamenti: ["Annullamento gita", "C’è una risposta.", "/gite"],
  gestione: ["Pratiche da gestire", "C’è qualcosa di nuovo che aspetta te.", "/"],
};
// la pagina da aprire è quella del link nell'e-mail, se ce n'è uno dell'area
export function testoNotifica(tipo, corpo, origine) {
  const [titolo, testo, via] = TESTI[tipo] || ["Area riservata", "C’è una novità per te.", "/"];
  const i = corpo.indexOf(`${origine}/`), link = i < 0 ? "" : corpo.slice(i + origine.length).match(/^\/[a-z0-9/-]*/)[0];
  return { titolo, testo, via: link || via };
}

// ------------------------------------------------------------------ cifratura e firma

const enc = new TextEncoder();
const unisci = (...p) => { const r = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { r.set(x, i); i += x.length; } return r; };
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const daB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0));
const EC = { name: "ECDH", namedCurve: "P-256" };

async function hkdf(sale, chiave, info, byte) {
  const k = await crypto.subtle.importKey("raw", chiave, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sale, info }, k, byte * 8));
}

async function cifra(testo, p256dh, auth) {
  const sua = daB64(p256dh), mie = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
  const mia = new Uint8Array(await crypto.subtle.exportKey("raw", mie.publicKey));
  const comune = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", sua, EC, false, []) }, mie.privateKey, 256));
  const seme = await hkdf(daB64(auth), comune, unisci(enc.encode("WebPush: info\0"), sua, mia), 32), sale = crypto.getRandomValues(new Uint8Array(16));
  const [chiave, iv] = await Promise.all([hkdf(sale, seme, enc.encode("Content-Encoding: aes128gcm\0"), 16), hkdf(sale, seme, enc.encode("Content-Encoding: nonce\0"), 12)]);
  const k = await crypto.subtle.importKey("raw", chiave, "AES-GCM", false, ["encrypt"]);
  const cifrato = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, unisci(enc.encode(testo), new Uint8Array([2])));
  return unisci(sale, new Uint8Array([0, 0, 16, 0, mia.length]), mia, new Uint8Array(cifrato));
}

// la chiave pubblica, che il browser vuole per iscriversi, sta dentro quella privata
export function chiavePubblica(env) {
  const { x, y } = JSON.parse(env.VAPID_PRIVATA);
  return b64(unisci(new Uint8Array([4]), daB64(x), daB64(y)));
}

async function firma(env, origine) {
  const { kty, crv, x, y, d } = JSON.parse(env.VAPID_PRIVATA);
  const k = await crypto.subtle.importKey("jwk", { kty, crv, x, y, d }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const dati = `${b64(enc.encode('{"typ":"JWT","alg":"ES256"}'))}.${b64(enc.encode(JSON.stringify({ aud: origine, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: new URL(env.SITO).origin })))}`;
  return `vapid t=${dati}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, enc.encode(dati)))}, k=${chiavePubblica(env)}`;
}

// solo i servizi di notifica dei browser: l'indirizzo lo manda chi si iscrive, e il servizio non deve chiamare altro
const SERVIZI = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;
export function indirizzoValido(env, s) {
  let u;
  try { u = new URL(s); } catch { return false; }
  if (env.SVILUPPO === "1" && u.hostname === "127.0.0.1") return true;   // finto servizio per le prove
  return u.protocol === "https:" && !u.port && !u.username && s.length <= 1000 && SERVIZI.test(u.hostname);
}

// ------------------------------------------------------------------ invio

// true se almeno un dispositivo l'ha presa in consegna; toglie quelli che non esistono più (app disinstallata, permesso tolto)
async function manda(env, dispositivi, dati) {
  const firme = new Map(), testo = JSON.stringify(dati), via = [];
  const esiti = await Promise.all(dispositivi.map(async (x) => {
    try {
      const { origin } = new URL(x.endpoint);
      if (!firme.has(origin)) firme.set(origin, firma(env, origin));
      const r = await fetch(x.endpoint, { method: "POST", redirect: "manual", body: await cifra(testo, x.p256dh, x.auth),
        headers: { Authorization: await firme.get(origin), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(DURATA), Urgency: "high" } });
      if (r.status === 404 || r.status === 410) via.push(x.id);
      else if (!r.ok) console.log("notifica non inviata", new URL(x.endpoint).hostname, r.status, (await r.text()).slice(0, 200));
      return r.ok;
    } catch (e) {
      console.log("notifica non inviata", e.message);
      return false;
    }
  }));
  if (via.length) await env.DB.prepare("DELETE FROM dispositivi WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(via)).run();
  return esiti.some(Boolean);
}

// area di prova: anche le notifiche si rileggono in «Posta inviata» (la tabella la crea mail() in comune.js o demo.js)
const inPosta = (env, persone, dati) => env.DEMO === "1" && persone.length ? env.DB.prepare(`INSERT INTO posta (quando, a, nome, oggetto, corpo)
  SELECT ?, email, nome, ?, ? FROM monitori WHERE id IN (SELECT value FROM json_each(?))`)
  .bind(new Date().toISOString(), `Notifica: ${dati.titolo}`, dati.testo, JSON.stringify(persone)).run().catch((e) => console.log("posta", e.message)) : null;

// a una persona, su tutti i suoi dispositivi; false se non ne ha o se non è arrivata a nessuno
export async function notifica(env, email, dati) {
  const { results } = await env.DB.prepare("SELECT d.* FROM dispositivi d JOIN monitori m ON m.id = d.persona WHERE m.email = ? AND m.attivo = 1").bind(String(email).toLowerCase()).all();
  if (!results.length || !await manda(env, results, dati)) return false;
  await inPosta(env, [results[0].persona], dati);
  return true;
}

// la stessa a molte persone (id): passa dalla coda, un gruppo di dispositivi per volta
export async function notificaMolti(env, persone, dati) {
  const { results } = await env.DB.prepare("SELECT id, persona FROM dispositivi WHERE persona IN (SELECT value FROM json_each(?)) ORDER BY persona").bind(JSON.stringify(persone)).all();
  const gruppi = [];
  for (let i = 0; i < results.length; i += A_GRUPPO) gruppi.push({ body: { dispositivi: results.slice(i, i + A_GRUPPO).map((x) => x.id), dati } });
  for (let i = 0; i < gruppi.length; i += 100) await env.CODA.sendBatch(gruppi.slice(i, i + 100));
  await inPosta(env, [...new Set(results.map((x) => x.persona))], dati);
}

// queue() di worker.js; un gruppo non si ripete: chi l'ha già ricevuta la vedrebbe due volte
export async function daCoda(batch, env) {
  for (const m of batch.messages) {
    m.ack();
    const { results } = await env.DB.prepare("SELECT * FROM dispositivi WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(m.body.dispositivi)).all();
    await manda(env, results, m.body.dati);
  }
}

export async function salvaDispositivo(env, persona, chiave, { endpoint, p256dh, auth }) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM dispositivi WHERE chiave = ? OR endpoint = ?").bind(chiave, endpoint),
    env.DB.prepare("INSERT INTO dispositivi (persona, chiave, endpoint, p256dh, auth, creato) VALUES (?, ?, ?, ?, ?, ?)").bind(persona, chiave, endpoint, p256dh, auth, new Date().toISOString()),
    env.DB.prepare("DELETE FROM dispositivi WHERE persona = ?1 AND id NOT IN (SELECT id FROM dispositivi WHERE persona = ?1 ORDER BY id DESC LIMIT ?2)").bind(persona, MAX_DISPOSITIVI),
  ]);
}
