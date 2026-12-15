// Area riservata: redazione del sito. Chi ha il ruolo «redazione» scrive news, annunci del mercatino, avvisi e testi dei
// guardiani; ogni «Pubblica» è un commit nel repository (github.js), poi .github/workflows/news.yml prepara foto e PDF,
// traduce avvisi e guardiani, rigenera le pagine e le mette online. Guida per chi scrive: REDAZIONE.md.
//   /redazione/news, /redazione/mercatino            elenco; …/nuova e …/<nome del file> modulo
//   /redazione/avvisi, /redazione/capanne            elenco; …/<chiave> modulo
//   /redazione/modifiche                             chi ha pubblicato cosa
//   /redazione/anteprima                             la news o il testo come apparirà, senza pubblicare niente
// Le pagine funzionano anche senza JavaScript: redazione-browser.js aggiunge i pulsanti del testo e rimpicciolisce le foto.

import { Errore, html, crudo, pagina, vai, modulo, testo, oggi, dataValida, dataCh, piuGiorni, elimina, ora } from "./comune.js";
import { cartella, leggiFile, salva, base64, Cambiato } from "./github.js";
import { markdown } from "./markdown.js";
import { SCRIPT, STILE, ALT_VUOTO } from "./redazione-browser.js";

const PER_PAGINA = 30;
const MAX_INVIO = 25 * 1024 * 1024;      // byte di un invio, foto e PDF compresi
const MAX_FOTO_ANNUNCIO = 3;
const GIORNI_ANNUNCIO = 90;              // senza scadenza: come GIORNI_DEFAULT in scripts/redesign/mercatino_util.py
// le stesse, e nello stesso ordine, di CATEGORIE in scripts/redesign/pagine_media.py
const CATEGORIE = ["Capanne", "Gite", "Corsi", "Giovani", "Senior", "Sezione", "Eventi", "Incontri", "Itinerario", "Sicurezza"];
const TIPI = ["Vendo", "Cerco", "Regalo"];
const LINGUE = { de: "tedesco", fr: "francese", en: "inglese" };
const CAPANNE = {
  campotencia: "Capanna Campo Tencia", cristallina: "Capanna Cristallina", adula: "Capanna Adula",
  motterascio: "Capanna Motterascio", montebar: "Capanna Monte Bar", baitadelluca: "Baita del Luca",
};
const SENZA_GUARDIANI = ["baitadelluca"];
const SEZIONI = { news: "News", mercatino: "Mercatino", avvisi: "Avvisi", capanne: "Guardiani", modifiche: "Ultime modifiche" };

// ------------------------------------------------------------------ raccolte

// percorso(voce)    file del repository, null se il nome non va bene
// nuova             titolo della pagina per crearne una (assente: i file sono fissi)
// cosa              per il registro e il commit: creato, modificato, eliminato
// bozza(f, d)       dati del file con quello che si è scritto nel modulo, senza controlli
// controlla(d)      si ferma se c'è qualcosa da correggere prima di pubblicare
// carica(f, d)      [dati con i percorsi dei file scelti, file da pubblicare insieme]
const perNome = (dove) => (voce) => /^[a-z0-9-]+$/.test(voce) && voce !== "nuova" ? `${dove}/${voce}.json` : null;

const RACCOLTE = {
  news: {
    percorso: perNome("data/news"), nuova: "Nuova news", modifica: "Modifica news", rientro: 1,
    cosa: ["Nuova news", "Modificata news", "Eliminata news"], nome: (d) => d.title, elimina: () => "Eliminare la news dal sito? Non si può annullare.",
    elenco: elencoNews, vuota: () => ({ date: adesso() }), campi: campiNews, bozza: bozzaNews, controlla: controllaNews, carica: caricaNews, anteprima: true,
  },
  mercatino: {
    percorso: perNome("data/mercatino"), nuova: "Nuovo annuncio", modifica: "Modifica annuncio", rientro: 1,
    cosa: ["Nuovo annuncio", "Modificato annuncio", "Eliminato annuncio"], nome: (d) => d.title, elimina: () => "Eliminare l’annuncio e le sue foto? Non si può annullare.",
    elenco: elencoMercatino, vuota: () => ({ tipo: "Vendo", date: oggi() }), campi: campiAnnuncio, bozza: bozzaAnnuncio, controlla: controllaAnnuncio, carica: caricaAnnuncio,
  },
  avvisi: {
    percorso: (voce) => voce === "sito" ? "data/avviso.json" : Object.hasOwn(CAPANNE, voce) ? `data/avvisi-capanne/${voce}.json` : null,
    modifica: "Avviso", rientro: 2, cosa: ["", "Pubblicato avviso", "Tolto avviso"], nome: (d, voce) => nomeAvviso(voce),
    elimina: (d) => d.testo && "Togliere l’avviso dal sito? Il testo si cancella.", svuota: svuotaAvviso,
    elenco: elencoAvvisi, campi: campiAvviso, bozza: bozzaAvviso, controlla: controllaAvviso,
  },
  capanne: {
    percorso: (voce) => Object.hasOwn(CAPANNE, voce) && !SENZA_GUARDIANI.includes(voce) ? `data/testi/capanne/${voce}.json` : null,
    modifica: "Guardiani", rientro: 2, cosa: ["", "Modificato testo dei guardiani"], nome: (d, voce) => CAPANNE[voce],
    elenco: elencoCapanne, campi: campiGuardiani, bozza: bozzaGuardiani, controlla: controllaGuardiani, anteprima: true,
  },
};

