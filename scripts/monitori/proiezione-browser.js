// Proiezione a schermo intero del programma gite per la serata capigita (/gestione/programma/proiezione), nel browser: la
// calendario.js di cas-calendario, solo la parte della proiezione. proposte.js mette la funzione nella pagina così com'è: non può
// usare niente che stia fuori da lei. I dati fissi sono nel JSON #dati-proiezione; le gite si rileggono ogni TEMPI.aggiorna
// da /gestione/programma/proiezione.json (con l'ETag: se non è cambiato niente torna 304, senza corpo).
// Un mese per riga, due righe sullo schermo: ogni mese resta fermo TEMPI.pausa, poi scorre di una riga in TEMPI.scorre; dopo
// dicembre ricomincia da gennaio senza salti. A destra le ultime gite inserite (lampeggiano per TEMPI.lampeggia), la legenda e il
// numero di gite. Spazio: pausa; frecce: un mese avanti o indietro; Esc o «Esci»: torna a Gestione › Programma gite.

function proiezione() {
  const D = JSON.parse(document.getElementById("dati-proiezione").textContent), T = D.tempi;
  const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
  const SETTIMANA = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"], RIGHE = 12, GRIGIO = "#537c70";
  const cal = document.getElementById("calendario"), schermo = document.getElementById("schermo-intero");
  let gite = [], etag = "", primo = true, ultimo = null, errore = "", cresciute = false, richiesta = 0;
  let passo = 0, inizio = null, pos = 0, ferma = false, traccia = null, altezza = 0;
  const viste = new Map(), arrivate = new Map();

  const nodo = (tag, classe, testo) => { const e = document.createElement(tag); if (classe) e.className = classe; if (testo !== undefined) e.textContent = testo; return e; };
  const iso = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const piu = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const leggi = (s) => { const [a, m, g] = s.slice(0, 10).split("-").map(Number); return new Date(a, m - 1, g); };
  const nelGiorno = (g) => gite.filter((t) => t.dal <= g && t.fine > g);
  const breve = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
  const periodo = (t) => { const fine = iso(piu(leggi(t.fine), -1)); return fine === t.dal ? breve(t.dal) : `${breve(t.dal)}–${breve(fine)}`; };
  const capi = (t) => t.capogita + (t.co ? ` + ${t.co}` : "");
  const colore = (t) => D.colori[t.tipo] || GRIGIO;

  function limiti(m) {
    const primoG = new Date(D.anno, m, 1), ultimoG = new Date(D.anno, m + 1, 0);
    const da = piu(primoG, -((primoG.getDay() + 6) % 7)), a = piu(ultimoG, 6 - (ultimoG.getDay() + 6) % 7);
    return { da, settimane: Math.round(((a - da) / 86400000 + 1) / 7) };
  }
  // i pezzi di ogni gita dentro una settimana (e dentro il mese), con colonna e larghezza
  function pezzi(ds, as, dm, am) {
    const fuori = [];
    for (const t of gite) {
      let a = iso(ds) > t.dal ? iso(ds) : t.dal, b = iso(as) < t.fine ? iso(as) : t.fine;
      if (dm > a) a = dm;
      if (am < b) b = am;
      if (b <= a) continue;
      const sx = leggi(a), dx = leggi(b), col = Math.round((sx - ds) / 86400000) + 1, larga = Math.round((dx - sx) / 86400000);
      if (larga > 0) fuori.push({ t, col, larga });
    }
    // ogni barra nella prima corsia libera
    const corsie = [];
    return fuori.map((p) => {
      let c = 0;
      while (corsie[c] && corsie[c].some((q) => p.col < q.fine && p.col + p.larga > q.da)) c++;
      (corsie[c] ||= []).push({ da: p.col, fine: p.col + p.larga });
      return { ...p, corsia: c + 1 };
    });
  }
  function mese(m) {
    const card = nodo("section", "mese");
    card.append(nodo("h2", "", MESI[m]));
    const nomi = nodo("div", "giorni nomi");
    SETTIMANA.forEach((x) => nomi.append(nodo("span", "", x)));
    card.append(nomi);
    const { da, settimane } = limiti(m), dm = iso(new Date(D.anno, m, 1)), am = iso(new Date(D.anno, m + 1, 1)), tutte = nodo("div", "settimane");
    for (let w = 0; w < settimane; w++) {
      const ds = piu(da, w * 7), as = piu(ds, 7), blocco = nodo("div", "settimana"), riga = nodo("div", "giorni");
      for (let i = 0; i < 7; i++) {
        const d = piu(ds, i), g = nodo("span", d.getMonth() === m ? "giorno" : "giorno fuori", String(d.getDate()));
        const quante = d.getMonth() === m ? nelGiorno(iso(d)).length : 0;
        if (quante > 1) g.append(nodo("small", "", String(quante)));
        riga.append(g);
      }
      blocco.append(riga);
      const pp = pezzi(ds, as, dm, am);
      if (pp.length) {
        const barre = nodo("div", "barre");
        for (const p of pp) {
          const b = nodo("a", "barra");
          b.href = p.t.url;
          b.style.setProperty("--colore", colore(p.t));
          b.style.gridColumn = `${p.col} / span ${p.larga}`;
          b.style.gridRow = String(p.corsia);
          b.title = `${p.t.nome} — ${capi(p.t)}`;
          b.append(nodo("span", "nome", p.t.nome), nodo("span", "capi", capi(p.t)));
          barre.append(b);
        }
        blocco.append(barre);
      }
      tutte.append(blocco);
    }
    card.append(tutte);
    return card;
  }
  function scorre() {
    const box = nodo("div", "scorre"), t = nodo("div", "traccia");
    // gennaio … dicembre, poi di nuovo gennaio e febbraio per chiudere il giro senza salti
    for (let r = 0; r < RIGHE + 2; r++) { const riga = nodo("div", "riga"); riga.append(mese(r % RIGHE)); t.append(riga); }
    box.append(t);
    if (ferma) box.append(nodo("div", "pausa", "⏸ In pausa (spazio per ripartire)"));
    traccia = t;
    return box;
  }
  function lato() {
    const side = nodo("aside", "lato"), testa = nodo("div", "testa"), logo = nodo("img");
    logo.src = D.logo; logo.alt = "";
    testa.append(logo, nodo("h1", "", `Programma gite ${D.anno}`));
    const entra = nodo("div", "entra");
    entra.append(nodo("span", "", "Inserisci la tua gita su"), nodo("strong", "", D.indirizzo));
    side.append(testa, entra, nodo("h2", "", "Ultime gite inserite"));
    const lista = nodo("ol", "ultime"), recenti = [...gite].sort((a, b) => b.agg.localeCompare(a.agg)).slice(0, 12);
    for (const t of recenti) {
      const li = nodo("li");
      li.style.borderColor = colore(t);
      const resta = (arrivate.get(t.id) || 0) - Date.now();
      if (resta > 0) { li.classList.add("arrivata"); setTimeout(() => li.classList.remove("arrivata"), resta); }
      const ora = new Date(t.agg).toLocaleTimeString("it-CH", { hour: "2-digit", minute: "2-digit" });
      li.append(nodo("b", "", t.nome), nodo("span", "", `${periodo(t)} · ${t.tipo} · ${capi(t)}`), nodo("small", "", `${t.modificata ? "modificata" : "inserita"} alle ${ora}`));
      lista.append(li);
    }
    if (!recenti.length) lista.append(nodo("li", "", "Nessuna gita ancora inserita"));
    const legenda = nodo("div", "legenda");
    for (const [k, c] of Object.entries(D.colori)) { const x = nodo("span"), pallino = nodo("i"); pallino.style.background = c; x.append(pallino, document.createTextNode(`${k} · ${D.nomi[k]}`)); legenda.append(x); }
    const conto = nodo("div", "conto");
    conto.append(nodo("strong", "", String(gite.length)), nodo("span", "", gite.length === 1 ? "gita in calendario" : "gite in calendario"));
    if (cresciute) { conto.classList.add("cresciuto"); cresciute = false; }
    const stato = nodo("p", "stato");
    stato.id = "stato";
    side.append(lista, legenda, conto, stato);
    return side;
  }
  function stato() {
    const el = document.getElementById("stato");
    if (!el) return;
    const quando = ultimo ? ultimo.toLocaleTimeString("it-CH") : "—";
    el.textContent = errore ? `⚠ ${errore}` : `Aggiornato alle ${quando}`;
    el.classList.toggle("male", !!errore);
  }
  function disegna() {
    const tutto = nodo("div", "proiezione");
    tutto.append(scorre(), lato());
    cal.replaceChildren(tutto);
    misura();
    stato();
  }
  function misura() {
    if (!traccia) return;
    altezza = traccia.parentElement.clientHeight / 2;
    traccia.style.setProperty("--riga", `${altezza}px`);
    stringi();
    sposta();
  }
  // mesi troppo pieni: prima il carattere più piccolo, poi solo il nome della gita nelle settimane più affollate
  function stringi() {
    for (const card of traccia.querySelectorAll(".mese")) {
      const esce = () => card.scrollHeight > card.clientHeight + 1;
      card.classList.remove("fitto");
      card.querySelectorAll(".corta").forEach((w) => w.classList.remove("corta"));
      if (!esce()) continue;
      card.classList.add("fitto");
      const piene = [...card.querySelectorAll(".settimana")].sort((a, b) => b.querySelectorAll(".barra").length - a.querySelectorAll(".barra").length);
      for (const w of piene) { if (!esce()) break; w.classList.add("corta"); }
    }
  }
  const sposta = () => { if (traccia) traccia.style.transform = `translateY(${-pos * altezza}px)`; };
  // con la pausa quasi nulla (< 1 s) lo scorrimento è continuo, a velocità costante; altrimenti rallenta all'inizio e alla fine
  const morbido = (x) => T.pausa < 1000 ? x : x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  function batti(ora) {
    if (inizio === null || ferma) inizio = ora;
    const t = ora - inizio;
    pos = passo;
    if (t > T.pausa) {
      const g = Math.min(1, (t - T.pausa) / T.scorre);
      pos = passo + morbido(g);
      if (g >= 1) { passo = (passo + 1) % RIGHE; pos = passo; inizio = ora; }
    }
    sposta();
    requestAnimationFrame(batti);
  }
  const salta = (n) => { passo = ((passo + n) % RIGHE + RIGHE) % RIGHE; pos = passo; inizio = null; sposta(); };

  async function aggiorna() {
    const n = ++richiesta;
    try {
      const r = await fetch(D.dati, { cache: "no-store", headers: etag ? { "If-None-Match": etag } : {} });
      if (n !== richiesta) return;
      if (r.redirected) { location.reload(); return; }   // la sessione è scaduta: si torna all'accesso
      if (r.status !== 304) {
        if (!r.ok) throw Error(`HTTP ${r.status}`);
        const nuove = await r.json();
        if (n !== richiesta) return;
        etag = r.headers.get("ETag") || "";
        const prima = gite.length;
        gite = nuove;
        for (const t of gite) { if (!primo && viste.get(t.id) !== t.agg) arrivate.set(t.id, Date.now() + T.lampeggia); viste.set(t.id, t.agg); }
        cresciute = !primo && gite.length > prima;
        primo = false; ultimo = new Date(); errore = "";
        disegna();
        return;
      }
      ultimo = new Date(); errore = "";
    } catch (e) {
      if (n !== richiesta) return;
      errore = `Impossibile aggiornare le gite: ${e.message}`;
    }
    stato();
  }
  const giro = async () => { await aggiorna(); setTimeout(giro, T.aggiorna); };

  const esci = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); location.href = D.esci; };
  document.getElementById("esci").onclick = esci;
  const pulsanti = () => { schermo.hidden = !!document.fullscreenElement || !document.documentElement.requestFullscreen; };
  schermo.onclick = () => document.documentElement.requestFullscreen().catch(() => {});
  document.addEventListener("fullscreenchange", pulsanti);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.fullscreenElement) esci();
    else if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); salta(1); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); salta(-1); }
    else if (e.key === " ") { e.preventDefault(); ferma = !ferma; salta(0); disegna(); }
  });
  addEventListener("resize", misura);
  pulsanti();
  disegna();
  requestAnimationFrame(batti);
  giro();
}

export const PROIEZIONE = `(${proiezione})();`;
