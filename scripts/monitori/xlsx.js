// Area riservata: un file Excel (.xlsx) piccolo, senza librerie: un foglio, intestazione in grassetto, date vere, larghezze,
// prima riga e prima colonna ferme, filtro. Un .xlsx è uno zip di file XML: qui lo zip è «senza compressione» (stored),
// che Excel, LibreOffice e openpyxl leggono senza problemi. Usato dall'export del programma gite (proposte.js).

const enc = new TextEncoder();

// ---- zip ----
const TAB = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TAB[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(file) {
  const parti = [], centrale = [];
  let pos = 0;
  for (const [nome, testo] of file) {
    const n = enc.encode(nome), d = enc.encode(testo), crc = crc32(d);
    const loc = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, 0, 2], [12, 0x21, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2], [28, 0, 2]]
      .forEach(([o, v, l]) => l === 4 ? loc.setUint32(o, v, true) : loc.setUint16(o, v, true));
    const cen = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, 0, 2], [14, 0x21, 2], [16, crc, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2],
      [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, pos, 4]].forEach(([o, v, l]) => l === 4 ? cen.setUint32(o, v, true) : cen.setUint16(o, v, true));
    parti.push(new Uint8Array(loc.buffer), n, d);
    centrale.push(new Uint8Array(cen.buffer), n);
    pos += 30 + n.length + d.length;
  }
  const lung = centrale.reduce((s, b) => s + b.length, 0), fine = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, file.length, 2], [10, file.length, 2], [12, lung, 4], [16, pos, 4], [20, 0, 2]]
    .forEach(([o, v, l]) => l === 4 ? fine.setUint32(o, v, true) : fine.setUint16(o, v, true));
  return new Blob([...parti, ...centrale, new Uint8Array(fine.buffer)]);
}

// ---- foglio ----
const xml = (s) => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const colonna = (i) => { let s = ""; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
// giorni dal 30.12.1899, come li conta Excel
const seriale = (y, m, d, h = 0, min = 0) => (Date.UTC(y, m - 1, d, h, min) - Date.UTC(1899, 11, 30)) / 864e5;

// stili: 0 normale, 1 intestazione, 2 data, 3 data e ora, 4 testo in alto, 5 testo in alto e a capo, 6 numero in alto
const STILI = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="DD.MM.YYYY"/><numFmt numFmtId="165" formatCode="DD.MM.YYYY HH:MM"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF103D49"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// colonne: [{ titolo, larghezza, a_capo }]; righe: array di celle, ognuna null, stringa, numero,
// { data: "AAAA-MM-GG" } o { ora: [anno, mese, giorno, ore, minuti] }
export function xlsx(foglio, colonne, righe) {
  const cella = (v, r, c, aCapo) => {
    const ref = `${colonna(c)}${r}`;
    if (v === null || v === undefined || v === "") return "";
    if (typeof v === "number") return `<c r="${ref}" s="6"><v>${v}</v></c>`;
    if (v.data) { const [y, m, d] = v.data.split("-").map(Number); return `<c r="${ref}" s="2"><v>${seriale(y, m, d)}</v></c>`; }
    if (v.ora) return `<c r="${ref}" s="3"><v>${seriale(...v.ora)}</v></c>`;
    return `<c r="${ref}" t="inlineStr" s="${aCapo ? 5 : 4}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const testa = `<row r="1">${colonne.map((k, c) => `<c r="${colonna(c)}1" t="inlineStr" s="1"><is><t>${xml(k.titolo)}</t></is></c>`).join("")}</row>`;
  const corpo = righe.map((riga, i) => `<row r="${i + 2}">${riga.map((v, c) => cella(v, i + 2, c, colonne[c].a_capo)).join("")}</row>`).join("");
  const ultima = `${colonna(colonne.length - 1)}${righe.length + 1}`;
  const scheda = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<dimension ref="A1:${ultima}"/>
<sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
<cols>${colonne.map((k, c) => `<col min="${c + 1}" max="${c + 1}" width="${k.larghezza}" customWidth="1"/>`).join("")}</cols>
<sheetData>${testa}${corpo}</sheetData>
<autoFilter ref="A1:${ultima}"/>
</worksheet>`;
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(foglio)}" sheetId="1" r:id="rId1"/></sheets>
<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xml(foglio).replace(/'/g, "''")}'!$A$1:$${colonna(colonne.length - 1)}$${righe.length + 1}</definedName></definedNames></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml", scheda],
    ["xl/styles.xml", STILI],
  ]);
}