export async function redazione(c) {
  const metodo = c.request.method, [sezione, voce, altro] = c.url.pathname.split("/").slice(2);
  if (!sezione && metodo === "GET") return vai("/redazione/news");
  if (altro === undefined) {
    if (sezione === "anteprima" && !voce && metodo === "POST") return anteprima(c);
    if (sezione === "modifiche" && !voce && metodo === "GET") return paginaModifiche(c);
    const r = Object.hasOwn(RACCOLTE, sezione || "") ? RACCOLTE[sezione] : null;
    if (r && !voce && metodo === "GET") return r.elenco(c);
    const percorso = r && voce ? r.percorso(voce) : null;
    if (percorso || (r && r.nuova && voce === "nuova")) return scheda(c, sezione, r, voce, percorso);
  }
  throw new Errore("Pagina non trovata.", 404);
}

// pagina della redazione, con le sue sezioni in alto
function paginaRedazione(c, sezione, titolo, corpo, stato = 200, opzioni = {}) {
  return pagina(c, titolo, html`
    <nav class="sezioni" aria-label="Redazione">${Object.entries(SEZIONI).map(([k, nome]) => html`
      <a href="/redazione/${k}"${k === sezione ? crudo(' aria-current="page"') : ""}>${nome}</a>`)}</nav>
    ${corpo}`, stato, opzioni);
}

async function paginaModifiche(c) {
  const { results } = await c.env.DB.prepare("SELECT quando, chi, fatto FROM registro WHERE tabella = 'redazione' ORDER BY id DESC LIMIT 60").all();
  return paginaRedazione(c, "modifiche", "Ultime modifiche", html`
    <h1>Ultime modifiche</h1>
    ${results.length ? html`<ul class="elenco">${results.map((r) => html`
      <li><span>${r.fatto}</span> <span class="muted">${r.chi} · ${ora(r.quando)}</span></li>`)}</ul>` : html`<p class="muted">Ancora nessuna.</p>`}`);
}

// ------------------------------------------------------------------ si apre, si corregge, si pubblica

async function scheda(c, sezione, r, voce, percorso) {
  const { env, request } = c, [letto] = percorso ? await leggiFile(env, [percorso]) : [null];
  if (percorso && !letto) throw new Errore("Non c’è più: forse è stato eliminato.", 404);
  const originale = letto ? letto.dati : r.vuota(), sha = letto && letto.sha;
  if (request.method === "GET") return mostra(c, sezione, r, voce, originale, sha);

  const f = await modulo(c, MAX_INVIO);
  if (f.get("azione") === "elimina") {
    if (!percorso || !r.elimina) throw new Errore("Richiesta non valida.");
    await pubblica(c, { percorso, sha, testo: r.svuota ? scrivi(r, r.svuota(originale)) : null }, r.cosa[2], r.nome(originale, voce));
    return vai(`/redazione/${sezione}?ok=tolta_dal_sito`);
  }
  const d = r.bozza(f, originale);
  try {
    if ((sha || "") !== f.get("sha")) throw new Cambiato();
    r.controlla(d, voce);
    const [pronto, caricati] = r.carica ? await r.carica(f, structuredClone(d)) : [d, []];
    await pubblica(c, { percorso: percorso || await nomeLibero(env, sezione, d), sha, testo: scrivi(r, pronto), caricati }, r.cosa[percorso ? 1 : 0], r.nome(d, voce));
  } catch (e) {
    if (!(e instanceof Errore)) throw e;
    // quello che si è scritto resta; i file invece il browser non li ripropone
    const persi = [...f.values()].some((x) => x instanceof File && x.size);
    if (d.testo) d.testo = d.testo.replace(FOTO_NUOVA, "").trim();
    const perche = e instanceof Cambiato ? "Qualcun altro l’ha modificato mentre scrivevi. Qui sotto c’è la tua versione: se premi «Pubblica» sostituisce la sua." : e.message;
    return mostra(c, sezione, r, voce, d, sha, `${perche}${persi ? " Foto e PDF nuovi vanno scelti di nuovo." : ""}`, e.stato);
  }
  return vai(`/redazione/${sezione}?ok=pubblicata`);
}

