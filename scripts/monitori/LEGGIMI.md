# Area riservata

Un piccolo servizio su Cloudflare Workers (`worker.js` in questa cartella, con `materiale.js`, `rimborsi.js`, `redazione.js` e le parti comuni in `comune.js`) con un database D1 e un archivio privato R2.
I capigita entrano con un codice ricevuto per e-mail, senza password, trovano i documenti interni,
ordinano il materiale personale a prezzo scontato e chiedono i contributi per la formazione. Persone e documenti
stanno solo su Cloudflare, mai nel repository: il repository e il sito sono pubblici.

## Come funziona

- **Accesso**: chi apre un link senza essere collegato, dopo il codice arriva alla pagina che aveva chiesto (biscotto `verso`, mezz’ora). il capogita scrive la sua e-mail e riceve un codice di 8 cifre, valido 10 minuti e per 5 tentativi. Resta
  collegato su quel dispositivo finché non passa 30 giorni senza aprire l’area, 7 se può pubblicare sul sito (*Redattore*, *Materiale*, *Amministratore* e capanne); ogni visita li fa ripartire, ma un codice nuovo serve comunque dopo un anno. Chi non è nell’elenco vede la stessa pagina, ma non riceve nulla.
  Ogni indirizzo può chiedere al massimo 5 codici all’ora.
- **Richiesta di accesso** (`/richiesta`, dalla pagina di login): chi non è nell’elenco scrive nome, e-mail e di cosa si occupa. Arriva
  un’e-mail al referente del ruolo «Amministratore» e la richiesta compare in *Accesso e ruoli*: «Approva e avvisa» aggiunge la persona, senza ruoli, e le scrive;
  «Elimina» la toglie senza avvisare. Quelle non elaborate si cancellano dopo 60 giorni.
- **Accesso e ruoli** (`/gestione/persone`, solo con il ruolo *Amministratore*): si aggiunge una persona con
  nome, cognome ed e-mail, si danno i ruoli e si vede chi ha quali. Togliendo la spunta «Può entrare» l’accesso finisce subito, su tutti i dispositivi.
  L’ultimo amministratore non si può togliere: conviene averne almeno due.
  **Referente**: più persone possono avere lo stesso ruolo e fare le stesse cose, ma le e-mail di servizio (nuove richieste, pratiche ferme del lunedì,
  risposte di soci e capigita) arrivano solo al referente, scelto in «Chi ha un ruolo» (`impostazioni`, righe `referente_<ruolo>`; `responsabili()` in `comune.js`).
  Se nessuno l’ha scelto, o se perde il ruolo, vale il primo dell’elenco, il super-amministratore per ultimo. Nessuno gestisce i propri rimborsi e le proprie spese:
  se li chiede il referente, l’e-mail va al secondo. Se il referente spegne le «Pratiche da gestire» la pagina lo segnala in rosso.
  Chi ha nel database anche il ruolo `super` ha sempre tutti i ruoli: nelle pagine appare come un normale amministratore, ma
  nessuno può modificarlo né eliminarlo, nemmeno lui stesso. Nome, e-mail e ruoli si cambiano solo dal database:
  `UPDATE monitori SET ruoli = 'super,amministrazione,materiale,formazione,rimborsi,cassiere,redazione' WHERE email = '…'`.
- **Accesso delle capanne** (`capanna.js`): ogni capanna entra con il suo indirizzo e-mail (colonna `capanna` di `monitori`, nessun ruolo; in *Accesso e ruoli* › «Capanne»).
  Sono già tutte inserite e da lì non si eliminano (si toglie la spunta «Può entrare»); per aggiungerne una si usa il database: `INSERT INTO monitori (nome, email, capanna, creato) VALUES ('Capanna …', '…', '<chiave di CAPANNE in comune.js>', '<data ISO>')`. Chi entra con quell’indirizzo vede solo l’avviso, «Chi vi accoglie» e «La cucina» della sua capanna, con i moduli della
  redazione, e pubblica subito; tutto il resto dell’area risponde «non fa parte dell’accesso della capanna». I redattori continuano a vedere e
  cambiare tutto. La Baita del Luca ha solo l’avviso. Serve un nuovo codice dopo 7 giorni senza visite, e comunque ogni anno.
  Quando cambia il guardiano: nuova password della casella e-mail, poi «Scollega tutti i dispositivi».
- **E-mail sospese** (*Impostazioni › Per tutta l’area* › «Sospendi le e-mail», riga `email_sospese` di `impostazioni`): finché la spunta c’è tutte
  le e-mail, codice compreso, partono solo verso gli amministratori (`mail()` in `comune.js`), anche quelle di noleggio e mercatino. Il noleggio ne
  tiene una copia (tabella `blocco_mail`), aggiornata al salvataggio, a ogni cambio di ruoli e ogni notte. Senza la riga valgono come sospese. Le
  e-mail saltate non si recuperano, tranne i promemoria notturni, se accesi.
- **Gestione documenti** (`/gestione/documenti`, ruolo *Redattore*): solo PDF, fino a 20 MB, con titolo e categoria. Per i documenti importanti si può
  chiedere a tutti la **conferma di lettura**: resta in «Da fare» di ognuno finché non preme «Ho letto il documento» (nessuna e-mail, per scelta); il redattore vede chi ha confermato e chi manca. Sostituendo il PDF si sceglie se chiederla di nuovo. Tabella `letture`. Una categoria nuova si
  crea scrivendone il nome. Sostituendo il PDF il link resta lo stesso.
- **Acquisto materiale** (`/materiale`): il capogita scrive nome, quantità e link di ogni articolo. Non c’entra con il noleggio.
- **Gestione comande** (`/gestione/materiale`, solo con il ruolo *Materiale*, il cui referente riceve anche l’e-mail di ogni
  comanda nuova):
  1. L’ordine al fornitore parte a fine gennaio, aprile, luglio e ottobre (`DATE` in `materiale.js`). Una comanda nuova va
     alla prima data che dista almeno 14 giorni (`CHIUDE_GIORNI`).
  2. **Accetta**: si scrivono totale, come pagare (si ripropone l’ultimo testo usato) e termine di pagamento.
  3. **Pagamento ricevuto**: la comanda è confermata. Se il termine passa la comanda è segnata «Pagamento scaduto»,
     ma si annulla a mano: un bonifico può arrivare in ritardo.
  4. Il giorno dell’ordine, la pagina della data elenca gli articoli delle comande pagate, con i pezzi sommati.
  5. **Il materiale è arrivato**: si avvisano tutti insieme dalla pagina della data, o uno per uno. Poi **Consegnata**.

  Fino alla conferma compresa si può spostare una comanda alla data seguente o annullarla. Ogni passaggio, tranne la
  consegna, manda un’e-mail al capogita. Le comande concluse si cancellano dopo 12 mesi (di notte).
