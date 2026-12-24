# Redazione del sito

Si entra dall’area riservata, menu **Redazione**: serve il ruolo *Redattore*, che si dà in *Accesso e ruoli*.
Chi ha questo ruolo rientra con un nuovo codice dopo 7 giorni senza aprire l’area, e comunque una volta all’anno. Dopo «Pubblica» la modifica è online in pochi minuti.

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

Ha una voce sua nel menu di gestione, con il numero degli annunci **da approvare**: li manda chiunque con il modulo della
pagina Mercatino, e a ogni nuovo annuncio il referente del ruolo *Materiale* riceve un’e-mail. Si apre, si corregge se serve, poi **Approva e
pubblica** oppure **Rifiuta…**, con un motivo facoltativo. Chi l’ha mandato riceve un’e-mail in tutti e due i casi; in quella di pubblicazione
c’è un link personale per togliere l’annuncio da solo. Se è socio lo dice chi scrive: il sito non può verificarlo.

Per inserirne uno a mano, **Aggiungi un annuncio**: fino a 3 foto, la prima è quella grande. **Nome** e
**Contatto** si pubblicano così come li scrivi: solo quello che chi ha mandato l’annuncio ha chiesto di mettere.

Senza **Scade il** l’annuncio resta online 3 mesi; per rinnovarlo si sposta la data. Con **Concluso** sparisce dal sito ma
resta nell’elenco; **Elimina…** lo cancella con le sue foto.

## Avvisi

Uno per tutto il sito, in cima alle pagine, e uno per capanna, sotto la sua foto. Nell’elenco sono in rosso quelli ora
visibili. Si scrive solo in italiano: le altre lingue si traducono da sole. Per toglierlo: **Elimina…**.

## Testi capanne

Per ogni capanna una pagina per parte: **Chi vi accoglie** e **La cucina** (la Baita del Luca non le ha). Si scrive solo in italiano: il resto si
traduce da solo. Con **Anteprima** si vede com’è prima di pubblicare. **La cucina** è solo testo: cosa si mangia, orari, specialità; niente tariffe.

**Chi vi accoglie** è uguale per tutte le capanne: una **foto** (orizzontale) con la sua
descrizione e il **testo**. Sotto si possono aggiungere delle **persone**, fino a 6: nome, descrizione di poche parole e
piccola foto, obbligatoria.

Le capanne con un accesso proprio possono cambiare da sole il loro avviso e queste parti: chi ha pubblicato cosa si legge in
`/redazione/modifiche`. I titoli sono uguali per tutte; tariffe e note per prenotare si cambiano nel repository (`data/testi/capanne/`).

## Persone sul sito

Foto e presentazione le cambia **ognuno da sé**, in «Impostazioni» › «Il mio profilo sul sito»: valgono in tutte le pagine in cui
compare. L’accesso si abbina per nome: in *Accesso e ruoli* va scritto come sul sito (l’elenco «Persone» segnala chi non è abbinato).

Solo per chi ha il ruolo *Amministratore*, in Amministrazione › «Persone sul sito»: nomi, ruoli e foto delle pagine
Comitato, Organizzazione (i cinque dicasteri, con il loro testo) e Capigita, e i contatti delle capanne.
- **Persone**: una scheda per ognuno, con nome, foto e presentazione (facoltativa, resta in italiano; sul sito si apre toccando la foto).
  Un nome corretto qui cambia in tutti i gruppi. Si elimina solo la scheda di chi non ha più nessun ruolo.
- **Guardiani**: per ogni capanna il riquadro «Senti il guardiano prima di partire»: chi sono (guardiano, guardiana,
  guardiani o responsabile), i nomi (uno per riga) e telefoni ed e-mail, con una nota facoltativa che si traduce da sola.
  La prima e-mail @casticino.ch vale anche per la rubrica della pagina Sede (e per «Prenota» della Baita del Luca).
  Foto e testo «Chi vi accoglie» restano alla redazione (Testi capanne, qui sopra).
- **Comitato e dicasteri**: un modulo per gruppo: si sceglie la persona dal menu e si scrive il ruolo (chi manca si aggiunge prima in «Persone»). Il numero «Posizione» decide l’ordine; nei dicasteri
  un posto senza persona compare come «Da definire». Ruoli e testo si scrivono in italiano: il resto si traduce da solo.
- **Capigita**: uno per uno, con l’anno «Capogita dal», e i ruoli (sono i filtri della pagina). L’elenco intero si può anche rifare dall’export di Droptour (`scripts/capigita.py`):
  foto e presentazioni restano, chi è nuovo riceve una scheda.
- **Foto**: con il viso ben visibile; si ritagliano da sole in verticale, con il viso in alto al centro. Senza foto si vedono le iniziali.

## Idee

In Redazione › **Idee** arrivano le idee e i suggerimenti che i capigita mandano dalla casella delle idee, con il nome o in forma anonima
(di quelle anonime nessuno sa chi le ha scritte). Per ogni idea nuova arriva un’e-mail, senza il testo. Una volta letta, «Segna come letta»;
si può anche eliminare. Dopo 24 mesi si cancellano da sole.

## Come funziona

Ogni «Pubblica» è un commit nel repository (`github.js`), fatto dall’applicazione GitHub: chi ha pubblicato cosa si vede
solo all’indirizzo `/redazione/modifiche` (non è nel menu), per 12 mesi. Il servizio può cambiare solo i file in `PERCORSI` e `CARICATI`. Se due persone
modificano lo stesso testo, la seconda viene avvisata. Poi `.github/workflows/news.yml` prepara foto e PDF
(`scripts/prepara_news.py`, `scripts/prepara_mercatino.py`, `scripts/prepara_guardiani.py`), traduce (`scripts/traduci.py`), rigenera il sito e lo pubblica.
L’anteprima usa `markdown.js`, che segue le stesse regole di `md_html()` in `scripts/redesign/news_util.py`.
Per attivarla: `LEGGIMI.md`, «Collegare la redazione».