const scrivi = (r, d) => `${JSON.stringify(d, null, r.rientro)}\n`;

async function pubblica({ env, io }, file, cosa, nome) {
  await salva(env, { ...file, messaggio: `Redazione: ${cosa.charAt(0).toLowerCase()}${cosa.slice(1)} «${nome}»` });
  // a questo punto è pubblicato: un guasto del registro non deve far credere il contrario
  await env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) VALUES ('redazione', ?, ?, ?, ?)")
    .bind(io.id, new Date().toISOString(), io.nome, `${cosa} «${nome}»`).run().catch((e) => console.log("registro", e.message));
}

function mostra(c, sezione, r, voce, d, sha, errore = "", stato = 200) {
  const titolo = sha ? r.modifica : r.nuova, domanda = sha && r.elimina && r.elimina(d);
  return paginaRedazione(c, sezione, titolo, html`
    <h1>${titolo}</h1>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form class="redazione" method="post" enctype="multipart/form-data"${errore ? crudo(" data-cambiato") : ""}>
      <input type="hidden" name="sha" value="${sha || ""}">
      ${r.campi(c, d, voce)}
      <div class="azioni">
        <button class="primario" name="azione" value="pubblica">Pubblica</button>
        ${r.anteprima ? html`<button name="sezione" value="${sezione}" formaction="/redazione/anteprima" formtarget="_blank" formnovalidate>Anteprima</button>` : ""}
        <a href="/redazione/${sezione}">Annulla</a>
      </div>
    </form>
    ${domanda ? elimina(`/redazione/${sezione}/${voce}`, domanda) : ""}`, stato, { script: SCRIPT, stile: STILE });
}

// ------------------------------------------------------------------ pezzi dei moduli

const nota = (t) => t ? html`<small>${t}</small>` : "";
const acceso = (si, attributo) => si ? crudo(` ${attributo}`) : "";
const campo = (etichetta, nome, valore, { tipo = "text", max = 200, aiuto = "", richiesto = false } = {}) => html`
  <label>${etichetta} <input type="${tipo}" name="${nome}" value="${valore || ""}"${acceso(tipo === "text", `maxlength="${max}"`)}${acceso(richiesto, "required")}>${nota(aiuto)}</label>`;
// barra: pulsanti da mettere sopra il testo (li aggiunge redazione-browser.js)
const area = (etichetta, nome, valore, { righe = 4, max = 2000, aiuto = "", richiesto = false, barra = "" } = {}) => html`
  <label>${etichetta} <textarea name="${nome}" rows="${righe}" maxlength="${max}"${acceso(barra, `data-barra="${barra}"`)}${acceso(richiesto, "required")}>
${valore || ""}</textarea>${nota(aiuto)}</label>`;
const spunta = (etichetta, nome, si, aiuto = "") => html`
  <label class="spunta"><input type="checkbox" name="${nome}" value="1"${acceso(si, "checked")}> <span>${etichetta}${nota(aiuto)}</span></label>`;
const scelta = (etichetta, nome, valore, voci, aiuto = "") => html`
  <label>${etichetta} <select name="${nome}">${voci.map((v) => html`<option value="${v}"${acceso(v === (valore || ""), "selected")}>${v || "Nessuna"}</option>`)}</select>${nota(aiuto)}</label>`;
const fotoInput = (etichetta, nome, aiuto, molte = false) => html`
  <label>${etichetta} <input type="file" name="${nome}" accept="image/jpeg,image/png,image/webp" data-foto${acceso(molte, "multiple")}>${nota(aiuto)}</label>`;
// foto già sul sito, con la casella per toglierla
const fotoPresente = ({ env }, src, nome) => html`
  <div class="foto"><img src="${env.SITO}${src}" alt="" loading="lazy"><label class="spunta"><input type="checkbox" name="${nome}" value="${src}"> Togli questa foto</label></div>`;

const traduzioni = (d, nome, opzioni) => html`
  <details class="altro"><summary>Traduzioni (facoltative)</summary>
    <p class="muted">Vuoto: si traduce da solo quando pubblichi e si aggiorna se cambi l’italiano. Se lo correggi a mano resta la tua versione; per tornare a quella automatica svuotalo.</p>
    ${Object.entries(LINGUE).map(([k, lingua]) => area(`In ${lingua}`, `${nome}_${k}`, d[`${nome}_${k}`], opzioni))}</details>`;
const bozzaTraduzioni = (f, nome, max) => Object.fromEntries(Object.keys(LINGUE).map((k) => [`${nome}_${k}`, scritto(f, `${nome}_${k}`, max)]));

