# Noleggio materiale: richieste online

Il modulo nella pagina **Noleggio** (`noleggio.html`, anche in `de/` ed `en/`) mostra il materiale libero per le date
scelte e invia la richiesta. Dietro c’è un piccolo servizio su Cloudflare Workers (`worker.js` in questa cartella)
con un database D1 gratuito: salva le richieste, calcola la disponibilità giorno per giorno, manda le e-mail. Si
gestisce nell’area riservata. I dati personali stanno solo lì, mai nel repository.

## Come funziona

- **Quantità e prezzi**: si cambiano nell’area riservata, *Magazzino › Quantità e prezzi* (per esempio al cambio di stagione), e valgono subito. Con 0
  l’articolo non si può chiedere e non compare. Stanno nelle tabelle `quantita` e `prezzi` e valgono al posto di quelli del file
  qui sotto. Le richieste già arrivate tengono il loro totale.
- **G+S, nostro, fuori uso**: i numeri di *Quantità e prezzi* sono i pezzi G+S (tabella `quantita`; all’inizio tutto è contato lì). Il materiale nostro
  sta nella tabella `lotti` e i pezzi G+S rotti in `gs_fuori`, gestiti in *Magazzino* nell’area riservata. Si possono noleggiare G+S + nostri − fuori uso
  (`inventario()`). Chi ha segnato cosa resta in `magazzino_storia`: 24 mesi per il G+S, per il materiale nostro fino a 10 anni dopo lo scarto.
- **Regola G+S** (tabella `regole`, `gs_solo_og`): accesa in *Magazzino*, i pezzi G+S vanno solo a `CON_GS` (giovani e corsi); le altre richieste, comprese tutte quelle dal
  sito, usano solo i pezzi nostri. Giovani e corsi prendono prima i G+S e poi i nostri: per gli altri è libero il minimo tra i nostri non ancora presi da loro e il totale non
  ancora preso da nessuno (`calcolaLiberi()`, `sovraccarichi()`). Chi dà il materiale lo legge nella scheda della richiesta.
- **Inventario**: `data/noleggio-inventario.json`. Ci sono gli articoli, le quantità di partenza, le taglie (solo imbracature e pedule),
  i set e i prezzi. I gruppi con `"solo_gite": true` (le corde) li vedono solo i capigita nell’area riservata. Lo leggono la pagina (modulo) e il servizio, che lo scarica dal sito pubblicato
  (con al massimo 5 minuti di ritardo). Dopo una modifica: `python scripts/redesign/pages.py noleggio.html de/noleggio.html en/noleggio.html`,
  poi commit e push.
- **Disponibilità**: per ogni giorno del periodo si sommano i pezzi delle richieste *da confermare*, *confermate* e
  *ritirate*. È libero il minimo su tutti i giorni. Un set (es. ARVA, sonda e pala) usa i pezzi singoli: si può
  noleggiare se tutti i suoi pezzi sono liberi, e chi noleggia il set li occupa.
- **Richiesta**: da una settimana (`PREAVVISO`) a tre mesi avanti (`ANTICIPO`), durata 1–30 giorni, per uso privato o per
  una gita sezionale (con il nome della gita; stesse tariffe, corde escluse). Il socio riceve subito una ricevuta, che dice che
  la richiesta vale solo con la conferma. Il responsabile riceve un’e-mail con tutti i dati: rispondendo a quell’e-mail
  si scrive direttamente al socio.
- **Gite e corsi**: i capigita chiedono il materiale nell’area riservata (*Noleggio materiale*), anche loro da una
  settimana a tre mesi avanti. Gite e corsi dei giovani gratis, altre gite alle tariffe normali, corsi a prezzo forfettario scritto alla conferma. Sono
  richieste come le altre (colonna `tipo`) e usano gli stessi pezzi.
- **A mano**: *Inserisci una richiesta* per chi telefona o passa di persona; si può da oggi fino a un anno avanti (`ANTICIPO_GESTORE`), nasce già confermata, con e-mail solo se lo si chiede.
- **Calendario**: pezzi occupati per articolo e giorno, ritiri e riconsegne del mese, materiale non ancora tornato (resta occupato
  finché non si segna la riconsegna).
- **Gestione** nell’area riservata, voce *Noleggio*, con il ruolo *Materiale* (il vecchio `/admin` porta lì):
  - *Da confermare* → **Conferma** o **Rifiuta**: il socio riceve un’e-mail con l’eventuale messaggio (ad esempio
    l’orario di ritiro).
  - *Confermata* → **Ritirata** quando il materiale esce, oppure **Annulla**, con un’e-mail al socio.
  - *Ritirata* → **Riconsegnato e pagato**: si scrive l’importo pagato (è già inserito quello previsto, da correggere per esempio se
    i giorni sono stati meno) e il materiale torna libero. L’importo si può correggere anche dopo, tra le *Concluse*. Le gite e i corsi dei giovani sono gratis.
  - Una richiesta lasciata *Da confermare* per più di una settimana scade da sola (di notte): diventa *Scaduta*, il
    materiale torna libero e il socio riceve un’e-mail che lo invita a mandarne una nuova.
  - Le richieste rifiutate, annullate, scadute o riconsegnate si possono eliminare. Comunque il servizio le cancella da solo
    12 mesi dopo la fine del noleggio (lo dice l’informativa sulla privacy). Prima somma quelle ritirate o riconsegnate nella tabella `riepilogo`, senza nomi.

