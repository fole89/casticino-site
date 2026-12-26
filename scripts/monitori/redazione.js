// Area riservata: redazione del sito. Chi ha il ruolo «redazione» (per gli annunci del mercatino «materiale», per le persone di comitato,
// dicasteri e capigita «amministrazione») scrive news, annunci, avvisi, testi delle capanne e persone; ogni «Pubblica» è un commit nel repository (github.js), poi .github/workflows/news.yml prepara foto e PDF,
// traduce avvisi e guardiani, rigenera le pagine e le mette online. Guida per chi scrive: REDAZIONE.md.
//   /redazione/news, /gestione/mercatino             elenco; …/nuova e …/<nome del file> modulo
//   /redazione/avvisi                                elenco; …/<chiave> modulo
//   /redazione/capanne                               elenco; …/<capanna>/<parte> modulo di una parte sola (guardiani, cucina: PARTI in comune.js)
//   /gestione/mercatino/ricevuti/<n.>                annuncio mandato dal sito: si corregge, si approva o si rifiuta (annunci.js)
//   /gestione/persone-sito                           comitato, dicasteri e capigita (ruolo «amministrazione»): elenco
//   /gestione/persone-sito/persone[/<nome>|/nuova]   le schede: nome, foto e presentazione, una per persona (data/persone.json)
//   /gestione/persone-sito/<gruppo>                  comitato o un dicastero: chi ha quale ruolo, tutto in un modulo
//   /gestione/persone-sito/capigita[/<nome>|/nuova]  i capigita, uno per uno: anno e ruoli
//   /gestione/persone-sito/guardiani[/<capanna>]     contatti delle capanne: «Senti il guardiano prima di partire» (nomi, telefoni, e-mail)
//   /impostazioni/profilo                            la propria foto e presentazione sul sito, ognuno la sua (profilo())
//   /redazione/modifiche                             chi ha pubblicato cosa
//   /redazione/anteprima                             la news o il testo come apparirà, senza pubblicare niente
// Le capanne con un accesso loro (capanna.js) aprono solo i moduli del proprio avviso e dei propri testi, e poi tornano alla pagina iniziale.
// Le pagine funzionano anche senza JavaScript: redazione-browser.js aggiunge i pulsanti del testo e rimpicciolisce le foto.

import { CAPANNE, partiCapanna, Errore, html, crudo, pagina, vai, modulo, testo, oggi, dataValida, dataCh, piuGiorni, elimina, ora, invia, annota } from "./comune.js";
import { TIPI, MAX_FOTO, daApprovare, prenota, approvato, rifiutato } from "./annunci.js";
import { cartella, leggiFile, salva, base64, Cambiato } from "./github.js";
import { markdown } from "./markdown.js";
import { chiave } from "./programma.js";
import { chiaviCapigita } from "./proposte.js";
import { SCRIPT, STILE, ALT_VUOTO } from "./redazione-browser.js";

const PER_PAGINA = 30;
const MAX_INVIO = 25 * 1024 * 1024;      // byte di un invio, foto e PDF compresi
const GIORNI_ANNUNCIO = 90;              // senza scadenza: come GIORNI_DEFAULT in scripts/redesign/mercatino_util.py
// le stesse, e nello stesso ordine, di CATEGORIE in scripts/redesign/pagine_media.py
const CATEGORIE = ["Capanne", "Gite", "Corsi", "Giovani", "Senior", "Sezione", "Eventi", "Incontri", "Itinerario", "Sicurezza"];
const LINGUE = { de: "tedesco", fr: "francese", en: "inglese" };
const SEZIONI = ["news", "avvisi"];

// ------------------------------------------------------------------ raccolte

// percorso(voce)    file del repository, null se il nome non va bene
// nuova             titolo della pagina per crearne una (assente: i file sono fissi)
// cosa              per il registro e il commit: creato, modificato, eliminato
// bozza(f, d)       dati del file con quello che si è scritto nel modulo, senza controlli
// controlla(d)      si ferma se c'è qualcosa da correggere prima di pubblicare
// prepara(c)        legge altri file che servono al modulo (persone e gruppi in c.sito)
// versione(d, voce) in un file con tante persone: la sola voce aperta, così chi cambia le altre non dà fastidio
// altri(c, d, voce) altri file da cambiare nello stesso commit
// carica(f, d)      [dati con i percorsi dei file scelti, file da pubblicare insieme]
const perNome = (dove) => (voce) => /^[a-z0-9-]+$/.test(voce) && voce !== "nuova" ? `${dove}/${voce}.json` : null;

// il file con i testi di una capanna, se la capanna ha quella parte
function fileCapanna(parte) {
  return (voce) => Object.hasOwn(CAPANNE, voce) && Object.hasOwn(partiCapanna(voce), parte) ? `data/testi/capanne/${voce}.json` : null;
}

const RACCOLTE = {
  news: {
    percorso: perNome("data/news"), nuova: "Nuova news", modifica: "Modifica news", rientro: 1,
    cosa: ["Nuova news", "Modificata news", "Eliminata news"], nome: (d) => d.title, elimina: () => "Eliminare la news dal sito? Non si può annullare.",
    elenco: elencoNews, vuota: () => ({ date: adesso() }), campi: campiNews, bozza: bozzaNews, controlla: controllaNews, carica: caricaNews, anteprima: true,
    fatto: (d, nuova) => nuova ? "news_aggiunta" : "news_modificata", tolto: "news_tolta",
  },
  mercatino: {
    percorso: perNome("data/mercatino"), nuova: "Nuovo annuncio", modifica: "Modifica annuncio", rientro: 1,
    cosa: ["Nuovo annuncio", "Modificato annuncio", "Eliminato annuncio"], nome: (d) => d.title, elimina: () => "Eliminare l’annuncio e le sue foto? Non si può annullare.",
    elenco: elencoMercatino, vuota: () => ({ tipo: "Vendo", date: oggi() }), campi: campiAnnuncio, bozza: bozzaAnnuncio, controlla: controllaAnnuncio, carica: caricaAnnuncio,
    fatto: (d, nuovo) => fattoAnnuncio(d, nuovo ? "annuncio_aggiunto" : "annuncio_modificato"), tolto: "annuncio_tolto",
  },
  avvisi: {
    percorso: (voce) => voce === "sito" ? "data/avviso.json" : Object.hasOwn(CAPANNE, voce) ? `data/avvisi-capanne/${voce}.json` : null,
    modifica: "Avviso", rientro: 2, cosa: ["", "Pubblicato avviso", "Tolto avviso"], nome: (d, voce) => nomeAvviso(voce),
    elimina: (d) => d.testo && "Togliere l’avviso dal sito? Il testo si cancella.", svuota: svuotaAvviso,
    elenco: elencoAvvisi, campi: campiAvviso, bozza: bozzaAvviso, controlla: controllaAvviso,
    // modificato solo se quello di prima si vedeva ancora
    fatto: (d, nuovo, voce, prima) => `${chiaveAvviso(voce)}${(prima.testo || "").trim() && !((prima.scadenza || "").slice(0, 10) && prima.scadenza.slice(0, 10) < oggi()) ? "_modificato" : ""}`,
    tolto: (voce) => `${chiaveAvviso(voce)}_tolto`,
  },
  // «Testi capanne»: le parti di una capanna stanno nello stesso file ma ognuna ha il suo modulo, che lascia stare le altre
  cucina: {
    percorso: fileCapanna("cucina"), modifica: "La cucina", rientro: 2, cosa: ["", "Modificata cucina"], nome: (d, voce) => CAPANNE[voce],
    campi: campiCucina, bozza: bozzaCucina, controlla: controllaCucina, anteprima: true,
  },
  guardiani: {
    percorso: fileCapanna("guardiani"), modifica: "Chi vi accoglie", rientro: 2, cosa: ["", "Modificati guardiani"], nome: (d, voce) => CAPANNE[voce],
    campi: campiGuardiani, bozza: bozzaGuardiani, controlla: controllaGuardiani, carica: caricaGuardiani, anteprima: true,
  },
  persone: {
    percorso: (voce) => Object.hasOwn(GRUPPI, voce) ? `data/persone/${voce}.json` : null,
    modifica: (d, voce) => GRUPPI[voce], rientro: 2, cosa: ["", "Modificate persone"], nome: (d, voce) => GRUPPI[voce],
    elenco: elencoPersone, prepara: leggiSito, campi: campiGruppo, bozza: bozzaGruppo, controlla: controllaGruppo,
  },
  // una scheda per persona, tutte nello stesso file; comitato, dicasteri e capigita le richiamano per nome
  schede: {
    percorso: (voce) => /^[a-z0-9-]+$/.test(voce) ? FILE_SCHEDE : null, trova: (d, voce) => voce === "nuova" || !!trovaScheda(d, voce),
    nuova: "Nuova persona", modifica: (d, voce) => (d[SCRITTO] || trovaScheda(d, voce) || {}).nome || "Persona", rientro: 1, cosa: ["Nuova persona", "Modificata persona", "Eliminata persona"],
    nome: (d, voce) => (d[SCRITTO] || trovaScheda(d, voce) || {}).nome, versione: (d, voce) => JSON.stringify(trovaScheda(d, voce)), elimina: domandaScheda, svuota: togliScheda,
    prepara: leggiSito, elenco: elencoSchede, campi: campiScheda, bozza: bozzaScheda, controlla: controllaScheda, carica: caricaScheda, altri: rinomina,
  },
  // un file solo per tutti: la voce è il nome della persona (o «nuova»)
  capigita: {
    percorso: (voce) => /^[a-z0-9-]+$/.test(voce) ? "data/capigita.json" : null, trova: (d, voce) => voce === "nuova" || !!trovaCapogita(d, voce),
    nuova: "Nuovo capogita", modifica: (d, voce) => (d[SCRITTO] || trovaCapogita(d, voce) || {}).nome || "Capogita", rientro: 1, cosa: ["Nuovo capogita", "Modificato capogita", "Tolto capogita"],
    nome: (d, voce) => (d[SCRITTO] || trovaCapogita(d, voce) || {}).nome, versione: (d, voce) => JSON.stringify(trovaCapogita(d, voce)), elimina: domandaCapogita,
    svuota: togliCapogita, prepara: leggiSito, elenco: elencoCapigita, campi: campiCapogita, bozza: bozzaCapogita, controlla: controllaCapogita,
  },
  // «Senti il guardiano prima di partire» sulla pagina della capanna (contatti_capanna() in scripts/redesign/pagine_capanne.py)
  contatti: {
    percorso: (voce) => Object.hasOwn(CAPANNE, voce) ? `data/testi/contatti/${voce}.json` : null,
    modifica: (d, voce) => CAPANNE[voce], rientro: 2, cosa: ["", "Modificati contatti"], nome: (d, voce) => CAPANNE[voce],
    elenco: elencoContatti, campi: campiContatti, bozza: bozzaContatti, controlla: controllaContatti,
  },
};