// testo con gli a capo: a differenza di testo() lascia gli spazi come sono, perché in un elenco contano
function scritto(f, nome, max) {
  const v = f.get(nome);
  return (typeof v === "string" ? v : "").replace(/\r\n?/g, "\n").trim().slice(0, max);
}

function adesso() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" }).format(new Date()).replace(" ", "T");
}

// campi nell'ordine dato, senza quelli vuoti; poi quelli che la redazione non vede (html, file…)
function ordina(d, campi) {
  const pieno = (v) => v !== undefined && v !== "" && !(Array.isArray(v) && !v.length);
  return Object.fromEntries([...campi, ...Object.keys(d).filter((k) => !campi.includes(k))].filter((k) => pieno(d[k])).map((k) => [k, d[k]]));
}

async function nomeLibero(env, sezione, d) {
  const titolo = d.title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-/, "").slice(0, 80);
  const base = `${d.date.slice(0, 10)}-${titolo}`.replace(/-+$/, ""), presi = await cartella(env, `data/${sezione}`);
  let nome = base;
  for (let k = 2; presi.includes(`${nome}.json`); k++) nome = `${base}-${k}`;
  return `data/${sezione}/${nome}.json`;
}

// ------------------------------------------------------------------ file scelti nel modulo

const FOTO = ["jpg", "png", "webp"];
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const FIRME = { jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46], pdf: [0x25, 0x50, 0x44, 0x46] };
const scelti = (f, nome) => f.getAll(nome).filter((x) => x instanceof File && x.size);

// il tipo si riconosce dai primi byte, non dal nome
async function apri(file, tipi) {
  const contenuto = await file.arrayBuffer(), b = new Uint8Array(contenuto);
  const tipo = tipi.find((t) => FIRME[t].every((x, i) => b[i] === x) && (t !== "webp" || String.fromCharCode(...b.slice(8, 12)) === "WEBP"));
  if (!tipo) throw new Errore(tipi.includes("pdf") ? `«${file.name}» non è un PDF.` : `«${file.name}» non è una foto JPG, PNG o WebP.`);
  return { tipo, contenuto };
}

// il nome definitivo lo dà il workflow (prepara_news.py, prepara_mercatino.py): qui basta che sia unico
async function prepara(file, dove, tipi) {
  const { tipo, contenuto } = await apri(file, tipi);
  return { percorso: `${dove}/caricato-${crypto.randomUUID()}.${tipo}`, contenuto };
}

// ------------------------------------------------------------------ news

const CAMPI_NEWS = ["title", "date", "category", "image", "alt", "excerpt", "testo", "allegati"];
const FOTO_NUOVA = /!\[[^\]]*\]\(foto-nuova-(\d+)\)/g;   // foto messe nel testo da redazione-browser.js

// una pagina di un elenco, dai nomi dei file (iniziano con la data)
async function paginaDiElenco(c, sezione) {
  const nomi = (await cartella(c.env, `data/${sezione}`)).filter((n) => /^[a-z0-9-]+\.json$/.test(n)).sort().reverse();
  const pagine = Math.max(1, Math.ceil(nomi.length / PER_PAGINA)), n = Math.min(pagine, Math.max(1, Number.parseInt(c.url.searchParams.get("pagina"), 10) || 1));
  const questi = nomi.slice((n - 1) * PER_PAGINA, n * PER_PAGINA), letti = await leggiFile(c.env, questi.map((x) => `data/${sezione}/${x}`));
  return {
    voci: questi.map((x, i) => letti[i] && { voce: x.slice(0, -5), d: letti[i].dati }).filter(Boolean).sort((a, b) => b.d.date.localeCompare(a.d.date)),
    pagine: pagine > 1 ? html`<p class="pagine">${n > 1 ? html`<a href="?pagina=${n - 1}">← Più recenti</a>` : ""}<span class="muted">Pagina ${n} di ${pagine}</span>${n < pagine ? html`<a href="?pagina=${n + 1}">Meno recenti →</a>` : ""}</p>` : "",
  };
}

async function elencoNews(c) {
  const { voci, pagine } = await paginaDiElenco(c, "news");
  return paginaRedazione(c, "news", "News", html`
    <h1>News</h1>
    <p><a class="bottone" href="/redazione/news/nuova">Scrivi una news</a></p>
    <ul class="elenco">${voci.map(({ voce, d }) => html`
      <li><a href="/redazione/news/${voce}">${d.title}</a> <span class="muted">${dataCh(d.date.slice(0, 10))}${d.category ? ` · ${d.category}` : ""}</span></li>`)}</ul>
    ${pagine}`);
}

