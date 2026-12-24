// Redazione, nel browser: pulsanti sopra il testo, foto rimpicciolite prima dell'invio, altri allegati, avviso se si
// lascia la pagina senza pubblicare. redazione.js mette la funzione nella pagina così com'è: non può usare niente
// che stia fuori da lei, tranne ALT_VUOTO che le arriva come argomento.

export const ALT_VUOTO = "Descrizione della foto";   // finché non la si cambia vale come vuota

export const STILE = `
.redazione{gap:22px}
.redazione small{display:block;font-size:14px;font-weight:400;line-height:1.45;color:var(--muted)}
.redazione textarea{line-height:1.55;resize:vertical}
.redazione .coppia{align-items:start}
.redazione .spunta{align-items:start}
.redazione .spunta input{flex:none}
.redazione .dove{margin:0;font-size:20px;font-weight:650}
.azioni{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px}
.azioni button:disabled{opacity:.6;cursor:default}
.barra{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:-12px}
.barra button{min-height:44px;padding:0 12px;font-size:14px}
.foto{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px}
.foto img{width:150px;max-height:150px;object-fit:contain;background:var(--surface)}
.foto label{width:auto}
.foto--persona img{width:72px;height:72px;object-fit:cover;object-position:center 22%}
.altro{width:100%}
.altro summary{cursor:pointer;font-size:15px;font-weight:550;color:var(--ink-2)}
.altro>*+*{margin-top:18px}
.altro .barra{margin-bottom:6px}
.altro .barra+label{margin-top:0}
.gruppo{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;width:100%;min-width:0;margin:0;padding:14px 16px 18px;border:1px solid var(--line);justify-items:start}
.allegato{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;width:100%;padding-bottom:18px;border-bottom:1px solid var(--line)}
.redazione+.elimina{margin-top:36px}
`;

export const SCRIPT = `(${browser})(${JSON.stringify(ALT_VUOTO)});`;

