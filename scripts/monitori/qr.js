// Area riservata: codice QR per pagare dall'app della banca (QR-fattura svizzera), disegnato qui in SVG senza servizi esterni.
// Solo quello che serve alla QR-fattura: testo UTF-8, correzione d'errore M, versioni da 1 a 20.

import { crudo } from "./comune.js";

const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];   // byte di correzione per blocco
const BLOCCHI = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

// moltiplicazione in GF(256) e resto della divisione (Reed-Solomon)
function per(a, b) {
  let r = 0;
  for (let i = 7; i >= 0; i--) r = (r << 1) ^ ((r >>> 7) * 0x11d) ^ (((b >>> i) & 1) * a);
  return r;
}
function correzione(dati, n) {
  let div = [...Array(n - 1).fill(0), 1], radice = 1;
  for (let i = 0; i < n; i++, radice = per(radice, 2)) div = div.map((x, j) => per(x, radice) ^ (j + 1 < n ? div[j + 1] : 0));
  const resto = Array(n).fill(0);
  for (const b of dati) {
    const f = b ^ resto.shift();
    resto.push(0);
    div.forEach((x, i) => { resto[i] ^= per(x, f); });
  }
  return resto;
}

// byte totali di una versione, tolti i disegni fissi
function capienza(v) {
  let m = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2;
    m -= (25 * n - 10) * n - 55;
    if (v >= 7) m -= 36;
  }
  return Math.floor(m / 8);
}

const MASCHERE = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2,
  (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2,
];

// matrice di 0 e 1
export function matriceQr(testo) {
  const byte = [...new TextEncoder().encode(testo)];
  const utili = (w) => capienza(w) - ECC[w] * BLOCCHI[w], testata = (w) => 4 + (w < 10 ? 8 : 16);
  let v = 1;
  while (v <= 20 && testata(v) + byte.length * 8 > utili(v) * 8) v++;
  if (v > 20) throw new Error("testo troppo lungo per il QR");

  // dati: modo byte, lunghezza, testo, riempimento
  const bit = [], metti = (n, quanti) => { for (let i = quanti - 1; i >= 0; i--) bit.push((n >>> i) & 1); };
  metti(4, 4);
  metti(byte.length, testata(v) - 4);
  byte.forEach((b) => metti(b, 8));
  metti(0, Math.min(4, utili(v) * 8 - bit.length));
  metti(0, (8 - bit.length % 8) % 8);
  for (let p = 0xec; bit.length < utili(v) * 8; p ^= 0xec ^ 0x11) metti(p, 8);
  const dati = Array.from({ length: bit.length / 8 }, (_, i) => parseInt(bit.slice(i * 8, i * 8 + 8).join(""), 2));

  // blocchi con la loro correzione, intrecciati
  const nb = BLOCCHI[v], tot = capienza(v), corti = nb - tot % nb, corto = Math.floor(tot / nb) - ECC[v], blocchi = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const n = corto + (i < corti ? 0 : 1);
    blocchi.push(dati.slice(k, k + n));
    k += n;
  }
  const ecc = blocchi.map((b) => correzione(b, ECC[v])), tutti = [];
  for (let i = 0; i <= corto; i++) for (const b of blocchi) if (i < b.length) tutti.push(b[i]);
  for (let i = 0; i < ECC[v]; i++) for (const e of ecc) tutti.push(e[i]);

  // disegni fissi
  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(0)), fisso = m.map((r) => [...r]);
  const segna = (x, y, s) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = s ? 1 : 0; fisso[y][x] = 1; } };
  for (let i = 0; i < n; i++) { segna(6, i, i % 2 === 0); segna(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      segna(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  }
  if (v > 1) {
    const q = Math.floor(v / 7) + 2, passo = Math.floor((v * 8 + q * 3 + 5) / (q * 4 - 4)) * 2;
    const pos = [6, ...Array.from({ length: q - 1 }, (_, i) => n - 7 - i * passo).reverse()];
    pos.forEach((x, i) => pos.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === q - 1) || (i === q - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) segna(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + i % 3, c = Math.floor(i / 3);
      segna(a, c, (b >>> i) & 1);
      segna(c, a, (b >>> i) & 1);
    }
  }
  const formato = (maschera) => {   // livello M = 00
    let r = maschera;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((maschera << 10) | r) ^ 0x5412, k = (i) => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) segna(8, i, k(i));
    segna(8, 7, k(6));
    segna(8, 8, k(7));
    segna(7, 8, k(8));
    for (let i = 9; i < 15; i++) segna(14 - i, 8, k(i));
    for (let i = 0; i < 8; i++) segna(n - 1 - i, 8, k(i));
    for (let i = 8; i < 15; i++) segna(8, n - 15 + i, k(i));
    segna(8, n - 8, 1);
  };
  formato(0);

  // dati a zig zag, da destra
  let i = 0;
  for (let destra = n - 1; destra >= 1; destra -= 2) {
    if (destra === 6) destra = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = destra - j, y = ((destra + 1) & 2) === 0 ? n - 1 - k : k;
      if (!fisso[y][x] && i < tutti.length * 8) { m[y][x] = (tutti[i >>> 3] >>> (7 - (i & 7))) & 1; i++; }
    }
  }

  // la maschera che dà il disegno più facile da leggere; applicarla due volte la toglie
  const applica = (k) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fisso[y][x] && MASCHERE[k](x, y) === 0) m[y][x] ^= 1; };
  let migliore = 0, minimo = Infinity;
  for (let k = 0; k < 8; k++) {
    applica(k);
    formato(k);
    const p = difetti(m);
    if (p < minimo) { minimo = p; migliore = k; }
    applica(k);
  }
  applica(migliore);
  formato(migliore);
  return m;
}