function campiNews(c, d) {
  const inPreparazione = /(assets\/img|docs)\/news\/caricato-/.test(JSON.stringify(d));
  return html`
    ${inPreparazione ? html`<p class="nota">Appena pubblicata: foto e PDF sono ancora in preparazione. Aspetta un paio di minuti e ricarica la pagina prima di modificarla.</p>` : ""}
    ${campo("Titolo", "title", d.title, { richiesto: true, aiuto: "Breve, senza parole TUTTE MAIUSCOLE." })}
    <div class="coppia">
      ${campo("Data", "date", (d.date || "").slice(0, 16), { tipo: "datetime-local", richiesto: true, aiuto: "L’ora serve solo a ordinare le news dello stesso giorno." })}
      ${scelta("Categoria", "category", d.category, ["", ...CATEGORIE], "Serve per il filtro della pagina News.")}
    </div>
    ${d.image ? html`<input type="hidden" name="image_attuale" value="${d.image}">${fotoPresente(c, d.image, "image_togli")}` : ""}
    ${fotoInput(d.image ? "Sostituisci la foto principale" : "Foto principale", "image", "Anche grande: si rimpicciolisce da sola.")}
    ${campo("Descrizione della foto", "alt", d.alt, { aiuto: "Cosa si vede, per chi non può vederla (es. «Scialpinisti in salita verso il Pizzo Rotondo»)." })}
    ${d.html && !d.testo ? html`<p class="nota">Questa news viene dal vecchio sito: il suo testo resta com’è e <a href="${c.env.SITO}${d.file}" target="_blank" rel="noopener">si vede sulla sua pagina</a>. Se scrivi qui sotto, il tuo testo lo sostituisce.</p>` : ""}
    ${area("Testo", "testo", d.testo, { righe: 16, max: 50000, barra: "grassetto corsivo titolo elenco numeri citazione link foto", aiuto: "Una riga vuota separa i paragrafi. Con «Anteprima» vedi come apparirà sul sito." })}
    <input type="file" name="foto_testo" multiple hidden>
    ${area("Riassunto (facoltativo)", "excerpt", d.excerpt, { righe: 2, max: 400, aiuto: "Due righe per le schede in home e nell’elenco. Vuoto: si usa l’inizio del testo." })}
    <fieldset class="gruppo"><legend>Allegati PDF</legend>
      ${(d.allegati || []).map((a) => html`
      <div class="allegato">
        <input type="hidden" name="allegato" value="${a.file}">
        ${campo("Titolo del link", "allegato_titolo", a.titolo)}
        <label class="spunta"><input type="checkbox" name="allegato_togli" value="${a.file}"> <span>Togli <a href="${c.env.SITO}${a.file}" target="_blank" rel="noopener">questo PDF</a></span></label>
      </div>`)}
      <div class="allegato" data-ripeti="Aggiungi un altro PDF">
        ${campo("Titolo del link", "nuovo_titolo", "", { aiuto: "Es. «Programma del corso»." })}
        <label>PDF <input type="file" name="nuovo_file" accept="application/pdf,.pdf"></label>
      </div>
    </fieldset>`;
}

function bozzaNews(f, d) {
  const togli = f.getAll("allegato_togli"), titoli = f.getAll("allegato_titolo"), vecchi = d.allegati || [];
  const allegati = f.getAll("allegato").map((file, i) => ({ titolo: testo(titoli[i], 200), file }))
    .filter((a) => vecchi.some((v) => v.file === a.file) && !togli.includes(a.file));
  return ordina({
    ...d, title: testo(f.get("title"), 200), date: testo(f.get("date"), 16), category: CATEGORIE.includes(f.get("category")) ? f.get("category") : "",
    image: f.get("image_togli") ? "" : d.image, alt: testo(f.get("alt"), 200), excerpt: scritto(f, "excerpt", 400),
    testo: scritto(f, "testo", 50000).replaceAll(`![${ALT_VUOTO}](`, "![]("), allegati,
  }, CAMPI_NEWS);
}

function controllaNews(d) {
  if (!d.title) throw new Errore("Manca il titolo.");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.date || "") || !dataValida(d.date.slice(0, 10))) throw new Errore("Controlla la data.");
  if (!d.testo && !d.html) throw new Errore("Manca il testo.");
  if ((d.allegati || []).some((a) => !a.titolo)) throw new Errore("Scrivi il titolo di ogni allegato.");
}