function browser(altVuoto) {
  const modulo = document.querySelector("form.redazione"), pubblica = modulo.querySelector(".primario"), scritta = pubblica.textContent;
  let cambiato = modulo.hasAttribute("data-cambiato"), lavori = 0;

  // ---------------------------------------------------------------- pulsanti del testo

  const PULSANTI = {
    grassetto: ["Grassetto", (t) => avvolgi(t, "**")],
    corsivo: ["Corsivo", (t) => avvolgi(t, "*")],
    titolo: ["Titolo", (t) => righe(t, () => "## ", true)],
    elenco: ["Elenco", (t) => righe(t, () => "- ")],
    numeri: ["Elenco numerato", (t) => righe(t, (i) => `${i + 1}. `)],
    citazione: ["Citazione", (t) => righe(t, () => "> ")],
    link: ["Link", link],
    foto: ["Foto", fotoNelTesto],
  };
  const scelto = (t) => t.value.slice(t.selectionStart, t.selectionEnd);

  // execCommand tiene vivo l'annulla della tastiera (Ctrl+Z)
  function scrivi(t, s) {
    t.focus();
    if (!document.execCommand("insertText", false, s)) t.setRangeText(s, t.selectionStart, t.selectionEnd, "end");
    cambiato = true;
  }

  // il segno non vale attraverso gli a capo: si mette riga per riga
  function avvolgi(t, segno) {
    const s = scelto(t), dentro = s.trim() || "testo", prima = s.trim() ? s.match(/^\s*/)[0] : "", dopo = s.trim() ? s.match(/\s*$/)[0] : "";
    const da = t.selectionStart + prima.length + segno.length;
    scrivi(t, prima + dentro.split("\n").map((r) => r.trim() ? segno + r.trim() + segno : r).join("\n") + dopo);
    if (!dentro.includes("\n")) t.setSelectionRange(da, da + dentro.length);
  }

  // righe intere, staccate da quello che c'è prima e dopo da una riga vuota
  function righe(t, segno, una = false) {
    const v = t.value, da = v.lastIndexOf("\n", t.selectionStart - 1) + 1, fine = v.indexOf("\n", t.selectionEnd), a = fine < 0 ? v.length : fine;
    const blocco = una ? [v.slice(da, a).replace(/\n+/g, " ")] : v.slice(da, a).split("\n");
    let i = 0;
    const nuovo = blocco.map((r) => blocco.length > 1 && !r.trim() ? r : segno(i++) + r.replace(/^(#{1,6} |[-*] |\d+\. |> )/, "")).join("\n");
    const prima = v.slice(0, da), dopo = v.slice(a);
    t.setSelectionRange(da, a);
    scrivi(t, (!prima || prima.endsWith("\n\n") ? "" : "\n") + nuovo + (!dopo || dopo.startsWith("\n\n") ? "" : "\n"));
    if (dopo && !dopo.startsWith("\n\n")) t.setSelectionRange(t.selectionEnd - 1, t.selectionEnd - 1);
  }

  function link(t) {
    const s = scelto(t).trim(), url = /^(https?:|mailto:)\S+$/.test(s), testo = !s || url ? "testo del link" : s, dove = url ? s : "https://", da = t.selectionStart;
    scrivi(t, `[${testo}](${dove})`);
    if (!s || url) t.setSelectionRange(da + 1, da + 1 + testo.length);
    else t.setSelectionRange(da + testo.length + 3, da + testo.length + 3 + dove.length);
  }

  for (const t of modulo.querySelectorAll("textarea[data-barra]")) {
    const barra = document.createElement("div");
    barra.className = "barra";
    for (const k of t.dataset.barra.split(" ")) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = PULSANTI[k][0];
      b.addEventListener("click", () => PULSANTI[k][1](t));
      barra.append(b);
    }
    t.closest("label").before(barra);   // fuori dall'etichetta: un clic sulla scritta premerebbe il primo pulsante
  }

  // ---------------------------------------------------------------- foto

  // si rimpiccioliscono qui: si caricano in fretta e perdono il luogo dello scatto, che altrimenti finirebbe online
  async function riduci(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || !window.createImageBitmap) return file;
    try {
      const b = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(b.width, b.height)), tela = document.createElement("canvas");
      tela.width = Math.round(b.width * k);
      tela.height = Math.round(b.height * k);
      tela.getContext("2d").drawImage(b, 0, 0, tela.width, tela.height);
      const x = await new Promise((ok) => tela.toBlob(ok, file.type === "image/jpeg" ? "image/jpeg" : "image/webp", 0.88));
      return x ? new File([x], file.name, { type: x.type }) : file;
    } catch { return file; }
  }

  async function attendi(lavoro) {
    lavori++;
    aggiorna();
    try { await lavoro(); } finally { lavori--; aggiorna(); }
  }

  function aggiorna(invio = false) {
    for (const b of modulo.querySelectorAll(".azioni button")) b.disabled = lavori > 0 || invio;
    pubblica.textContent = invio ? "Pubblicazione…" : lavori ? "Preparo le foto…" : scritta;
  }

  function metti(input, file) {
    const d = new DataTransfer();
    for (const f of file) d.items.add(f);
    input.files = d.files;
  }

  modulo.addEventListener("change", ({ target: i }) => {
    if (i.matches("input[data-foto]") && i.files.length) attendi(async () => metti(i, await Promise.all([...i.files].map(riduci))));
  });

  // nel testo resta «foto-nuova-N»: redazione.js lo sostituisce con il nome vero
  function fotoNelTesto(t) {
    const tutte = modulo.querySelector("input[name=foto_testo]"), scegli = document.createElement("input");
    scegli.type = "file";
    scegli.accept = "image/jpeg,image/png,image/webp";
    scegli.hidden = true;
    document.body.append(scegli);
    scegli.addEventListener("cancel", () => scegli.remove());
    scegli.addEventListener("change", () => attendi(async () => {
      metti(tutte, [...tutte.files, await riduci(scegli.files[0])]);
      scegli.remove();
      const fine = t.value.indexOf("\n", t.selectionEnd), da = fine < 0 ? t.value.length : fine;   // mai in mezzo a una riga
      const prima = t.value.slice(0, da), stacco = !prima || prima.endsWith("\n\n") ? "" : prima.endsWith("\n") ? "\n" : "\n\n";
      t.setSelectionRange(da, da);
      scrivi(t, `${stacco}![${altVuoto}](foto-nuova-${tutte.files.length})\n\n`);
      t.setSelectionRange(da + stacco.length + 2, da + stacco.length + 2 + altVuoto.length);
    }));
    scegli.click();
  }

  // ---------------------------------------------------------------- un altro allegato

  for (const primo of modulo.querySelectorAll("[data-ripeti]")) {
    const b = document.createElement("button"), copia = primo.cloneNode(true);
    b.type = "button";
    b.textContent = primo.dataset.ripeti;
    b.addEventListener("click", () => {
      const nuovo = copia.cloneNode(true);
      b.before(nuovo);
      nuovo.querySelector("select, input:not([type=hidden])").focus();
    });
    primo.after(b);
  }

  // ---------------------------------------------------------------- invio

  modulo.addEventListener("input", () => { cambiato = true; });
  modulo.addEventListener("submit", (e) => {
    if (e.submitter && e.submitter.formTarget === "_blank") return;   // l'anteprima si apre in un'altra scheda
    cambiato = false;
    setTimeout(() => aggiorna(true));                                 // dopo l'invio, se no il pulsante non verrebbe mandato
  });
  window.addEventListener("pageshow", () => aggiorna());
  window.addEventListener("beforeunload", (e) => { if (cambiato) e.preventDefault(); });
}
