"""Copia di sicurezza dei dati su Cloudflare: i database dell'area riservata e del noleggio e i file privati (R2).

    python scripts/copia.py esporta <cartella>      scarica tutto in una cartella nuova (solo lettura)
    python scripts/copia.py controlla <cartella>    verifica che la copia sia completa, senza collegarsi a niente
    python scripts/copia.py ripristina <cartella>   ricarica la copia in database nuovi e vuoti

Con --locale lavora sui dati di prova di «wrangler dev» invece che su quelli online.
I nomi di database e archivio sono quelli dei wrangler.toml, l'account è quello di «npx wrangler login».
Serve per passare agli account della sezione (scripts/MIGRAZIONE.md) e per la copia periodica.

La copia contiene nomi, e-mail, IBAN e attestati IN CHIARO: lo script rifiuta le cartelle dentro il repository, che è
pubblico. Va tenuta su un disco cifrato e cancellata appena non serve più.
Non contiene: codici di accesso e sessioni (ognuno rientra con un codice nuovo), i segreti, le iscrizioni alle notifiche.
"""
import argparse
import hashlib
import json
import re
import shutil
import sqlite3
import subprocess
import sys
import tomllib
from datetime import datetime, timezone
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
SERVIZI = ["noleggio", "monitori"]          # cartelle in scripts/
TEMPORANEE = ("codici", "sessioni", "dispositivi")   # tabelle che restano vuote nella copia (dispositivi: le notifiche valgono solo per l'indirizzo di adesso)
# dove i database citano i file: wrangler non sa elencare il contenuto di R2. Un nuovo tipo di file va aggiunto qui
FILE = [("documenti", "chiave"), ("rimborsi", "attestato"), ("rimborsi", "ricevuta"), ("corsi", "attestato"),
        ("annunci", "foto"), ("spese", "ricevute"), ("preparazioni_immagini", "chiave")]


class Errore(Exception):
    pass


def configurazione(servizio):
    with open(RADICE / "scripts" / servizio / "wrangler.toml", "rb") as f:
        return tomllib.load(f)


def nome_db(servizio):
    return configurazione(servizio)["d1_databases"][0]["database_name"]


def archivio():
    return configurazione("monitori")["r2_buckets"][0]["bucket_name"]