async function caricaNews(f, d) {
  const caricati = [], aggiungi = async (...x) => { const p = await prepara(...x); caricati.push(p); return p.percorso; };
  const [principale] = scelti(f, "image");
  if (principale) d.image = await aggiungi(principale, "assets/img/news", FOTO);
  if (d.testo) {
    const nelTesto = scelti(f, "foto_testo"), percorsi = {};
    for (const [, n] of d.testo.matchAll(FOTO_NUOVA)) {
      if (!nelTesto[n - 1]) throw new Errore("Una foto del testo non è arrivata: inseriscila di nuovo.");
      percorsi[n] ??= await aggiungi(nelTesto[n - 1], "assets/img/news", FOTO);
    }
    d.testo = d.testo.replace(/\]\(foto-nuova-(\d+)\)/g, (_, n) => `](${percorsi[n]})`);
  }
  const titoli = f.getAll("nuovo_titolo");
  for (const [i, file] of f.getAll("nuovo_file").entries()) {
    if (!(file instanceof File) || !file.size) continue;
    const titolo = testo(titoli[i], 200) || testo(file.name.replace(/\.pdf$/i, "").replace(/[-_]+/g, " "), 200);
    (d.allegati ||= []).push({ titolo, file: await aggiungi(file, "docs/news", ["pdf"]) });
  }
  return [ordina(d, CAMPI_NEWS), caricati];
}

// ------------------------------------------------------------------ mercatino

const CAMPI_ANNUNCIO = ["tipo", "title", "date", "scadenza", "concluso", "prezzo", "luogo", "testo", "foto", "nome", "contatto"];

function statoAnnuncio(d) {
  const dal = d.date.slice(0, 10), scade = (d.scadenza || piuGiorni(dal, GIORNI_ANNUNCIO)).slice(0, 10);
  if (d.concluso) return ["Concluso", ""];
  if (scade < oggi()) return [`Scaduto il ${dataCh(scade)}`, ""];
  return dal > oggi() ? [`Dal ${dataCh(dal)}`, ""] : [`Online fino al ${dataCh(scade)}`, " stato--confermata"];
}

async function elencoMercatino(c) {
  const { voci, pagine } = await paginaDiElenco(c, "mercatino");
  return paginaRedazione(c, "mercatino", "Mercatino", html`
    <h1>Mercatino</h1>
    <p><a class="bottone" href="/redazione/mercatino/nuova">Aggiungi un annuncio</a></p>
    ${voci.length ? html`<ul class="elenco">${voci.map(({ voce, d }) => {
      const [stato, classe] = statoAnnuncio(d);
      return html`<li><span><a href="/redazione/mercatino/${voce}">${d.title}</a> <span class="muted">${d.tipo}</span></span> <span class="stato${classe}">${stato}</span></li>`;
    })}</ul>` : html`<p class="muted">Ancora nessun annuncio.</p>`}
    ${pagine}`);
}

function campiAnnuncio(c, d) {
  const foto = d.foto || [];
  return html`
    ${scelta("Tipo", "tipo", d.tipo, TIPI)}
    ${campo("Titolo", "title", d.title, { richiesto: true, aiuto: "Breve, es. «Scarponi da sci alpinismo Scarpa, 42»." })}
    ${area("Descrizione", "testo", d.testo, { righe: 6, max: 5000, aiuto: "Stato, misure, anno… Una riga vuota separa i paragrafi." })}
    <div class="coppia">
      ${campo("Prezzo", "prezzo", d.prezzo, { max: 100, aiuto: "Es. «Fr. 120.–» o «da concordare»." })}
      ${campo("Luogo", "luogo", d.luogo, { max: 100, aiuto: "Es. «Bellinzona»." })}
    </div>
    ${foto.map((src) => fotoPresente(c, src, "foto_togli"))}
    ${fotoInput(foto.length ? "Aggiungi foto" : "Foto", "foto", `Al massimo ${MAX_FOTO_ANNUNCIO} in tutto; la prima è quella grande.`, true)}
    <div class="coppia">
      ${campo("Nome", "nome", d.nome, { max: 100, aiuto: "Come vuole comparire chi pubblica." })}
      ${campo("Contatto", "contatto", d.contatto, { richiesto: true, aiuto: "E-mail o telefono, solo se chi scrive li vuole pubblicare." })}
    </div>
    <div class="coppia">
      ${campo("Pubblicato il", "date", (d.date || "").slice(0, 10), { tipo: "date", richiesto: true })}
      ${campo("Scade il", "scadenza", (d.scadenza || "").slice(0, 10), { tipo: "date", aiuto: "Vuoto: 3 mesi dalla pubblicazione. Per rinnovare, sposta la data." })}
    </div>
    ${spunta("Concluso", "concluso", d.concluso, "Venduto, trovato o regalato: sparisce dal sito ma resta in questo elenco.")}`;
}

function bozzaAnnuncio(f, d) {
  const togli = f.getAll("foto_togli");
  return ordina({
    ...d, tipo: TIPI.includes(f.get("tipo")) ? f.get("tipo") : "Vendo", title: testo(f.get("title"), 200), date: testo(f.get("date"), 10), scadenza: testo(f.get("scadenza"), 10),
    concluso: f.get("concluso") === "1", prezzo: testo(f.get("prezzo"), 100), luogo: testo(f.get("luogo"), 100), testo: scritto(f, "testo", 5000),
    foto: (d.foto || []).filter((x) => !togli.includes(x)), nome: testo(f.get("nome"), 100), contatto: testo(f.get("contatto"), 200),
  }, CAMPI_ANNUNCIO);
}

