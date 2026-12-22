// Preparazione della gita, nel browser: tabella di marcia calcolata mentre si scrive, righe in più, avviso se si chiude senza salvare. preparazione.js mette
// le funzioni nella pagina così come sono: non possono usare niente che stia fuori da loro. Senza JavaScript i tempi li calcola il servizio al salvataggio.

// chilometri-sforzo del G+S: 1 km in piano, 100 m di salita o 150 m di discesa ripida (almeno 20 m ogni 100 m) valgono 1; diviso per il fattore velocità dà le ore.
// Una durata scritta a mano vince (sci in discesa, arrampicata). righe: [luogo, quota, km, durata in minuti, sosta in minuti, note]; le quote sono del punto d'arrivo
export function marcia(righe, partenza, fattore) {
  const num = (x) => { const n = parseFloat(String(x || "").replace(",", ".").replace(/[’'\s]/g, "")); return Number.isFinite(n) ? n : null; };
  const p = /^(\d{1,2})[:.](\d{2})$/.exec(partenza || ""), v = num(fattore) || 4;
  const ora = (m) => m === null ? "" : `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m) % 60).padStart(2, "0")}`;
  let adesso = p ? Number(p[1]) * 60 + Number(p[2]) : null, quota = null, primo = true;
  const tot = { su: 0, giu: 0, km: 0, sforzo: 0, marcia: 0, soste: 0, arrivo: "", completa: true };
  const punti = righe.map((r) => {
    if (!r.some((x) => x)) return null;
    const q = num(r[1]), km = num(r[2]), mano = num(r[3]), sosta = num(r[4]) || 0, inizio = primo;
    const su = !inizio && q !== null && quota !== null ? Math.max(0, q - quota) : 0, giu = !inizio && q !== null && quota !== null ? Math.max(0, quota - q) : 0;
    const ripida = giu > 0 && (!km || giu / (km * 1000) >= 0.2), sforzo = inizio ? 0 : (km || 0) + su / 100 + (ripida ? giu / 150 : 0);
    const minuti = inizio ? 0 : mano !== null ? mano : sforzo ? Math.round(sforzo / v * 60 / 5) * 5 : null;
    primo = false;
    if (q !== null) quota = q;
    if (minuti === null) { adesso = null; tot.completa = false; } else tot.marcia += minuti;
    if (adesso !== null) adesso += minuti;
    const arrivo = adesso;
    if (adesso !== null) adesso += sosta;
    tot.su += su; tot.giu += giu; tot.km += inizio ? 0 : km || 0; tot.sforzo += sforzo; tot.soste += sosta; tot.arrivo = ora(arrivo);
    return { su: Math.round(su), giu: Math.round(giu), sforzo, minuti, ora: ora(arrivo), inizio };
  });
  return { punti, tot };
}
export function durata(m) { return m === null ? "?" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`; }
export function riassunto(p) {
  if (!p) return "";
  const t = [p.ora && `ore ${p.ora}`];
  if (!p.inizio) t.push(p.minuti === null ? "tempo da completare" : durata(p.minuti), p.su && `+${p.su} m`, p.giu && `−${p.giu} m`, p.sforzo && `${p.sforzo.toFixed(1)} km‑sforzo`);
  return t.filter(Boolean).join(" · ");
}
export function totale(t) {
  return t.marcia || t.su || t.km ? [`Marcia ${durata(t.marcia)}`, t.soste && `soste ${durata(t.soste)}`, `+${Math.round(t.su)} m`, `−${Math.round(t.giu)} m`, t.km && `${t.km.toFixed(1)} km`, `${t.sforzo.toFixed(1)} km‑sforzo`,
    t.arrivo && `arrivo alle ${t.arrivo}`, !t.completa && "manca il tempo di una tratta"].filter(Boolean).join(" · ") : "";
}

function browser() {
  const f = document.getElementById("preparazione");
  let aperta = !!f.dataset.aperta;
  const righe = [...f.querySelectorAll("[data-tappa]")], altra = document.getElementById("altra-tappa"), somma = document.getElementById("totale-marcia");
  const valori = (r) => [...r.querySelectorAll("input")].map((x) => x.value.trim());
  const calcola = () => {
    const { punti, tot } = marcia(righe.map(valori), f.elements.partenza.value, f.elements.fattore.value);
    righe.forEach((r, i) => { r.querySelector("output").textContent = riassunto(punti[i]); });
    somma.textContent = totale(tot);
  };
  // le immagini si rimpiccioliscono qui (la carta resta leggibile): si caricano in fretta e perdono luogo e ora dello scatto. Un posto vuoto alla volta
  const posti = [...f.querySelectorAll("[data-immagine]")], tasti = [...f.querySelectorAll(".pr-salva button")];
  const liberi = () => { let uno = false; for (const p of posti) { const pieno = p.querySelector("[type=file]").files.length > 0; p.hidden = !pieno && uno; if (!pieno) uno = true; } };
  let lavori = 0;
  const riduci = async (input) => {
    const file = input.files[0];
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return;
    lavori++; for (const b of tasti) b.disabled = true;
    try {
      const b = await createImageBitmap(file), k = Math.min(1, 2600 / Math.max(b.width, b.height)), tela = document.createElement("canvas"), g = tela.getContext("2d");
      tela.width = Math.round(b.width * k); tela.height = Math.round(b.height * k);
      g.fillStyle = "#fff"; g.fillRect(0, 0, tela.width, tela.height); g.drawImage(b, 0, 0, tela.width, tela.height);
      const x = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.9)), d = new DataTransfer();
      if (x && input.files[0] === file) { d.items.add(new File([x], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" })); input.files = d.files; }
    } catch { /* resta il file scelto: lo controlla il servizio */ } finally { if (!--lavori) for (const b of tasti) b.disabled = false; }
  };
  for (const p of posti) p.querySelector("[type=file]").addEventListener("change", (e) => { liberi(); riduci(e.target); });
  liberi();
  let viste = Math.max(3, righe.findLastIndex((r) => valori(r).some(Boolean)) + 1);
  const mostra = () => { righe.forEach((r, i) => { r.hidden = i >= viste; }); altra.hidden = viste >= righe.length; };
  altra.addEventListener("click", () => { viste++; mostra(); righe[viste - 1].querySelector("input").focus(); });
  mostra(); calcola();
  f.addEventListener("input", () => { aperta = true; calcola(); });
  f.addEventListener("submit", () => { aperta = false; });
  addEventListener("beforeunload", (e) => { if (aperta) e.preventDefault(); });
}

// i nomi si danno qui, perché quelli delle funzioni possono cambiare quando wrangler le mette insieme
export const SCRIPT = `(() => { const ${marcia.name} = ${marcia}, ${durata.name} = ${durata}, ${riassunto.name} = ${riassunto}, ${totale.name} = ${totale}; (${browser})(); })();`;
