// Area riservata: pagamenti in blocco per il cassiere. Le spese gite approvate (spese.js) e i rimborsi formazione da versare (rimborsi.js)
// diventano un file pain.001 (ISO 20022, versione svizzera SPS 2022) da caricare nell'e-banking della sezione: un ordine solo, un addebito
// per tutti. Il file non cambia niente: dopo il pagamento il cassiere torna qui e segna come versate le pratiche, con le solite e-mail.
// Nel file solo conti svizzeri o del Liechtenstein; gli altri si pagano a mano dalla pagina di ogni pratica.

import { Errore, html, crudo, pagina, modulo, vai, oggi, dataCh, dataValida, piuGiorni, franchi, registro, storia, iban4 } from "./comune.js";
import { speseDaVersare, versaSpesa, spesaPropria } from "./spese.js";
import { rimborsiDaVersare, versaRimborso, rimborsoPropria } from "./rimborsi.js";
import { CONTO } from "./tasse.js";

const NEL_FILE = "Nel file per l’e-banking";   // inizio della riga nel registro

const svizzero = (iban) => /^(CH|LI)/.test(iban);

// le pratiche da pagare, nello stesso formato; mai le proprie (chi ha le due cose insieme le lascia a un altro cassiere)
async function righe(c) {
  const { env, io } = c;
  const [spese, rimborsi] = await Promise.all([speseDaVersare(env), rimborsiDaVersare(env)]);
  const [passiS, passiR] = await Promise.all([registro(env, "spese", spese), registro(env, "rimborsi", rimborsi)]);
  return [
    ...spese.filter((x) => !spesaPropria(io, x)).map((x) => ({ chiave: `spesa-${x.id}`, tabella: "spese", x, passi: passiS.get(x.id) || [],
      e2e: `SPESA-${x.id}`, importo: x.versato, cosa: `Spese gita «${x.gita}»`, motivo: `CAS Ticino, spese gita, richiesta ${x.id}` })),
    ...rimborsi.filter((x) => !rimborsoPropria(io, x)).map((x) => ({ chiave: `rimborso-${x.id}`, tabella: "rimborsi", x, passi: passiR.get(x.id) || [],
      e2e: `RIMBORSO-${x.id}`, importo: x.contributo, cosa: `Rimborso formazione «${x.corso}»`, motivo: `CAS Ticino, rimborso formazione, domanda ${x.id}` })),
  ];
}

export async function pagamenti(c) {
  if (c.request.method !== "POST") return paginaPagamenti(c);
  const f = await modulo(c), scelte = new Set(f.getAll("scelta")), azione = f.get("azione");
  const tutte = await righe(c), sue = tutte.filter((r) => scelte.has(r.chiave));
  if (!sue.length) throw new Errore("Scegli almeno un pagamento.");
  if (azione === "file") {
    const data = f.get("data");
    if (!dataValida(data) || data < oggi()) throw new Errore("Controlla la data di esecuzione: non può essere passata.");
    const nel = sue.filter((r) => svizzero(r.x.iban));
    if (!nel.length) throw new Errore("Nessuno dei pagamenti scelti va su un conto svizzero: vanno fatti a mano.");
    const adesso = new Date().toISOString();
    await c.env.DB.batch(nel.map((r) => c.env.DB.prepare("INSERT INTO registro (tabella, riga, quando, chi, fatto) VALUES (?, ?, ?, ?, ?)")
      .bind(r.tabella, r.x.id, adesso, c.io.nome, `${NEL_FILE}, esecuzione il ${dataCh(data)}`)));
    return new Response(pain001(nel, data), { headers: {
      "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename="pagamenti-cas-ticino-${oggi()}.xml"`,
    } });
  }
  if (azione !== "versati") throw new Errore("Azione non prevista.");
  let fatti = 0;
  for (const r of sue) if (await (r.tabella === "spese" ? versaSpesa(c, r.x) : versaRimborso(c, r.x))) fatti++;
  return vai(`/gestione/pagamenti?ok=${fatti === sue.length ? "pagamenti" : "pagamenti_parte"}`);
}

// il totale segue le spunte, come il file (senza JavaScript resta quello di tutti); stesso formato di franchi()
const SCRIPT = `const totale = document.getElementById("totale");
if (totale) {
  const conta = () => { totale.textContent = "Fr.\\u00a0" + ([...document.querySelectorAll("[data-centesimi]:checked")].reduce((s, x) => s + Number(x.dataset.centesimi), 0) / 100).toFixed(2); };
  document.addEventListener("change", conta);
  window.addEventListener("pageshow", conta);
}`;

