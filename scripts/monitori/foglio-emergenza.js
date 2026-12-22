// Foglio d'emergenza in fondo alla stampa della preparazione (preparazione.js): in breve, dal foglio «Come comportarsi in situazioni d'emergenza» di CAS, SGGM e G+S,
// con il protocollo da compilare a mano. Se quel foglio cambia, aggiornare anche qui.

import { html } from "./comune.js";

const righe = (nomi) => html`<table class="fe-righe"><tbody>${nomi.map((n) => html`<tr><th scope="row">${n}</th><td></td></tr>`)}</tbody></table>`;
const elenco = (voci) => html`<ol>${voci.map((v) => html`<li>${v}</li>`)}</ol>`;

export const FOGLIO = (inverno) => html`<aside class="fe" id="foglio" aria-label="Foglio d’emergenza">
  <h2>Foglio d’emergenza</h2>
  <div class="fe-due">
    <div><h3>Riconoscere, valutare, agire</h3>${elenco(["Mantieni la calma e fatti un’idea: che cosa è successo, chi è coinvolto?", "Valuta i pericoli per il paziente, per chi aiuta e per gli altri.", "Proteggi te stesso, metti in sicurezza il luogo, allarma, presta il primo soccorso."])}
      <h3>Allarmare</h3><p><strong>Rega 1414 · Ambulanza 144 · Polizia 117 · Europeo 112.</strong> In montagna conviene allarmare subito il soccorso aereo; in Vallese il 144. Se c’è poco campo prova con un SMS. Radio: canale E, 161.300 MHz.</p>
      <p><strong>Da dire:</strong> dove (coordinate), chi chiama e come richiamare, che cosa, come e quando, quanti pazienti, meteo sul posto, pericoli per l’elicottero (cavi).</p>
      <p><strong>Segnale di soccorso alpino:</strong> 6 segnali al minuto, un minuto di pausa, poi da capo. Risposta: 3 al minuto.</p>
      <h3>Elicottero</h3><p>Braccia a Y: sì, serve aiuto. Un braccio su e uno giù (N): no. Resta fermo e accovacciato, vento alle spalle, oggetti fissati, occhi sul pilota; avvicinati solo a rotore fermo.</p></div>
    <div><h3>Primo soccorso (BLS)</h3>${elenco(["Chiama ad alta voce e scuoti le spalle. Se risponde: controlla dolori, ferite, emorragie, movimento e sensibilità.", "Se non reagisce: allarma. In più persone: una comincia il BLS, una chiama i soccorsi, una prende il defibrillatore. Paziente supino, vie aeree libere, capo iperesteso.", "Controlla il respiro per 5–10 secondi. Se è normale: posizione laterale di sicurezza e sorveglianza.",
      "Se non respira o non è chiaro: 30 compressioni sulla metà inferiore dello sterno (almeno 5–6 cm, 100–120 al minuto) e 2 insufflazioni, fino all’arrivo dei soccorsi. Con il defibrillatore segui le istruzioni."])}
      ${inverno ? html`<h3>Valanga: i primi 15 minuti contano</h3>${elenco(["Osserva dove è sparita la vittima e la direzione della valanga.", "Fatti un’idea, chiama i soccorsi, definisci la zona di ricerca.", "Cerca subito con occhi, orecchie e ARTVA; spegni gli apparecchi che non servono.", "Ricerca puntuale con la sonda, che resta nel punto trovato. Se l’ARTVA non trova niente: sondaggio a griglia di 50 × 50 cm, profondo 1,5 m.", "Scava largo, a V; libera testa e torace, vie aeree, BLS.", "Finita la ricerca, tutti gli ARTVA su SEND."])}`
        : html`<h3>Casi particolari</h3><ul><li>Testa: controlla di continuo lo stato di coscienza, posizione semiseduta.</li><li>Petto o respiro: semiseduto, tranquillo, giacca aperta.</li><li>Collo e schiena: supino, non spostare senza una formazione specifica.</li><li>Allergia grave: pericolo di vita, farmaco d’emergenza, soccorsi, BLS.</li></ul>`}</div>
  </div>
  <h2 class="fe-pagina">Protocollo dell’incidente</h2>
  <div class="fe-due"><div><h3>Incidente</h3>${righe(["Ora", "Luogo, coordinate", "Che cosa è successo", "Numero di pazienti", "Persone sul posto", "Meteo e visibilità", "Misure prese", "Chi dirige, telefono", "Soccorsi allarmati alle", "Comitato di crisi informato alle"])}</div>
    <div><h3>Paziente</h3>${righe(["Cognome e nome", "Data di nascita", "Telefono", "Da avvisare", "Allergie, medicinali", "Malattie", "Lesioni sospette", ...(inverno ? ["Durata del seppellimento"] : [])])}</div></div>
  <table class="fe-righe fe-rilievi"><thead><tr><th scope="col">Rilevamenti</th><th scope="col">1. Ore</th><th scope="col">2. Ore</th><th scope="col">3. Ore</th></tr></thead><tbody>${["Coscienza: sveglio, confuso, assonnato, non reagisce", "Respiro: normale o no, atti al minuto", "Polso: forte, debole, assente, battiti al minuto"].map((n) => html`<tr><th scope="row">${n}</th><td></td><td></td><td></td></tr>`)}</tbody></table>
  <p><strong>Nessuna comunicazione con i media o con esterni.</strong> Questo foglio, una volta compilato, contiene dati delicati: consegnalo solo ai soccorsi e al comitato di crisi.</p>
</aside>`;

export const STILE_FOGLIO = `
.fe{margin-top:48px;padding-top:28px;border-top:2px solid var(--ink)}.fe h3{margin:14px 0 4px;font-size:16px}.fe ol,.fe ul{margin:0 0 10px;padding-left:20px}.fe p{margin:0 0 8px}
.fe-due{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:0 36px}.fe-righe th{width:38%;color:var(--ink)}.fe-righe td{height:34px}.fe-rilievi{table-layout:fixed}.fe tbody:last-child>tr:last-child>:is(th,td){border-bottom:1px solid var(--line-strong)}.fe-rilievi :is(td,th){width:auto;border:1px solid var(--line-strong);padding:6px}
@media print{.fe{margin:0;padding:0;border:0;break-before:page;font-size:9.5pt;line-height:1.35}.fe h2{font-size:15pt}.fe h3{font-size:10.5pt}.fe-due{grid-template-columns:1fr 1fr;gap:0 18pt}.fe-pagina{break-before:page}.fe-righe{font-size:9.5pt}.fe-righe td{height:26pt}}
`;
