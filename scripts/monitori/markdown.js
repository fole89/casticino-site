// Testo delle news e dei guardiani in HTML, per l'anteprima della redazione. Stesse regole di md_html() in
// scripts/redesign/news_util.py, che genera le pagine vere: se cambia una, cambia anche l'altra.

const escapa = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (v) => v.replace(/"/g, "&quot;").replace(/'/g, "&#39;");
// indirizzo relativo, oppure con uno dei protocolli ammessi (mai javascript:, data: e simili)
const sicuro = (url, ammessi) => !/^[a-z][a-z0-9+.-]*:/i.test(url) || ammessi.some((p) => url.toLowerCase().startsWith(p));

// foto: dal percorso scritto nel testo all'indirizzo da mostrare (le foto appena scelte non sono ancora sul sito)
function inLinea(t, foto) {
  const tenuti = [], tieni = (s) => `\x00${tenuti.push(s) - 1}\x00`;
  t = escapa(t)
    .replace(/\\([\\`*_{}\[\]()#+\-.!>~|])/g, (_, x) => tieni(x))
    .replace(/`([^`]+)`/g, (_, x) => tieni(`<code>${x}</code>`))
    .replace(/!\[([^\]]*)\]\(([^)"]+?)(?:\s+"[^)]*")?\)/g, (_, alt, v) => {
      const src = v.trim().replace(/ /g, "%20"), scelta = foto(src);
      if (!scelta && !sicuro(src, ["http://", "https://"])) return tieni(attr(alt));
      return tieni(`<img src="${scelta || attr(src)}" alt="${attr(alt)}" loading="lazy" decoding="async">`);
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^)]*")?\)/g, (_, testo, url) => {
      if (!sicuro(url, ["http://", "https://", "mailto:", "tel:"])) return testo;
      return `<a href="${attr(url)}"${/^https?:\/\//.test(url) ? ' rel="noopener"' : ""}>${testo}</a>`;
    })
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "<strong>$2</strong>")
    .replace(/(?<![\p{L}\p{N}_*])\*(?=\S)(.+?)(?<=\S)\*(?![\p{L}\p{N}_*])/gu, "<em>$1</em>")
    .replace(/(?<![\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "<em>$1</em>")
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<del>$1</del>")
    .replace(/(\\|  )\n/g, "<br>").replace(/\n/g, "<br>");
  return t.replace(/\x00(\d+)\x00/g, (_, n) => tenuti[n]);
}

export function markdown(testo, foto = () => null) {
  // via i caratteri di controllo, come in md_html(): «\x01javascript:» passerebbe per un link relativo e \x00 è il segnaposto
  const righe = testo.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").replace(/\r\n?/g, "\n").split("\n"), out = [];
  let par = [], i = 0;
  const chiudi = () => {
    const blocco = par.join("\n").trim();
    if (blocco) out.push(/^!\[[^\]]*\]\([^)]+\)$/.test(blocco) ? `<figure>${inLinea(blocco, foto)}</figure>` : `<p>${inLinea(blocco, foto)}</p>`);
    par = [];
  };
  while (i < righe.length) {
    const r = righe[i];
    let m;
    if (!r.trim()) { chiudi(); i++; }
    else if ((m = r.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      chiudi();
      const tag = m[1].length <= 2 ? "h2" : "h3";
      out.push(`<${tag}>${inLinea(m[2], foto)}</${tag}>`);
      i++;
    } else if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(r)) { chiudi(); out.push("<hr>"); i++; }
    else if (r.trimStart().startsWith(">")) {
      chiudi();
      const cit = [];
      while (i < righe.length && righe[i].trimStart().startsWith(">")) cit.push(righe[i++].replace(/^\s*>\s?/, ""));
      out.push(`<blockquote>${markdown(cit.join("\n"), foto)}</blockquote>`);
    } else if ((m = r.match(/^\s*([-*+]|\d+[.)])\s+/))) {
      chiudi();
      const tag = /\d/.test(m[1][0]) ? "ol" : "ul", voce = tag === "ol" ? /^\s*\d+[.)]\s+(.*)/ : /^\s*[-*+]\s+(.*)/, voci = [];
      for (; i < righe.length; i++) {
        m = righe[i].match(voce);
        if (m) voci.push(m[1]);
        else if (righe[i].trim() && voci.length && /^[ \t]/.test(righe[i])) voci[voci.length - 1] += `\n${righe[i].trim()}`;
        else if (righe[i].trim() || i + 1 >= righe.length || !voce.test(righe[i + 1])) break;
      }
      out.push(`<${tag}>${voci.map((v) => `<li>${inLinea(v, foto)}</li>`).join("")}</${tag}>`);
    } else { par.push(r); i++; }
  }
  chiudi();
  return out.join("\n");
}