// quanto è difficile da leggere: file e quadrati dello stesso colore, finti angoli, troppo scuro o troppo chiaro
function difetti(m) {
  const n = m.length, righe = [...m, ...m.map((_, x) => m.map((r) => r[x]))].map((r) => r.join(""));
  let p = 0, scuri = 0;
  for (const r of righe) {
    for (const f of r.match(/0{5,}|1{5,}/g) || []) p += f.length - 2;
    p += 40 * (r.match(/(?=10111010000|00001011101)/g) || []).length;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    scuri += m[y][x];
    if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) p += 3;
  }
  return p + 10 * Math.floor(Math.abs(scuri * 20 - n * n * 10) / (n * n));
}

// riferimento del creditore (ISO 11649): RF, due cifre di controllo, testo
export function riferimentoRf(testo) {
  const cifre = `${testo}RF00`.replace(/[A-Z]/g, (x) => x.charCodeAt(0) - 55);
  let r = 0;
  for (const x of cifre) r = (r * 10 + Number(x)) % 97;
  return `RF${String(98 - r).padStart(2, "0")}${testo}`;
}

// contenuto della QR-fattura (norma SIX, indirizzo strutturato); conto: { iban, nome, via, numero, cap, luogo }
export function testoQrFattura(conto, centesimi, riferimento, messaggio) {
  return ["SPC", "0200", "1", conto.iban.replace(/ /g, ""), "S", conto.nome, conto.via, conto.numero, conto.cap, conto.luogo, "CH",
    ...Array(7).fill(""), (centesimi / 100).toFixed(2), "CHF", ...Array(7).fill(""), "SCOR", riferimento, messaggio.slice(0, 140), "EPD"].join("\n");
}

// con la croce svizzera al centro (7 mm su 46) e il margine bianco
export function svgQr(testo) {
  const m = matriceQr(testo), n = m.length, c = n * 7 / 46, o = 4 + (n - c) / 2, u = c / 7;
  const punti = m.flatMap((r, y) => r.map((s, x) => s ? `M${x + 4} ${y + 4}h1v1h-1z` : "")).join("");
  const r = (x, y, l, a, colore) => `<rect x="${o + x * u}" y="${o + y * u}" width="${l * u}" height="${a * u}" fill="${colore}"/>`;
  return crudo(`<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="Codice QR per il pagamento" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${punti}"/>`
    + r(0, 0, 7, 7, "#fff") + r(0.4, 0.4, 6.2, 6.2, "#000") + r(2.9, 1.5, 1.2, 4, "#fff") + r(1.5, 2.9, 4, 1.2, "#fff") + "</svg>");
}
