// Area riservata come app sul telefono e notifiche (push.js), dentro «Le mie impostazioni»: manifesto, service worker, sezione della pagina
// e iscrizione dei dispositivi. Il service worker non salva nessuna pagina dell'area: mostra le notifiche e, senza rete, un messaggio.
// Ogni dispositivo ha un cookie suo («dispositivo»): uscendo, o entrando con un'altra persona, le notifiche di prima si spengono.

import { Errore, html, crudo, biscotto, leggiBiscotto, casuale, impronta } from "./comune.js";
import { notificheAttive, notifica, salvaDispositivo, chiavePubblica, indirizzoValido, daB64 } from "./push.js";

const UN_ANNO = 365 * 24 * 3600;

const manifesto = (env) => ({
  id: "/", start_url: "/", scope: "/", display: "standalone", lang: "it",
  name: env.DEMO === "1" ? "CAS Ticino · Area di prova" : "CAS Ticino · Area riservata", short_name: env.DEMO === "1" ? "Prova CAS" : "CAS Ticino",
  background_color: "#ffffff", theme_color: "#ffffff",
  icons: [["icona-192", 192, "any"], ["icona-512", 512, "any"], ["icona-maskable-512", 512, "maskable"]]
    .map(([f, n, purpose]) => ({ src: `${env.SITO}assets/icone/${f}.png`, sizes: `${n}x${n}`, type: "image/png", purpose })),
});

const serviceWorker = (env) => `const SITO = ${JSON.stringify(env.SITO)};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate" || e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).catch(() => new Response('<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Senza rete</title><body style="font:18px/1.5 system-ui;margin:15vh 24px"><h1>Senza rete</h1><p>L’area riservata ha bisogno della connessione. Riprova quando c’è campo.</p><p><a href="">Riprova</a></p>', { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.titolo || "Area riservata", { body: d.testo || "C’è una novità per te.", lang: "it", tag: d.via || "/", renotify: true,
    icon: SITO + "assets/icone/icona-192.png", badge: SITO + "assets/icone/badge-96.png", data: d.via || "/" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then(async (f) => {
    if (f[0]) try { return await (await f[0].navigate(url)).focus(); } catch {}
    return self.clients.openWindow(url);
  }));
});
`;