- **Noleggio materiale** (`/materiale-gite`): il capogita sceglie le date, vede il materiale libero e manda la richiesta;
  la può ritirare finché il materiale non è uscito.
- **Gestione noleggio** (`/gestione/noleggio`, stesso ruolo *Materiale*): le richieste dei soci dal sito e quelle dei capigita,
  l’inserimento a mano e il calendario. Nei moduli la tipologia si sceglie con le date, perché decide quale materiale si vede. I dati stanno nel servizio del noleggio, come funziona è nel `LEGGIMI.md` di `scripts/noleggio`, che va pubblicato prima di questo.
- **Magazzino** (`/gestione/magazzino`, `magazzino.js`, stesso ruolo *Materiale*), tre pagine. I dati stanno nel servizio del noleggio, tranne i codici.
  - *Quantità e prezzi*: per ogni articolo i pezzi G+S e il prezzo (si scrivono qui), i nostri, quelli fuori uso e gli utilizzabili.
  - *Cambio del materiale G+S* (`/gestione/magazzino/cambio`): alle due date (`CAMBI_GS` nel servizio del noleggio) compare come numero nel menu finché non si registrano le nuove quantità, tutte
    insieme (si può già da 30 giorni prima); i pezzi rotti tornano utilizzabili. Le richieste che arrivano a quel giorno avvisano che le quantità possono variare.
  - *Controlli e guasti*: il materiale nostro, un acquisto alla volta (una corda o 8 ramponi uguali), con data d’acquisto, controlli (di base ogni anno) e, se c’è, data di
    sostituzione; il materiale G+S, sostituito il 1° giugno e il 1° dicembre, senza controlli: si segnano solo i pezzi rotti, fuori uso fino al cambio. Lo stesso articolo
    può avere pezzi G+S e nostri. I pezzi rotti o mancanti si segnano di solito alla riconsegna, nella scheda del noleggio («Qualcosa è rotto o manca…»), scegliendo se erano G+S o nostri. I pezzi fuori uso escono subito dalla disponibilità; un controllo scaduto non toglie niente da solo: compare come numero nel menu e, se i promemoria sono
    accesi, nell’e-mail del lunedì. Aggiungendo materiale nostro si dice se era già contato tra i pezzi G+S (allora si toglie da lì) o se è in più.
  - *Chi può avere il G+S*: le gite e i corsi della sezione, giovani compresi, chiesti nell’area riservata; i noleggi privati vedono solo i pezzi nostri. È fisso nel codice del noleggio (`CON_GS`).
  - *Codici della porta* (`/gestione/magazzino/codici`): quello esterno, per chi ritira (si aggiunge da solo alla conferma del noleggio e all’avviso di arrivo delle comande, `codiceEsterno()`, e i capigita lo vedono nella loro richiesta), e quello interno, solo per chi gestisce. Stanno nella tabella `impostazioni` (riga `codici_magazzino`): **mai nel repository**, che è pubblico.
- **Formazione** (`/formazione`, `formazione.js`): il capogita chiede l’iscrizione a un corso, aggiunge quelli già fatti (anche senza attestato) e
  vede quando deve aggiornarsi. «Chiedi il rimborso» apre la domanda al fondo con i dati del corso già scritti.
- **Gestione corsi** (`/gestione/formazione`, solo con il ruolo *Formazione*, il cui referente riceve un’e-mail per ogni richiesta):
  1. **Approva**, poi si fa l’iscrizione presso l’ente e si segna **Iscrizione fatta**; si può anche segnarla subito. Ogni passaggio avvisa il capogita.
  2. A corso finito il capogita lo segna come concluso, con l’attestato; può farlo anche il responsabile.
  3. *Scadenze*: le qualifiche di ognuno (*Capogita G+S* estivo, invernale e arrampicata; *Capogita CAS* con le stesse discipline), calcolate
     dai corsi conclusi da `scadenze()` in `formazione.js`, sempre fino al 31 dicembre:
     - **G+S**: 2 anni dal corso di base, poi serve 1 giorno di aggiornamento ogni 2 anni; un aggiornamento G+S rinnova tutte le discipline G+S. Sono aggiornamenti i corsi «Formazione continua» dell’elenco.
     - **CAS**: 6 anni dal corso di base, poi servono 3 giorni di aggiornamento negli ultimi 6 anni. Contano anche gli aggiornamenti G+S,
       non viceversa. Il corso G+S dà solo la qualifica G+S, quello CAS solo quella CAS.
     - **G+S scaduto ma CAS valido**: chi è capogita G+S e si aggiorna solo con il CAS resta riconosciuto a livello CAS, con le regole CAS. Si vede una riga sola,
       «Capogita CAS», con scritto che il G+S non è più valido; un aggiornamento G+S lo rimette in validità.
     - **Sanitario** (ambito senza disciplina): ogni corso vale per conto suo fino alla data di scadenza indicata (facoltativa, la scrive il capogita o il responsabile; senza data 2 anni), riconosciuto dal nome (con «Altro» il nome si scrive: «Aggiornamento BLS-AED» rinnova «BLS-AED»); non rinnova le qualifiche di capogita, né viceversa.
     - **Altro** (disciplina per le formazioni che non rientrano nelle altre): nessuna qualifica e nessuna scadenza; se è segnato come aggiornamento conta come gli altri.

     I promemoria via e-mail si accendono in *Impostazioni* (sotto).
  4. *Tutti i corsi* si filtra per persona, ambito, disciplina e anno; con *Inserisci* si registra un corso al posto di qualcuno.

  Un corso si sceglie per ambito (Capogita CAS, Capogita G+S o Sanitario), disciplina (non per i sanitari) e corso. L’elenco dei corsi G+S è in `corsi-gs.js`, copiato a mano
  dalla Banca dati nazionale dello sport: lì ci sono gli indirizzi per aggiornarlo. I sanitari sono in `CORSI_SANITARI`
  (`formazione.js`): BLS-AED, Primo soccorso, più «Altro» con il nome da scrivere. Per il CAS e la disciplina «Altro» il nome si scrive.

  I corsi e gli attestati restano finché la persona è nell’elenco; le richieste non accolte o annullate si cancellano dopo 12 mesi.
