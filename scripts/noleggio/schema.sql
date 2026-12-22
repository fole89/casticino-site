-- Database D1 del noleggio materiale (worker.js). Una riga per richiesta.
-- Crearlo una volta: npx wrangler d1 execute casticino-noleggio --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS richieste (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creata TEXT NOT NULL,              -- data e ora ISO della richiesta
  aggiornata TEXT NOT NULL,
  dal TEXT NOT NULL,                 -- primo giorno di noleggio, AAAA-MM-GG
  al TEXT NOT NULL,                  -- ultimo giorno (compreso)
  stato TEXT NOT NULL,               -- attesa, confermata, ritirata, riconsegnata, rifiutata, annullata, scaduta
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  telefono TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  lingua TEXT NOT NULL DEFAULT 'it', -- lingua delle e-mail al socio
  righe TEXT NOT NULL,               -- JSON: [{articolo, taglia, quantita, nome, de, en, prezzo}] come al momento della richiesta
  pezzi TEXT NOT NULL,               -- JSON: pezzi occupati {"casco": 2, "imbracatura:M": 1, "arva": 1, …} (i set sono già scomposti)
  totale INTEGER NOT NULL,           -- franchi, indicativo
  nota_gestore TEXT,                 -- messaggi del responsabile, con data
  tipo TEXT NOT NULL DEFAULT 'noleggio', -- noleggio (privato), gita (dal sito se persona è vuota), giovani (gratis), corso (forfait)
  attivita TEXT NOT NULL DEFAULT '', -- nome della gita o del corso
  messaggio TEXT NOT NULL DEFAULT '', -- l'ultimo messaggio del responsabile a chi ha chiesto, da mostrare nell'area riservata
  persona INTEGER                    -- chi l'ha chiesto dall'area riservata (id nella sua tabella monitori)
);
CREATE INDEX IF NOT EXISTS richieste_periodo ON richieste (stato, dal, al);

-- totali per anno delle richieste già cancellate, senza nomi: li scrive la pulizia notturna (worker.js)
CREATE TABLE IF NOT EXISTS riepilogo (
  anno INTEGER NOT NULL,
  tipo TEXT NOT NULL,
  articolo TEXT NOT NULL,            -- '' = tutte le richieste di quel tipo
  nome TEXT NOT NULL,
  volte INTEGER NOT NULL,            -- richieste
  pezzi INTEGER NOT NULL,            -- pezzi usciti
  totale INTEGER NOT NULL,           -- franchi (solo con articolo = '')
  PRIMARY KEY (anno, tipo, articolo)
);

-- pezzi G+S scritti nell'area riservata (quelli nostri stanno in `lotti` e si aggiungono): valgono al posto di quelli in data/noleggio-inventario.json
CREATE TABLE IF NOT EXISTS quantita (
  chiave TEXT PRIMARY KEY,           -- "casco" oppure "imbracatura:M"
  quantita INTEGER NOT NULL,
  chi TEXT NOT NULL,                 -- chi l'ha cambiata per ultimo
  quando TEXT NOT NULL
);

-- prezzi al giorno scritti nell'area riservata, in franchi interi: valgono al posto di quelli in data/noleggio-inventario.json
CREATE TABLE IF NOT EXISTS prezzi (
  articolo TEXT PRIMARY KEY,         -- "casco", "set-arva"
  prezzo INTEGER NOT NULL,
  chi TEXT NOT NULL,
  quando TEXT NOT NULL
);

-- chi nell'area riservata ha spento le e-mail del noleggio (le sue Impostazioni): nessuna e-mail per le sue richieste
CREATE TABLE IF NOT EXISTS senza_mail (
  persona INTEGER PRIMARY KEY        -- id nella tabella monitori dell'area riservata
);

-- chi ha il ruolo «Materiale» nell'area riservata, che ne manda qui l'elenco a ogni cambio e ogni notte (responsabili() di Gestione)
CREATE TABLE IF NOT EXISTS responsabili (
  posto INTEGER PRIMARY KEY,         -- 0 = riceve le risposte dei soci
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  avvisi INTEGER NOT NULL            -- 0: ha spento le e-mail «Pratiche da gestire»
);

-- materiale nostro: una riga per acquisto, un pezzo solo (una corda) o tanti uguali (8 paia di ramponi). Quello G+S non ha righe
-- qui: viene sostituito ogni sei mesi, se ne segnano solo i pezzi fuori uso (gs_fuori)
CREATE TABLE IF NOT EXISTS lotti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chiave TEXT NOT NULL,              -- "corda-50" oppure "imbracatura:M"
  nome TEXT NOT NULL DEFAULT '',     -- come si riconosce: marca, colore, numero
  pezzi INTEGER NOT NULL,            -- tutti, anche quelli fuori uso
  fuori INTEGER NOT NULL DEFAULT 0,  -- pezzi fuori uso: non si noleggiano
  motivo TEXT NOT NULL DEFAULT '',   -- perché sono fuori uso
  acquisto TEXT NOT NULL,            -- AAAA-MM-GG
  ogni INTEGER NOT NULL,             -- mesi tra un controllo e l'altro; 0 = nessun controllo
  controllo TEXT,                    -- ultimo controllo, AAAA-MM-GG
  sostituire TEXT,                   -- da sostituire entro (data del produttore)
  eliminato TEXT                     -- giorno in cui è stato scartato l'ultimo pezzo; la scheda si cancella dopo 10 anni
);
CREATE TABLE IF NOT EXISTS gs_fuori (
  chiave TEXT PRIMARY KEY,
  pezzi INTEGER NOT NULL,
  motivo TEXT NOT NULL DEFAULT '',
  dal TEXT NOT NULL
);
-- controlli, guasti, scarti e cambi del materiale G+S, con chi li ha segnati
CREATE TABLE IF NOT EXISTS magazzino_storia (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lotto INTEGER,                     -- NULL = materiale G+S
  chiave TEXT NOT NULL,              -- '' = cambio di tutto il materiale G+S, 'regola' = la regola G+S accesa il 21.12.2026 (ora fissa, CON_GS)
  quando TEXT NOT NULL,
  chi TEXT NOT NULL,
  fatto TEXT NOT NULL
);

-- e-mail sospese dall'area riservata, che lo manda qui insieme ai responsabili: una riga sola (id 1); senza la riga sono sospese per tutti
CREATE TABLE IF NOT EXISTS blocco_mail (
  id INTEGER PRIMARY KEY,
  sospese INTEGER NOT NULL,          -- 1 = solo verso gli amministratori, 0 = a tutti
  amministratori TEXT NOT NULL       -- JSON: i loro indirizzi e-mail, minuscoli
);