export async function redazione(c) {
  const metodo = c.request.method, [sezione, voce, altro, troppo] = c.url.pathname.split("/").slice(2);
  if (!sezione && metodo === "GET") return vai("/redazione/news");
  if (sezione === "capanne" && troppo === undefined) {
    if (altro !== undefined) { if (voce && ["guardiani", "cucina"].includes(altro)) return raccolta(c, altro, voce); }
    else if (metodo === "GET") return voce ? vai("/redazione/capanne") : elencoCapanne(c);   // con la sola capanna: l'indirizzo di prima
  }
  if (altro === undefined) {
    if (sezione === "anteprima" && !voce && metodo === "POST") return anteprima(c);
    if (sezione === "modifiche" && !voce && metodo === "GET") return paginaModifiche(c);
    if (SEZIONI.includes(sezione)) return raccolta(c, sezione, voce);
  }
  throw new Errore("Pagina non trovata.", 404);
}

// il mercatino ha una voce sua nel menu e il ruolo «materiale», ma gli stessi moduli della redazione
export async function mercatino(c) {
  const [voce, id, foto] = c.url.pathname.split("/").slice(3);
  if (voce === "ricevuti" && /^\d{1,9}$/.test(id || "")) return ricevuto(c, Number(id), foto);
  if (id !== undefined) throw new Errore("Pagina non trovata.", 404);
  return raccolta(c, "mercatino", voce);
}

// comitato, dicasteri e capigita hanno una voce loro in Amministrazione e il ruolo «amministrazione», ma gli stessi moduli
export async function personeSito(c) {
  const [voce, sotto, altro] = c.url.pathname.split("/").slice(3);
  if (altro !== undefined) throw new Errore("Pagina non trovata.", 404);
  if (voce === "persone") return raccolta(c, "schede", sotto);
  if (voce === "capigita") return raccolta(c, "capigita", sotto);
  if (voce === "guardiani") return raccolta(c, "contatti", sotto);
  if (sotto !== undefined) throw new Errore("Pagina non trovata.", 404);
  return raccolta(c, "persone", voce);
}

const DOVE = { mercatino: "/gestione/mercatino", persone: "/gestione/persone-sito", schede: "/gestione/persone-sito/persone", capigita: "/gestione/persone-sito/capigita", contatti: "/gestione/persone-sito/guardiani",
  guardiani: "/redazione/capanne", cucina: "/redazione/capanne" };
const dove = (sezione) => DOVE[sezione] || `/redazione/${sezione}`;
const torna = (c, sezione) => c.io.capanna ? "/" : dove(sezione);   // l'elenco, o la pagina iniziale di una capanna

async function raccolta(c, sezione, voce) {
  const r = RACCOLTE[sezione], percorso = r && voce ? r.percorso(voce) : null;
  if (r && !voce && c.request.method === "GET") return r.elenco(c);
  if (percorso || (r && r.nuova && voce === "nuova")) return scheda(c, sezione, r, voce, percorso);
  throw new Errore("Pagina non trovata.", 404);
}

// non è nel menu: si apre scrivendo l'indirizzo
async function paginaModifiche(c) {
  const { results } = await c.env.DB.prepare("SELECT quando, chi, fatto FROM registro WHERE tabella = 'redazione' ORDER BY id DESC LIMIT 60").all();
  return pagina(c, "Ultime modifiche", html`
    <h1>Ultime modifiche</h1>
    ${results.length ? html`<ul class="elenco">${results.map((r) => html`
      <li><span>${r.fatto}</span> <span class="muted">${r.chi} · ${ora(r.quando)}</span></li>`)}</ul>` : html`<p class="muted">Ancora nessuna.</p>`}`);
}

// ------------------------------------------------------------------ si apre, si corregge, si pubblica

async function scheda(c, sezione, r, voce, percorso) {
  const { env, request } = c, [letto] = percorso ? await leggiFile(env, [percorso]) : [null];
  if (percorso && !letto) throw new Errore("Non c’è più: forse è stato eliminato.", 404);
  if (r.trova && !r.trova(letto.dati, voce)) throw new Errore("Non c’è più: forse è stato tolto.", 404);
  const originale = letto ? letto.dati : r.vuota(), sha = letto && letto.sha, versione = r.versione ? voce === "nuova" ? "" : r.versione(originale, voce) : sha;
  if (r.prepara) await r.prepara(c);
  if (request.method === "GET") return mostra(c, sezione, r, voce, originale, versione);

  const f = await modulo(c, MAX_INVIO);
  if (f.get("azione") === "elimina") {
    if (!percorso || !r.elimina) throw new Errore("Richiesta non valida.");
    await pubblica(c, { percorso, sha, testo: r.svuota ? scrivi(r, r.svuota(originale, voce, c)) : null }, r.cosa[2], r.nome(originale, voce));
    return vai(`${torna(c, sezione)}?ok=${typeof r.tolto === "function" ? r.tolto(voce) : r.tolto || "tolta_dal_sito"}`);
  }
  const d = r.bozza(f, originale, voce);
  try {
    if ((versione || "") !== f.get("sha")) throw new Cambiato();
    r.controlla(d, voce, c);
    const [pronto, caricati] = r.carica ? await r.carica(f, structuredClone(d)) : [d, []];
    await pubblica(c, { percorso: percorso || await nomeLibero(env, sezione, d), sha, testo: scrivi(r, pronto), caricati, altri: r.altri ? r.altri(c, d, voce) : [] }, r.cosa[percorso && voce !== "nuova" ? 1 : 0], r.nome(d, voce));
  } catch (e) {
    if (!(e instanceof Errore)) throw e;
    // quello che si è scritto resta; i file invece il browser non li ripropone
    const persi = [...f.values()].some((x) => x instanceof File && x.size);
    if (d.testo) d.testo = d.testo.replace(FOTO_NUOVA, "").trim();
    const perche = e instanceof Cambiato ? "Qualcun altro l’ha modificato mentre scrivevi. Qui sotto c’è la tua versione: se premi «Pubblica» sostituisce la sua." : e.message;
    return mostra(c, sezione, r, voce, d, versione, `${perche}${persi ? " Foto e PDF nuovi vanno scelti di nuovo." : ""}`, e.stato);
  }
  return vai(`${torna(c, sezione)}?ok=${r.fatto ? r.fatto(d, voce === "nuova", voce, originale) : "pubblicata"}`);
}

const scrivi = (r, d) => `${JSON.stringify(d, null, r.rientro)}\n`;

async function pubblica({ env, io }, file, cosa, nome) {
  await salva(env, { ...file, messaggio: `Redazione: ${cosa.charAt(0).toLowerCase()}${cosa.slice(1)} «${nome}»` });
  await annota({ env }, io.id, io.nome, `${cosa} «${nome}»`);
}

