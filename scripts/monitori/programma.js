// Area riservata: archivio del programma gite, tutte le gite di tutti i gruppi. Droptour (data/gite.json del sito) toglie quelle passate,
// quindi ogni notte copiaProgramma() le conserva qui, con i nomi dei capigita. Serve per proporre al capogita le sue gite: attività dei
// rimborsi (rimborsi.js), spese (spese.js); la quota d'iscrizione (tasse.js) ne usa una parte. Si cancellano dopo CONSERVA_PROGRAMMA mesi.

import { Errore, oggi, dataCh } from "./comune.js";

export const CONSERVA_PROGRAMMA = 30;   // mesi: più dei 24 dei rimborsi e delle spese che le citano

// i nomi di Droptour e quelli dell'area possono avere accenti o ordine diversi
export const chiave = (nome) => nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^a-z]+/).filter(Boolean).sort().join(" ");
export const guidata = (io, capigita) => capigita.some((n) => chiave(n) === chiave(io.nome));

export const giorniGita = (x) => Math.round((Date.parse(x.al || x.dal) - Date.parse(x.dal)) / 864e5) + 1;
export const quandoGita = (x) => x.al && x.al !== x.dal ? `${dataCh(x.dal)} – ${dataCh(x.al)}` : dataCh(x.dal);

// copia nell'archivio e restituisce le gite del programma così come arrivano
export async function copiaProgramma(env) {
  const r = await fetch(`${env.SITO}data/gite.json`);
  if (!r.ok) throw new Errore("Il programma delle gite non risponde: riprova più tardi.", 502);
  const tutte = (await r.json()).gite.filter((g) => /^\d+$/.test(g.id));
  await env.DB.prepare(`INSERT INTO programma (id, titolo, dal, al, sigla, gruppi, capigita, annullata, aggiornata)
    SELECT CAST(value ->> 'id' AS INTEGER), value ->> 'titolo', value ->> 'dal', value ->> 'al', value ->> 'sigla', value -> 'gruppi', value -> 'capigita',
      value ->> 'stato' = 'annullata', ?2 FROM json_each(?1) WHERE 1
    ON CONFLICT (id) DO UPDATE SET titolo = excluded.titolo, dal = excluded.dal, al = excluded.al, sigla = excluded.sigla, gruppi = excluded.gruppi,
      capigita = excluded.capigita, annullata = excluded.annullata, aggiornata = excluded.aggiornata`).bind(JSON.stringify(tutte), new Date().toISOString()).run();
  return tutte;
}

const leggi = (x) => ({ ...x, gruppi: JSON.parse(x.gruppi), capigita: JSON.parse(x.capigita), giorni: giorniGita(x) });

// le gite già fatte (iniziate entro oggi) guidate dalla persona, dal giorno `da`; le più recenti prima
export async function mieGite(env, io, da) {
  const { results } = await env.DB.prepare("SELECT * FROM programma WHERE annullata = 0 AND dal >= ? AND dal <= ? ORDER BY dal DESC, id DESC").bind(da, oggi()).all();
  return results.map(leggi).filter((x) => guidata(io, x.capigita));
}

export async function gitaProgramma(env, id) {
  const x = await env.DB.prepare("SELECT * FROM programma WHERE id = ?").bind(id).first();
  return x && leggi(x);
}
