// Foglio d'emergenza in fondo alla stampa della preparazione (preparazione.js): in breve, dal foglio «Come comportarsi in situazioni d'emergenza» di CAS, SGGM e G+S,
// con il protocollo da compilare a mano. Se quel foglio cambia, aggiornare anche qui.

import { html, crudo } from "./comune.js";

// il marchio in cima ai fogli stampati e le icone delle sezioni: disegni nostri, il colore (--c, e --t per i fondi) dice di che cosa si parla:
// verde il percorso, blu le condizioni e i rischi, ocra le persone e il materiale, rosso l'emergenza. Il fondo è dentro l'SVG, così si stampa sempre
export const logo = (env) => html`<span class="pr-logo"><img src="${env.SITO}assets/logo-cas-stemma.webp" width="37" height="44" alt=""><span><strong>CAS Ticino</strong><small>Club Alpino Svizzero</small></span></span>`;
const TONDO = "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18";
const ICONE = {
  itinerario: "M2.5 19.5 9 7l4.2 7.6 2.3-3.6 6 8.5zM7 11l2 2 2-2.2", marcia: `${TONDO}M12 7v5.2l3.4 2`,
  immagini: "M3 6.500 9 4l6 2.500L21 4v13.500L15 20l-6-2.500L3 20zM9 4v13.500M15 6.500V20",
  alternative: "M12 21v-6.5C12 9.500 6 10.500 6 4M12 14.500C12 9.500 18 10.500 18 4M3.500 6.500 6 4l2.500 2.500M15.500 6.500 18 4l2.500 2.500",
  condizioni: "M7.200 15.500h9.600a4 4 0 0 0 .3-8A5.800 5.800 0 0 0 6 9a3.300 3.300 0 0 0 1.200 6.500M8 19.500h.01M12 19.500h.01M16 19.500h.01",
  "3x3": "M4 4h16v16H4zM9.300 4v16M14.700 4v16M4 9.300h16M4 14.700h16", riskbox: "M12 4v16M8 20h8M5 7h14M5 7l-2.500 6h5zM19 7l-2.500 6h5z",
  gruppo: "M9 11a3.500 3.500 0 1 0 0-7a3.500 3.500 0 1 0 0 7M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.300a3.500 3.500 0 0 1 0 6.500M18 14.500c2.200.8 3.500 2.600 3.500 5.500",
  materiale: "M6.500 21V10a5.500 5.500 0 0 1 11 0v11zM10 4.500V3h4v1.500M9.500 14h5v4h-5zM6.500 13H4v6h2.500M17.500 13H20v6h-2.500",
  organizzazione: "M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11zM5 11.500h14M8 17v3M16 17v3M8.500 14.300h.01M15.500 14.300h.01",
  emergenza: "M9 3.500h6V9h5.500v6H15v5.500H9V15H3.500V9H9z", decisione: `${TONDO}M8 12.200l2.800 2.800 5.400-5.600`, storia: "M6 3h8.500L19 7.500V21H6zM14 3v5h5M9.500 12.500h6M9.500 16.500h6",
};
export const icona = (k) => crudo(`<svg class="ic" viewBox="0 0 36 36" width="36" height="36" aria-hidden="true"><rect width="36" height="36" rx="9"/><path transform="translate(6 6)" d="${ICONE[k]}"/></svg>`);

const righe = (nomi) => html`<table class="fe-righe"><tbody>${nomi.map((n) => html`<tr><th scope="row">${n}</th><td></td></tr>`)}</tbody></table>`;
const elenco = (voci) => html`<ol>${voci.map((v) => html`<li>${v}</li>`)}</ol>`;