// versione: quella del file, o della sola voce, aperta nel modulo
function mostra(c, sezione, r, voce, d, versione, errore = "", stato = 200) {
  // modifica: un titolo fisso o, per comitato, capigita e contatti, il nome del gruppo, della persona o della capanna
  const vecchio = versione && voce !== "nuova", titolo = vecchio ? (typeof r.modifica === "function" ? r.modifica(d, voce) : r.modifica) : r.nuova, domanda = vecchio && r.elimina && r.elimina(d, voce, c);
  return pagina(c, titolo, html`
    <h1>${titolo}</h1>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form class="redazione" method="post" enctype="multipart/form-data"${errore ? crudo(" data-cambiato") : ""}>
      <input type="hidden" name="sha" value="${versione || ""}">
      ${r.campi(c, d, voce)}
      <div class="azioni">
        <button class="primario" name="azione" value="pubblica">Pubblica</button>
        ${r.anteprima ? html`<button name="sezione" value="${sezione}" formaction="/redazione/anteprima" formtarget="_blank" formnovalidate>Anteprima</button>` : ""}
        <a href="${torna(c, sezione)}">Annulla</a>
      </div>
    </form>
    ${domanda ? elimina(`${dove(sezione)}/${voce}`, domanda) : ""}`, stato, { script: SCRIPT, stile: STILE });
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
  <div class="foto"><img src="${src.startsWith("/") ? src : env.SITO + src}" alt="" loading="lazy"><label class="spunta"><input type="checkbox" name="${nome}" value="${src}"> Togli questa foto</label></div>`;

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
  return pagina(c, "News", html`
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
    <input type="file" name="foto_testo" multiple hidden aria-label="Foto nel testo">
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

// il messaggio dopo il salvataggio: online è quello di chi va subito sul sito
function fattoAnnuncio(d, online) {
  const [stato] = statoAnnuncio(d);
  return stato.startsWith("Online") ? online : stato.startsWith("Dal ") ? "annuncio_programmato" : "annuncio_chiuso";
}

// come Gestione noleggio e comande: introduzione, pulsante per aggiungere, quelli da approvare come schede, poi l'elenco
async function elencoMercatino(c) {
  const [{ voci, pagine }, nuovi] = await Promise.all([paginaDiElenco(c, "mercatino"), daApprovare(c.env)]);
  return pagina(c, "Mercatino", html`
    <h1>Mercatino</h1>
    <p><a class="bottone" href="/gestione/mercatino/nuova">Aggiungi un annuncio</a></p>
    ${!nuovi.length ? "" : html`<section><h2>Da approvare (${nuovi.length})</h2>${nuovi.map((x) => html`
      <article class="comanda">
        <p class="testa"><strong>n. ${x.id} · ${x.titolo}</strong> <span class="stato stato--da_pagare">Da approvare</span></p>
        <p class="muted">${x.tipo} · mandato da ${x.nome} il ${ora(x.creata)}</p>
        <p><a class="bottone" href="/gestione/mercatino/ricevuti/${x.id}">Controlla e approva</a></p>
      </article>`)}</section>`}
    <section><h2>Sul sito</h2>
    ${voci.length ? html`<ul class="elenco">${voci.map(({ voce, d }) => {
      const [stato, classe] = statoAnnuncio(d);
      return html`<li><span><a href="/gestione/mercatino/${voce}">${d.title}</a> <span class="muted">${d.tipo}</span></span> <span class="stato${classe}">${stato}</span></li>`;
    })}</ul>` : html`<p class="muted">Ancora nessun annuncio.</p>`}
    ${pagine}</section>`);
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
    ${fotoInput(foto.length ? "Aggiungi foto" : "Foto", "foto", `Al massimo ${MAX_FOTO} in tutto; la prima è quella grande.`, true)}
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
  if (presenti.length + nuove.length > MAX_FOTO) throw new Errore(`Al massimo ${MAX_FOTO} foto per annuncio.`);
  for (const x of nuove) caricati.push(await prepara(x, "assets/img/mercatino", FOTO));
  return [ordina({ ...d, foto: [...presenti, ...caricati.map((x) => x.percorso)] }, CAMPI_ANNUNCIO), caricati];
}

// un annuncio mandato dal sito: il modulo è quello degli altri, le foto stanno ancora nell'archivio
async function ricevuto(c, id, altro) {
  const { env, request } = c, r = RACCOLTE.mercatino;
  const x = await env.DB.prepare("SELECT * FROM annunci WHERE id = ?").bind(id).first();
  if (!x || x.stato !== "attesa") throw new Errore("Questo annuncio non è più da approvare: se n’è già occupato qualcuno.", 404);
  x.foto = JSON.parse(x.foto);
  const via = `/gestione/mercatino/ricevuti/${id}`, indirizzi = x.foto.map((_, i) => `${via}/${i}`);
  if (altro !== undefined) return invia(env, /^\d$/.test(altro) && x.foto[altro], x.titolo);
  const originale = { tipo: x.tipo, title: x.titolo, date: oggi(), prezzo: x.prezzo, luogo: x.luogo, testo: x.testo, foto: indirizzi, nome: x.nome, contatto: x.contatto };
  if (request.method === "GET") return mostraRicevuto(c, x, originale);

  const f = await modulo(c, MAX_INVIO), versione = testo(f.get("versione"), 40);
  if (f.get("azione") === "rifiuta") {
    await prenota(env, x, versione);
    await rifiutato(c, x, testo(f.get("motivo"), 1000, true));
    return vai("/gestione/mercatino?ok=rifiutato");
  }
  if (f.get("azione") !== "pubblica") throw new Errore("Richiesta non valida.");
  const d = r.bozza(f, originale);
  let percorso, pronto, caricati;
  try {
    r.controlla(d);
    [pronto, caricati] = await r.carica(f, structuredClone(d));
    x.aggiornata = await prenota(env, x, versione);
    // dall'archivio al sito, con lo stesso nome provvisorio di quelle caricate dai redattori
    for (const [i, src] of pronto.foto?.entries() ?? []) {
      const k = indirizzi.indexOf(src), file = k >= 0 && await env.ARCHIVIO.get(x.foto[k]);
      if (k < 0) continue;
      if (!file) throw new Errore("Una foto non si trova più: toglila e riprova.");
      pronto.foto[i] = `assets/img/mercatino/caricato-${crypto.randomUUID()}.jpg`;
      caricati.push({ percorso: pronto.foto[i], contenuto: await file.arrayBuffer() });
    }
    percorso = await nomeLibero(env, "mercatino", d);
    await pubblica(c, { percorso, sha: null, testo: scrivi(r, pronto), caricati }, "Approvato annuncio", d.title);
  } catch (e) {
    if (!(e instanceof Errore)) throw e;
    return mostraRicevuto(c, x, d, `${e.message}${scelti(f, "foto").length ? " Le foto nuove vanno scelte di nuovo." : ""}`, e.stato);
  }
  await approvato(c, x, d, percorso.split("/").pop().slice(0, -5));
  return vai(`/gestione/mercatino?ok=${fattoAnnuncio(d, "annuncio_approvato")}`);
}

function mostraRicevuto(c, x, d, errore = "", stato = 200) {
  const via = `/gestione/mercatino/ricevuti/${x.id}`, versione = html`<input type="hidden" name="versione" value="${x.aggiornata}">`;
  return pagina(c, "Annuncio da approvare", html`
    <h1>Annuncio da approvare</h1>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <p class="nota">Mandato da <strong>${x.nome}</strong> il ${ora(x.creata)}${x.lingua === "it" ? "" : `, dalla pagina in ${LINGUE[x.lingua]}`}. ${x.socio ? "Dice di essere socio del CAS Ticino." : "Non ha indicato di essere socio."}<br>
      E-mail per le comunicazioni, da non pubblicare: <a href="mailto:${x.email}">${x.email}</a></p>
    <form class="redazione" method="post" action="${via}" enctype="multipart/form-data"${errore ? crudo(" data-cambiato") : ""}>
      ${versione}
      ${campiAnnuncio(c, d)}
      <div class="azioni"><button class="primario" name="azione" value="pubblica">Approva e pubblica</button><a href="/gestione/mercatino">Torna all’elenco</a></div>
    </form>
    <details class="elimina"><summary>Rifiuta…</summary>
      <form method="post" action="${via}">${versione}
        <label>Motivo (facoltativo, va nell’e-mail a chi l’ha mandato) <textarea name="motivo" rows="3" maxlength="1000"></textarea></label>
        <button name="azione" value="rifiuta">Rifiuta e avvisa</button></form>
    </details>`, stato, { script: SCRIPT, stile: STILE });
}

// ------------------------------------------------------------------ avvisi

function nomeAvviso(voce) { return voce === "sito" ? "In cima a tutto il sito" : CAPANNE[voce]; }

const chiaveAvviso = (voce) => voce === "sito" ? "avviso_sito" : "avviso_capanna";

async function elencoAvvisi(c) {
  const chiavi = ["sito", ...Object.keys(CAPANNE)], letti = await leggiFile(c.env, chiavi.map(RACCOLTE.avvisi.percorso));
  return pagina(c, "Avvisi", html`
    <h1>Avvisi</h1>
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

// ------------------------------------------------------------------ testi capanne: guardiani («Chi vi accoglie») e cucina

const DOVE_GUARDIANI = "assets/img/guardiani", MAX_PERSONE = 6;

function elencoCapanne(c) {
  return pagina(c, "Testi capanne", html`
    <h1>Testi capanne</h1>
    <p class="lead">Si scrive in italiano: il resto si traduce da solo.</p>
    ${Object.entries(CAPANNE).filter(([k]) => Object.keys(partiCapanna(k)).length).map(([k, nome]) => html`
    <section><h2>${nome}</h2>
      <ul class="elenco">${Object.entries(partiCapanna(k)).map(([p, [parte, spiega]]) => html`
        <li><span class="lungo"><a href="/redazione/capanne/${k}/${p}">${parte}</a><br><span class="muted">${spiega}</span></span></li>`)}</ul>
    </section>`)}`);
}

const TESTO_CAPANNA = { righe: 10, max: 10000, barra: "grassetto corsivo elenco numeri link" };

function campiCucina(c, d, voce) {
  return html`
    <p class="dove">${CAPANNE[voce]}</p>
    ${area("Testo", "cucina", d.cucina, { ...TESTO_CAPANNA, richiesto: true, aiuto: "Una riga vuota separa i paragrafi. Le tariffe non vanno qui: hanno il loro posto più sotto nella pagina." })}
    ${traduzioni(d, "cucina", TESTO_CAPANNA)}`;
}

function bozzaCucina(f, d) {
  return { ...d, cucina: scritto(f, "cucina", 10000), ...bozzaTraduzioni(f, "cucina", 10000) };
}

function controllaCucina(d) {
  if (!d.cucina) throw new Errore("Manca il testo.");
}

function campiGuardiani(c, d, voce) {
  const opzioni = TESTO_CAPANNA, inPreparazione = JSON.stringify(d).includes("/caricato-");
  return html`
    <p class="dove">${CAPANNE[voce]}</p>
    ${inPreparazione ? html`<p class="nota">Appena pubblicata: le foto sono ancora in preparazione. Aspetta un paio di minuti e ricarica la pagina prima di modificarla.</p>` : ""}
    ${d.foto ? html`<input type="hidden" name="foto_attuale" value="${d.foto}">${fotoPresente(c, d.foto, "foto_togli")}` : ""}
    ${fotoInput(d.foto ? "Sostituisci la foto" : "Foto", "foto", "Orizzontale: sul sito si vede in formato 3:2. Anche grande, si rimpicciolisce da sola.")}
    ${campo("Descrizione della foto", "foto_alt", d.foto_alt, { aiuto: "Cosa si vede, per chi non può vederla (es. «I guardiani davanti alla capanna»). Si traduce da sola." })}
    ${area("Testo", "guardiani", d.guardiani, { ...opzioni, richiesto: true, aiuto: "Una riga vuota separa i paragrafi." })}
    ${traduzioni(d, "guardiani", opzioni)}
    <fieldset class="gruppo"><legend>Persone (facoltative)</legend>
      <small>Compaiono sotto il testo, con una piccola foto, il nome e una descrizione di poche parole.</small>
      ${(d.persone || []).map((p, i) => campiPersona(c, p, i))}
      ${campiPersona(c, {}, -1)}
    </fieldset>`;
}

// tutti i blocchi hanno gli stessi campi, così l'ordine basta per abbinarli
function campiPersona({ env }, p, i) {
  return html`
      <div class="allegato"${i < 0 ? crudo(' data-ripeti="Aggiungi un’altra persona"') : ""}>
        ${p.foto ? html`<div class="foto foto--persona"><img src="${env.SITO + p.foto}" alt="" loading="lazy"></div>` : ""}
        ${campo(i < 0 ? "Aggiungi: nome" : "Nome", "persona_nome", p.nome, { max: 100 })}
        <input type="hidden" name="persona_attuale" value="${p.foto || ""}">
        ${campo("Descrizione", "persona_ruolo", p.ruolo, { max: 150, aiuto: i < 0 ? "Es. «Guardiana» o «In capanna con Lele». Si traduce da sola." : "" })}
        ${fotoInput(p.foto ? "Sostituisci la foto" : "Foto", "persona_foto", p.foto ? "" : "Con il viso ben visibile: sul sito è molto piccola.")}
        ${i < 0 ? "" : html`<label class="spunta"><input type="checkbox" name="persona_togli" value="${i}"> Togli questa persona</label>`}
      </div>`;
}

// persone scritte nel modulo, senza quelle tolte e senza i blocchi lasciati vuoti
function personeScritte(f) {
  const ruoli = f.getAll("persona_ruolo"), attuali = f.getAll("persona_attuale"), foto = f.getAll("persona_foto"), togli = f.getAll("persona_togli");
  return f.getAll("persona_nome").map((nome, i) => ({
    nome: testo(nome, 100), ruolo: testo(ruoli[i], 150), attuale: attuali[i] || "", file: foto[i] instanceof File && foto[i].size ? foto[i] : null, via: togli.includes(String(i)),
  })).filter((p) => !p.via && (p.nome || p.ruolo || p.attuale || p.file));
}

function bozzaGuardiani(f, d) {
  const vecchie = d.persone || [];
  const persone = personeScritte(f).map((p) => {
    // il nome serve se intanto il workflow ha dato alla foto il suo nome definitivo
    const prima = p.attuale ? vecchie.find((v) => v.foto === p.attuale) || vecchie.find((v) => v.nome === p.nome) : null;
    return { ...prima, nome: p.nome, ruolo: p.ruolo };
  });
  const nuovo = { ...d, foto: f.get("foto_togli") ? "" : d.foto, foto_alt: testo(f.get("foto_alt"), 200), guardiani: scritto(f, "guardiani", 10000), ...bozzaTraduzioni(f, "guardiani", 10000), persone };
  for (const k of ["foto", "foto_alt", "persone"]) if (!nuovo[k] || !nuovo[k].length) delete nuovo[k];
  return nuovo;
}

function controllaGuardiani(d) {
  if (!d.guardiani) throw new Errore("Manca il testo.");
  const persone = d.persone || [];
  if (persone.length > MAX_PERSONE) throw new Errore(`Al massimo ${MAX_PERSONE} persone per capanna.`);
  if (persone.some((p) => !p.nome)) throw new Errore("Scrivi il nome di ogni persona.");
}

async function caricaGuardiani(f, d) {
  const caricati = [], aggiungi = async (file) => { const p = await prepara(file, DOVE_GUARDIANI, FOTO); caricati.push(p); return p.percorso; };
  const [principale] = scelti(f, "foto");
  if (principale) d = { ...d, foto: await aggiungi(principale) };
  for (const [i, p] of personeScritte(f).entries()) {
    if (p.file) d.persone[i].foto = await aggiungi(p.file);
    if (!d.persone[i].foto) throw new Errore(`Manca la foto di «${p.nome}».`);
  }
  return [d, caricati];
}

// le sezioni come le farà hut_extra() in scripts/redesign/pagine_capanne.py
function anteprimaCucina(f) {
  const t = scritto(f, "cucina", 10000);
  return html`
<section class="section"><div class="container hut-life"><div class="hut-cuisine stack">
<p class="small">Anteprima: non è ancora pubblicato.</p>
<h2 class="h2">La cucina</h2>
<div class="prose">${t ? crudo(markdown(t)) : html`<p>Manca il testo.</p>`}</div>
</div></div></section>`;
}

async function anteprimaGuardiani(f, mostrabile) {
  const sulSito = (src) => /^assets\/img\/guardiani\/[\w.-]+$/.test(src || "") ? src : "";
  const [principale] = scelti(f, "foto"), t = scritto(f, "guardiani", 10000);
  const foto = principale ? await mostrabile(principale) : f.get("foto_togli") ? "" : sulSito(f.get("foto_attuale")), persone = [];
  for (const p of personeScritte(f)) persone.push({ ...p, foto: p.file ? await mostrabile(p.file) : sulSito(p.attuale) });
  return html`
<section class="section"><div class="container hut-life"><div class="hut-team">
<p class="small">Anteprima: non è ancora pubblicato.</p>
<h2 class="h2">Chi vi accoglie</h2>
<div class="hut-team-body">
${foto ? html`<figure><img src="${foto}" alt="${f.get("foto_alt")}"></figure>` : ""}
<div><div class="prose">${t ? crudo(markdown(t)) : html`<p>Manca il testo.</p>`}</div>
${persone.length ? html`<div class="members">${persone.map((p) => html`<div class="member"><div class="member-photo">${p.foto ? html`<img src="${p.foto}" alt="">` : ""}</div><div class="member-body"><strong>${p.nome || "Manca il nome"}</strong><span>${p.ruolo}</span></div></div>`)}</div>` : ""}
</div></div></div></div></section>`;
}

// ------------------------------------------------------------------ persone sul sito: comitato, dicasteri, capigita

// i file di data/persone/ (comitato() e organizzazione() in scripts/redesign/pagine_sezione.py); i dicasteri nello stesso ordine
const GRUPPI = {
  comitato: "Comitato", infrastruttura: "Dicastero infrastruttura", "sport-di-montagna": "Dicastero sport di montagna",
  giovani: "Dicastero giovani", senior: "Dicastero senior", comunicazione: "Dicastero comunicazione",
};
// come RUOLI_CAPIGITA in pagine_sezione.py (le chiavi sono i filtri della pagina capigita.html)
const RUOLI_CAPIGITA = [["estivo", "Estivo"], ["invernale", "Invernale"], ["arrampicata", "Arrampicata"], ["escursionismo", "Escursionismo"],
  ["seniori", "Seniori"], ["aiuto", "Aiuto capogita"], ["soccorso", "Soccorso alpino"]];
// le foto caricate: scripts/prepara_persone.py ne fa ritratti 240×280 nella cartella del gruppo
const DOVE_PERSONE = "assets/img/persone/caricate", MAX_MEMBRI = 20, MAX_PRESENTAZIONE = 500;
const SCRITTO = Symbol("persona scritta nel modulo");
const inPreparazione = (d) => JSON.stringify(d).includes("/caricate/") ? html`<p class="nota">Appena pubblicato: le foto sono ancora in preparazione. Aspetta un paio di minuti e ricarica la pagina prima di modificarlo.</p>` : "";
const ritratto = ({ env }, src) => src ? html`<div class="foto foto--persona"><img src="${env.SITO + src}" alt="" loading="lazy"></div>` : "";

// come slug_nome() in scripts/redesign/comune.py
const slugNome = (nome) => nome.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const FILE_SCHEDE = "data/persone.json", FILE_CAPIGITA = "data/capigita.json", fileGruppo = (k) => `data/persone/${k}.json`;

// le schede e chi fa cosa, in una richiesta sola: { schede, gruppi: [{ percorso, nome, via, sha, dati, righe }] }; righe = { nome, ruolo… }
async function leggiSito(c) {
  const chiavi = Object.keys(GRUPPI), [schede, capigita, ...file] = await leggiFile(c.env, [FILE_SCHEDE, FILE_CAPIGITA, ...chiavi.map(fileGruppo)]);
  if (!schede || !capigita || file.some((f) => !f)) throw new Errore("Manca un file delle persone nel sito: riprova tra qualche minuto.", 503);
  c.sito = {
    schede: schede.dati.persone, sha: schede.sha, dati: schede.dati,
    gruppi: [...chiavi.map((k, i) => ({ percorso: fileGruppo(k), nome: GRUPPI[k], via: `/gestione/persone-sito/${k}`, r: RACCOLTE.persone, ...file[i], righe: file[i].dati.persone })),
      { percorso: FILE_CAPIGITA, nome: "Capigita", via: "/gestione/persone-sito/capigita", r: RACCOLTE.capigita, ...capigita, righe: capigita.dati.capigita }],
  };
  return c.sito;
}
const doveCompare = (c, nome) => c.sito.gruppi.filter((g) => g.righe.some((p) => p.nome === nome));

async function elencoPersone(c) {
  const capanne = Object.keys(CAPANNE), [{ schede, gruppi }, contatti, capigita, { results }] = await Promise.all([leggiSito(c), leggiFile(c.env, capanne.map((k) => `data/testi/contatti/${k}.json`)),
    chiaviCapigita(c.env), c.env.DB.prepare("SELECT nome FROM monitori WHERE attivo = 1 AND capanna = '' ORDER BY nome COLLATE NOCASE").all()]);
  // chi entra nell'area ma non conta come capogita (SOLO_CAPIGITA in comune.js): qui si vede se ne manca uno
  const altri = capigita ? results.filter((p) => !capigita.has(chiave(p.nome))) : [];
  const guardiani = contatti.reduce((n, f) => n + (f?.dati.nomi.length || 0), 0), quante = (n) => n === 1 ? "1 persona" : `${n} persone`;
  return pagina(c, "Persone sul sito", html`
    <h1>Persone sul sito</h1>
    <p class="lead">Foto e presentazione sono in «Persone», i ruoli nei gruppi.</p>
    <section><h2>Persone</h2>
      <ul class="elenco"><li><a href="/gestione/persone-sito/persone">Tutte le persone</a> <span class="muted">${quante(schede.length)}</span></li></ul>
    </section>
    <section><h2>La sezione</h2>
      <ul class="elenco">${gruppi.map((g) => html`
        <li><a href="${g.via}">${g.nome}</a> <span class="muted">${quante(g.righe.filter((p) => p.nome).length)}</span></li>`)}</ul>
    </section>
    <section><h2>Capanne</h2>
      <ul class="elenco"><li><a href="/gestione/persone-sito/guardiani">Guardiani</a> <span class="muted">${guardiani === 1 ? "1 guardiano" : `${guardiani} guardiani`}</span></li></ul>
    </section>
    ${altri.length ? html`<section id="non-capigita"><h2>Non capigita</h2>
      <div><p>Hanno accesso all’area, ma non vedono gite, tasse, spese e proposte: non sono in Capigita e non conducono gite del programma. Se qualcuno lo è, aggiungilo in <a href="/gestione/persone-sito/capigita">Capigita</a>: vale circa un’ora dopo.</p>
      <details class="voce"><summary><strong>Mostra l’elenco</strong> <span class="muted">${quante(altri.length)}</span></summary>
        <ul class="elenco">${altri.map((p) => { const dove = gruppi.filter((g) => g.righe.some((x) => x.nome && chiave(x.nome) === chiave(p.nome))); return html`<li>${p.nome}${dove.length ? html` <span class="muted">${dove.map((g) => g.nome).join(" · ")}</span>` : ""}</li>`; })}</ul>
      </details></div>
    </section>` : ""}`);
}

// ---------------- le schede: nome, foto e presentazione di ognuno

const trovaScheda = (d, voce) => d.persone.find((p) => slugNome(p.nome) === voce);

async function elencoSchede(c) {
  const [{ schede }, { results }] = await Promise.all([leggiSito(c), c.env.DB.prepare("SELECT nome FROM monitori WHERE attivo = 1 AND capanna = ''").all()]);
  const conAccesso = new Set(results.map((r) => chiave(r.nome)));
  const senza = c.env.DEMO === "1" ? [] : schede.filter((p) => !conAccesso.has(chiave(p.nome)) && doveCompare(c, p.nome).length).map((p) => p.nome);
  return pagina(c, "Persone", html`
    <h1>Persone</h1>
    <p class="lead">Foto e presentazione le può cambiare anche ognuno da sé, in «Impostazioni».</p>
    ${senza.length ? html`<p class="nota">Non trovano il loro profilo in «Impostazioni», perché nessun accesso all’area ha il loro nome: ${senza.join(", ")}. Si aggiungono o si correggono in <a href="/gestione/persone">Accesso e ruoli</a>, con il nome scritto come qui.</p>` : ""}
    <p><a class="bottone primario" href="/gestione/persone-sito/persone/nuova">Aggiungi una persona</a></p>
    <ul class="elenco">${schede.map((p) => html`
      <li><span class="lungo"><a href="/gestione/persone-sito/persone/${slugNome(p.nome)}">${p.nome}</a><br><span class="muted">${
        doveCompare(c, p.nome).map((g) => g.nome).join(" · ") || "Non compare sul sito"}</span></span>
        <span class="muted">${[p.foto ? "" : "senza foto", p.presentazione ? "presentazione" : ""].filter(Boolean).join(" · ")}</span></li>`)}</ul>`);
}

function campiScheda(c, d, voce) {
  const p = d[SCRITTO] || (voce !== "nuova" && trovaScheda(d, voce)) || {}, prima = voce !== "nuova" && trovaScheda(c.sito.dati, voce), dove = prima ? doveCompare(c, prima.nome) : [];
  return html`
    ${inPreparazione(p)}
    ${voce === "nuova" ? html`<p class="muted">Dopo averla aggiunta, scegli il suo ruolo in Comitato, nel dicastero o in Capigita.</p>` : html`<p>${dove.length ? html`Compare in: ${dove.map((g, i) => html`${i ? ", " : ""}<a href="${g.via}">${g.nome}</a>`)}.` : "Non compare sul sito: scegli il suo ruolo in Comitato, in un dicastero o in Capigita."}</p>`}
    ${campo("Nome e cognome", "nome", p.nome, { max: 100, richiesto: true, aiuto: voce === "nuova" ? "" : "Se lo cambi, cambia in tutti i gruppi. Correggilo anche in «Accesso e ruoli», altrimenti la persona non trova più il suo profilo." })}
    ${campiProfilo(c, p.foto, p.presentazione)}`;
}

// foto e presentazione, uguali per l'amministrazione e per la persona stessa (profilo())
function campiProfilo(c, foto, presentazione) {
  return html`
    ${foto && !foto.includes("/caricate/") ? ritratto(c, foto) : ""}
    ${foto ? html`<label class="spunta"><input type="checkbox" name="senza_foto" value="1"> Togli la foto</label>` : ""}
    ${fotoInput(foto ? "Sostituisci la foto" : "Foto", "foto", "Con il viso ben visibile: viene ritagliata in verticale (6:7), con il viso in alto al centro. Senza foto si vedono le iniziali.")}
    ${area("Presentazione (facoltativa)", "presentazione", presentazione, { righe: 4, max: MAX_PRESENTAZIONE, aiuto: "Una o due frasi: sul sito si aprono toccando la foto. Restano in italiano anche nelle pagine tradotte." })}`;
}

// scrive nella scheda foto (già caricata) e presentazione del modulo
function scriviProfilo(f, p, nuova) {
  const presentazione = testo(f.get("presentazione"), MAX_PRESENTAZIONE);
  if (presentazione) p.presentazione = presentazione; else delete p.presentazione;
  if (nuova) p.foto = nuova.percorso; else if (f.get("senza_foto")) delete p.foto;
}

function bozzaScheda(f, d, voce) {
  const prima = (voce !== "nuova" && trovaScheda(d, voce)) || {}, p = { ...prima, nome: testo(f.get("nome"), 100) };
  scriviProfilo(f, p);
  return Object.defineProperty({ ...d, persone: [...d.persone.filter((x) => x !== prima), p].sort(perCognome) }, SCRITTO, { value: p });
}

function controllaScheda(d) {
  const p = d[SCRITTO];
  if (!slugNome(p.nome)) throw new Errore("Scrivi nome e cognome.");
  if (d.persone.some((x) => x !== p && (chiave(x.nome) === chiave(p.nome) || slugNome(x.nome) === slugNome(p.nome)))) throw new Errore(`C’è già una scheda per ${p.nome}.`);
}

async function caricaScheda(f, d) {
  const [file] = scelti(f, "foto");
  if (!file) return [d, []];
  // structuredClone ha perso il segno: la persona si ritrova dal nome, che è unico
  const nuova = await prepara(file, DOVE_PERSONE, FOTO);
  d.persone.find((x) => x.nome === testo(f.get("nome"), 100)).foto = nuova.percorso;
  return [d, [nuova]];
}

// nome cambiato: cambia anche dove la persona è richiamata, nello stesso commit
function rinomina(c, d, voce) {
  const prima = voce !== "nuova" && trovaScheda(c.sito.dati, voce), nome = d[SCRITTO].nome;
  if (!prima || prima.nome === nome) return [];
  return doveCompare(c, prima.nome).map((g) => {
    for (const p of g.righe) if (p.nome === prima.nome) p.nome = nome;
    if (g.percorso === FILE_CAPIGITA) g.righe.sort(perCognome);
    return { percorso: g.percorso, sha: g.sha, testo: scrivi(g.r, g.dati) };
  });
}

function domandaScheda(d, voce, c) {
  const p = trovaScheda(c.sito.dati, voce);
  return p && !doveCompare(c, p.nome).length && `Eliminare la scheda di ${p.nome}, con foto e presentazione? Non si può annullare.`;
}

function togliScheda(d, voce, c) {
  const p = trovaScheda(d, voce), dove = doveCompare(c, p.nome);
  if (dove.length) throw new Errore(`${p.nome} ha ancora un ruolo in: ${dove.map((g) => g.nome).join(", ")}. Toglilo prima da lì.`, 409);
  return { ...d, persone: d.persone.filter((x) => x !== p) };
}

// menu con le persone; quelle da escludere non si propongono
const scegliPersona = (c, etichetta, nome, valore, { vuoto, richiesto = false, escluse = [] }) => html`
  <label>${etichetta} <select name="${nome}"${acceso(richiesto, "required")}><option value="">${vuoto}</option>${c.sito.schede.filter((p) => !escluse.includes(p.nome)).map((p) => html`<option value="${p.nome}"${acceso(p.nome === valore, "selected")}>${p.nome}</option>`)}</select></label>`;
const NUOVA_SCHEDA = html`<p class="muted">Manca qualcuno? <a href="/gestione/persone-sito/persone/nuova">Aggiungi prima la persona</a>. Foto e presentazione si cambiano nella sua scheda, in <a href="/gestione/persone-sito/persone">Persone</a>.</p>`;
function controllaNomi(righe, c) {
  const sconosciuta = righe.find((p) => p.nome && !c.sito.schede.some((x) => x.nome === p.nome));
  if (sconosciuta) throw new Errore(`Non c’è una scheda per ${sconosciuta.nome}: forse è stata appena rinominata o eliminata.`);
}

// ---------------- comitato e dicasteri: chi ha quale ruolo, tutto il gruppo in un modulo

function campiGruppo(c, d, voce) {
  const dicastero = voce !== "comitato", opzioni = { righe: 5, max: 1500 };
  return html`
    ${inPreparazione(d)}
    ${dicastero ? html`${area("Cosa fa il dicastero", "testo", d.testo, { ...opzioni, richiesto: true, aiuto: "Testo semplice, senza formattazione. Si traduce da solo." })}
    ${traduzioni(d, "testo", opzioni)}` : ""}
    <fieldset class="gruppo"><legend>Persone e ruoli</legend>
      <small>Nell’ordine della pagina: per spostare una persona cambia il suo numero.</small>
      ${(d.persone || []).map((p, i) => campiMembro(c, p, i, dicastero))}
      ${campiMembro(c, {}, -1, dicastero)}
    </fieldset>
    ${NUOVA_SCHEDA}`;
}

// tutti i blocchi hanno gli stessi campi, così l'ordine basta per abbinarli; le caselle portano il numero del blocco
function campiMembro(c, p, i, dicastero) {
  return html`
      <div class="allegato"${i < 0 ? crudo(' data-ripeti="Aggiungi un altro ruolo"') : ""}>
        ${scegliPersona(c, i < 0 ? "Aggiungi: persona" : "Persona", "membro_nome", p.nome, { vuoto: dicastero ? "Da definire" : "Scegli…" })}
        <input type="hidden" name="membro_n" value="${i < 0 ? "" : i}">
        ${campo("Ruolo", "membro_ruolo", p.ruolo, { max: 150, aiuto: i < 0 ? "Es. «Responsabile sentieri» o «Ispettore Capanna Adula». Si traduce da solo." : "" })}
        ${campo("Posizione", "membro_posizione", i < 0 ? "" : String(i + 1), { tipo: "number", aiuto: i < 0 ? "Vuoto: in fondo." : "" })}
        ${i < 0 ? "" : html`<label class="spunta"><input type="checkbox" name="membro_togli" value="${i}"> Togli dal gruppo</label>`}
      </div>`;
}

// righe del modulo, nell'ordine
function membriScritti(f) {
  const nomi = f.getAll("membro_nome"), numeri = f.getAll("membro_n"), ruoli = f.getAll("membro_ruolo"), posizioni = f.getAll("membro_posizione"), togli = f.getAll("membro_togli");
  return nomi.map((nome, riga) => {
    const n = numeri[riga] || "", pos = Number.parseInt(posizioni[riga], 10);
    return { n, nome: testo(nome, 100), ruolo: testo(ruoli[riga], 150), posizione: Number.isFinite(pos) ? pos : Infinity, via: n !== "" && togli.includes(n) };
  }).filter((m) => !m.via && (m.n !== "" || m.nome || m.ruolo));
}

function bozzaGruppo(f, d) {
  const vecchie = d.persone || [];
  // le traduzioni restano, se il ruolo cambia scripts/traduci.py lo ritraduce; sort() lascia nell'ordine del modulo i numeri uguali
  const persone = membriScritti(f).sort((a, b) => a.posizione === b.posizione ? 0 : a.posizione - b.posizione)
    .map((m) => ({ ...(m.n !== "" && vecchie[Number(m.n)]), nome: m.nome, ruolo: m.ruolo }));
  const nuovo = { ...d, persone };
  if ("testo" in d || f.has("testo")) Object.assign(nuovo, { testo: scritto(f, "testo", 1500), ...bozzaTraduzioni(f, "testo", 1500) });
  return nuovo;
}

function controllaGruppo(d, voce, c) {
  if (voce !== "comitato" && !d.testo) throw new Errore("Manca il testo del dicastero.");
  if (!d.persone.length) throw new Errore("Serve almeno una persona.");
  if (d.persone.length > MAX_MEMBRI) throw new Errore(`Al massimo ${MAX_MEMBRI} persone.`);
  if (d.persone.some((p) => !p.ruolo)) throw new Errore("Scrivi il ruolo di ogni persona.");
  if (voce === "comitato" && d.persone.some((p) => !p.nome)) throw new Errore("Scegli la persona per ogni ruolo.");
  controllaNomi(d.persone, c);
}

// ---------------- capigita: uno per uno, tutti nello stesso file

const trovaCapogita = (d, voce) => d.capigita.find((p) => slugNome(p.nome) === voce);
const perCognome = (a, b) => a.nome.split(" ").at(-1).localeCompare(b.nome.split(" ").at(-1), "it") || a.nome.localeCompare(b.nome, "it");   // come scripts/capigita.py

function domandaCapogita(d, voce) {
  const p = trovaCapogita(d, voce);
  return p && `Togliere ${p.nome} dall’elenco dei capigita? La sua scheda resta in «Persone».`;
}

function togliCapogita(d, voce) {
  return { ...d, capigita: d.capigita.filter((p) => slugNome(p.nome) !== voce) };
}

async function elencoCapigita(c) {
  await leggiSito(c);
  const capi = c.sito.gruppi.at(-1).righe, nomi = Object.fromEntries(RUOLI_CAPIGITA);
  return pagina(c, "Capigita", html`
    <h1>Capigita</h1>
    <p class="lead">${capi.length} capigita. Foto e presentazione sono in <a href="/gestione/persone-sito/persone">Persone</a>.</p>
    <p><a class="bottone primario" href="/gestione/persone-sito/capigita/nuova">Aggiungi un capogita</a></p>
    <ul class="elenco">${capi.map((p) => html`
      <li><span class="lungo"><a href="/gestione/persone-sito/capigita/${slugNome(p.nome)}">${p.nome}</a><br><span class="muted">${
        p.ruoli.map((r) => nomi[r] || r).join(" · ") || "Nessun ruolo"}${p.dal ? ` · dal ${p.dal}` : ""}</span></span></li>`)}</ul>`);
}

function campiCapogita(c, d, voce) {
  const p = d[SCRITTO] || (voce !== "nuova" && trovaCapogita(d, voce)) || { ruoli: [] }, anno = new Date().getFullYear();
  return html`
    ${voce === "nuova" ? html`${scegliPersona(c, "Persona", "nome", p.nome, { vuoto: "Scegli…", richiesto: true, escluse: c.sito.gruppi.at(-1).righe.map((x) => x.nome) })}${NUOVA_SCHEDA}`
      : html`<p><a href="/gestione/persone-sito/persone/${voce}">Apri la scheda con foto e presentazione</a></p>`}
    <label>Capogita dal <input type="number" name="dal" min="1950" max="${anno + 1}" value="${p.dal || ""}"><small>Anno. I capigita dell’anno in corso sono segnati «Nuovo».</small></label>
    <fieldset class="scegli"><legend>Ruoli</legend>${RUOLI_CAPIGITA.map(([k, nome]) => html`
      <label class="spunta"><input type="checkbox" name="ruoli" value="${k}"${acceso(p.ruoli.includes(k), "checked")}> <span>${nome}</span></label>`)}
    </fieldset>`;
}

function bozzaCapogita(f, d, voce) {
  const prima = (voce !== "nuova" && trovaCapogita(d, voce)) || {}, dal = Number.parseInt(f.get("dal"), 10);
  const p = { ...prima, nome: prima.nome || testo(f.get("nome"), 100), dal: Number.isFinite(dal) ? dal : null, ruoli: RUOLI_CAPIGITA.map(([k]) => k).filter((k) => f.getAll("ruoli").includes(k)) };
  return Object.defineProperty({ ...d, capigita: [...d.capigita.filter((x) => x !== prima), p].sort(perCognome) }, SCRITTO, { value: p });
}

function controllaCapogita(d, voce, c) {
  const p = d[SCRITTO], anno = new Date().getFullYear();
  if (!p.nome) throw new Errore("Scegli la persona.");
  controllaNomi([p], c);
  if (p.dal !== null && (p.dal < 1950 || p.dal > anno + 1)) throw new Errore("L’anno «Capogita dal» non va bene.");
  if (d.capigita.some((x) => x !== p && x.nome === p.nome)) throw new Errore(`${p.nome} è già tra i capigita.`);
}

// ---------------- il proprio profilo: ognuno cambia foto e presentazione della sua scheda

// la scheda della persona collegata, trovata per nome come nelle gite, e i gruppi in cui compare; null se non è sul sito
async function miaScheda(c) {
  const { schede } = await leggiSito(c), scheda = schede.find((p) => chiave(p.nome) === chiave(c.io.nome)), dove = scheda ? doveCompare(c, scheda.nome) : [];
  return dove.length ? { scheda, dove: dove.map((g) => g.nome).join(", ") } : null;
}

// in «Le mie impostazioni», solo per chi è sul sito; se GitHub non risponde il resto della pagina si apre lo stesso
export async function sezioneProfilo(c) {
  const mia = await miaScheda(c).catch((e) => console.log("profilo", e.message));
  if (!mia) return "";
  const manca = [mia.scheda.foto ? "" : "la foto", mia.scheda.presentazione ? "" : "la presentazione"].filter(Boolean);
  return html`<section id="profilo"><h2>Il mio profilo sul sito</h2>
      <p>Appari in: ${mia.dove}.${manca.length ? ` Per ora ${manca.length > 1 ? "mancano" : "manca"} ${manca.join(" e ")}.` : ""}</p>
      <p><a class="bottone" href="/impostazioni/profilo">Cambia foto e presentazione</a></p>
    </section>`;
}

export async function profilo(c) {
  const mia = await miaScheda(c);
  if (!mia) throw new Errore("Il tuo nome non è nelle pagine Comitato, Organizzazione o Capigita del sito. Se dovrebbe esserci, scrivi all’amministrazione.", 404);
  if (c.request.method === "GET") return mostraProfilo(c, mia, mia.scheda.presentazione);
  const f = await modulo(c, MAX_INVIO);
  try {
    await salvaProfilo(c, mia, f);
  } catch (e) {
    if (!(e instanceof Errore)) throw e;
    return mostraProfilo(c, mia, testo(f.get("presentazione"), MAX_PRESENTAZIONE), `${e.message}${scelti(f, "foto").length ? " La foto va scelta di nuovo." : ""}`, e.stato);
  }
  return vai("/impostazioni?ok=profilo");
}

async function salvaProfilo(c, mia, f) {
  const [file] = scelti(f, "foto"), nuova = file && await prepara(file, DOVE_PERSONE, FOTO);
  for (let prova = 1; mia; prova++) {
    const prima = JSON.stringify(mia.scheda);
    scriviProfilo(f, mia.scheda, nuova);
    if (JSON.stringify(mia.scheda) === prima) return;
    try {
      await salva(c.env, { percorso: FILE_SCHEDE, sha: c.sito.sha, testo: scrivi(RACCOLTE.schede, c.sito.dati), caricati: nuova ? [nuova] : [], messaggio: "Redazione: aggiornato un profilo" });
      return annota(c, c.io.id, c.io.nome, "Aggiornato il proprio profilo sul sito");
    } catch (e) {
      // nello stesso file ci sono tutti gli altri: se l'ha cambiato qualcun altro si rilegge e si rimette solo il proprio
      if (!(e instanceof Cambiato) || prova === 3) throw e;
      mia = await miaScheda(c);
    }
  }
  throw new Errore("Nel frattempo il tuo nome è stato tolto dal sito.", 409);
}

function mostraProfilo(c, { scheda, dove }, presentazione, errore = "", stato = 200) {
  return pagina(c, "Il mio profilo sul sito", html`
    <h1>Il mio profilo sul sito</h1>
    <p class="lead">Appari in: ${dove}. Le modifiche si vedono in pochi minuti.</p>
    ${errore ? html`<p class="errore" role="alert">${errore}</p>` : ""}
    <form class="redazione" method="post" enctype="multipart/form-data"${errore ? crudo(" data-cambiato") : ""}>
      ${(scheda.foto || "").includes("/caricate/") ? html`<p class="nota">La tua foto nuova è in preparazione: sul sito arriva tra un paio di minuti.</p>` : ""}
      ${campiProfilo(c, scheda.foto, presentazione)}
      <p class="muted">Nome, ruolo e gruppi li cambia l’amministrazione.</p>
      <div class="azioni"><button class="primario">Pubblica</button><a href="/impostazioni">Annulla</a></div>
    </form>`, stato, { script: SCRIPT, stile: STILE });
}

// ---------------- contatti delle capanne: «Senti il guardiano prima di partire»

// come ETICHETTE_CONTATTI e TIPI_RECAPITO in scripts/redesign/pagine_capanne.py, che le traduce
const ETICHETTE = ["Guardiano", "Guardiana", "Guardiani", "Responsabile"];
const TIPI_RECAPITO = ["Telefono capanna", "Telefono", "Cellulare", "Prenotazioni", "E-mail"];
const MAX_RECAPITI = 8;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i, TELEFONO = /^\+?[0-9 ().\/-]{6,25}$/;

async function elencoContatti(c) {
  const chiavi = Object.keys(CAPANNE), file = await leggiFile(c.env, chiavi.map((k) => `data/testi/contatti/${k}.json`));
  return pagina(c, "Guardiani", html`
    <h1>Guardiani</h1>
    <p class="lead">Il riquadro «Senti il guardiano prima di partire» di ogni capanna.</p>
    <ul class="elenco">${chiavi.map((k, i) => html`
      <li><a href="/gestione/persone-sito/guardiani/${k}">${CAPANNE[k]}</a> <span class="muted">${file[i] ? file[i].dati.nomi.join(", ") : "manca il file"}</span></li>`)}</ul>`);
}

function campiContatti(c, d, voce) {
  return html`
    <p class="lead">Il riquadro «Senti il guardiano prima di partire» sulla pagina della capanna.</p>
    ${scelta("Chi sono", "etichetta", d.etichetta, ETICHETTE, "La parola prima dei nomi; nelle altre lingue si traduce da sola.")}
    ${area("Nomi", "nomi", (d.nomi || []).join("\n"), { righe: 3, max: 400, richiesto: true, aiuto: "Uno per riga, come devono apparire. Sul sito diventano «Anna e Paolo»." })}
    <fieldset class="gruppo"><legend>Telefoni ed e-mail</legend>
      <small>Nell’ordine della pagina: per spostarne uno cambia il suo numero. I telefoni si toccano per chiamare, le e-mail per scrivere. La prima e-mail @casticino.ch è anche quella della capanna nella rubrica della pagina Sede.</small>
      ${(d.recapiti || []).map((r, i) => campiRecapito(r, i))}
      ${campiRecapito({}, -1)}
    </fieldset>`;
}

function campiRecapito(r, i) {
  return html`
      <div class="allegato"${i < 0 ? crudo(' data-ripeti="Aggiungi un altro recapito"') : ""}>
        ${scelta(i < 0 ? "Aggiungi: tipo" : "Tipo", "recapito_tipo", r.tipo || "Telefono", TIPI_RECAPITO)}
        ${campo("Numero o e-mail", "recapito_valore", r.valore, { max: 100, aiuto: i < 0 ? "Es. «+41 91 867 15 44» o «capanna@casticino.ch»." : "" })}
        <input type="hidden" name="recapito_n" value="${i < 0 ? "" : i}">
        ${campo("Nota (facoltativa)", "recapito_nota", r.nota, { max: 100, aiuto: i < 0 ? "Tra parentesi dopo il numero, es. «da metà giugno a metà ottobre». Si traduce da sola." : "" })}
        ${campo("Posizione", "recapito_posizione", i < 0 ? "" : String(i + 1), { tipo: "number", aiuto: i < 0 ? "Vuoto: in fondo." : "" })}
        ${i < 0 ? "" : html`<label class="spunta"><input type="checkbox" name="recapito_togli" value="${i}"> Togli questo recapito</label>`}
      </div>`;
}

function bozzaContatti(f, d) {
  const tipi = f.getAll("recapito_tipo"), valori = f.getAll("recapito_valore"), note = f.getAll("recapito_nota"), numeri = f.getAll("recapito_n");
  const posizioni = f.getAll("recapito_posizione"), togli = f.getAll("recapito_togli"), vecchi = d.recapiti || [];
  const recapiti = valori.map((v, riga) => {
    const n = numeri[riga] || "", pos = Number.parseInt(posizioni[riga], 10);
    // la nota tiene le sue traduzioni: scripts/traduci.py le rifà se cambia l'italiano
    const r = { ...(n !== "" && vecchi[Number(n)]), tipo: testo(tipi[riga], 40), valore: testo(v, 100), nota: testo(note[riga], 100) };
    if (!r.nota) delete r.nota;
    return { r, via: n !== "" && togli.includes(n), vuoto: !r.valore && !r.nota && n === "", ordine: [Number.isFinite(pos) ? pos : Infinity, riga] };
  }).filter((x) => !x.via && !x.vuoto).sort((a, b) => a.ordine[0] - b.ordine[0] || a.ordine[1] - b.ordine[1]).map((x) => x.r);
  const nomi = scritto(f, "nomi", 400).split("\n").map((n) => testo(n, 100)).filter(Boolean);
  return { ...d, etichetta: testo(f.get("etichetta"), 40), nomi, recapiti };
}

function controllaContatti(d) {
  if (!ETICHETTE.includes(d.etichetta)) throw new Errore("Scegli chi sono.");
  if (!d.nomi.length) throw new Errore("Scrivi almeno un nome.");
  if (!d.recapiti.length) throw new Errore("Serve almeno un telefono o un’e-mail.");
  if (d.recapiti.length > MAX_RECAPITI) throw new Errore(`Al massimo ${MAX_RECAPITI} recapiti.`);
  for (const r of d.recapiti) {
    if (!TIPI_RECAPITO.includes(r.tipo)) throw new Errore("Scegli il tipo di ogni recapito.");
    if (!r.valore) throw new Errore(`Manca il numero o l’e-mail di «${r.tipo}».`);
    const email = r.valore.includes("@");
    if (email ? !EMAIL.test(r.valore) : !TELEFONO.test(r.valore) || r.valore.replace(/\D/g, "").length < 6) throw new Errore(`«${r.valore}» non sembra ${email ? "un’e-mail" : "un numero di telefono"} valido.`);
    if (r.tipo === "E-mail" && !email) throw new Errore(`«${r.valore}» è segnato come e-mail ma non lo è.`);
    if (["Telefono capanna", "Telefono", "Cellulare"].includes(r.tipo) && email) throw new Errore(`«${r.valore}» è segnato come telefono ma è un’e-mail.`);
  }
}

// ------------------------------------------------------------------ anteprima

// la pagina come la farà il sito (news_article() in scripts/redesign/pagine_media.py), con il suo foglio di stile
async function anteprima(c) {
  const { env } = c, f = await modulo(c, MAX_INVIO), news = f.get("sezione") === "news" && !c.io.capanna, sito = new URL(env.SITO).origin;
  const mostrabile = async (file) => { const { tipo, contenuto } = await apri(file, FOTO); return `data:${MIME[tipo]};base64,${base64(contenuto)}`; };
  const nuove = {};
  for (const [i, file] of scelti(f, "foto_testo").entries()) nuove[`foto-nuova-${i + 1}`] = await mostrabile(file);
  const [principale] = scelti(f, "image"), attuale = f.get("image_togli") ? "" : testo(f.get("image_attuale"), 300);
  const foto = principale ? await mostrabile(principale) : /^assets\/img\/news\/[\w./-]+$/.test(attuale) ? attuale : "";
  const data = testo(f.get("date"), 16).slice(0, 10);
  const giorno = dataValida(data) ? new Intl.DateTimeFormat("it-CH", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${data}T00:00:00Z`)) : "";
  const vecchi = f.getAll("allegato"), allegati = [...f.getAll("allegato_titolo").filter((_, i) => !f.getAll("allegato_togli").includes(vecchi[i])), ...f.getAll("nuovo_titolo")];
  const scritta = scritto(f, "testo", 50000);
  const tutta = html`<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<base href="${env.SITO}"><title>Anteprima · CAS Ticino</title><link rel="stylesheet" href="assets/site.css"></head>
<body><main>${news ? html`
<section class="page-hero article-hero"><div class="container">
<p class="small">Anteprima: non è ancora pubblicato.</p>
<p class="news-meta"><time>${giorno}</time>${f.get("category") ? html`<span class="news-cat">${f.get("category")}</span>` : ""}</p>
<h1 class="article-title">${f.get("title") || "Senza titolo"}</h1>
</div></section>
<section class="section section--tight"><div class="container article${foto ? "" : " article--noimg"}">
${foto ? html`<figure class="article-figure"><img src="${foto}" alt="${f.get("alt")}"></figure>` : ""}
<div class="prose">${scritta ? crudo(markdown(scritta, (src) => nuove[src])) : html`<p>${f.get("sha") ? "Il testo resta quello che è ora sul sito." : "Manca il testo."}</p>`}${
  allegati.filter(Boolean).map((t) => html`<p><a class="file-link">${t}</a></p>`)}</div>
</div></section>` : f.get("sezione") === "cucina" ? anteprimaCucina(f) : await anteprimaGuardiani(f, mostrabile)}
</main></body></html>`;
  return new Response(tutta.s, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; style-src ${sito}; font-src ${sito}; img-src ${sito} https: data:; base-uri ${sito}; form-action 'none'; frame-ancestors 'none'`,
  } });
}
