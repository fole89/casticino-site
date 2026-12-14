"""Controllo del sito pubblicato: risponde, e i file CSS/JS sono quelli giusti?

Lo usa .github/workflows/controllo-sito.yml (ogni mezz'ora). Per ogni pagina di PAGINE controlla che risponda 200
e contenga «CAS Ticino»; per ogni file con l'impronta ?v= citato nelle pagine controlla che non sia vuoto e che
l'impronta corrisponda al contenuto servito (stesso calcolo di shared.asset()). Così si scopre anche un deploy
che pubblica file vuoti o troncati, come il 13.12.2026, quando la pagina rispondeva 200 ma restava bianca.
Controlla il sito com'è pubblicato, non il repository: un commit appena fatto e non ancora pubblicato non dà errori.
Se qualcosa non va riprova dopo RIPROVA_DOPO secondi (un deploy in corso può dare errori per un momento).
Solo libreria standard. Uso: python scripts/controllo_sito.py [URL di base]   (scrive il resoconto su stdout,
esce con 1 se c'è un problema)"""
import hashlib, os, re, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGINE = ["", "de/", "fr/", "en/", "campotencia.html", "gite.html", "foto.html", "cerca.html"]
ALTRI = ["sw.js", "manifest.webmanifest", "data/cerca.json"]  # senza impronta: basta che non siano vuoti
TENTATIVI = 3
RIPROVA_DOPO = 120
TIMEOUT = 30


def sito():
    """SITO di shared.py (letto come testo, senza importare il generatore)."""
    with open(os.path.join(ROOT, "scripts", "redesign", "shared.py"), encoding="utf-8") as f:
        return re.search(r'^SITO = "([^"]+)"', f.read(), re.M).group(1)


def scarica(url):
    """(codice HTTP, contenuto); codice 0 se il server non risponde."""
    req = urllib.request.Request(url, headers={"User-Agent": "controllo-sito", "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except Exception as e:
        print(f"  {url}: {e}")
        return 0, b""


def controlla(base):
    """Elenco dei problemi trovati (vuoto se è tutto a posto)."""
    problemi, asset = [], set()
    for p in PAGINE:
        url = base + p
        codice, corpo = scarica(url)
        if codice != 200:
            problemi.append(f"{url}: risponde {codice or 'nulla'}")
            continue
        testo = corpo.decode("utf-8", "replace")
        if "CAS Ticino" not in testo:
            problemi.append(f"{url}: pagina vuota o incompleta ({len(corpo)} byte)")
        # percorsi relativi alla pagina (es. ../assets/… nelle pagine tradotte)
        for rif in re.findall(r'(?:src|href)="([^"]+\?v=[0-9a-f]{8})"', testo):
            asset.add(urllib.parse.urljoin(url, rif))
    for url in sorted(asset):
        atteso = url.rsplit("?v=", 1)[1]
        codice, corpo = scarica(url)
        if codice != 200:
            problemi.append(f"{url}: risponde {codice or 'nulla'}")
        elif not corpo:
            problemi.append(f"{url}: file vuoto")
        elif hashlib.md5(corpo.replace(b"\r\n", b"\n")).hexdigest()[:8] != atteso:
            problemi.append(f"{url}: contenuto diverso da quello atteso ({len(corpo)} byte)")
    for p in ALTRI:
        codice, corpo = scarica(base + p)
        if codice != 200 or not corpo:
            problemi.append(f"{base + p}: risponde {codice or 'nulla'}, {len(corpo)} byte")
    print(f"Controllate {len(PAGINE)} pagine, {len(asset)} file con impronta, {len(ALTRI)} altri file.")
    return problemi


def main():
    base = (sys.argv[1].strip() if len(sys.argv) > 1 else "") or sito()
    base = base if base.endswith("/") else base + "/"
    for n in range(1, TENTATIVI + 1):
        problemi = controlla(base)
        if not problemi:
            print(f"Sito a posto: {base}")
            return 0
        print(f"Tentativo {n}: {len(problemi)} problemi.")
        if n < TENTATIVI:
            time.sleep(RIPROVA_DOPO)
    print(f"Il sito {base} ha dei problemi:")
    for p in problemi:
        print(f"- {p}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