function controllaAnnuncio(d) {
  if (!d.title) throw new Errore("Manca il titolo.");
  if (!dataValida(d.date || "")) throw new Errore("Controlla la data di pubblicazione.");
  if (d.scadenza && (!dataValida(d.scadenza) || d.scadenza < d.date)) throw new Errore("La scadenza deve venire dopo la pubblicazione.");
  if (!d.contatto) throw new Errore("Manca il contatto.");
}

async function caricaAnnuncio(f, d) {
  const nuove = scelti(f, "foto"), presenti = d.foto || [], caricati = [];
  if (presenti.length + nuove.length > MAX_FOTO_ANNUNCIO) throw new Errore(`Al massimo ${MAX_FOTO_ANNUNCIO} foto per annuncio.`);
  for (const x of nuove) caricati.push(await prepara(x, "assets/img/mercatino", FOTO));
  return [ordina({ ...d, foto: [...presenti, ...caricati.map((x) => x.percorso)] }, CAMPI_ANNUNCIO), caricati];
}

// ------------------------------------------------------------------ avvisi

function nomeAvviso(voce) { return voce === "sito" ? "In cima a tutto il sito" : CAPANNE[voce]; }

async function elencoAvvisi(c) {
  const chiavi = ["sito", ...Object.keys(CAPANNE)], letti = await leggiFile(c.env, chiavi.map(RACCOLTE.avvisi.percorso));
  return paginaRedazione(c, "avvisi", "Avvisi", html`
    <h1>Avvisi</h1>
    <p>Uno per tutto il sito, in cima alle pagine, e uno per capanna, sotto la sua foto.</p>
    <ul class="elenco">${chiavi.map((k, i) => {
      const d = letti[i] ? letti[i].dati : {}, t = (d.testo || "").trim(), fino = (d.scadenza || "").slice(0, 10), scaduto = fino && fino < oggi();
      return html`<li><span class="lungo"><a href="/redazione/avvisi/${k}">${nomeAvviso(k)}</a>${t ? html`<br>${t.length > 100 ? `${t.slice(0, 100)}…` : t}` : ""}</span> ${
        !t ? html`<span class="muted">Nessun avviso</span>` : html`<span class="stato${scaduto ? "" : " stato--da_pagare"}">${scaduto ? "Scaduto" : fino ? `Sul sito fino al ${dataCh(fino)}` : "Sul sito"}</span>`}</li>`;
    })}</ul>`);
}

function campiAvviso(c, d, voce) {
  const sito = voce === "sito", opzioni = sito ? { righe: 2, max: 300 } : { righe: 3, max: 1000 };
  return html`
    <p class="dove">${nomeAvviso(voce)}</p>
    ${area("Testo", "testo", d.testo, { ...opzioni, richiesto: true, aiuto: sito ? "Una frase breve, es. «La Capanna Adula resta chiusa fino al 20 giugno per lavori»." : "Breve, si può andare a capo, es. «Aperta dal 13 giugno al 18 ottobre 2027»." })}
    ${spunta("Importante", "importante", d.importante, "In rosso: per pericoli e cambiamenti urgenti, es. strada chiusa.")}
    ${campo("Visibile fino al", "scadenza", (d.scadenza || "").slice(0, 10), { tipo: "date", aiuto: "Ultimo giorno in cui si vede. Vuoto: resta finché non lo togli." })}
    ${campo("Link (facoltativo)", "link", d.link, { max: 500, aiuto: "Una pagina del sito (es. «news.html») o un indirizzo completo. Compare come «Scopri di più»." })}
    ${traduzioni(d, "testo", opzioni)}`;
}

function bozzaAvviso(f, d) {
  return {
    ...d, importante: f.get("importante") === "1", testo: scritto(f, "testo", 1000), ...bozzaTraduzioni(f, "testo", 1000),
    link: testo(f.get("link"), 500), scadenza: testo(f.get("scadenza"), 10),
  };
}