- **Rimborsi formazione** (`/rimborsi`): le domande al fondo per la formazione avanzata, secondo il regolamento in vigore dal
  1.1.2027. Percentuali, budget, termine e minimi di attività sono all’inizio di `rimborsi.js`: se cambia il regolamento, si
  aggiornano lì.
- **Gestione rimborsi** (`/gestione/rimborsi`, ruolo *Rimborsi e spese*; il *Cassiere* vede solo le domande da versare e versate):
  1. *Elenco per la seduta*: le domande da decidere, prima la lista d’attesa e poi in ordine di arrivo, senza IBAN.
  2. Dopo la seduta si riporta la decisione: **Approvata** (contributo, data della seduta, anno del budget), **lista d’attesa**
     o **Non accolta**. Non si può superare il budget di 7500 franchi all’anno.
  3. Finito il corso, il capogita carica l’attestato (nella pagina iniziale e nel menu lo vede tra le cose da fare). Le attività per la Sezione le segna a parte, anche un po’ alla volta durante l’anno: spunta le sue gite del programma, come capogita o co-capogita, dal 1° gennaio dell’anno del corso a oggi (archivio `programma`, vedi sotto; i giorni si contano da soli). Le attività fuori programma non contano; quando ci sono l’attestato e almeno 4 gite e 10 giorni, chiede il versamento.
  4. Chi ha il ruolo *Rimborsi e spese* verifica attestato, gite e giorni: **Verificata** la passa al cassiere; se manca qualcosa la rimanda al capogita con un messaggio.
  5. Il cassiere fa il versamento, poi **Versato**.

  Nessuno può decidere o versare la propria domanda: servono almeno due persone con il ruolo *Rimborsi e spese* e due con *Cassiere*. Per le prove `PROPRIE = true` in `rimborsi.js` lo permette: poi va rimesso a `false`. L’IBAN non compare mai
  nelle e-mail. Le domande concluse si cancellano dopo 24 mesi, con attestati e ricevute.
- **Tassa d’iscrizione** (`/tassa` e `/gestione/tassa`; i vecchi `/quota` rimandano lì; ruolo *Cassiere*; nel codice e nel database «tasse»: `tasse.js`, QR-fattura in `qr.js`), **in prova**: la tassa
  d’iscrizione alle gite, 5 franchi al giorno per partecipante (capogita e co-capogita esclusi), prevista dal 2028.
  1. Ogni notte si copiano le gite dal programma del sito, perché Droptour toglie quelle passate. Contano quelle per *Attivi*, *Seniori* o *Tutti*;
     non corsi, soccorso, eventi, cultura e gite solo Giovani (`GRUPPI` e `TIPI_ESCLUSI`). Quelle annullate su Droptour si tolgono da sole, anche se già dichiarate, finché non sono in un
     versamento; per 14 giorni dopo l’inizio si riguarda la loro scheda, perché l’elenco di Droptour perde le annullate dell’ultimo momento (`annullateTardi()` in `programma.js`).
  2. Il capogita scrive quante persone devono la tassa (proposti gli iscritti di Droptour). Nelle gite miste toglie lui i giovani (i senior pagano). Solo il numero, mai i nomi.
  3. Quando vuole, di solito a fine stagione (31.5 e 30.11), versa tutto insieme con una QR-fattura sul conto della sezione.
  4. Il cassiere cerca il riferimento `RF… GITE…` sul conto e conferma. Dopo 24 mesi i dati si cancellano.

  Finché `PROVA` è `true` la vedono tutti e si possono dichiarare anche gite future. **Per attivarla**: `PROVA = false` e `DAL` al primo
  giorno in `tasse.js`; svuota le tabelle `tasse` e `versamenti`; aggiungi la tassa ai quattro testi sulla
  privacy; fai confermare al cassiere intestatario e indirizzo del conto (`CONTO`).
- **Spese delle gite** (`/spese` e `/gestione/spese`, ruoli *Rimborsi e spese* e *Cassiere*; `spese.js`), **in prova**: il capogita sceglie la gita tra le sue dell’ultimo anno nel programma (o ne scrive una fuori programma; chi gestisce vede anche la tassa d’iscrizione di quella gita) e scrive i chilometri in auto (15 centesimi l’uno, calcolati sull’auto piena,
  `TARIFFA_KM`), mezzi pubblici, pernottamento e pasti, altro, con le ricevute (facoltative solo per l’auto) e l’IBAN. Chi ha il ruolo *Rimborsi e spese* la approva, anche
  per meno del richiesto e con un messaggio, o non la accoglie; il cassiere vede l’IBAN, versa l’importo approvato e conferma. Il capogita riceve un’e-mail a ogni passaggio. In cima alla gestione si confrontano le tasse ricevute e le spese versate. Dopo 24 mesi le richieste concluse si cancellano con le
  ricevute, restano i totali. Oggi la sezione non rimborsa queste spese: mancano le regole del comitato (importi massimi, termine, chi approva).

  Nessuno approva o versa le proprie: servono due persone per ruolo. **Per metterla in vigore**: svuota la tabella `spese`; aggiungi spese, ricevute e IBAN ai
  quattro testi sulla privacy.
- **Pagamenti** (`/gestione/pagamenti`, nel menu sotto Amministrazione ma con il ruolo *Cassiere*; `pagamenti.js`): le spese gite approvate e i rimborsi formazione da versare, insieme. Il cassiere sceglie
  quali e scarica un file pain.001 (ISO 20022, SPS 2022) da caricare nell’e-banking della sezione: dal conto `CONTO` di `tasse.js`, banca presa dall’IBAN, intestatario = prima riga
  di «Intestatario del conto e indirizzo», nessun indirizzo. Solo conti CH/LI: quelli esteri si pagano a mano. Il file non cambia lo stato (nel registro resta «Nel file per l’e-banking»);
  dopo il pagamento «Segna come versati» fa come «Versato» nelle singole pratiche, e-mail comprese. Mai le proprie pratiche. Provare il primo file con la banca prima di usarlo davvero.