export const FOGLIO = (inverno, marchio) => html`<aside class="fe ic-emergenza" id="foglio" aria-label="Foglio d’emergenza">
  <div class="fe-testa"><h2>${icona("emergenza")}Foglio d’emergenza</h2>${marchio}</div>
  <div class="fe-due">
    <div><h3>Riconoscere, valutare, agire</h3>${elenco(["Mantieni la calma e fatti un’idea: che cosa è successo, chi è coinvolto?", "Valuta i pericoli per il paziente, per chi aiuta e per gli altri.", "Proteggi te stesso, metti in sicurezza il luogo, allarma, presta il primo soccorso."])}
      <h3>Allarmare</h3><p class="fe-numeri"><strong>Rega 1414 · Ambulanza 144 · Polizia 117 · Europeo 112</strong></p><p>In montagna conviene allarmare subito il soccorso aereo; in Vallese il 144. Se c’è poco campo prova con un SMS. Radio: canale E, 161.300 MHz.</p>
      <p><strong>Da dire:</strong> dove (coordinate), chi chiama e come richiamare, che cosa, come e quando, quanti pazienti, meteo sul posto, pericoli per l’elicottero (cavi).</p>
      <p><strong>Segnale di soccorso alpino:</strong> 6 segnali al minuto, un minuto di pausa, poi da capo. Risposta: 3 al minuto.</p>
      <h3>Elicottero</h3><p>Braccia a Y: sì, serve aiuto. Un braccio su e uno giù (N): no. Resta fermo e accovacciato, vento alle spalle, oggetti fissati, occhi sul pilota; avvicinati solo a rotore fermo.</p></div>
    <div><h3>Primo soccorso (BLS)</h3>${elenco(["Chiama ad alta voce e scuoti le spalle. Se risponde: controlla dolori, ferite, emorragie, movimento e sensibilità.", "Se non reagisce: allarma. In più persone: una comincia il BLS, una chiama i soccorsi, una prende il defibrillatore. Paziente supino, vie aeree libere, capo iperesteso.", "Controlla il respiro per 5–10 secondi. Se è normale: posizione laterale di sicurezza e sorveglianza.",
      "Se non respira o non è chiaro: 30 compressioni sulla metà inferiore dello sterno (almeno 5–6 cm, 100–120 al minuto) e 2 insufflazioni, fino all’arrivo dei soccorsi. Con il defibrillatore segui le istruzioni."])}
      ${inverno ? html`<h3>Valanga: i primi 15 minuti contano</h3>${elenco(["Osserva dove è sparita la vittima e la direzione della valanga.", "Fatti un’idea, chiama i soccorsi, definisci la zona di ricerca.", "Cerca subito con occhi, orecchie e ARTVA; spegni gli apparecchi che non servono.", "Ricerca puntuale con la sonda, che resta nel punto trovato. Se l’ARTVA non trova niente: sondaggio a griglia di 50 × 50 cm, profondo 1,5 m.", "Scava largo, a V; libera testa e torace, vie aeree, BLS.", "Finita la ricerca, tutti gli ARTVA su SEND."])}`
        : html`<h3>Casi particolari</h3><ul><li>Testa: controlla di continuo lo stato di coscienza, posizione semiseduta.</li><li>Petto o respiro: semiseduto, tranquillo, giacca aperta.</li><li>Collo e schiena: supino, non spostare senza una formazione specifica.</li><li>Allergia grave: pericolo di vita, farmaco d’emergenza, soccorsi, BLS.</li></ul>`}</div>
  </div>
  <div class="fe-testa fe-pagina"><h2>${icona("storia")}Protocollo dell’incidente</h2>${marchio}</div>
  <div class="fe-due"><div><h3>Incidente</h3>${righe(["Ora", "Luogo, coordinate", "Che cosa è successo", "Numero di pazienti", "Persone sul posto", "Meteo e visibilità", "Misure prese", "Chi dirige, telefono", "Soccorsi allarmati alle", "Comitato di crisi informato alle"])}</div>
    <div><h3>Paziente</h3>${righe(["Cognome e nome", "Data di nascita", "Telefono", "Da avvisare", "Allergie, medicinali", "Malattie", "Lesioni sospette", ...(inverno ? ["Durata del seppellimento"] : [])])}</div></div>
  <table class="fe-righe fe-rilievi"><thead><tr><th scope="col">Rilevamenti</th><th scope="col">1. Ore</th><th scope="col">2. Ore</th><th scope="col">3. Ore</th></tr></thead><tbody>${["Coscienza: sveglio, confuso, assonnato, non reagisce", "Respiro: normale o no, atti al minuto", "Polso: forte, debole, assente, battiti al minuto"].map((n) => html`<tr><th scope="row">${n}</th><td></td><td></td><td></td></tr>`)}</tbody></table>
  <p><strong>Nessuna comunicazione con i media o con esterni.</strong> Questo foglio, una volta compilato, contiene dati delicati: consegnalo solo ai soccorsi e al comitato di crisi.</p>
</aside>`;

export const STILE_FOGLIO = `
.pr-foglio section,.fe{--c:var(--ink);--t:var(--surface)}.pr-foglio :is(.ic-itinerario,.ic-marcia,.ic-immagini,.ic-alternative){--c:#2F7A4A;--t:#E9F3EC}.pr-foglio :is(.ic-condizioni,.ic-3x3,.ic-riskbox){--c:#1D659B;--t:#E8F1F8}
.pr-foglio :is(.ic-gruppo,.ic-materiale,.ic-organizzazione){--c:#965A00;--t:#FAF1E2}:is(.pr-foglio,.fe).ic-emergenza,.pr-foglio .ic-emergenza{--c:#C9141B;--t:#FDEBEC}
.ic{flex:none}.ic rect{fill:var(--c)}.ic path{fill:none;stroke:#fff;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.pr-logo{display:flex;align-items:center;gap:10px;line-height:1.15}.pr-logo img{display:block}.pr-logo strong,.pr-logo small{display:block}.pr-logo strong{font-size:18px;letter-spacing:-.02em}.pr-logo small{font-size:12.5px;color:var(--ink-2)}
.fe-numeri{padding:8px 12px;border-radius:var(--r-s);background:var(--t);color:var(--c)}
.fe{print-color-adjust:exact;-webkit-print-color-adjust:exact}.fe-testa{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 20px;margin-bottom:16px;padding-bottom:12px;border-bottom:3px solid var(--c)}.fe-testa h2{display:flex;align-items:center;gap:12px;margin:0}.fe-pagina{margin-top:36px}
.fe h3,.fe thead th{color:var(--c)}.fe thead th{background:var(--t)}
.fe{margin-top:48px;padding-top:28px;border-top:2px solid var(--ink)}.fe h3{margin:14px 0 4px;font-size:16px}.fe ol,.fe ul{margin:0 0 10px;padding-left:20px}.fe p{margin:0 0 8px}
.fe-due{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:0 36px}.fe-righe th{width:38%;color:var(--ink)}.fe-righe td{height:34px}.fe-rilievi{table-layout:fixed}.fe tbody:last-child>tr:last-child>:is(th,td){border-bottom:1px solid var(--line-strong)}.fe-rilievi :is(td,th){width:auto;border:1px solid var(--line-strong);padding:6px}
@media print{.fe{margin:0;padding:0;border:0;break-before:page;font-size:9.5pt;line-height:1.35}.fe-testa{margin-bottom:8pt;padding-bottom:8pt}.fe-pagina{margin-top:0}.fe h2{font-size:15pt}.fe h3{font-size:10.5pt}.fe-due{grid-template-columns:1fr 1fr;gap:0 18pt}.fe-pagina{break-before:page}.fe-righe{font-size:9.5pt}.fe-righe td{height:26pt}}
`;
