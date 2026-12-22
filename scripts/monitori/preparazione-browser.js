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

// dall'Excel degli iscritti di Droptour (righe di celle) solo nome, telefono e contatto d'emergenza. Le domande della gita sono in fondo, senza
// intestazione e in ordine libero: il contatto è la colonna con più numeri di telefono. Lo stato d'iscrizione serve solo per avvisare se è misto
export function iscritti(righe) {
  const pulito = (v) => String(v || "").replace(/\s+/g, " ").trim(), testa = (righe[0] || []).map((v) => pulito(v).toLowerCase());
  const col = (re) => testa.findIndex((t) => re.test(t)), numero = (v) => /\d(?:[\s'’./()-]*\d){7,}/.test(v || "");
  const cognome = col(/^(cognome|nachname)$/), nome = col(/^(nome|vorname)$/), mobile = col(/^(mobile|cellulare|natel|handy)/), fisso = col(/^telefon/), inizio = col(/^data di inizio/), stato = col(/^stat/);
  if (cognome < 0 || nome < 0) return { errore: "Non riconosco le colonne: serve l’Excel degli iscritti scaricato da Droptour." };
  const dati = righe.slice(1).filter((r) => pulito(r[cognome]) || pulito(r[nome])), larga = Math.max(0, ...righe.map((r) => r.length));
  let contatto = col(/emergen|notfall/), meglio = 0;
  if (contatto < 0) for (let k = testa.findLastIndex(Boolean) + 1; k < larga; k++) { const n = dati.filter((r) => numero(r[k])).length; if (n > meglio) { meglio = n; contatto = k; } }
  const persone = dati.map((r) => ({ nome: `${pulito(r[nome])} ${pulito(r[cognome])}`.trim(), telefono: pulito(r[mobile]) || pulito(r[fisso]), emergenza: contatto < 0 ? "" : pulito(r[contatto]) }));
  const giorni = [...new Set(dati.map((r) => /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(pulito(r[inizio]))).filter(Boolean).map((m) => `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`))];
  const stati = {};
  dati.forEach((r, i) => { const s = pulito(r[stato]); if (s) (stati[s] ||= []).push(persone[i].nome); });
  return { persone, giorni, stati, contatto: contatto >= 0 };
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
  // ---- lista dei partecipanti: l'Excel si legge qui e non parte; al servizio arrivano solo i campi che si vedono
  const lista = document.getElementById("lista"), corpo = lista.querySelector(".pr-persone"), esito = lista.querySelector("[role=status]"), stampo = lista.querySelector("template");
  const cambiata = () => { f.elements.lista_cambiata.value = "1"; aperta = true; };
  const persona = (p) => { const r = stampo.content.firstElementChild.cloneNode(true); for (const k of ["nome", "telefono", "emergenza"]) r.querySelector(`[name=p_${k}]`).value = p[k] || ""; corpo.append(r); return r; };
  // un .xlsx è uno zip: indice in fondo, poi il foglio compresso con deflate
  const foglio = async (buffer) => {
    const v = new DataView(buffer), td = new TextDecoder();
    let fine = v.byteLength - 22;
    while (fine >= 0 && v.getUint32(fine, true) !== 0x06054b50) fine--;
    if (fine < 0) throw new Error("zip");
    const file = {};
    for (let i = 0, q = v.getUint32(fine + 16, true); i < v.getUint16(fine + 10, true); i++) {
      const n = v.getUint16(q + 28, true);
      file[td.decode(new Uint8Array(buffer, q + 46, n))] = { modo: v.getUint16(q + 10, true), lungo: v.getUint32(q + 20, true), da: v.getUint32(q + 42, true) };
      q += 46 + n + v.getUint16(q + 30, true) + v.getUint16(q + 32, true);
    }
    const apri = async (nome) => {
      const x = file[nome];
      if (!x) return null;
      const da = x.da + 30 + v.getUint16(x.da + 26, true) + v.getUint16(x.da + 28, true), pezzo = new Blob([new Uint8Array(buffer, da, x.lungo)]);
      const t = await (x.modo ? new Response(pezzo.stream().pipeThrough(new DecompressionStream("deflate-raw"))) : pezzo).text();
      return new DOMParser().parseFromString(t, "text/xml");
    };
    const scritto = (e) => [...e.getElementsByTagNameNS("*", "t")].map((t) => t.textContent).join("");
    const comuni = await apri("xl/sharedStrings.xml"), testi = comuni ? [...comuni.getElementsByTagNameNS("*", "si")].map(scritto) : [];
    const dati = await apri(Object.keys(file).filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()[0]);
    return [...dati.getElementsByTagNameNS("*", "row")].map((r) => {
      const riga = [];
      for (const c of r.getElementsByTagNameNS("*", "c")) {
        const lettere = /^[A-Z]+/.exec(c.getAttribute("r") || ""), k = lettere ? [...lettere[0]].reduce((s, l) => s * 26 + l.charCodeAt(0) - 64, 0) - 1 : riga.length;
        const w = c.getElementsByTagNameNS("*", "v")[0], tipo = c.getAttribute("t");
        riga[k] = tipo === "inlineStr" ? scritto(c) : tipo === "s" ? testi[w.textContent] : w ? w.textContent : "";
      }
      return Array.from(riga, (x) => x || "");
    });
  };
  document.getElementById("excel").addEventListener("change", async (e) => {
    const scelto = e.target.files[0], messaggi = [];
    if (!scelto) return;
    e.stopPropagation();
    try {
      if (scelto.size > 5e6) throw new Error("grande");
      const r = iscritti(await foglio(await scelto.arrayBuffer()));
      if (r.errore) messaggi.push(r.errore);
      else if (!r.persone.length) messaggi.push("Nel file non c’è nessun iscritto.");
      else {
        // i contatti scritti a mano (i capigita su Droptour non ne hanno) restano, se il file non ne porta uno
        const prima = new Map([...corpo.children].map((q) => [q.querySelector("[name=p_nome]").value.trim().toLowerCase(), q.querySelector("[name=p_emergenza]").value]));
        for (const p of r.persone) p.emergenza ||= prima.get(p.nome.toLowerCase()) || "";
        corpo.replaceChildren();
        r.persone.slice(0, 80).forEach(persona);
        cambiata();
        const senza = r.persone.filter((p) => !p.emergenza).map((p) => p.nome), stati = Object.values(r.stati).sort((a, b) => b.length - a.length);
        messaggi.push(`Lette ${r.persone.length} persone. Controlla e salva.`);
        if (r.giorni.length && !r.giorni.includes(lista.dataset.dal)) messaggi.push(`Attenzione: il file è di una gita del ${r.giorni[0].split("-").reverse().join(".")}, non di questa.`);
        if (stati.length > 1) messaggi.push(`Su Droptour hanno uno stato d’iscrizione diverso dagli altri: ${stati.slice(1).flat().join(", ")}. Togli chi non viene.`);
        if (!r.contatto) messaggi.push("Nel file non ho trovato la colonna dei contatti d’emergenza: scrivili a mano.");
        else if (senza.length) messaggi.push(`Senza contatto d’emergenza: ${senza.join(", ")}.`);
      }
    } catch { messaggi.push("Non riesco a leggere il file: serve l’Excel (.xlsx) degli iscritti scaricato da Droptour."); }
    esito.textContent = messaggi.join(" ");
    e.target.value = "";
  });
  lista.addEventListener("click", (e) => {
    if (e.target.matches("[data-togli]")) { e.target.closest(".pr-persona").remove(); cambiata(); }
    if (e.target.id === "altra-persona") persona({}).querySelector("input").focus();
  });
  corpo.addEventListener("input", cambiata);
  let viste = Math.max(3, righe.findLastIndex((r) => valori(r).some(Boolean)) + 1);
  const mostra = () => { righe.forEach((r, i) => { r.hidden = i >= viste; }); altra.hidden = viste >= righe.length; };
  altra.addEventListener("click", () => { viste++; mostra(); righe[viste - 1].querySelector("input").focus(); });
  mostra(); calcola();
  f.addEventListener("input", () => { aperta = true; calcola(); });
  f.addEventListener("submit", () => { aperta = false; });
  addEventListener("beforeunload", (e) => { if (aperta) e.preventDefault(); });
}

// i nomi si danno qui, perché quelli delle funzioni possono cambiare quando wrangler le mette insieme
export const SCRIPT = `(() => { const ${marcia.name} = ${marcia}, ${durata.name} = ${durata}, ${riassunto.name} = ${riassunto}, ${totale.name} = ${totale}, ${iscritti.name} = ${iscritti}; (${browser})(); })();`;
