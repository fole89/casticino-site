-- Database D1 dell'area riservata (worker.js).
-- Crearlo una volta: npx wrangler d1 execute casticino-monitori --remote --file=schema.sql

-- chi può entrare: l'elenco lo tiene l'amministratore in /gestione/persone
CREATE TABLE IF NOT EXISTS monitori (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,        -- sempre minuscola
  ruoli TEXT NOT NULL DEFAULT '',    -- separati da virgola, vedi RUOLI in worker.js; vuoto = capogita semplice
  attivo INTEGER NOT NULL DEFAULT 1, -- 0 = accesso tolto
  creato TEXT NOT NULL,
  capanna TEXT NOT NULL DEFAULT '',  -- accesso di una capanna (capanna.js): cristallina, adula…; vuoto = una persona
  ultimo_accesso TEXT              -- data e ora ISO, al massimo una scrittura all'ora (chiSono() in worker.js); vuoto = mai entrato
);
-- database già creati: ALTER TABLE monitori ADD COLUMN ultimo_accesso TEXT;
-- ALTER TABLE monitori ADD COLUMN capanna TEXT NOT NULL DEFAULT '';

-- chi ha chiesto l'accesso dalla pagina di login, finché l'amministrazione non approva o elimina
CREATE TABLE IF NOT EXISTS accessi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,        -- sempre minuscola
  motivo TEXT NOT NULL,
  creata TEXT NOT NULL
);

-- codici spediti per e-mail: una riga anche per gli indirizzi sconosciuti, così la risposta è sempre la stessa
CREATE TABLE IF NOT EXISTS codici (
  id TEXT PRIMARY KEY,               -- impronta del gettone nel cookie di chi ha chiesto il codice
  email TEXT NOT NULL,
  impronta TEXT NOT NULL,            -- impronta di gettone + codice: il codice in chiaro non si salva
  creato INTEGER NOT NULL,           -- millisecondi
  scade INTEGER NOT NULL,
  tentativi INTEGER NOT NULL DEFAULT 0,
  usato INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS codici_email ON codici (email, creato);

CREATE TABLE IF NOT EXISTS sessioni (
  id TEXT PRIMARY KEY,               -- impronta del gettone nel cookie
  monitore INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  scade INTEGER NOT NULL,            -- si sposta in avanti a ogni visita (chiSono() in worker.js)
  creata INTEGER NOT NULL DEFAULT 0  -- quando è stato scritto il codice: dopo un anno ne serve comunque uno nuovo
);

-- i PDF stanno nell'archivio R2, qui solo la scheda
CREATE TABLE IF NOT EXISTS documenti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titolo TEXT NOT NULL,
  categoria TEXT NOT NULL,
  chiave TEXT NOT NULL,              -- nome del file in R2
  dimensione INTEGER NOT NULL,       -- byte
  aggiornato TEXT NOT NULL,          -- data e ora ISO dell'ultimo caricamento
  conferma TEXT NOT NULL DEFAULT ''  -- da quando (data e ora ISO) si chiede a tutti di confermare la lettura; '' = non si chiede
);
-- database già creati: ALTER TABLE documenti ADD COLUMN conferma TEXT NOT NULL DEFAULT '';

-- chi ha confermato di aver letto un documento; vale se «quando» non viene prima di documenti.conferma
CREATE TABLE IF NOT EXISTS letture (
  documento INTEGER NOT NULL REFERENCES documenti (id) ON DELETE CASCADE,
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  quando TEXT NOT NULL,
  PRIMARY KEY (documento, persona)
);