function controllaAvviso(d, voce) {
  // in cima al sito è una riga sola
  if (voce === "sito") for (const k of ["testo", ...Object.keys(LINGUE).map((l) => `testo_${l}`)]) d[k] = testo(d[k], 300);
  if (!d.testo) throw new Errore("Manca il testo. Per togliere l’avviso usa «Elimina…» in fondo alla pagina.");
  if (d.scadenza && !dataValida(d.scadenza)) throw new Errore("Controlla la data.");
  if (d.scadenza && d.scadenza < oggi()) throw new Errore("La data è già passata: l’avviso non si vedrebbe.");
  if (d.link && !/^https?:\/\/[^\s"<>]+$/.test(d.link) && !/^[a-z0-9][a-z0-9/_.#?=&-]*$/i.test(d.link)) throw new Errore("Controlla il link: una pagina del sito (es. «news.html») o un indirizzo che inizia con https://.");
}

function svuotaAvviso(d) {
  return { ...d, ...("notifica" in d ? { notifica: false } : {}), importante: false, testo: "", testo_de: "", testo_en: "", testo_fr: "", link: "", scadenza: "" };
}

// ------------------------------------------------------------------ testo dei guardiani

function elencoCapanne(c) {
  return paginaRedazione(c, "capanne", "Guardiani", html`
    <h1>Guardiani</h1>
    <p>Il testo accanto alla foto dei guardiani, sulla pagina di ogni capanna.</p>
    <ul class="elenco">${Object.entries(CAPANNE).filter(([k]) => !SENZA_GUARDIANI.includes(k)).map(([k, nome]) => html`
      <li><a href="/redazione/capanne/${k}">${nome}</a></li>`)}</ul>`);
}

function campiGuardiani(c, d, voce) {
  const opzioni = { righe: 10, max: 10000, barra: "grassetto corsivo elenco numeri link" };
  return html`
    <p class="dove">${CAPANNE[voce]}</p>
    ${area("Testo", "guardiani", d.guardiani, { ...opzioni, richiesto: true, aiuto: "Una riga vuota separa i paragrafi." })}
    ${traduzioni(d, "guardiani", opzioni)}`;
}

function bozzaGuardiani(f, d) { return { ...d, guardiani: scritto(f, "guardiani", 10000), ...bozzaTraduzioni(f, "guardiani", 10000) }; }
function controllaGuardiani(d) { if (!d.guardiani) throw new Errore("Manca il testo."); }

// ------------------------------------------------------------------ anteprima

// la pagina come la farà il sito (news_article() in scripts/redesign/pagine_media.py), con il suo foglio di stile
async function anteprima(c) {
  const { env } = c, f = await modulo(c, MAX_INVIO), news = f.get("sezione") === "news", sito = new URL(env.SITO).origin;
  const mostrabile = async (file) => { const { tipo, contenuto } = await apri(file, FOTO); return `data:${MIME[tipo]};base64,${base64(contenuto)}`; };
  const nuove = {};
  for (const [i, file] of scelti(f, "foto_testo").entries()) nuove[`foto-nuova-${i + 1}`] = await mostrabile(file);
  const [principale] = scelti(f, "image"), attuale = f.get("image_togli") ? "" : testo(f.get("image_attuale"), 300);
  const foto = principale ? await mostrabile(principale) : /^assets\/img\/news\/[\w./-]+$/.test(attuale) ? attuale : "";
  const data = testo(f.get("date"), 16).slice(0, 10);
  const giorno = dataValida(data) ? new Intl.DateTimeFormat("it-CH", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${data}T00:00:00Z`)) : "";
  const vecchi = f.getAll("allegato"), allegati = [...f.getAll("allegato_titolo").filter((_, i) => !f.getAll("allegato_togli").includes(vecchi[i])), ...f.getAll("nuovo_titolo")];
  const scritta = scritto(f, news ? "testo" : "guardiani", 50000);
  const tutta = html`<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<base href="${env.SITO}"><title>Anteprima · CAS Ticino</title><link rel="stylesheet" href="assets/site.css"></head>
<body><main>
<section class="page-hero article-hero"><div class="container">
<p class="small">Anteprima: non è ancora pubblicato.</p>
${news ? html`<p class="news-meta"><time>${giorno}</time>${f.get("category") ? html`<span class="news-cat">${f.get("category")}</span>` : ""}</p>
<h1 class="article-title">${f.get("title") || "Senza titolo"}</h1>` : ""}
</div></section>
<section class="section section--tight"><div class="container article${foto ? "" : " article--noimg"}">
${foto ? html`<figure class="article-figure"><img src="${foto}" alt="${f.get("alt")}"></figure>` : ""}
<div class="prose">${scritta ? crudo(markdown(scritta, (src) => nuove[src])) : html`<p>${f.get("sha") ? "Il testo resta quello che è ora sul sito." : "Manca il testo."}</p>`}${
  allegati.filter(Boolean).map((t) => html`<p><a class="file-link">${t}</a></p>`)}</div>
</div></section>
</main></body></html>`;
  return new Response(tutta.s, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; style-src ${sito}; font-src ${sito}; img-src ${sito} https: data:; base-uri ${sito}; form-action 'none'; frame-ancestors 'none'`,
  } });
}