- **Le mie gite** (`/gite`, tutti; `programma.js`): dall’archivio del programma, le gite condotte come capogita o co-capogita anno per anno. Contano le gite fatte e non annullate. Il titolo apre i dettagli nell’area (`/gite/<numero>`, dove portano anche statistiche, ricerca e calendario; tabella `programma_schede`, copiata ogni notte da `data/gite.json`: restano anche dopo che Droptour toglie la gita; per quelle più vecchie dell’archivio, dati essenziali da `storico_gite`); le modifiche si fanno solo su Droptour.
  Non stanno nella pagina iniziale, apposta: le gite si gestiscono su Droptour, qui solo alcune cose legate alle gite.
- **Preparazione della gita** (`/gite/<numero>/preparazione`, pulsante su ogni gita futura in «Le mie gite», tranne eventi, soccorso e cultura; `preparazione.js`, tabelle `preparazioni` e
  `preparazioni_storia`): itinerario, tabella di marcia, alternative, note datate su meteo e condizioni, 3x3, cordate, materiale (elenco secondo la tipologia, `MATERIALE`), organizzazione, emergenza,
  controllo in sei punti e decisione. **Estiva o invernale**: proposta da tipologia e mese (`stagioneProposta()`), si cambia in cima al modulo; cambiano gli aiuti e le parti con «solo» (inverno: zone a rischio
  valanghe, bollettino, fauna; estate: Riskbox del formulario CAS). Quello che la stagione nasconde resta salvato, ma non si stampa. I tempi si calcolano in chilometri-sforzo (`marcia()` in `preparazione-browser.js`,
  usata anche dal server); le soglie della Riskbox (`riskbox()`) sono nostre, il formulario dà solo l’immagine della scatola. Anteprima e stampa hanno il marchio CAS e, per ogni sezione, icona e colore (`ICONE` in `foglio-emergenza.js`: verde percorso, blu condizioni e rischi, ocra persone e materiale, rosso emergenza): una sezione nuova vuole la sua icona. **Partecipanti e contatti d’emergenza**: il capogita sceglie l’Excel degli iscritti di Droptour, che si legge nel browser (`iscritti()` in `preparazione-browser.js`) e non viene caricato; si salvano solo nome, telefono e contatto (tabella `preparazioni_partecipanti`, una lista per gita che si sovrascrive), nella storia solo il numero di persone. La vedono i capigita della gita e il ruolo *Sicurezza*, si stampa su una pagina a parte e si cancella 30 giorni dopo la gita (`CONSERVA_PARTECIPANTI`). Le domande della gita nell’Excel non hanno intestazione: il contatto è la colonna in fondo con più numeri di telefono. «Manda la lista» in «Le mie gite» mette la lista salvata nel messaggio per WhatsApp (`testoLista()` in `emergenza.js`). **Cartina e foto**: fino a quattro immagini JPG o PNG per gita con didascalia (tabella `preparazioni_immagini`, file in R2 in `preparazioni/`, rimpicciolite nel browser), stampate dopo la tabella di marcia; le vede solo chi può leggere la preparazione (`/preparazione/immagine/<id>`). Una immagine tolta non si vede più, ma resta in archivio fino alla cancellazione della preparazione. In fondo alla stampa, se si vuole, il foglio d’emergenza (`foglio-emergenza.js`, riassunto
  di quello CAS/SGGM/G+S con il protocollo da compilare a mano: niente di quello che ci si scrive arriva nell’area). Un modulo
  per gita, lo stesso per capogita e co-capogita (chi risulta su Droptour); lo legge, senza poterlo cambiare, anche il ruolo *Sicurezza*, che in Gestione › Gite › Sicurezza (`/gestione/sicurezza`) vede per ogni
  gita, prossima o passata, se la preparazione manca, è in corso o è pronta (dal 22.12.2026, `DAL`). Si salva e si riprende; se intanto l’altro ha salvato, i campi si uniscono e solo quelli
  cambiati da tutti e due si ripropongono. Ogni salvataggio resta nella storia con ora, nome e campi cambiati, e compare in fondo alla stampa (`/anteprima`). Dal giorno dopo la gita si può
  solo leggere e stampare; si cancella dopo 36 mesi (`CONSERVA_PREPARAZIONI`).
- **In caso d’incidente** (`/emergenza`, nel menu sotto Gite, tutti tranne le capanne; `emergenza.js`): dal libretto dei capigita, chi chiamare per un evento maggiore o lieve, che cosa fare,
  la regola sulle comunicazioni, i contatti da salvare in rubrica (`.vcf`, per quando non c’è rete). In «Le mie gite» la sezione «Prima e dopo ogni gita» (`sezioneLista()`) dice a chi mandare la lista dei partecipanti (referente invernale o estivo secondo la tipologia) e il fine gita. I pulsanti per WhatsApp ci sono solo dal giorno prima della gita (il fine gita da quando comincia fino a mezzogiorno del giorno dopo): allora la sezione sta in cima ed è anche in «Da fare»; se no restano solo i nomi, più sotto. Nomi e numeri stanno **solo in D1** (`impostazioni`, riga `emergenza`), mai nel codice, che è
  pubblico: li cambia il ruolo *Amministrazione* in Gestione › Amministrazione › Emergenza (`/gestione/emergenza`: tre per l’evento maggiore, due per quello lieve, uno per le gite invernali e uno per le estive).
