# Passaggio agli account della sezione

Lista da seguire nell’ordine, prima di aprire tutto al pubblico. Oggi GitHub, Cloudflare, Brevo e DeepL sono account personali.
Le password, le chiavi e i nomi di chi le tiene **non si scrivono qui**: il repository è pubblico.

## 0. Da decidere prima

- [ ] **Chi**: almeno due persone con accesso a ogni account, con la verifica in due passaggi.
- [ ] **Casella degli account**: una della sezione, letta da più persone, con cui registrarsi ovunque.
- [ ] **Indirizzo dell’area riservata**. `intranet.casticino.ch` funziona solo se il DNS di casticino.ch è gestito da Cloudflare,
      nello stesso account del servizio: un semplice CNAME dal DNS di oggi non basta
      ([documentazione](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)). Due strade:
  - **A. Spostare il DNS su Cloudflare** (gratis; il dominio resta registrato dov’è, cambiano solo i nameserver). Prima si copiano **tutti** i
    record: MX e TXT della posta, sottodomini delle capanne. Uno dimenticato ferma la posta o il sito di una capanna.
  - **B. Lasciare il DNS dov’è** e tenere l’indirizzo `…workers.dev`. Si può chiedere a chi gestisce il DNS un rimando da `intranet.casticino.ch`.
- [ ] **Giorno**: uno tranquillo. L’area riservata e il modulo del noleggio restano fermi da un’ora a mezza giornata; il sito no, tranne il punto 2.

## 1. Account nuovi

- [ ] **GitHub**: un’organizzazione gratuita della sezione, con due proprietari.
- [ ] **Cloudflare**: account nuovo, due amministratori; attivare **R2**, che chiede una carta (della sezione).
- [ ] **Brevo**: account nuovo; verificare il dominio `casticino.ch` con i record DNS indicati (DKIM e DMARC), che si **aggiungono** agli altri.
      Se c’è già un record DMARC non se ne crea un secondo. Provare un invio verso Gmail, Outlook e Bluewin.
- [ ] **DeepL**: account API gratuito nuovo.

## 2. GitHub

- [ ] Repository › **Settings › Transfer ownership** verso l’organizzazione. Restano commit e segnalazioni.
- [ ] **Subito dopo** il sito risponde su `https://<organizzazione>.github.io/casticino-site/`; non contare su un rimando dal vecchio indirizzo.
      Controllare **Settings › Pages** (ramo `main`, cartella radice).
- [ ] **Settings › Secrets and variables › Actions**: controllare che ci siano ancora `FTP_HOST`, `FTP_USER`, `FTP_PASSWORD`, `API_DEEPL` (mettere la chiave nuova)
      e la variabile `FTP_BASE`. `VAPID_PRIVATE` e `NOTIFICHE_TOKEN` servono solo se si riattivano le notifiche.
- [ ] **Settings › Actions › General**: i workflow devono poter scrivere nel repository.
- [ ] **Applicazione della redazione** («CAS Ticino redazione»): *Advanced › Transfer ownership* verso l’organizzazione, poi **Install App** solo su questo
      repository. Generare una **chiave privata nuova** per il punto 4 e, quando tutto funziona, eliminare la vecchia.
- [ ] Sul computer: `git remote set-url origin https://github.com/<organizzazione>/casticino-site.git`.
- [ ] Chi deve ricevere le e-mail di guasto modifica la riga `cron` di `.github/workflows/controllo-sito.yml` con il proprio account.

Se dominio e account si cambiano lo stesso giorno, fare subito anche il punto 5: si evita di passare dall’indirizzo github.io.

## 3. Copia dei dati dal vecchio account

Si fa **prima** di toccare i `wrangler.toml`: lo script prende da lì i database da copiare.

