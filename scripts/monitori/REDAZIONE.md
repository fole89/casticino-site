# Redazione del sito

Si entra dall’area riservata, voce **Redazione**: serve il ruolo *Redattore del sito*, che si dà in *Gestione persone*.
Non serve un account GitHub. L’editor è su `…/admin/`, sul sito pubblico: chi ci va direttamente trova il pulsante
«Entra dall’area riservata». Chi ha questo ruolo rientra con un nuovo codice ogni 7 giorni.

Come funziona: l’editor (Decap CMS, configurazione in `admin/config.yml`) salva ogni news come file
`data/news/<data>-<titolo>.json` nel repository, passando dal servizio dell’area riservata (`redazione.js`). Il workflow
`.github/workflows/news.yml` parte da solo, converte le foto (`scripts/prepara_news.py`), rigenera il sito
(`scripts/redesign/pages.py`) e lo pubblica: la news è online in uno o due minuti. Allo stesso modo gli annunci del
mercatino sono file `data/mercatino/<data>-<titolo>.json`, con le foto preparate da `scripts/prepara_mercatino.py`.

Il servizio accetta modifiche solo a news, mercatino, avvisi, testi dei guardiani, foto e PDF (`PERCORSI` in
`redazione.js`). Su GitHub le modifiche risultano fatte dall’applicazione; chi ha pubblicato cosa si vede nella pagina
*Redazione* dell’area, per 12 mesi. Per attivarlo: `LEGGIMI.md`, «Collegare la redazione».

## Guida per chi scrive le news

1. Entra nell’area riservata, poi **Redazione › Apri la redazione**. Se richiesto, premi **Entra dall’area riservata**.
2. **News › + news**.
3. Compila:
   - **Titolo** e **Data** (l’ora serve solo a mettere in ordine le news dello stesso giorno); il titolo breve e in minuscolo normale, senza parole TUTTE MAIUSCOLE;
   - **Foto principale** (JPG o PNG, anche grande: viene ridimensionata) e la sua **descrizione**;
   - **Riassunto** (facoltativo: due righe per la scheda in home; se vuoto si usa l’inizio del testo);
   - **Testo**, con grassetto, corsivo, link, titoletti, elenchi; con **+** si inserisce una foto nel testo;
   - **Allegati PDF**: titolo del link e file.
4. A destra c’è l’**anteprima** con l’aspetto del sito (l’icona a occhio la mostra o la nasconde).
5. Per pubblicare: **Pubblica › Pubblica ora**. Finché non lo fai, la news non è salvata né pubblicata.
6. Dopo uno o due minuti la news è online: in home, nella pagina News e nella ricerca.

Per correggere una news la si apre dalla lista, si modifica e si ripubblica. **Cancella voce** la toglie dal sito.
Le news importate dal vecchio sito hanno il testo nel campo «Testo HTML»: si possono correggere lì.

## Guida per il mercatino

Gli annunci arrivano per e-mail a info@casticino.ch (il bottone «Pubblica un annuncio» della pagina Mercatino apre
un messaggio già impostato con i campi da compilare e invita ad allegare fino a 3 foto).

1. **Mercatino › + annuncio**.
2. Compila:
   - **Tipo** (Vendo, Cerco, Regalo) e **Titolo**, breve;
   - **Pubblicato il** (di solito oggi) e, se serve, **Scade il**: se resta vuota l’annuncio resta online 3 mesi;
   - **Prezzo** (testo libero, es. «Fr. 120.–» o «da concordare»), **Luogo** e **Descrizione**;
   - **Foto**: fino a 3, JPG o PNG anche grandi (vengono ridimensionate); la prima è quella grande;
   - **Nome** e **Contatto** (e-mail e/o telefono): si pubblicano così come li scrivi, quindi solo quelli che
     chi ha mandato l’annuncio ha chiesto di mettere. E-mail e numeri diventano link.
3. **Pubblica › Pubblica ora**: dopo uno o due minuti l’annuncio è sulla pagina Mercatino.

Quando l’oggetto è venduto, trovato o regalato, apri l’annuncio e accendi **Concluso**: sparisce subito dalla pagina.
Alla scadenza sparisce da solo (la pagina si rigenera ogni mattina). Per rinnovarlo basta spostare la data di
scadenza; **Cancella voce** lo elimina del tutto, con le sue foto.