- **Cerca sostituto** (dentro «Le mie gite», senza voce di menu; modulo e azioni in `/gite/sostituto`; `sostituti.js`, tabelle `sostituti` e `offerte_sostituti`): per una sua gita futura del programma il capogita cerca un sostituto o un
  co-capogita con il link accanto alla gita. Gli altri capigita vedono la ricerca nel numero su «Le mie gite» e sotto le loro gite («Chi cerca un sostituto», una riga da aprire), e premono «Mi offro» o «Non posso» (tabella `no_sostituti`: toglie la ricerca dal loro numero, chi cerca non lo sa); lui sceglie, chi è scelto riceve i contatti e gli altri sanno che è stato trovato.
  Per la ricerca non parte nessuna e-mail, di proposito (consumerebbe quelle del giorno): si scrive solo a chi cerca quando qualcuno si offre, e a chi si è offerto quando è deciso. Il nome su
  Droptour va cambiato a mano: il numero su «Le mie gite» lo ricorda finché il programma copiato di notte non è aggiornato. Ricerche, offerte e telefoni si cancellano la notte dopo l’inizio della gita.
- **Annullare una gita** (dentro «Le mie gite», modulo in `/gite/annullamento`; `annullamenti.js`, tabella `annullamenti`): il capogita non la annulla da sé, lo chiede con un motivo dal link accanto alla gita. Il referente
  del ruolo *Programma gite* riceve un’e-mail e chi ha il ruolo accetta o rifiuta (con un motivo) in Gestione › Programma gite; il capogita riceve la risposta. Accettata, la gita va annullata a mano su Droptour: il numero su «Programma gite» lo ricorda finché
  la copia del programma non la dà annullata (alle 2:40 e alle 8 UTC: le gite vengono da `data/gite.json`, ma lo stato si legge direttamente da Droptour, `statiDroptour()` in `programma.js`). Le richieste si cancellano la notte dopo l’inizio della gita. Che i capigita non possano annullare da Droptour si imposta là, non qui.
- **App e notifiche** (`/impostazioni`, `notifiche.js`, `push.js`; accese nell’area vera dal 22.12.2026, con le e-mail ancora sospese per tutti gli altri): l’area si installa sul telefono come un’app e le novità arrivano come notifiche al posto delle
  e-mail; se nessun dispositivo le riceve parte l’e-mail. Restano per e-mail il codice e le ricevute di quello che uno manda da sé. Il noleggio passa da qui con il collegamento `AREA` (`Avvisi` in `worker.js`). Testi generici, senza nomi né importi. Le
  ricerche di «Cerca sostituto» avvisano chi ha le notifiche. Su iPhone funzionano solo con l’app installata (Safari › Condividi › Aggiungi alla schermata Home);
  su Android conviene installarla con Chrome: con Edge le notifiche hanno l’icona del browser (provato il 22.12.2026).
  App e iscrizioni valgono per l’indirizzo: **se cambia, tutti devono reinstallare e riattivare**, quindi conviene annunciarla ai capigita solo con quello definitivo.
  Servono: la coda (`npx wrangler queues create casticino-notifiche`, blocchi `queues` di `wrangler.toml`), il segreto `VAPID_PRIVATA` (una chiave P-256 in formato JWK: `kty`, `crv`, `x`, `y`, `d`;
  mai scriverla altrove, e se cambia tutti devono riattivare) e il collegamento `AREA` in `noleggio/wrangler.toml`. Senza coda o segreto l’area funziona come prima, solo con le e-mail.
- **Statistiche** (Gestione › Gite, `/gestione/statistiche`, ruoli *Programma gite*, *Amministratore*, *Formazione*, *Rimborsi e spese*; `statistiche.js`): le gite dal 2017
  (tabella `storico_gite`), con la vista Capigita: attività per anno, giorni già fatti e gite ancora in programma nell’anno scelto. `/gestione/capigita`, la pagina di prima, rimanda lì.
- **Le mie impostazioni** (`/impostazioni`, tutti, ultima voce del menu personale; nella barra larga è la rotella accanto al nome; `preferenze.js`; chi ha il ruolo *Amministratore* vede in fondo anche le impostazioni dell’area, vedi sotto): quali e-mail ricevere, per tipologia (`TIPI_MAIL` in `comune.js`:
  comande, noleggio, corsi, scadenze delle qualifiche, rimborsi, tassa d’iscrizione, spese, pratiche da gestire; ognuno vede solo quelle delle sue voci e dei suoi ruoli), tutte **accese** di base:
  la tabella `mail_spente` tiene solo quelle spente. Le e-mail a una persona partono con `mailA(c, tipo, …)`, che salta quelle spente; codice per entrare e accesso dato
  partono sempre. Le e-mail del noleggio le manda il suo servizio: la scelta va anche là (`silenzia()` di `Gestione`, tabella `senza_mail`). Sotto, il calendario personale:
- **Il mio profilo sul sito** (`/impostazioni/profilo`, solo chi compare in Comitato, Organizzazione o Capigita; `profilo()` in `redazione.js`): foto e presentazione,
  scritte nella sua scheda (`data/persone.json`), abbinata per nome (`chiave()` in `programma.js`). Chi c’è e con quale ruolo lo decide l’amministrazione.
- **Conto per i rimborsi** (nelle impostazioni; tabella `conti`): IBAN, intestatario e indirizzo, scritti una volta. Se c’è, i moduli di *Rimborsi formazione* e *Spese delle gite* lo mostrano e non lo chiedono più (`sceltaConto()` e `leggiConto()` in `comune.js`); se no si scrive
  nel modulo come prima. Ogni domanda ne tiene una copia, che vede solo il cassiere; il conto salvato si cancella con la persona.
- **Calendario** (nelle impostazioni; `/calendario` rimanda lì; `calendario.js`): un indirizzo segreto `/calendario/<gettone>.ics` (iCalendar, senza accesso) da abbonare in Google, Apple o Outlook:
  le gite condotte dell’ultimo anno e future (anche annullate, segnate così), i termini della tassa d’iscrizione per chi la vede, le scadenze delle qualifiche. Si crea, cambia o spegne
  dalla pagina; il gettone sta in chiaro nella tabella `calendari` perché la pagina possa mostrarlo di nuovo.
- **Noleggio per le gite dal programma**: in `/materiale-gite` il capogita vede le sue gite da una settimana a tre mesi da oggi; scegliendone una, date, nome e tipologia
  (corso per i COR, giovani per le gite solo Giovani, altrimenti gita) si compilano da soli (`?gita=<numero Droptour>`).