-- comande di materiale personale (materiale.js)
CREATE TABLE IF NOT EXISTS comande (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  monitore INTEGER REFERENCES monitori (id) ON DELETE SET NULL,
  nome TEXT NOT NULL,                -- copia, se la persona viene tolta dall'elenco
  email TEXT NOT NULL,
  giorno TEXT NOT NULL,              -- data dell'ordine al fornitore, AAAA-MM-GG
  stato TEXT NOT NULL,               -- inviata, da_pagare, confermata, arrivata, consegnata, annullata
  righe TEXT NOT NULL,               -- JSON: [{nome, quantita, link}]
  note TEXT NOT NULL DEFAULT '',
  totale INTEGER,                    -- centesimi, scritto dal responsabile quando accetta
  pagamento TEXT NOT NULL DEFAULT '',-- come pagare
  paga_entro TEXT,                   -- AAAA-MM-GG
  messaggio TEXT NOT NULL DEFAULT '',-- consegna, oppure motivo dell'annullamento
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS comande_stato ON comande (stato, giorno);
CREATE INDEX IF NOT EXISTS comande_monitore ON comande (monitore);

-- domande al fondo per la formazione avanzata (rimborsi.js); importi in centesimi, date AAAA-MM-GG
CREATE TABLE IF NOT EXISTS rimborsi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  persona INTEGER REFERENCES monitori (id) ON DELETE SET NULL,
  nome TEXT NOT NULL,                -- copia, se la persona viene tolta dall'elenco
  email TEXT NOT NULL,
  tipo TEXT NOT NULL,                -- vedi TIPI in rimborsi.js
  corso TEXT NOT NULL,
  ente TEXT NOT NULL,
  dal TEXT NOT NULL,
  al TEXT NOT NULL,
  costo INTEGER NOT NULL,            -- quota del corso
  iban TEXT NOT NULL,
  conto TEXT NOT NULL,               -- intestatario e indirizzo
  note TEXT NOT NULL DEFAULT '',
  stato TEXT NOT NULL,               -- inviata, lista, approvata, verifica, da_versare, versata, rifiutata, ritirata
  contributo INTEGER,                -- deciso dal comitato
  anno INTEGER,                      -- budget su cui pesa
  seduta TEXT,                       -- data della decisione
  messaggio TEXT NOT NULL DEFAULT '',
  gite INTEGER,                      -- totali delle gite del programma scelte
  giorni INTEGER,
  programma TEXT NOT NULL DEFAULT '[]',-- JSON: copia delle gite del programma scelte (id, titolo, dal, al, giorni)
  attestato TEXT,                    -- nomi dei file in R2
  ricevuta TEXT,
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rimborsi_stato ON rimborsi (stato, anno);
CREATE INDEX IF NOT EXISTS rimborsi_persona ON rimborsi (persona);

-- corsi dei capigita (formazione.js); restano finché la persona è nell'elenco
-- database già creati: ALTER TABLE corsi ADD COLUMN scadenza TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS corsi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  ambito TEXT NOT NULL,              -- cas, gs o sanitario, vedi AMBITI in formazione.js: dice quale diploma rinnova
  disciplina TEXT NOT NULL DEFAULT '',-- vedi DISCIPLINE in corsi-gs.js; vuota per i sanitari
  aggiornamento INTEGER NOT NULL DEFAULT 0,-- 1: rinnova tutte le discipline dell'ambito
  corso TEXT NOT NULL,
  ente TEXT NOT NULL,                -- non si chiede più: vuoto nei corsi nuovi
  dal TEXT NOT NULL,                 -- AAAA-MM-GG; la scadenza si calcola da «al»
  al TEXT NOT NULL,
  scadenza TEXT NOT NULL DEFAULT '', -- solo sanitari: fino a quando vale l'attestato; vuota = 2 anni, vedi scadenze()
  note TEXT NOT NULL DEFAULT '',
  stato TEXT NOT NULL,               -- inviata, approvata, iscritto, concluso, rifiutata, annullata
  origine TEXT NOT NULL,             -- richiesta, dichiarata (già fatto, lo dice il capogita), responsabile
  messaggio TEXT NOT NULL DEFAULT '',-- motivo del rifiuto o dell'annullamento
  attestato TEXT,                    -- nome del file in R2
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS corsi_persona ON corsi (persona);
CREATE INDEX IF NOT EXISTS corsi_stato ON corsi (stato);

-- annunci del mercatino mandati dal sito (annunci.js); quelli approvati diventano data/mercatino/<voce>.json nel repository
CREATE TABLE IF NOT EXISTS annunci (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stato TEXT NOT NULL,               -- attesa, pubblicato, rifiutato, tolto
  tipo TEXT NOT NULL,                -- Vendo, Cerco, Regalo
  titolo TEXT NOT NULL,
  testo TEXT NOT NULL,
  prezzo TEXT NOT NULL DEFAULT '',
  luogo TEXT NOT NULL DEFAULT '',
  nome TEXT NOT NULL,                -- nome e contatto si pubblicano
  contatto TEXT NOT NULL,
  email TEXT NOT NULL,               -- solo per le comunicazioni, mai sul sito
  socio INTEGER NOT NULL DEFAULT 0,  -- lo dice chi scrive, non è verificato
  lingua TEXT NOT NULL,
  foto TEXT NOT NULL DEFAULT '[]',   -- JSON: nomi dei file in R2, finché non è approvato o rifiutato
  messaggio TEXT NOT NULL DEFAULT '',-- motivo del rifiuto
  voce TEXT,                         -- nome del file sul sito
  gettone TEXT,                      -- impronta del link personale per toglierlo
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS annunci_stato ON annunci (stato);
CREATE INDEX IF NOT EXISTS annunci_gettone ON annunci (gettone);

-- tasse d'iscrizione alle gite (tasse.js): una riga per gita, copiata dal programma perché Droptour toglie quelle passate
CREATE TABLE IF NOT EXISTS tasse (
  id INTEGER PRIMARY KEY,            -- numero Droptour della gita
  titolo TEXT NOT NULL,
  dal TEXT NOT NULL,
  al TEXT NOT NULL DEFAULT '',       -- vuoto: un giorno solo
  capigita TEXT NOT NULL,            -- JSON: nomi
  iscritti INTEGER NOT NULL DEFAULT 0,-- secondo Droptour, solo come proposta
  stato TEXT NOT NULL,               -- attesa, dichiarata
  partecipanti INTEGER,              -- chi deve la tassa, scritto dal capogita: solo il numero
  importo INTEGER NOT NULL DEFAULT 0,-- centesimi
  persona INTEGER REFERENCES monitori (id) ON DELETE SET NULL,-- chi ha dichiarato e versa
  nome TEXT NOT NULL DEFAULT '',
  versamento INTEGER,                -- vuoto: ancora da versare
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tasse_versamento ON tasse (versamento);

CREATE TABLE IF NOT EXISTS versamenti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,-- fa parte del riferimento di pagamento: non si riusa
  persona INTEGER REFERENCES monitori (id) ON DELETE SET NULL,
  nome TEXT NOT NULL,                -- copia, se la persona viene tolta dall'elenco
  email TEXT NOT NULL,
  importo INTEGER NOT NULL,          -- centesimi
  stato TEXT NOT NULL,               -- aperto, versato, annullato
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS versamenti_persona ON versamenti (persona);

-- chi ha fatto cosa: si scrive soltanto. Comande, rimborsi e corsi: si cancella con la riga a cui si riferisce;
-- redazione: riga = persona (0 = chi ha tolto il proprio annuncio), si cancella dopo 12 mesi
CREATE TABLE IF NOT EXISTS registro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tabella TEXT NOT NULL,             -- comande, rimborsi, corsi, tasse, versamenti, spese, redazione
  riga INTEGER NOT NULL,
  quando TEXT NOT NULL,              -- data e ora ISO
  chi TEXT NOT NULL,                 -- nome della persona in quel momento
  fatto TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS registro_riga ON registro (tabella, riga);

-- totali per anno delle pratiche già cancellate, senza nomi: li scrive la pulizia notturna (riepilogo.js)
CREATE TABLE IF NOT EXISTS riepilogo (
  anno INTEGER NOT NULL,
  cosa TEXT NOT NULL,                -- comande, rimborsi, spese
  volte INTEGER NOT NULL,
  totale INTEGER NOT NULL,           -- centesimi
  PRIMARY KEY (anno, cosa)
);

-- spese dei capigita per le gite (spese.js); importi in centesimi, date AAAA-MM-GG
CREATE TABLE IF NOT EXISTS spese (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  persona INTEGER REFERENCES monitori (id) ON DELETE SET NULL,
  nome TEXT NOT NULL,                -- copia, se la persona viene tolta dall'elenco
  email TEXT NOT NULL,
  gita_id INTEGER,                   -- numero Droptour, se la gita è nel programma (programma)
  gita TEXT NOT NULL,
  dal TEXT NOT NULL,
  al TEXT NOT NULL,
  km INTEGER NOT NULL DEFAULT 0,     -- in auto
  auto INTEGER NOT NULL DEFAULT 0,   -- km per la tariffa di quel momento
  mezzi INTEGER NOT NULL DEFAULT 0,  -- mezzi pubblici e biglietti
  pernottamento INTEGER NOT NULL DEFAULT 0,
  altro INTEGER NOT NULL DEFAULT 0,
  totale INTEGER NOT NULL,
  note TEXT NOT NULL,
  ricevute TEXT NOT NULL DEFAULT '[]',-- JSON: nomi dei file in R2
  iban TEXT NOT NULL,
  conto TEXT NOT NULL,               -- intestatario e indirizzo
  stato TEXT NOT NULL,               -- inviata, approvata, versata, rifiutata, ritirata
  versato INTEGER,                   -- importo riconosciuto all'approvazione, poi versato dal cassiere
  messaggio TEXT NOT NULL DEFAULT '',-- motivo del rifiuto
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS spese_stato ON spese (stato);
CREATE INDEX IF NOT EXISTS spese_persona ON spese (persona);

-- impostazioni dell'amministratore e avviso interno (impostazioni.js)
CREATE TABLE IF NOT EXISTS impostazioni (
  nome TEXT PRIMARY KEY,             -- promemoria_formazione e promemoria_pratiche (1 o 0), referente_<ruolo> (id della persona che riceve le e-mail), avviso (JSON: testo, scadenza, importante)
  valore TEXT NOT NULL,
  chi TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);

-- promemoria di formazione già spediti (formazione.js); si cancellano dopo la scadenza
CREATE TABLE IF NOT EXISTS promemoria (
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  scade TEXT NOT NULL,               -- AAAA-MM-GG
  tappa INTEGER NOT NULL,            -- giorni prima, vedi PROMEMORIA in formazione.js
  PRIMARY KEY (persona, scade, tappa)
);

-- archivio del programma gite, tutti i gruppi (programma.js): Droptour toglie le gite passate; si cancellano dopo 30 mesi
CREATE TABLE IF NOT EXISTS programma (
  id INTEGER PRIMARY KEY,            -- numero Droptour
  titolo TEXT NOT NULL,
  dal TEXT NOT NULL,
  al TEXT NOT NULL DEFAULT '',       -- vuoto: un giorno solo
  sigla TEXT NOT NULL DEFAULT '',    -- tipo di gita (ESC, SA, COR…)
  gruppi TEXT NOT NULL DEFAULT '[]', -- JSON
  capigita TEXT NOT NULL DEFAULT '[]',-- JSON: nomi
  annullata INTEGER NOT NULL DEFAULT 0,
  aggiornata TEXT NOT NULL,
  iscritti INTEGER,                  -- da Droptour alla copia della notte; solo numeri, nessun nome
  posti INTEGER                      -- 0 = senza limite
);
-- database già creati: ALTER TABLE programma ADD COLUMN iscritti INTEGER; ALTER TABLE programma ADD COLUMN posti INTEGER;
CREATE INDEX IF NOT EXISTS programma_dal ON programma (dal);
-- i dettagli per la pagina della gita (/gite/<numero>), da data/gite.json: JSON con tipo, stato, iscrizioni e scheda; a parte per non appesantire gli elenchi
CREATE TABLE IF NOT EXISTS programma_schede (
  id INTEGER PRIMARY KEY REFERENCES programma (id) ON DELETE CASCADE,
  dettagli TEXT NOT NULL
);

-- storico del programma per le statistiche (statistiche.js): le gite 2017–2027 importate una volta dalla vecchia dashboard,
-- poi aggiornato ogni notte da copiaProgramma(); non si cancella. Solo dati delle gite e nomi dei capigita
CREATE TABLE IF NOT EXISTS storico_gite (
  id INTEGER PRIMARY KEY,            -- numero Droptour
  titolo TEXT NOT NULL,
  dal TEXT NOT NULL,
  al TEXT NOT NULL DEFAULT '',       -- vuoto: un giorno solo
  sigla TEXT NOT NULL DEFAULT '',    -- ESC, SA, COR, SOC…
  tipo TEXT NOT NULL DEFAULT '',     -- il nome del tipo («Escursionismo»)
  gruppi TEXT NOT NULL DEFAULT '[]', -- JSON
  capigita TEXT NOT NULL DEFAULT '[]',-- JSON: nomi
  cond TEXT NOT NULL DEFAULT '',     -- condizione fisica A–D
  tecn TEXT NOT NULL DEFAULT '',     -- difficoltà tecnica (T2, PD, 5a…)
  stato TEXT NOT NULL DEFAULT '',    -- '', annullata, completa, nuova data
  posti INTEGER,                     -- 0 o vuoto = senza limite
  iscritti INTEGER,                  -- solo dalla copia della notte (dicembre 2026)
  durata TEXT,                       -- solo nelle gite importate: «Sera», «2 Giorni»…; se manca contano le date
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS storico_gite_dal ON storico_gite (dal);

-- promemoria sulle pratiche già spediti (solleciti.js): uno per chiave; si cancellano dopo 24 mesi
CREATE TABLE IF NOT EXISTS solleciti (
  chiave TEXT PRIMARY KEY,           -- attestato/<domanda>/<tappa>, quota/<persona>/<termine>, ferme/<persona>/<giorno>
  quando TEXT NOT NULL
);

-- calendario personale (calendario.js): l'indirizzo segreto di ognuno; senza riga il calendario è spento
CREATE TABLE IF NOT EXISTS calendari (
  persona INTEGER PRIMARY KEY REFERENCES monitori (id) ON DELETE CASCADE,
  gettone TEXT NOT NULL UNIQUE,      -- 64 cifre esadecimali, nell'indirizzo /calendario/<gettone>.ics
  creato TEXT NOT NULL
);

-- e-mail spente da ognuno nelle sue Impostazioni (preferenze.js, TIPI_MAIL in comune.js): una riga per tipo spento, senza righe arrivano tutte
CREATE TABLE IF NOT EXISTS mail_spente (
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,                -- comande, noleggio, formazione, scadenze, rimborsi, quota, spese, offerte, gestione
  PRIMARY KEY (persona, tipo)
);

-- il conto di ognuno per rimborsi e spese, scritto nelle sue Impostazioni (preferenze.js); ogni domanda ne tiene una copia
CREATE TABLE IF NOT EXISTS conti (
  persona INTEGER PRIMARY KEY REFERENCES monitori (id) ON DELETE CASCADE,
  iban TEXT NOT NULL,                -- senza spazi
  conto TEXT NOT NULL                -- intestatario e indirizzo
);

-- casella delle idee (idee.js): in forma anonima persona, nome ed e-mail restano vuoti; creata è solo il giorno. Si cancellano dopo 24 mesi
CREATE TABLE IF NOT EXISTS idee (
  id INTEGER PRIMARY KEY,
  persona INTEGER,                   -- per mostrare a ognuno le sue; senza legame: se la persona va via, l'idea resta con il nome
  nome TEXT,
  email TEXT,
  testo TEXT NOT NULL,
  creata TEXT NOT NULL,              -- AAAA-MM-GG
  letta INTEGER NOT NULL DEFAULT 0
);

-- proposte per il prossimo programma gite (proposte.js); fino a dicembre 2026 stavano nel Postgres (Neon) di cas-calendario.
-- gruppi: JSON; creata_il e modificata_il: UTC «AAAA-MM-GG HH:MM:SS»; autore: «area:<numero della persona>», vuoto = import da Excel.
-- Anno e chiusura dell'inserimento sono in impostazioni (programma_anno, programma_chiusura)
CREATE TABLE IF NOT EXISTS proposte (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titolo TEXT NOT NULL, capogita TEXT NOT NULL, co_capogita TEXT NOT NULL DEFAULT '',
  data_inizio TEXT NOT NULL, data_fine TEXT NOT NULL, data_alternativa TEXT NOT NULL DEFAULT '',
  gruppi TEXT NOT NULL DEFAULT '[]', tipologia TEXT NOT NULL, difficolta TEXT NOT NULL DEFAULT '',
  condizione TEXT NOT NULL DEFAULT '', guida TEXT NOT NULL DEFAULT '', numero_partecipanti TEXT NOT NULL DEFAULT '',
  descrizione TEXT NOT NULL DEFAULT '', alloggio TEXT NOT NULL DEFAULT '', ritrovo TEXT NOT NULL DEFAULT '',
  creata_il TEXT NOT NULL, modificata_il TEXT NOT NULL DEFAULT '', autore TEXT NOT NULL DEFAULT '',
  cerca_co INTEGER NOT NULL DEFAULT 0 -- 1: cerca un co-capogita; 2: trovato, si è offerto da qui
);
CREATE INDEX IF NOT EXISTS proposte_inizio ON proposte (data_inizio);
-- chi ha risposto «Non posso» a una proposta che cerca un co-capogita: gli sparisce solo da «Da fare»
CREATE TABLE IF NOT EXISTS no_proposte (
  proposta INTEGER NOT NULL REFERENCES proposte (id) ON DELETE CASCADE,
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  PRIMARY KEY (proposta, persona)
);

-- «Cerca sostituto» (sostituti.js): un capogita cerca un sostituto o un co-capogita per una sua gita futura, gli altri si offrono.
-- Si cancellano, offerte comprese, il giorno dopo l'inizio della gita
CREATE TABLE IF NOT EXISTS sostituti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gita INTEGER NOT NULL,             -- numero Droptour
  titolo TEXT NOT NULL,
  dal TEXT NOT NULL,
  al TEXT NOT NULL DEFAULT '',       -- vuoto: un giorno solo
  tipo TEXT NOT NULL,                -- sostituto o co
  testo TEXT NOT NULL DEFAULT '',
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,-- chi cerca
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  stato TEXT NOT NULL,               -- aperta, trovata, ritirata
  scelta INTEGER,                    -- la persona scelta
  scelto TEXT NOT NULL DEFAULT '',   -- il suo nome
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sostituti_stato ON sostituti (stato, dal);
CREATE TABLE IF NOT EXISTS offerte_sostituti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  richiesta INTEGER NOT NULL REFERENCES sostituti (id) ON DELETE CASCADE,
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  telefono TEXT NOT NULL DEFAULT '',
  nota TEXT NOT NULL DEFAULT '',
  creata TEXT NOT NULL,
  UNIQUE (richiesta, persona)
);
-- chi ha risposto «Non posso»: la ricerca non sta più nel suo «Da fare»
CREATE TABLE IF NOT EXISTS no_sostituti (
  richiesta INTEGER NOT NULL REFERENCES sostituti (id) ON DELETE CASCADE,
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  PRIMARY KEY (richiesta, persona)
);

-- richieste di annullare una gita del programma (annullamenti.js): decide chi ha il ruolo «programma», poi la annulla su Droptour.
-- Titolo, date e capigita sono quelli di «programma». Si cancellano il giorno dopo l'inizio della gita
CREATE TABLE IF NOT EXISTS annullamenti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gita INTEGER NOT NULL,             -- numero Droptour
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,-- chi lo chiede
  motivo TEXT NOT NULL,
  stato TEXT NOT NULL,               -- inviata, accettata, rifiutata, ritirata
  risposta TEXT NOT NULL DEFAULT '',
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS annullamenti_gita ON annullamenti (gita, stato);

-- dispositivi con le notifiche accese (push.js, notifiche.js). chiave: impronta del cookie «dispositivo»; endpoint, p256dh e auth li dà il browser
CREATE TABLE IF NOT EXISTS dispositivi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  persona INTEGER NOT NULL REFERENCES monitori (id) ON DELETE CASCADE,
  chiave TEXT NOT NULL UNIQUE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  creato TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dispositivi_persona ON dispositivi (persona);

-- preparazione delle gite (preparazione.js): un modulo per gita, lo stesso per capogita e co-capogita. Si cancella 36 mesi dopo la gita
CREATE TABLE IF NOT EXISTS preparazioni (
  gita INTEGER PRIMARY KEY,          -- numero Droptour; senza legame con «programma», che si cancella prima
  dal TEXT NOT NULL,
  versione INTEGER NOT NULL,         -- sale a ogni salvataggio
  dati TEXT NOT NULL,                -- JSON: i campi, le note datate, il materiale spuntato
  pronta INTEGER NOT NULL DEFAULT 0,
  chi TEXT NOT NULL,                 -- l'ultimo che ha salvato
  creata TEXT NOT NULL,
  aggiornata TEXT NOT NULL
);
-- ogni salvataggio, con i soli campi cambiati: mostra quando ci si è preparati e serve a unire i testi di due persone; non si modifica mai
CREATE TABLE IF NOT EXISTS preparazioni_storia (
  gita INTEGER NOT NULL,
  versione INTEGER NOT NULL,
  quando TEXT NOT NULL,
  chi TEXT NOT NULL,
  campi TEXT NOT NULL,               -- JSON
  PRIMARY KEY (gita, versione)
);
-- cartine, schizzi e foto della preparazione: i file sono nell'archivio privato. Quelle tolte restano fino alla cancellazione della preparazione
CREATE TABLE IF NOT EXISTS preparazioni_immagini (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  gita INTEGER NOT NULL,
  chiave TEXT NOT NULL,
  didascalia TEXT NOT NULL DEFAULT '',
  quando TEXT NOT NULL,
  chi TEXT NOT NULL,
  tolta TEXT                         -- quando è stata tolta
);
CREATE INDEX IF NOT EXISTS preparazioni_immagini_gita ON preparazioni_immagini (gita);
-- partecipanti di una gita e contatti d'emergenza, dall'Excel di Droptour letto nel browser: solo nome, telefono e contatto. Si sovrascrive e si cancella 30 giorni dopo la gita
CREATE TABLE IF NOT EXISTS preparazioni_partecipanti (
  gita INTEGER PRIMARY KEY,
  fine TEXT NOT NULL,                -- ultimo giorno della gita
  lista TEXT NOT NULL,               -- JSON: [{nome, telefono, emergenza}]
  quando TEXT NOT NULL,
  chi TEXT NOT NULL
);