## Attivazione (una volta sola)

Serve Node.js. Tutti i comandi `npx wrangler …` si lanciano **da questa cartella** (`scripts/noleggio`, dove c’è
`wrangler.toml`). Lanciati dalla radice del sito, wrangler propone di pubblicare tutto il sito come Worker statico: va interrotto con Ctrl+C.

### 1. Il servizio e il database
```bash
cd scripts/noleggio
npx wrangler login                                          # apre il browser: accesso all'account Cloudflare (lo stesso del login del CMS)
npx wrangler d1 create casticino-noleggio --location weur   # database in Europa occidentale
```
Copia il `database_id` stampato in `wrangler.toml` (al posto di `DA-COMPILARE`), poi:
```bash
npx wrangler d1 execute casticino-noleggio --remote --file=schema.sql
npx wrangler deploy
```
L’indirizzo del Worker è del tipo `https://casticino-noleggio.fole89.workers.dev`. Se è diverso, aggiornalo in
`NOLEGGIO_API` in `scripts/redesign/pagine_servizi.py`.

### 2. La protezione dai programmi automatici (Turnstile)
1. Cloudflare › **Turnstile › Add widget**: nome `Noleggio CAS Ticino`, domini `fole89.github.io`, `casticino.ch`
   e `localhost`, modalità *Managed*.
2. Copia la **Site Key** in `NOLEGGIO_TURNSTILE` in `scripts/redesign/pagine_servizi.py`.
3. Salva la **Secret Key** nel servizio:
   ```bash
   npx wrangler secret put TURNSTILE_SECRET
   ```

Senza `TURNSTILE_SECRET` il servizio rifiuta tutte le richieste.

### 3. Le e-mail (Brevo)
1. Crea un account gratuito su <https://www.brevo.com> (300 e-mail al giorno).
2. **Senders, Domains & Dedicated IPs › Senders › Add a sender**: `fole89@gmail.com`, poi conferma il codice che arriva
   per e-mail.
3. **SMTP & API › API Keys › Generate a new API key**, poi:
   ```bash
   npx wrangler secret put BREVO_API_KEY
   ```

Senza `BREVO_API_KEY` le richieste si salvano lo stesso, ma non parte nessuna e-mail.

### 4. Pubblicare la pagina
```bash
python scripts/redesign/pages.py
```
Poi commit e push dalla radice del repository.

### 5. La gestione
Le pagine sono nell’area riservata (`scripts/monitori/noleggio.js`), che usa la classe `Gestione` di `worker.js` con un collegamento
interno tra i due servizi (`[[services]]` nel suo `wrangler.toml`). Se cambia `Gestione`, pubblica prima questo servizio e poi l’area.
L’indirizzo della pagina, per il link nell’e-mail al responsabile, è `GESTIONE` in `wrangler.toml`.
Chi nell’area riservata spegne le e-mail del noleggio (sue Impostazioni) finisce nella tabella `senza_mail` (`silenzia()`): per le sue richieste
non parte nessuna e-mail; quelle dal modulo del sito restano.
Le nuove richieste arrivano a chi ha il ruolo «Materiale» nell’area riservata, e al primo di loro arrivano le risposte dei soci: l’area manda qui
l’elenco (`responsabili()`, tabella `responsabili`) a ogni cambio di ruoli e ogni notte. Se nessuno ha il ruolo vale `MAIL_GESTORE`.

## Mittente delle e-mail
Non serve una casella apposta. Quando su Brevo è verificato il dominio `casticino.ch` (alcuni record DNS nuovi, DKIM, da **aggiungere** senza
toccare i record MX/TXT che ci sono già), in `wrangler.toml` metti `MAIL_MITTENTE = "noreply@casticino.ch"`, poi `npx wrangler deploy`.

## Dopo il cambio di dominio (casticino.ch)
In `wrangler.toml` cambia `INVENTARIO_URL` in `https://casticino.ch/…`, poi `npx wrangler deploy`.
`ALLOWED_ORIGINS` contiene già `https://casticino.ch`.

## Prova in locale
Per provare anche la gestione, avvia insieme i due servizi da `scripts/monitori`: `npx wrangler dev -c wrangler.toml -c ../noleggio/wrangler.toml`.

Crea `scripts/noleggio/.dev.vars` (ignorato da git) con le chiavi di prova di Turnstile, che accettano sempre:
```
TURNSTILE_SECRET=1x0000000000000000000000000000000AA
ALLOWED_ORIGINS=http://localhost:8000
INVENTARIO_URL=http://localhost:8000/data/noleggio-inventario.json
```
Poi:
```bash
npx wrangler d1 execute casticino-noleggio --local --file=schema.sql
npx wrangler dev                                  # servizio su http://localhost:8787
python -m http.server 8000                        # dalla radice del repository, in un altro terminale
```
Nella pagina locale il modulo usa ancora `NOLEGGIO_API`. Per provarlo con il servizio locale, cambia per un momento
`data-api` in `noleggio.html` con `http://localhost:8787/` (senza rigenerare la pagina).