- [ ] Prova generale qualche giorno prima: `esporta` e `controlla`, poi cancellare la copia.
- [ ] Fermare i due servizi, così nessuno scrive dopo la copia: Cloudflare › Workers › `casticino` e `casticino-noleggio` › **Settings ›
      Domains & Routes** › disattivare `workers.dev`.
- [ ] Copiare in una cartella fuori dal repository, su un disco cifrato:
  ```bash
  npx wrangler whoami                                   # deve essere il VECCHIO account
  python scripts/copia.py esporta <cartella>
  ```
  Deve finire con «Copia a posto». Contiene IBAN, e-mail e attestati in chiaro: non mandarla per e-mail né metterla in un cloud.

## 4. Servizi nel nuovo account

- [ ] `npx wrangler logout`, `npx wrangler login` con il nuovo account, `npx wrangler whoami` per conferma.
- [ ] Creare database e archivio, **vuoti** (senza `schema.sql`: le tabelle arrivano dalla copia). Da `scripts/monitori`:
  ```bash
  npx wrangler d1 create casticino-noleggio --location weur
  npx wrangler d1 create casticino-monitori --location weur
  npx wrangler r2 bucket create casticino-monitori --location weur
  ```
- [ ] **Turnstile**: un widget nuovo, con i domini `casticino.ch` e `<organizzazione>.github.io`. La *Site Key* va in `NOLEGGIO_TURNSTILE`, la *Secret Key* nei segreti.
- [ ] Cambiare i file:

  | File | Cosa |
  |---|---|
  | `scripts/noleggio/wrangler.toml` | `database_id`, `ALLOWED_ORIGINS`, `INVENTARIO_URL`, `MAIL_MITTENTE` (`noreply@casticino.ch`, non serve una casella), `GESTIONE` |
  | `scripts/monitori/wrangler.toml` | `database_id`, `REPO`, `SITO`, `AREA`, `MAIL_MITTENTE` (come sopra) (`GITHUB_APP_ID` resta uguale se l’applicazione è stata trasferita) |
  | `scripts/redesign/pagine_servizi.py` | `NOLEGGIO_API`, `NOLEGGIO_TURNSTILE` |
  | `scripts/redesign/shared.py` | `MONITORI`, `SITO` (punto 5); `NOTIFICHE_API` solo se si riattivano le notifiche |
  | `admin/index.html` | i due indirizzi dell’area riservata |

- [ ] Ricaricare i dati, **prima** di pubblicare i servizi (la pulizia notturna e i visitatori non devono trovare database a metà):
  ```bash
  python scripts/copia.py ripristina <cartella>
  ```
  Deve finire con «Ripristino riuscito». Se si ferma, eliminare e ricreare i due database e ripartire.
- [ ] Pubblicare, il noleggio per primo, poi i segreti:
  ```bash
  cd scripts/noleggio
  npx wrangler deploy
  npx wrangler secret put BREVO_API_KEY
  npx wrangler secret put TURNSTILE_SECRET
  cd ../monitori
  npx wrangler deploy
  npx wrangler secret put BREVO_API_KEY
  ```
  Poi la chiave dell’applicazione, in PowerShell: `Get-Content "<file>.pem" -Raw | npx wrangler secret put GITHUB_APP_KEY`.
- [ ] Area di prova (facoltativa, `monitori/LEGGIMI.md` › «Area di prova»): `npx wrangler d1 create casticino-demo`, `npx wrangler d1 create casticino-noleggio-demo`,
  `npx wrangler r2 bucket create casticino-demo`, i nuovi `database_id` nelle sezioni `[env.demo]` dei due `wrangler.toml` (con `SITO`, `AREA`, `GESTIONE`),
  `schema.sql` su entrambi con `--env demo --remote`, poi `npx wrangler deploy --env demo`, il noleggio per primo. Non si copia niente: si riempie da sola.