def wrangler(servizio, *argomenti, dove):
    """Lancia wrangler dalla cartella del servizio. Le query passano da cmd.exe: niente virgolette né % negli argomenti."""
    npx = shutil.which("npx")
    if not npx:
        raise Errore("Serve Node.js (npx non trovato).")
    r = subprocess.run([npx, "--yes", "wrangler", *map(str, argomenti), dove], cwd=RADICE / "scripts" / servizio,
                       stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode:
        raise Errore(f"wrangler {' '.join(map(str, argomenti[:3]))}: {(r.stderr + r.stdout).strip()[-1500:]}")
    return r.stdout


def interroga(servizio, sql, dove):
    testo = wrangler(servizio, "d1", "execute", nome_db(servizio), "--json", "--command", sql, dove=dove)
    return json.loads(testo[testo.index("["):])[0]["results"]


def tabelle_online(servizio, dove):
    nomi = [x["name"] for x in interroga(servizio, "SELECT name, type FROM sqlite_master", dove) if x["type"] == "table"]
    return sorted(n for n in nomi if not n.startswith(("_cf_", "sqlite_", "d1_")))


def carica(sql):
    """La copia in un database in memoria: se l'SQL è rotto o tronco, qui si vede."""
    db = sqlite3.connect(":memory:")
    try:
        db.executescript(sql)
    except sqlite3.Error as e:
        raise Errore(f"La copia del database non si legge: {e}") from e
    if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or db.execute("PRAGMA foreign_key_check").fetchone():
        raise Errore("La copia del database ha riferimenti rotti.")
    return db


def conteggi(db):
    nomi = [n for (n,) in db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    return {n: db.execute(f'SELECT COUNT(*) FROM "{n}"').fetchone()[0] for n in nomi}


def file_citati(db):
    chiavi = set()
    for tabella, colonna in FILE:
        for (v,) in db.execute(f"SELECT {colonna} FROM {tabella} WHERE {colonna} IS NOT NULL AND {colonna} != ''"):
            chiavi.update(json.loads(v) if v.startswith("[") else [v])
    for k in chiavi:
        if not re.fullmatch(r"[\w-]+(/[\w-]+)*\.\w+", k):
            raise Errore(f"Nome di file inatteso nel database: {k!r}")
    return sorted(chiavi)


def impronta(percorso):
    return hashlib.sha256(percorso.read_bytes()).hexdigest()


def esporta(cartella, dove):
    if cartella.is_relative_to(RADICE):
        raise Errore("La cartella è dentro il repository, che è pubblico: scegline una fuori.")
    if cartella.exists() and any(cartella.iterdir()):
        raise Errore("La cartella non è vuota: scegline una nuova.")
    (cartella / "file").mkdir(parents=True, exist_ok=True)
    manifesto = {"creata": datetime.now(timezone.utc).isoformat(timespec="seconds"), "database": {}, "file": {}}
    citati = []
    for s in SERVIZI:
        print(f"Database {nome_db(s)}…")
        uscita = cartella / f"{s}.sql"
        wrangler(s, "d1", "export", nome_db(s), "--output", uscita, "--skip-confirmation", dove=dove)
        sql = uscita.read_text(encoding="utf-8")
        sql = re.sub(rf'^INSERT INTO "?({"|".join(TEMPORANEE)})"?[ (].*\n?', "", sql, flags=re.M)
        uscita.write_text(sql, encoding="utf-8", newline="\n")
        db = carica(sql)
        righe = conteggi(db)
        if any(righe.get(t) for t in TEMPORANEE):
            raise Errore("Codici e sessioni sono rimasti nella copia: il formato di wrangler è cambiato.")
        manifesto["database"][s] = {"righe": righe, "sha256": impronta(uscita)}
        if s == "monitori":
            citati = file_citati(db)
    mancano = []
    for i, k in enumerate(citati, 1):
        print(f"File {i} di {len(citati)}")
        p = cartella / "file" / k
        p.parent.mkdir(parents=True, exist_ok=True)
        try:
            wrangler("monitori", "r2", "object", "get", f"{archivio()}/{k}", "--file", p, dove=dove)
            manifesto["file"][k] = impronta(p)
        except (Errore, OSError) as e:
            mancano.append(k)
            print(f"  non scaricato: {e}", file=sys.stderr)
    # il manifesto si scrive per ultimo e solo se c'è tutto: una copia senza manifesto non è valida
    if mancano:
        raise Errore(f"{len(mancano)} file non scaricati: la copia NON è valida. Se erano appena stati cancellati, rifalla.")
    (cartella / "manifesto.json").write_text(json.dumps(manifesto, indent=1, ensure_ascii=False), encoding="utf-8")
    controlla(cartella)


def controlla(cartella):
    try:
        manifesto = json.loads((cartella / "manifesto.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise Errore("Manca manifesto.json: la copia è incompleta o la cartella è sbagliata.") from None
    for s in SERVIZI:
        p, m = cartella / f"{s}.sql", manifesto["database"][s]
        if not p.is_file() or impronta(p) != m["sha256"]:
            raise Errore(f"{p.name} manca o è cambiato.")
        db = carica(p.read_text(encoding="utf-8"))
        if conteggi(db) != m["righe"]:
            raise Errore(f"{p.name}: il numero di righe non torna.")
        if s == "monitori" and file_citati(db) != sorted(manifesto["file"]):
            raise Errore("I file della copia non sono quelli citati nel database.")
    for k, atteso in manifesto["file"].items():
        p = cartella / "file" / k
        if not p.is_file() or impronta(p) != atteso:
            raise Errore(f"Il file {k} manca o è rovinato.")
    for s in SERVIZI:
        print(f"{s}: " + ", ".join(f"{t} {n}" for t, n in manifesto["database"][s]["righe"].items() if n))
    print(f"Copia a posto, del {manifesto['creata']}: 2 database e {len(manifesto['file'])} file.")
    return manifesto


def ripristina(cartella, dove):
    manifesto = controlla(cartella)
    for s in SERVIZI:       # prima si guardano tutti e due, poi si scrive
        if tabelle_online(s, dove):
            raise Errore(f"Il database {nome_db(s)} non è vuoto: si ripristina solo in uno appena creato, senza schema.sql.")
    # prima i file: se qualcosa si ferma, i database sono ancora vuoti e si può ricominciare
    for i, k in enumerate(manifesto["file"], 1):
        print(f"File {i} di {len(manifesto['file'])}")
        wrangler("monitori", "r2", "object", "put", f"{archivio()}/{k}", "--file", cartella / "file" / k, dove=dove)
    for s in SERVIZI:
        print(f"Database {nome_db(s)}…")
        wrangler(s, "d1", "execute", nome_db(s), "--yes", "--file", cartella / f"{s}.sql", dove=dove)
        attese = manifesto["database"][s]["righe"]
        conti = ", ".join(f"(SELECT COUNT(*) FROM {t}) AS {t}" for t in attese)
        trovate = interroga(s, f"SELECT {conti}", dove)[0]
        if trovate != attese:
            raise Errore(f"{nome_db(s)}: righe diverse dalla copia.\nattese  {attese}\ntrovate {trovate}")
    print("Ripristino riuscito: le righe sono le stesse della copia.")


def main():
    for flusso in (sys.stdout, sys.stderr):
        flusso.reconfigure(encoding="utf-8", line_buffering=True)
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("azione", choices=["esporta", "controlla", "ripristina"])
    p.add_argument("cartella", type=Path)
    p.add_argument("--locale", action="store_true", help="dati di prova di wrangler dev")
    a = p.parse_args()
    cartella, dove = a.cartella.resolve(), "--local" if a.locale else "--remote"
    try:
        if a.azione == "controlla":
            controlla(cartella)
        else:
            {"esporta": esporta, "ripristina": ripristina}[a.azione](cartella, dove)
    except Errore as e:
        sys.exit(f"ERRORE: {e}")


if __name__ == "__main__":
    main()