async function paginaPagamenti(c) {
  const tutte = await righe(c), totale = tutte.filter((r) => svizzero(r.x.iban)).reduce((s, r) => s + r.importo, 0);
  return pagina(c, "Pagamenti", html`
    <h1>Pagamenti</h1>
    <p class="lead">Spese approvate e rimborsi verificati, in un solo file per l’e-banking.</p>
    <ol>
      <li><strong>Scarica il file</strong> con i pagamenti scelti e caricalo nell’e-banking della sezione (di solito «Importa pagamenti» o «Carica file»).</li>
      <li>Controlla e <strong>conferma l’ordine</strong> nell’e-banking.</li>
      <li>Torna qui e <strong>segna come versati</strong> gli stessi pagamenti: ogni capogita riceve la sua e-mail.</li>
    </ol>
    ${tutte.length ? html`
    <form method="post" action="/gestione/pagamenti" class="a-passi">
      <section><h2>Da versare (${tutte.length})</h2>
        <fieldset class="scegli"><legend>Pagamenti</legend>
        ${tutte.map((r) => {
          const gia = r.passi.filter((p) => p.fatto.startsWith(NEL_FILE)).at(-1);
          return html`
          <article class="comanda">
            <label class="spunta"><input type="checkbox" name="scelta" value="${r.chiave}"${svizzero(r.x.iban) ? html` data-centesimi="${r.importo}" checked` : ""}> <span><strong>${r.x.nome}: ${franchi(r.importo)}</strong><small>${r.cosa}</small></span></label>
            <p class="testo nota">IBAN: ${iban4(r.x.iban)}\n${r.x.conto}</p>
            ${!svizzero(r.x.iban) ? html`<p class="errore">Conto estero: non va nel file, pagalo a mano.</p>` : ""}
            ${gia ? html`<p class="muted">Già in un file: ${dataCh(gia.quando.slice(0, 10))}, ${gia.chi}. Controlla nell’e-banking prima di pagarlo di nuovo.</p>` : ""}
            ${storia(r.x, r.passi)}
          </article>`;
        })}
        </fieldset>
        <p class="data">Totale nel file, solo conti svizzeri: <strong id="totale" aria-live="polite">${franchi(totale)}</strong>. Dal conto ${CONTO.iban}.</p>
      </section>
      <section><h2>1. File per l’e-banking</h2><div class="file">
        <label>Data di esecuzione <input type="date" name="data" required min="${oggi()}" value="${piuGiorni(oggi(), 1)}"></label>
        <button name="azione" value="file" class="primario">Scarica il file</button>
        <p class="muted">Formato pain.001. Scaricarlo non cambia niente: le pratiche restano da versare.</p></div>
      </section>
      <section><h2>2. Dopo il pagamento</h2>
        <details class="elimina"><summary>Segna come versati i pagamenti scelti…</summary>
          <p>Solo se l’e-banking li ha già eseguiti o confermati: ogni capogita riceve un’e-mail che il pagamento è partito.</p>
          <button name="azione" value="versati">Sì, sono versati: avvisa</button>
        </details>
      </section>
    </form>` : html`<p class="muted">Niente da versare.</p>`}`, 200, { script: SCRIPT, stile: ".file{display:grid;gap:18px;justify-items:start}.file p{margin:0}" });
}

// ------------------------------------------------------------------ file pain.001

// caratteri ammessi dalle banche svizzere: latino con gli accenti; virgolette tipografiche diventano semplici, il resto un punto
const pulito = (s, max) => String(s).replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-")
  .replace(/[^\x20-\x7E -ſ]/g, ".").replace(/\s+/g, " ").trim().slice(0, max);
const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const t = (s, max) => xml(pulito(s, max));
const cifra = (centesimi) => (centesimi / 100).toFixed(2);

export function pain001(righe, data) {
  const adesso = new Date(), id = `CASTI-${adesso.toISOString().replace(/\D/g, "").slice(0, 14)}`;
  const totale = cifra(righe.reduce((s, r) => s + r.importo, 0)), iban = CONTO.iban.replace(/\s/g, "");
  // la banca della sezione: numero di clearing (IID) preso dall'IBAN
  const iid = String(Number(iban.slice(4, 9)));
  // intestatario: la prima riga di «Intestatario del conto e indirizzo»
  const nome = (r) => r.x.conto.split("\n").map((l) => l.trim()).find(Boolean) || r.x.nome;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.09">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${id}</MsgId>
      <CreDtTm>${adesso.toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${righe.length}</NbOfTxs>
      <CtrlSum>${totale}</CtrlSum>
      <InitgPty><Nm>${t(CONTO.nome, 70)}</Nm></InitgPty>
    </GrpHdr>
    <PmtInf>
      <PmtInfId>${id}-1</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <BtchBookg>true</BtchBookg>
      <NbOfTxs>${righe.length}</NbOfTxs>
      <CtrlSum>${totale}</CtrlSum>
      <ReqdExctnDt><Dt>${data}</Dt></ReqdExctnDt>
      <Dbtr><Nm>${t(CONTO.nome, 70)}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${iban}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><ClrSysMmbId><ClrSysId><Cd>CHBCC</Cd></ClrSysId><MmbId>${iid}</MmbId></ClrSysMmbId></FinInstnId></DbtrAgt>
${righe.map((r) => `      <CdtTrfTxInf>
        <PmtId><InstrId>${r.e2e}</InstrId><EndToEndId>${r.e2e}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="CHF">${cifra(r.importo)}</InstdAmt></Amt>
        <Cdtr><Nm>${t(nome(r), 70)}</Nm></Cdtr>
        <CdtrAcct><Id><IBAN>${r.x.iban}</IBAN></Id></CdtrAcct>
        <RmtInf><Ustrd>${t(r.motivo, 140)}</Ustrd></RmtInf>
      </CdtTrfTxInf>`).join("\n")}
    </PmtInf>
  </CstmrCdtTrfInitn>
</Document>
`;
}
