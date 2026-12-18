"""Prepara i ritratti di comitato, dicasteri e capigita caricati nell'area riservata («Persone sul sito»), prima di generare
le pagine.

File: data/persone/<gruppo>.json («persone») e data/capigita.json («capigita», gruppo «capigita»). Per ogni persona:
  - una foto appena caricata (assets/img/persone/caricate/caricato-….jpg) diventa un ritratto WebP 240×280, ritagliato al
    centro un po' verso l'alto (il viso), in assets/img/persone/<gruppo>/<nome-cognome>.webp; se quel nome c'è già si
    aggiunge -2, -3…, così una foto nuova ha un indirizzo nuovo e si vede subito; l'originale viene tolto
  - toglie i ritratti in assets/img/persone/ che nessuno usa più (foto sostituite o tolte, persone uscite)
Lo esegue il workflow .github/workflows/news.yml; serve Pillow:  pip install pillow
Uso: python scripts/prepara_persone.py"""
import glob, json, os, re, unicodedata
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CARTELLA = "assets/img/persone"
CARICATE = CARTELLA + "/caricate"
MISURA = (240, 280)


def slug_nome(nome):
    """come slug_nome() in scripts/redesign/comune.py"""
    t = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-") or "persona"


def ritratto(src, dest):
    with Image.open(os.path.join(ROOT, src)) as f:
        im = ImageOps.exif_transpose(f).convert("RGB")
    im = ImageOps.fit(im, MISURA, Image.LANCZOS, centering=(0.5, 0.35))
    os.makedirs(os.path.dirname(os.path.join(ROOT, dest)), exist_ok=True)
    im.save(os.path.join(ROOT, dest), "WEBP", quality=82, method=6)
    print("  ritratto", src, "->", dest)


def main():
    usate, originali = set(), set()
    elenchi = [(p, os.path.splitext(os.path.basename(p))[0], "persone") for p in sorted(glob.glob(os.path.join(ROOT, "data", "persone", "*.json")))]
    elenchi.append((os.path.join(ROOT, "data", "capigita.json"), "capigita", "capigita"))
    for percorso, gruppo, chiave in elenchi:
        with open(percorso, encoding="utf-8") as f:
            d = json.load(f)
        cambiato = False
        for p in d.get(chiave) or []:
            src = p.get("foto") or ""
            if re.fullmatch(CARICATE + r"/caricato-[a-z0-9-]+\.(jpg|png|webp)", src) and os.path.exists(os.path.join(ROOT, src)):
                base, k = f"{CARTELLA}/{gruppo}/{slug_nome(p.get('nome') or '')}", 1
                dest = f"{base}.webp"
                while os.path.exists(os.path.join(ROOT, dest)):
                    k += 1
                    dest = f"{base}-{k}.webp"
                ritratto(src, dest)
                p["foto"] = dest
                originali.add(src)
                cambiato = True
            if p.get("foto"):
                usate.add(p["foto"])
        if cambiato:
            with open(percorso, "w", encoding="utf-8", newline="\n") as f:
                json.dump(d, f, ensure_ascii=False, indent=1 if chiave == "capigita" else 2)
                f.write("\n")

    for f in glob.glob(os.path.join(ROOT, CARTELLA, "*", "*")):
        rel = os.path.relpath(f, ROOT).replace(os.sep, "/")
        if rel not in usate:
            os.remove(f)
            print("foto preparata, originale tolto:" if rel in originali else "ritratto non più usato, tolto:", rel)


if __name__ == "__main__":
    main()