- **Proposte programma** (`/proposte`, nel menu sotto Gite; `proposte.js`, `proposte-browser.js`, `proiezione-browser.js`, `xlsx.js`): il calendario del prossimo
  programma e il modulo per proporre le gite. **Tutto si fa qui**: proporre, correggere, esportare, proiettare, anno e chiusura dell’inserimento. Le gite stanno nella tabella
  `proposte` di D1; anno e chiusura in `impostazioni` (`programma_anno`, `programma_chiusura`). I capigita vedono la voce solo con le proposte aperte; finché sono aperte e la chiusura non è passata, la pagina iniziale mostra in cima il riquadro «Programma gite <anno>» (`richiamoProposte()`); le gite inserite qui
  hanno `autore = area:<numero della persona>` e le modifica o elimina solo chi le ha inserite, finché l’inserimento è aperto. Le liste di tipologie (con i colori),
  difficoltà, gruppi e condizione fisica sono in cima a `proposte.js`. I nomi suggeriti per capogita e co-capogita vengono da `data/capigita.json` del sito, da chi è
  nell’area e dai nomi già usati. Chi non sa con chi fare la gita spunta «Cerco un co-capogita» (`cerca_co`): lo vedono i capigita nel numero su «Proposte programma», in «Cercano un co-capogita», nel calendario
  e nella proiezione; con «Mi offro» il nome di chi si offre entra nella gita, con «Non posso» (tabella `no_proposte`) sparisce solo dal proprio numero. Nessuna e-mail né notifica, di proposito. Fino a 720px di larghezza `proposte-browser.js` mostra il calendario come elenco per mese (le barre non si leggerebbero più).
  Nel modulo si sceglie prima la tipologia: sotto il titolo compaiono esempi dei programmi passati (`ESEMPI`); per un corso nuovo si inseriscono insieme la giornata di prova
  (facoltativa) e fino a 8 uscite (`USCITE`), e ogni data diventa una voce a sé con lo stesso contenuto («…, giornata di prova», «…, 1a uscita»), da correggere poi una per una;
  corsi ed eventi non hanno data alternativa (`SENZA_RISERVA`).
  Fino a dicembre 2026 i dati stavano nel Postgres (Neon) di **cas-calendario**, un’app Flask su Render: le 179 gite del programma 2027 sono state copiate qui con gli
  stessi numeri (`impostazioni.proposte_copiate`) e l’app è stata chiusa.
- **Programma gite** (`/gestione/programma`, ruolo *Programma gite*, nel menu sotto Gite): apre e chiude le proposte (spunta `proposte_gite` in D1), imposta anno e chiusura,
  corregge ed elimina tutte le gite anche a inserimento chiuso (l’autore resta quello di prima; la scheda dice chi l’ha inserita), inserisce anche a inserimento chiuso,
  esporta l’Excel (`/gestione/programma/export.xlsx`, file fatto da `xlsx.js` senza librerie) e apre la **proiezione** a schermo intero per la serata capigita
  (`/gestione/programma/proiezione`, una pagina a sé senza menu; `proiezione-browser.js`, la proiezione di cas-calendario): un mese per riga, due righe sullo schermo, che
  scorrono da sole; calendario, proiezione ed Excel mostrano solo le gite che cominciano nell’anno del programma (le altre restano salvate: per rivederle si rimette quell’anno); a destra le ultime gite inserite, che lampeggiano per un minuto, l’indirizzo per inserirle, la legenda e il numero di gite. Rilegge le gite ogni 3 secondi
  (`/gestione/programma/proiezione.json`, con l’ETag). Spazio: pausa; frecce: un mese avanti o indietro; Esc: esce. Tempi in `TEMPI` di `proposte.js`.
- **Idee e suggerimenti** (`/idee`, tutti; `idee.js`): la casella delle idee. Si manda con il proprio nome o in forma anonima: allora nella tabella `idee` restano vuoti
  numero, nome ed e-mail, la data è solo il giorno e il registro non ne tiene traccia. Il referente del ruolo *Redattore* riceve un’e-mail (tipo «Pratiche da gestire», senza il testo),
  le legge in Redazione › **Idee** (`/gestione/idee`, contate nel menu finché non sono segnate come lette) e può eliminarle; si cancellano da sole dopo 24 mesi (`CONSERVA_IDEE`).
- **Ruoli in due**: in Accesso e ruoli un avviso rosso se *Rimborsi e spese* ha meno di due persone (`IN_DUE` in `worker.js`). Il cassiere può essere uno solo: fa solo il cassiere.
- **Archivio del programma** (`programma.js`, tabella `programma`): ogni notte si copiano tutte le gite di `data/gite.json` del sito, di tutti i gruppi, con i nomi dei capigita, perché Droptour toglie
  quelle passate. Lo usano i rimborsi (attività), le spese e la tassa d’iscrizione; il capogita è riconosciuto dal nome, senza badare ad accenti e ordine. Dopo 30 mesi le gite si cancellano.
- **Impostazioni dell’area** (sezione «Per tutta l’area» in fondo alle «Impostazioni», `/impostazioni#area`, solo per il ruolo *Amministratore*; `/gestione/impostazioni` rimanda lì; `sezioneArea()`/`salvaArea()` in `impostazioni.js`): due spunte, **spente** all’inizio. La seconda accende i promemoria sulle pratiche
  in sospeso (`solleciti.js`, testo in `REGOLA_SOLLECITI`): al capogita per l’attestato di un rimborso approvato (14 giorni e 2 mesi dopo la fine del corso) e per le tasse
  d’iscrizione da dichiarare o versare (14 giorni prima del termine di stagione); il lunedì, a chi gestisce, un’e-mail sola con le pratiche ferme da più di 7 giorni. Ogni promemoria
  parte una volta sola (tabella `solleciti`), al massimo 40 a notte. La prima spunta è per i
  promemoria di formazione. Accesa, di notte parte un’e-mail circa 6 mesi e 2 mesi prima che una qualifica scada (`PROMEMORIA` in `formazione.js`), se
  la persona non ha già chiesto un corso che la rinnova; al massimo 20 per notte. La pagina dice quante persone la riceverebbero.
