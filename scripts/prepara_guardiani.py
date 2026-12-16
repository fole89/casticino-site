"""Prepara le foto di «Chi vi accoglie» (guardiani delle capanne) caricate dalla redazione, prima di generare le pagine.

Per ogni data/testi/capanne/<capanna>.json, la foto grande («foto») e quella di ogni persona («persone» › «foto»):
  - appena caricate (assets/img/guardiani/caricato-….jpg) diventano WebP con il nome della capanna,
    assets/img/guardiani/<capanna>-<n>.webp, larghe al massimo 1200 px (600 le persone); l'originale viene tolto
  - toglie le foto in assets/img/guardiani/ che nessuna capanna usa più
Un numero già usato non si riprende finché il file c'è: una foto nuova ha sempre un nome nuovo, così si vede subito.
Lo esegue il workflow .github/workflows/news.yml; serve Pillow:  pip install pillow
Uso: python scripts/prepara_guardiani.py"""
import glob, json, os, re
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CARTELLA = "assets/img/guardiani"
MAX_FOTO, MAX_PERSONA = 1200, 600


def in_webp(src, dest, largo):
    with Image.open(os.path.join(ROOT, src)) as f:
        im = ImageOps.exif_transpose(f)
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    if im.width > largo:
        im = im.resize((largo, round(im.height * largo / im.width)), Image.LANCZOS)
    im.save(os.path.join(ROOT, dest), "WEBP", quality=80, method=6)
    print("  foto", src, "->", dest)


def main():
    usate, originali = set(), set()
    for p in sorted(glob.glob(os.path.join(ROOT, "data", "testi", "capanne", "*.json"))):
        with open(p, encoding="utf-8") as f:
            d = json.load(f)
        base = f"{CARTELLA}/{os.path.splitext(os.path.basename(p))[0]}"
        cambiato = False
        for x, largo in [(d, MAX_FOTO)] + [(q, MAX_PERSONA) for q in d.get("persone") or []]:
            src = x.get("foto") or ""
            if re.fullmatch(CARTELLA + r"/caricato-[a-z0-9-]+\.(jpg|png|webp)", src) and os.path.exists(os.path.join(ROOT, src)):
                k = 1
                while os.path.exists(os.path.join(ROOT, f"{base}-{k}.webp")):
                    k += 1
                x["foto"] = f"{base}-{k}.webp"
                in_webp(src, x["foto"], largo)
                originali.add(src)
                cambiato = True
            if x.get("foto"):
                usate.add(x["foto"])
        if cambiato:
            with open(p, "w", encoding="utf-8", newline="\n") as f:
                json.dump(d, f, ensure_ascii=False, indent=2)
                f.write("\n")

    for f in glob.glob(os.path.join(ROOT, CARTELLA, "*")):
        rel = os.path.relpath(f, ROOT).replace(os.sep, "/")
        if rel not in usate:
            os.remove(f)
            print("foto preparata, originale tolto:" if rel in originali else "foto non più usata, tolta:", rel)


if __name__ == "__main__":
    main()
