"""Prova del filtro dei link nel Markdown di news e guardiani: md_html() (news_util.py) e la sua copia markdown.js
(anteprima della redazione) non devono mai produrre un link o un'immagine con un protocollo pericoloso, non devono
fermarsi con un errore e devono dare lo stesso HTML. Gira in .github/actions/pubblica prima di pages.py; in locale:
python scripts/prova_markdown.py (il confronto con markdown.js serve Node, senza si salta)."""
import html, json, os, re, shutil, subprocess, sys

QUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(QUI, "redesign"))
import news_util  # noqa: E402

PERICOLOSI = [
    "[a](javascript:alert(1))", "[a](JaVaScRiPt:alert(1))", "[a](\x01javascript:alert(1))", "[a](\x00javascript:alert(1))",
    "[a](\x1fjavascript:alert(1))", "[a](java\x01script:alert(1))", "[a](vbscript:x)", "[a](data:text/html,<script>x</script>)",
    "![a](javascript:alert(1))", "![a](\x01javascript:alert(1))", "![a](data:image/svg+xml,<svg onload=x>)",
    "[a](&#106;avascript:alert(1))", "<a href=\"javascript:alert(1)\">a</a>", "<img src=x onerror=alert(1)>",
    "ciao \x007\x00", "[a](https://x.ch) e \x000\x00", "> [a](\x01javascript:alert(1))", "- [a](\x01javascript:alert(1))",
    "# [a](\x01javascript:alert(1))",
]
BUONI = {
    "[sito](https://www.casticino.ch)": '<a href="https://www.casticino.ch" rel="noopener">sito</a>',
    "[scrivi](mailto:info@casticino.ch)": '<a href="mailto:info@casticino.ch">scrivi</a>',
    "[chiama](tel:+41911234567)": '<a href="tel:+41911234567">chiama</a>',
    "[pdf](docs/news/2026/x.pdf)": '<a href="docs/news/2026/x.pdf">pdf</a>',
}
AMMESSI = ("http:", "https:", "mailto:", "tel:")


def controlla(testo, h):
    for tag in re.findall(r"<[a-z][^<>]*>", h, re.I):      # solo i tag veri: nel testo «<» è già &lt;
        assert not re.match(r"<(script|iframe|object|embed|style)\b", tag, re.I) and not re.search(r"\son\w+\s*=", tag, re.I), \
            f"tag o attributo attivo: {testo!r} → {h!r}"
    for valore in re.findall(r'<\w+[^<>]*?\s(?:href|src)="([^"]*)"', h):   # solo nei tag veri, non nel testo escapato
        # come fa il browser: entità decodificate, via spazi e caratteri di controllo
        v = re.sub(r"[\x00-\x20\x7f]", "", html.unescape(valore)).lower()
        schema = re.match(r"[a-z][a-z0-9+.-]*:", v)
        assert not schema or v.startswith(AMMESSI), f"protocollo non ammesso: {testo!r} → {h!r}"


def main():
    testi = PERICOLOSI + list(BUONI)
    uscite = {t: news_util.md_html(t) for t in testi}       # un'eccezione qui ferma la prova, come fermerebbe pages.py
    for t, h in uscite.items():
        controlla(t, h)
    for t, atteso in BUONI.items():
        assert atteso in uscite[t], f"link buono perso: {t!r} → {uscite[t]!r}"

    node = shutil.which("node")
    if not node:
        print("prova_markdown: Node non c'è, salto il confronto con markdown.js")
    else:
        js = os.path.join(QUI, "monitori", "markdown.js").replace("\\", "/")
        codice = (f"import {{ markdown }} from 'file:///{js.lstrip('/')}';"
                  "let d='';process.stdin.on('data',x=>d+=x).on('end',()=>process.stdout.write(JSON.stringify(JSON.parse(d).map(t=>markdown(t)))));")
        r = subprocess.run([node, "--input-type=module", "-e", codice], input=json.dumps(testi), capture_output=True, text=True, encoding="utf-8")
        assert r.returncode == 0, f"markdown.js si è fermato: {r.stderr}"
        for t, hj in zip(testi, json.loads(r.stdout)):
            controlla(t, hj)
            assert hj == uscite[t], f"md_html e markdown.js diversi per {t!r}:\n  py {uscite[t]!r}\n  js {hj!r}"
    print(f"prova_markdown: {len(testi)} testi a posto")


if __name__ == "__main__":
    main()