- **Funzioni dell’area** (`/impostazioni#funzioni`, stesso ruolo): quali funzioni vedono i capigita (`FUNZIONI` in `comune.js`, spente nella riga `funzioni_spente` di `impostazioni`; all’inizio tutte
  accese). Una funzione spenta sparisce da menu, pagina iniziale, ricerca, calendario e promemoria e la sua pagina non si apre; la vede solo chi la gestisce. La gestione e i dati restano.
  Per la tassa non basta: prima di metterla in vigore vanno fatti anche i passi scritti sopra (`PROVA`).
- **Avviso interno** (`/gestione/avviso`, ruolo *Amministratore*; `impostazioni.js`): una barra in cima a tutte le pagine dell’area, fino all’ultimo giorno scelto. Nessuna e-mail.
- **Mercatino** (`/gestione/mercatino`, ruolo *Materiale*): gli annunci mandati con il modulo del sito (`annunci.js`) restano
  nel database e nell’archivio finché il responsabile del materiale li approva; poi diventano un file del sito. Rifiutati e tolti si cancellano dopo 30
  giorni, i dati di quelli pubblicati dopo 12 mesi. Il controllo anti-robot passa dal servizio del noleggio (`Gestione.umano()`), che ha la chiave
  di Turnstile. Le risposte alle e-mail arrivano al referente del ruolo «Materiale».
- **Redazione** (`/redazione`, solo con il ruolo *Redattore*): news, avvisi e testi delle
  capanne, e le ultime modifiche con il nome di chi le ha fatte. Guida: `REDAZIONE.md`.
- **Persone sul sito** (`/gestione/persone-sito`, ruolo *Amministratore*; `personeSito()` in `redazione.js`): comitato, dicasteri e capigita delle
  pagine del sito e i contatti delle capanne (`/gestione/persone-sito/guardiani`, raccolta `contatti`: `data/testi/contatti/<capanna>.json`, il riquadro
  «Senti il guardiano prima di partire»; foto e testo «Chi vi accoglie» e la cucina restano alla redazione, «Testi capanne», `/redazione/capanne`), con gli stessi moduli e la stessa pubblicazione della redazione (`data/persone.json` = una scheda per persona con foto e presentazione; `data/persone/*.json` e `data/capigita.json` = solo nome e ruolo, il nome richiama la scheda; foto in
  `assets/img/persone/caricate/`, poi `scripts/prepara_persone.py`). Chi ha questo ruolo, come chi pubblica sul sito, ha sessioni più corte.
- **Da fare**: nella pagina iniziale solo la propria gita di oggi o domani e i documenti da confermare (`IN_EVIDENZA` in `worker.js`). Tutto il resto è un numero sulla scheda e sulla voce del menu: le cose che aspettano la persona (comande da pagare o ritirare, corsi finiti, rimborsi da concludere, tasse da dichiarare da una settimana prima della gita) (`mieDaFare()` in `worker.js`) e quelle di gestione.
- **Chi non è capogita** (per esempio un cassiere) non vede «Le mie gite», «Tassa d’iscrizione», «Spese» e «Proposte programma», né i loro numeri e le notifiche di chi cerca un sostituto (`SOLO_CAPIGITA` in `comune.js`). È capogita chi è nella pagina Capigita del sito o conduce una gita del programma (`chiaviCapigita()` in `proposte.js`, confronto per nome). A chi manca basta aggiungerlo in «Persone sul sito» › Capigita (nella stessa pagina, «Non capigita» elenca chi ha accesso ma non è riconosciuto); le pagine si aprono comunque con l’indirizzo.
- **Menu di gestione**: per temi (`GESTIONE` in `comune.js`): Materiale, Gite, Formazione, Redazione, Amministrazione. Ognuno vede solo le voci dei suoi ruoli. I numeri contano solo quello che aspetta un’azione di chi gestisce. Comande: da accettare o con il
  pagamento scaduto. Noleggio: da confermare. Magazzino: controlli e sostituzioni scaduti. Mercatino: da approvare. Corsi: da approvare o da iscrivere. Persone: richieste di accesso. Rimborsi: da decidere o da verificare, o da versare per il cassiere, esclusa la propria domanda. Tassa d’iscrizione: versamenti da controllare. Spese: da approvare, o da versare per il cassiere.
- **Riepilogo** (`/gestione/riepilogo`, per ora non è nel menu: si scrive l’indirizzo): totali per anno, senza nomi. Chi gestisce il materiale vede noleggi, gite, corsi e comande, chi
  gestisce i rimborsi il fondo, l’amministrazione tutto. Le pratiche eliminate a mano non contano più.
- **Registro**: in ogni comanda e domanda, «Chi ha fatto cosa» elenca i passaggi con data, ora e nome. Lo vede solo chi
  gestisce, non si può modificare e si cancella con la comanda o la domanda.

## Prova in locale

Serve Node.js. I comandi `npx wrangler …` si lanciano **da questa cartella** (`scripts/monitori`).
Crea `.dev.vars` (ignorato da git) con una sola riga, `SVILUPPO=1`: le e-mail, codice compreso, appaiono nel terminale e non partono.
```bash
npx wrangler d1 execute casticino-monitori --local --file=schema.sql
npx wrangler d1 execute casticino-monitori --local --command "INSERT INTO monitori (nome, email, ruoli, creato) VALUES ('Nome Cognome', 'nome@example.ch', 'amministrazione', datetime('now'))"
npx wrangler dev                  # http://localhost:8787
```
Dati e documenti di prova restano in `.wrangler/`, ignorata da git.

## Indirizzo

Il Worker si chiama `casticino` ed è online su `https://casticino.fole89.workers.dev/`; database e archivio hanno ancora il nome
`casticino-monitori`. Fino al 18.12.2026 l'indirizzo era `casticino-monitori.fole89.workers.dev`: quel Worker ora è solo un rimando 308
allo stesso percorso (`vecchio.js`, pubblicato con `npx wrangler deploy -c vecchio.toml`), così link nelle e-mail e calendari personali
già aggiunti continuano a funzionare.

## Area di prova (dimostrazione)

`https://casticino-demo.fole89.workers.dev/`: la stessa area con persone e dati inventati, per presentarla al comitato e ai capigita
(`demo.js`, `[env.demo]` in `wrangler.toml` di questa cartella e di `scripts/noleggio`). Con la variabile `DEMO = "1"`:
- si entra scegliendo una delle dieci persone di `DEMO_PERSONE` (`comune.js`), una per ruolo, una capanna e il presidente con tutti; la barra gialla in cima
  cambia persona in un clic e, per chi ha il ruolo di amministratore, «Riparti da capo»;
