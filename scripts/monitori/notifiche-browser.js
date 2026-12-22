// Script di Impostazioni › «App e notifiche», nel browser: notifiche.js mette la funzione nella pagina così com'è, quindi non può usare
// niente che stia fuori da lei. Mostra solo i pulsanti che servono su questo dispositivo; i testi sono nella pagina.

function browser() {
  const box = document.getElementById("app"), mostra = (nome, si = true) => { box.querySelector(`[data-se="${nome}"]`).hidden = !si; };
  const app = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  // non «navigator.userAgent»: pubblicando, wrangler lo sostituisce con «Cloudflare-Workers» anche qui dentro
  const { userAgent } = navigator;
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const errore = (testo) => { const p = box.querySelector("[data-se=errore]"); p.textContent = testo; p.hidden = !testo; };
  const chiedi = (dati) => fetch("/notifiche", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dati) }).then((r) => r.ok ? r.json() : Promise.reject(new Error("servizio")));
  const pulsante = (nome, fai) => {
    const b = box.querySelector(`button[data-fai="${nome}"]`);
    b.addEventListener("click", async () => {
      errore(""); b.disabled = true;
      try { await fai(); } catch (e) { errore("Non è riuscito: controlla la connessione e riprova."); }
      b.disabled = false;
    });
  };

  // installare: Android e computer con un pulsante, iPhone solo da Condividi
  let richiesta = null;
  if (ios && !app) mostra("ios");
  if (/Android/.test(userAgent) && !app) mostra("android");
  addEventListener("beforeinstallprompt", (e) => { if (ios) return; e.preventDefault(); richiesta = e; mostra("installa"); });
  addEventListener("appinstalled", () => mostra("installa", false));
  pulsante("installa", async () => { if (richiesta) { richiesta.prompt(); await richiesta.userChoice; richiesta = null; mostra("installa", false); } });

  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { if (!ios || app) mostra("mai"); return; }
  const pronto = navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready);
  const stato = (attive) => {
    const negate = !attive && Notification.permission === "denied";
    mostra("attive", attive); mostra("negate", negate); mostra("spente", !attive && !negate);
  };
  pronto.then((r) => r.pushManager.getSubscription()).then((s) => stato(!!s && box.dataset.attivo === "1" && Notification.permission === "granted")).catch(() => mostra("mai"));

  pulsante("attiva", async () => {
    if (await Notification.requestPermission() !== "granted") return stato(false);
    const r = await pronto, prima = await r.pushManager.getSubscription();
    if (prima) await prima.unsubscribe();
    const chiave = Uint8Array.from(atob(box.dataset.chiave.replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0));
    const { endpoint, keys } = (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiave })).toJSON();
    await chiedi({ azione: "attiva", endpoint, p256dh: keys.p256dh, auth: keys.auth });
    stato(true);
  });
  pulsante("prova", async () => { if (!(await chiedi({ azione: "prova" })).ok) throw new Error("prova"); });
  pulsante("spegni", async () => {
    await chiedi({ azione: "spegni" });
    const s = await (await pronto).pushManager.getSubscription();
    if (s) await s.unsubscribe();
    stato(false);
  });
}

export const SCRIPT = `(${browser})();`;