// senza accesso: il browser li chiede da solo, prima e dopo il login
export function filePubblici({ env, url }) {
  if (!notificheAttive(env)) return null;
  if (url.pathname === "/app.webmanifest") return new Response(JSON.stringify(manifesto(env)), { headers: { "Content-Type": "application/manifest+json" } });
  if (url.pathname === "/sw.js") return new Response(serviceWorker(env), { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
  return null;
}

const chiaveDispositivo = async (request) => { const x = leggiBiscotto(request, "dispositivo"); return x ? impronta(x) : ""; };

// all'uscita, e quando su questo dispositivo entra qualcun altro
export async function dimentica({ env, request }, tranne = 0) {
  const chiave = notificheAttive(env) && await chiaveDispositivo(request);
  if (chiave) await env.DB.prepare("DELETE FROM dispositivi WHERE chiave = ? AND persona <> ?").bind(chiave, tranne).run();
}
// area di prova: cambiando persona dalla barra gialla le notifiche seguono quella nuova
export async function passaA({ env, request }, persona) {
  const chiave = notificheAttive(env) && await chiaveDispositivo(request);
  if (chiave) await env.DB.prepare("UPDATE dispositivi SET persona = ? WHERE chiave = ?").bind(persona, chiave).run();
}

const lunga = (s, byte) => { try { return daB64(s).length === byte; } catch { return false; } };

// POST /notifiche, da notifiche-browser.js
export async function notifiche({ env, io, request }) {
  if (!notificheAttive(env)) throw new Errore("Pagina non trovata.", 404);
  const d = await request.json().catch(() => null), esito = (ok, biscotti = []) => {
    const r = Response.json({ ok });
    for (const b of biscotti) r.headers.append("Set-Cookie", b);
    return r;
  };
  if (d?.azione === "attiva") {
    if (![d.endpoint, d.p256dh, d.auth].every((x) => typeof x === "string") || !indirizzoValido(env, d.endpoint) || !lunga(d.p256dh, 65) || !lunga(d.auth, 16)) throw new Errore("Richiesta non valida.");
    const valore = casuale();
    await salvaDispositivo(env, io.id, await impronta(valore), d);
    return esito(true, [biscotto("dispositivo", valore, UN_ANNO)]);
  }
  if (d?.azione === "spegni") {
    const chiave = await chiaveDispositivo(request);
    if (chiave) await env.DB.prepare("DELETE FROM dispositivi WHERE chiave = ? AND persona = ?").bind(chiave, io.id).run();
    return esito(true, [biscotto("dispositivo", "", 0)]);
  }
  if (d?.azione === "prova") return esito(await notifica(env, io.email, { titolo: "Area riservata", testo: "Le notifiche funzionano.", via: "/" }));
  throw new Errore("Richiesta non valida.");
}

// in «Le mie impostazioni»: quello che serve su questo dispositivo lo mostra notifiche-browser.js
export async function sezioneApp({ env, io, request }) {
  if (!notificheAttive(env)) return "";
  const chiave = await chiaveDispositivo(request);
  const { results } = await env.DB.prepare("SELECT chiave FROM dispositivi WHERE persona = ?").bind(io.id).all(), qui = results.some((x) => x.chiave === chiave), altri = results.length - qui;
  return html`<section id="app" data-chiave="${chiavePubblica(env)}" data-attivo="${qui ? 1 : 0}"><h2>App e notifiche</h2>
      <p>Metti l’area riservata sul telefono come un’app e ricevi le novità come notifiche, al posto delle e-mail. Per e-mail arrivano ancora il codice per entrare e le ricevute di quello che mandi tu.</p>
      <div data-se="ios" hidden><p class="nota"><strong>Su iPhone</strong> prima va installata: apri questa pagina in Safari, tocca Condividi e poi «Aggiungi alla schermata Home». Apri l’app nuova, entra e torna qui per attivare le notifiche.</p></div>
      <p class="nota" data-se="android" hidden><strong>Su Android</strong> usa Chrome per installarla: con altri browser funziona, ma le notifiche hanno l’icona del browser invece dello stemma del CAS.</p>
      <p data-se="installa" hidden><button type="button" data-fai="installa">Installa l’app</button></p>
      <div data-se="spente" hidden><p><button type="button" class="primario" data-fai="attiva">Attiva le notifiche su questo dispositivo</button></p></div>
      <div data-se="attive" hidden><p><span class="stato stato--approvata">Attive</span> Su questo dispositivo ricevi le notifiche.</p>
        <p><button type="button" data-fai="prova">Mandami una prova</button> <button type="button" data-fai="spegni">Spegni</button></p></div>
      <p class="nota" data-se="negate" hidden>Hai bloccato le notifiche per questa pagina: si riattivano dalle impostazioni del telefono o del browser.</p>
      <p class="muted" data-se="mai" hidden>Questo browser non riceve notifiche.</p>
      <p class="errore" role="alert" data-se="errore" hidden></p>
      ${altri > 0 ? html`<p class="muted">${altri === 1 ? "Attive anche su un altro tuo dispositivo." : `Attive anche su altri ${altri} tuoi dispositivi.`}</p>` : ""}
      <noscript><p class="muted">Per attivarle serve JavaScript.</p></noscript>
    </section>`;
}

export const testaApp = (env) => notificheAttive(env) ? html`
<link rel="manifest" href="/app.webmanifest">
<link rel="apple-touch-icon" href="${env.SITO}assets/icone/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="${manifesto(env).short_name}">
<meta name="theme-color" content="#ffffff">` : crudo("");