- le e-mail non partono: `mail()` le scrive nella tabella `posta` e si leggono in «Posta inviata» (`/demo/posta`), con quelle del noleggio di prova;
- la redazione non scrive su GitHub: `github.js` legge e salva nella tabella `demo_file` (news e annunci inventati, gli altri file copiati dal sito pubblico);
- il programma non si copia da Droptour (`copiaProgramma()`): gite, comande, rimborsi, corsi, proposte, ecc. li mette `azzera()`, con le date spostate su oggi,
  ogni notte (cron delle 3:10) e la prima volta che si apre la pagina con il database vuoto. Il noleggio di prova (`casticino-noleggio-demo`,
  database suo) lo riempie l'area con `azzeraDemo()`.

Database `casticino-demo` e `casticino-noleggio-demo`, archivio `casticino-demo`: niente dati veri, niente segreti. Dopo un cambio del codice:
```bash
cd scripts/noleggio && npx wrangler deploy --env demo
cd ../monitori && npx wrangler deploy --env demo
```
Una tabella nuova in `schema.sql` va creata anche lì (`npx wrangler d1 execute casticino-demo --env demo --remote --file=schema.sql`) e,
se deve avere dati di partenza, aggiunta in `TABELLE` e in `azzera()` di `demo.js`.

## Attivazione (una volta sola)

R2 va prima attivato nel pannello di Cloudflare (**R2 › Overview**): chiede un metodo di pagamento anche per il piano
gratuito, che comprende 10 GB.
```bash
npx wrangler login
npx wrangler d1 create casticino-monitori --location weur
npx wrangler r2 bucket create casticino-monitori --location weur
```
Copia il `database_id` stampato in `wrangler.toml` (al posto di `DA-COMPILARE`), poi crea le tabelle e il primo
amministratore, con il suo nome e il suo indirizzo (in minuscolo):
```bash
npx wrangler d1 execute casticino-monitori --remote --file=schema.sql
npx wrangler d1 execute casticino-monitori --remote --command "INSERT INTO monitori (nome, email, ruoli, creato) VALUES ('Nome Cognome', 'nome@example.ch', 'amministrazione', datetime('now'))"
npx wrangler deploy
npx wrangler secret put BREVO_API_KEY
```
Poi entra e, in *Accesso e ruoli*, dai i ruoli *Materiale*, *Formazione*, *Rimborsi e spese* e *Cassiere* a chi se ne occupa.

### Collegare la redazione

La redazione salva su GitHub attraverso un’applicazione che può scrivere solo in questo repository.
1. GitHub › **Settings › Developer settings › GitHub Apps › New GitHub App**:
   - *GitHub App name*: `CAS Ticino redazione`; *Homepage URL*: l’indirizzo del sito;
   - *Webhook*: togli la spunta **Active**;
   - *Repository permissions*: **Contents › Read and write**, nient’altro;
   - *Where can this GitHub App be installed?*: **Only on this account**. Poi **Create GitHub App**.
2. Copia il **Client ID** in `GITHUB_APP_ID` (`wrangler.toml`).
3. **Generate a private key**: il browser scarica un file `.pem`. Non va mai nel repository.
4. **Install App › Install › Only select repositories** e scegli il repository del sito.
5. Da questa cartella, in PowerShell:
   ```powershell
   Get-Content "<percorso del file>.pem" -Raw | npx wrangler secret put GITHUB_APP_KEY
   npx wrangler d1 execute casticino-monitori --remote --file=schema.sql
   npx wrangler deploy
   ```
   Poi cancella il file `.pem`: se serve di nuovo si genera un’altra chiave.
6. In *Accesso e ruoli* dai il ruolo *Redattore* a chi scrive.

`REPO` in `wrangler.toml` è il repository del sito. Se passa a un’organizzazione, si trasferisce anche l’applicazione
(**Advanced › Transfer ownership**) e la si installa lì.

L’archivio R2 deve restare privato: non attivare né l’indirizzo `r2.dev` né un dominio pubblico.
Non impostare mai `SVILUPPO` nel servizio pubblicato.

Le 300 e-mail al giorno del piano gratuito di Brevo sono in comune con il noleggio, se si usa lo stesso account.

## Prima di aprirla ai capigita

- **Privacy**: i testi pubblici (`PRIVACY` in `scripts/redesign/pagine_altre.py`) non descrivono più l’area, tolta di proposito il 21.12.2026, cookie compresi.
  I capigita sono informati con il regolamento sezionale, che accettano e che comprende il trattamento dei dati.
- **Mittente**: da un indirizzo Gmail i codici possono finire nella posta indesiderata. Con il dominio `casticino.ch`
  verificato su Brevo basta (anche `noreply@casticino.ch`, senza casella) cambiare `MAIL_MITTENTE` in `wrangler.toml` e rifare `npx wrangler deploy`.
- **Nessuna casella apposta**: noleggio, mercatino e richieste d’accesso arrivano a chi ha il ruolo («Materiale», «Amministratore»). Per chi non
  riesce a entrare la pagina di accesso indica `MAIL_AIUTO`, info@casticino.ch.
- **Link dal sito**: è «Accedi» nel menu in alto (`MONITORI` in `scripts/redesign/shared.py`). Se cambia l’indirizzo dell’area, si aggiorna lì.

## Copia dei dati e passaggio agli account della sezione

`python scripts/copia.py esporta <cartella>` scarica i database dell’area e del noleggio e i file privati; `ripristina` li ricarica in database vuoti.
Un nuovo tipo di file nell’archivio va aggiunto a `FILE` in `copia.py`, altrimenti non viene copiato. La lista per il passaggio è in `scripts/MIGRAZIONE.md`.

## Dopo il cambio di dominio (casticino.ch)

In `wrangler.toml` cambia `SITO` in `https://casticino.ch/`, poi `npx wrangler deploy`.
Se cambia l’indirizzo dell’area, aggiorna `MONITORI` in `scripts/redesign/shared.py` e il rimando in `admin/index.html`.
