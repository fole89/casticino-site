"""Elenco «nome; e-mail» da incollare in /gestione/persone, ricavato dall'export Droptour dei capigita.

Prende solo nome ed e-mail dei capigita con stato «Attivo» o «Nuovo» (niente aiuto capogita né inattivi).
Scrive monitori.txt accanto al file Excel: sono dati personali, restano in .capigita/ (ignorata da git).
Dopo averlo incollato, il file si può cancellare. Solo libreria standard.
Uso: python scripts/monitori/elenco.py .capigita/<export>.xlsx"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from capigita import ESCLUDI, NOMI, righe


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    elenco, senza = [], 0
    for r in righe(sys.argv[1]):
        nome = NOMI.get(r.get("Nome", ""), r.get("Nome", ""))
        if not nome or nome in ESCLUDI or r.get("Stato") not in ("Attivo", "Nuovo"):
            continue
        if r.get("Email"):
            elenco.append(f"{nome}; {r['Email'].lower()}")
        else:
            senza += 1
    uscita = os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), "monitori.txt")
    with open(uscita, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(elenco) + "\n")
    print(f"scritto {uscita}: {len(elenco)} persone" + (f"; senza e-mail, saltate: {senza}" if senza else ""))


if __name__ == "__main__":
    main()
