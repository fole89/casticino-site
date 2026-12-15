# Redazione del sito

Si entra dall’area riservata, voce **Redazione**: serve il ruolo *Redattore del sito*, che si dà in *Gestione persone*.
Chi ha questo ruolo rientra con un nuovo codice ogni 7 giorni. Dopo «Pubblica» la modifica è online in uno o due minuti.

## News

1. **News › Scrivi una news**.
2. Compila:
   - **Titolo**, breve e senza parole TUTTE MAIUSCOLE, **Data** (l’ora serve solo a mettere in ordine le news dello stesso giorno) e **Categoria**;
   - **Foto principale** (JPG, PNG o WebP, anche grande) e la sua **descrizione**;
   - **Testo**: i pulsanti mettono grassetto, corsivo, titoli, elenchi, citazioni, link e foto. I segni che compaiono
     (`**così**`, `## Titolo`) sul sito non si vedono. Una riga vuota separa i paragrafi;
   - **Riassunto** (facoltativo): due righe per le schede; se è vuoto si usa l’inizio del testo;
   - **Allegati PDF**: titolo del link e file.
3. **Anteprima** apre in un’altra scheda la news come apparirà. Non pubblica niente.
4. **Pubblica**. Finché non lo fai, niente è salvato.

Foto e PDF insieme non possono superare 25 MB. Le foto si rimpiccioliscono prima dell’invio e perdono i dati dello scatto,
luogo compreso. Per correggere una news la si apre dall’elenco; **Elimina…** in fondo la toglie dal sito. Dopo una
pubblicazione con foto o PDF aspetta un paio di minuti prima di modificarla: i file sono in preparazione.

Il testo delle news del vecchio sito non si corregge da qui: se ne scrivi uno nuovo, lo sostituisce.

## Mercatino

Gli annunci arrivano per e-mail a info@casticino.ch (il bottone «Pubblica un annuncio» della pagina Mercatino apre
un messaggio già impostato). **Mercatino › Aggiungi un annuncio**: fino a 3 foto, la prima è quella grande. **Nome** e
**Contatto** si pubblicano così come li scrivi: solo quello che chi ha mandato l’annuncio ha chiesto di mettere.

Senza **Scade il** l’annuncio resta online 3 mesi; per rinnovarlo si sposta la data. Con **Concluso** sparisce dal sito ma
resta nell’elenco; **Elimina…** lo cancella con le sue foto.

## Avvisi

Uno per tutto il sito, in cima alle pagine, e uno per capanna, sotto la sua foto. Nell’elenco sono in rosso quelli ora
visibili. Si scrive solo in italiano: le altre lingue si traducono da sole. Per toglierlo: **Elimina…**.

## Guardiani

Il testo accanto alla foto dei guardiani di ogni capanna, anche questo tradotto da solo. Nomi, tariffe e note per prenotare
si cambiano nel repository (`data/testi/capanne/`).

## Come funziona

Ogni «Pubblica» è un commit nel repository (`github.js`), fatto dall’applicazione GitHub: chi ha pubblicato cosa si vede
solo in *Ultime modifiche*, per 12 mesi. Il servizio può cambiare solo i file in `PERCORSI` e `CARICATI`. Se due persone
modificano lo stesso testo, la seconda viene avvisata. Poi `.github/workflows/news.yml` prepara foto e PDF
(`scripts/prepara_news.py`, `scripts/prepara_mercatino.py`), traduce (`scripts/traduci.py`), rigenera il sito e lo pubblica.
L’anteprima usa `markdown.js`, che segue le stesse regole di `md_html()` in `scripts/redesign/news_util.py`.
Per attivarla: `LEGGIMI.md`, «Collegare la redazione».
