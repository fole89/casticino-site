// Icone della pagina iniziale sul telefono (paginaIniziale() in worker.js): riquadro 24×24, a tratto, con un dettaglio rosso come quelle del sito.
// Chiave = indirizzo della voce in PERSONALI o GESTIONE (comune.js): una voce nuova vuole la sua, senza si vede solo il nome. Nella gestione la spunta
// distingue le voci che ci sono anche in «Per te».

import { html, crudo } from "./comune.js";

const FOGLIO = "M6 3h8l5 5v13H6zM14 3v5h5", ZAINO = "M6 21V10a6 6 0 0 1 12 0v11zM10 4.300V2.500h4v1.800", MESE = "M4 5h16v15H4zM4 9.500h16M8 3v4M16 3v4",
  BIGLIETTO = "M3 6.500h18v4a1.500 1.500 0 0 0 0 3v4H3v-4a1.500 1.500 0 0 0 0-3z", SCONTRINO = "M5 3v18l2.300-1.500L9.700 21l2.300-1.500 2.300 1.500 2.400-1.500L19 21V3z",
  RITORNO = "M5 7a8.500 8.500 0 1 1-1.500 5M4.500 3v4.500H9";
const spunta = (y) => `M8.800 ${y}l2.200 2.200 4.200-4.400`;
const ICONE = {
  "/documenti": [FOGLIO, "M9 13h7M9 17h7"],
  "/materiale-gite": [ZAINO, "M9 13.500h6v4H9z"],
  "/materiale": ["M5 8h14l1 13H4z", "M8.500 11V7a3.500 3.500 0 0 1 7 0v4"],
  "/gite": ["M2 20.500 9 8l4.500 7.500 2.500-3.500 6 8.500z", "M9 8V2.500l4.500 1.700L9 6"],
  "/emergenza": ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18", "M12 8v8M8 12h8"],
  "/tassa": [BIGLIETTO, "M15 9.500v5"],
  "/spese": [SCONTRINO, "M9 8h6M9 12h6"],
  "/proposte": [MESE, "M12 12v5.500M9.300 14.700h5.500"],
  "/formazione": ["M12 5 2 10l10 5 10-5zM6 12v5c0 1.500 3 3 6 3s6-1.500 6-3v-5", "M22 10v6"],
  "/rimborsi": [RITORNO, "M10.500 16V8.500h4.500M10.500 12.300H14"],
  "/idee": ["M9 17c0-2.500-3-4-3-7.500a6 6 0 0 1 12 0c0 3.500-3 5-3 7.500z", "M9.500 20.500h5"],
  "/impostazioni": ["M4 7h9M17 7h3M4 17h3M11 17h9", "M15 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M9 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4"],
  "/gestione/noleggio": [ZAINO, spunta(14.5)],
  "/gestione/magazzino": ["M3 21V9l9-5 9 5v12zM7 21v-8h10v8", "M7 17h10"],
  "/gestione/materiale": ["M3.500 7.500 12 3l8.500 4.500v9L12 21l-8.500-4.500zM3.500 7.500 12 12l8.500-4.500M12 12v9", "M7.700 5.300l8.500 4.500v3.500"],
  "/gestione/mercatino": ["M4.500 10v10.500h15V10M3 9.500 5 4h14l2 5.500z", "M9 20.500V14h6v6.500"],
  "/gestione/tassa": [BIGLIETTO, spunta(12)],
  "/gestione/spese": [SCONTRINO, spunta(10.5)],
  "/gestione/programma": [MESE, spunta(14.8)],
  "/gestione/sicurezza": ["M12 3l8 3v6c0 4.500-3.500 7.500-8 9-4.500-1.500-8-4.500-8-9V6z", spunta(12)],
  "/gestione/statistiche": ["M4 3v18h17M8.500 17v-5M17.500 17V6", "M13 17V9"],
  "/gestione/formazione": ["M9 17H4V4h16v13h-2.500M8 8h8", "M13.500 11.300a2.700 2.700 0 1 0 0 5.400a2.700 2.700 0 1 0 0-5.400M12 16.300V21l1.500-1 1.500 1v-4.700"],
  "/gestione/rimborsi": [RITORNO, spunta(12)],
  "/gestione/documenti": [FOGLIO, "M12.500 18v-6.500M9.800 14l2.700-2.700 2.700 2.700"],
  "/redazione/news": ["M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3.500v8a2 2 0 0 1-2 2H17", "M7.500 9h6M7.500 12.500h6M7.500 16h3"],
  "/redazione/avvisi": ["M4 10v4h3l9 4.500v-13L7 10zM8 14.500l1 5h2.500", "M19 9.500a3.500 3.500 0 0 1 0 5"],
  "/gestione/idee": ["M4 13l3-8h10l3 8v6.500H4zM4 13h5l1 2.500h4l1-2.500h5", "M9 9h6"],
  "/redazione/capanne": ["M3 11l9-7 9 7M5.500 9.200v11.300h13V9.200", "M10 20.500V14h4v6.500"],
  "/gestione/persone": ["M8 11a4 4 0 1 0 0 8a4 4 0 1 0 0-8M11 12l9-9", "M17 6l3 3M14 9l2 2"],
  "/gestione/persone-sito": ["M9 11a3.500 3.500 0 1 0 0-7a3.500 3.500 0 1 0 0 7M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6", "M16 4.300a3.500 3.500 0 0 1 0 6.500M18 14.500c2.200.8 3.500 2.600 3.500 5.500"],
  "/gestione/avviso": ["M3 5h18v14.500H3zM6.500 13h8M6.500 16h5", "M6.500 9h11"],
  "/gestione/emergenza": ["M6 3h3.500L11 8 8.500 9.500a11 11 0 0 0 6 6L16 13l5 1.500V18a3 3 0 0 1-3 3C10 21 3 14 3 6a3 3 0 0 1 3-3z", "M18 3v6M15 6h6"],
  "/gestione/pagamenti": ["M3 9l9-5.500L21 9zM3.500 20.500h17M6 12v5.500M18 12v5.500", "M12 12v5.500"],
};

export const icona = (via) => ICONE[via] ? html`<svg class="ico" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" focusable="false">${crudo(ICONE[via].map((d) => `<path d="${d}"/>`).join(""))}</svg>` : "";