- [ ] Solo con la strada A: `casticino` › **Settings › Domains & Routes › Add › Custom domain** › `intranet.casticino.ch`.
- [ ] App e notifiche (`monitori/LEGGIMI.md`, «App e notifiche»): creare le code `casticino-notifiche` e `casticino-demo-notifiche` e una chiave `VAPID_PRIVATA` nuova per ciascuna area. Chi aveva l’app la reinstalla dal nuovo indirizzo.
- [ ] `python scripts/redesign/pages.py`, commit e push.

## 5. Dominio casticino.ch

I passi e i record sono nel `README.md`, punto 2. In più, rispetto a quella lista:

- [ ] Il CNAME di `www` punta a `<organizzazione>.github.io`.
- [ ] Con la strada A i record del sito su Cloudflare restano **DNS only** (nuvola grigia), altrimenti GitHub può non riuscire a creare il certificato.
- [ ] Non toccare MX, TXT della posta e sottodomini delle capanne.

## 6. Controlli

- [ ] Sito: home, una capanna, la ricerca, `Accedi`. Actions › **Controllo del sito** › Run workflow.
- [ ] Posta del dominio: un messaggio in entrata e uno in uscita da `info@casticino.ch`.
- [ ] Area riservata: entrare con il codice; le persone sono quelle di prima; aprire un documento e un attestato.
- [ ] Noleggio: una richiesta dal sito, l’e-mail al socio e al responsabile, la conferma, poi eliminarla.
- [ ] Mercatino: mandare un annuncio con foto e rifiutarlo.
- [ ] Redazione: salvare una piccola modifica e vederla sul sito.
- [ ] Actions: lanciare a mano *Aggiorna foto* e *Aggiorna gite*.
- [ ] Il mattino dopo: nessun errore nei registri dei due servizi (Cloudflare › Workers › Logs).

**Se qualcosa non va** il vecchio account è intatto: si riattivano lì gli indirizzi `workers.dev` e si annulla il commit con gli indirizzi nuovi.
Quello che i soci hanno scritto nel frattempo nel nuovo non torna indietro: per questo i controlli si fanno prima di avvisare tutti.

## 7. Pulizia, dopo due settimane senza problemi

- [ ] Nel vecchio account resta anche il Worker `casticino-monitori`, il rimando dal primo indirizzo (`vecchio.toml`): si elimina con il resto.

- [ ] Cancellare la copia dal computer, cestino compreso, e i file `.pem` e `.segreti-*`.
- [ ] Nel vecchio account Cloudflare eliminare i tre servizi `casticino-*`, i loro database, l’archivio R2 e il widget di Turnstile. **Non** gli altri progetti personali.
- [ ] Nel vecchio account Brevo e DeepL eliminare le chiavi API del sito.
- [ ] Aggiornare gli indirizzi in `CLAUDE.md`, `README.md`, `PRODUCT.md` e nei `LEGGIMI.md`.
- [ ] Invitare i capigita a gruppi di 20–30 al giorno: Brevo gratuito manda al massimo 300 e-mail al giorno, codici di accesso compresi.

## 8. Copia periodica (da attivare nel nuovo account)

Proposta, non ancora realizzata: un workflow settimanale in un repository **privato** dell’organizzazione lancia `scripts/copia.py esporta`, cifra la copia con una
chiave pubblica e la conserva 90 giorni. La chiave per aprirla la tengono due persone, fuori da GitHub e Cloudflare.

- [ ] Creare un token Cloudflare che possa solo leggere D1 e R2, e verificare che basti per l’esportazione.
- [ ] Scrivere e provare il workflow; un ripristino completo su database di prova subito, poi uno all’anno.
- [ ] Aggiungere ai quattro testi sulla privacy che le copie di sicurezza cifrate si cancellano dopo 90 giorni.

Per gli errori recenti c’è già **Time Travel** di D1, che riporta un database a un momento degli ultimi 7 giorni (piano gratuito):
`npx wrangler d1 time-travel restore <database> --timestamp=<data e ora>`. Non riguarda i file in R2.
