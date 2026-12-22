"""Icone delle gite per tipo (caselle «Prossime gite» della home e programma gite), a tratto come gli oggetti di storia_oggetti.py:
riquadro 120×120, colore del testo con un dettaglio rosso. Chiave = sigla del tipo in Droptour (data/gite.json);
un tipo nuovo senza disegno mostra la vetta."""
from storia_oggetti import OGGETTI, cerchio, rett, rett_tondo

_SCI = rett_tondo(54, 6, 12, 108, 6)

# sigla: lista di (tracciato, rosso?[, trasformazione])
ICONE = {
    # scarpone, piccozza e scudo sono quelli della Storia
    "ESC": OGGETTI["scarpone"],
    "ALP": [(d, r, "rotate(35 60 60)") for d, r in OGGETTI["piccozza"]],
    "SOC": OGGETTI["croce"],
    # moschettone
    "ARR": [
        ("M62 8C84 8 94 22 90 40L80 96C77 108 68 112 58 112C44 112 34 104 32 90L26 40C24 20 40 8 62 8z", False),
        ("M60 23C73 23 78 30 76 40L67 89C66 95 62 97 58 97C51 97 47 94 46 87L40 40C39 29 47 23 60 23z", False),
        ("M76 40L90 43M69 78L83 81", True),
    ],
    # masso e materassino
    "BOU": [
        ("M16 90L24 50L48 20L84 24L106 58L102 90z", False),
        ("M48 20L58 54L24 50M58 54L102 90M58 54L106 58", False),
        (rett(16, 98, 88, 12), True),
    ],
    # sci incrociati
    "SA": [
        (_SCI, False, "rotate(-30 60 60)"), (_SCI, False, "rotate(30 60 60)"),
        ("M50 88H70", True, "rotate(-30 60 60)"), ("M50 88H70", True, "rotate(30 60 60)"),
    ],
    # racchetta da neve
    "RA": [
        ("M60 8C82 8 88 30 84 56L72 100C69 112 51 112 48 100L36 56C32 30 38 8 60 8z", False, "rotate(18 60 60)"),
        ("M36 34H84M40 72H80M60 8V34M60 72V108", False, "rotate(18 60 60)"),
        (rett(50, 42, 20, 22), True, "rotate(18 60 60)"),
    ],
    # candele di ghiaccio
    "CASC": [
        ("M8 18H112", False),
        ("M16 18L28 70L40 18M40 18L56 104L72 18M72 18L88 78L104 18", False),
        ("M28 84C33 91 33 98 28 100C23 98 23 91 28 84z", True),
    ],
    # bicicletta
    "MTB": [
        (cerchio(28, 78, 21), False), (cerchio(92, 78, 21), False),
        ("M92 78L78 34H92M45 44L41 34M33 34H50", False),
        ("M28 78L45 44H81L58 78zM45 44L58 78", True),
    ],
    # scala e cavo
    "FER": [
        ("M28 10V110M68 10V110", False),
        ("M28 26H68M28 48H68M28 70H68M28 92H68", False),
        ("M94 10V110M86 34H102M86 84H102", True),
    ],
    # libro aperto
    "COR": [
        ("M60 34C48 24 28 21 12 25V93C28 89 48 91 60 101C72 91 92 89 108 93V25C92 21 72 24 60 34zM60 34V101", False),
        ("M73 50C80 46 88 44 96 44M73 68C80 64 88 62 96 62", True),
    ],
    # edificio storico
    "CUL": [
        ("M12 44L60 14L108 44zM14 104H106M22 94H98", False),
        ("M30 52V86M90 52V86", False),
        ("M50 52V86M70 52V86", True),
    ],
    # calendario
    "EVE": [
        (rett(16, 26, 88, 80), False),
        ("M16 50H104M40 14V36M80 14V36", False),
        ("M42 78L55 90L79 64", True),
    ],
}


def _tratti(sigla):
    return "".join(f'<path d="{d}"{" class=\"r\"" if rosso else ""}{f" transform=\"{tr[0]}\"" if tr else ""}/>'
                     for d, rosso, *tr in ICONE.get(sigla, OGGETTI["vetta"]))


def icona_gita(sigla):
    """SVG decorativo (il tipo è scritto accanto)."""
    return f'<svg class="gita-icona" viewBox="0 0 120 120" aria-hidden="true" focusable="false">{_tratti(sigla)}</svg>'


def icone_programma():
    """Tutti i disegni una volta sola, in cima al programma gite: ogni riga li richiama con <use>, anche quelle che
    ridisegna assets/gite.js («ic-» senza sigla = la vetta, per i tipi senza disegno)."""
    simboli = "".join(f'<symbol id="ic-{s}" viewBox="0 0 120 120">{_tratti(s)}</symbol>' for s in [*ICONE, ""])
    return f'<svg class="gite-icone" width="0" height="0" aria-hidden="true" focusable="false">{simboli}</svg>'


def icona_riga(sigla):
    return f'<svg class="gita-icona" aria-hidden="true" focusable="false"><use href="#ic-{sigla if sigla in ICONE else ""}"/></svg>'
