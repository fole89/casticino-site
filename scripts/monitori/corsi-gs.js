// Corsi G+S per disciplina, dalle pagine pubbliche della Banca dati nazionale dello sport (struttura valida dal 1.1.2027), una per disciplina:
//   https://www.nds.baspo.admin.ch/publicArea/cadreEducationStructure/cadre/education-structure/<numero>/structure?lang=it
// Copiati a mano il 16.12.2026: quando la struttura cambia si aggiorna qui. I corsi già inseriti tengono il loro nome.
// Senza i moduli interdisciplinari. Per i corsi CAS non c'è ancora un elenco: il nome si scrive.

// il nome interno dei ruoli: «Capogita G+S · Estivo» ha G+S alpinismo. Le stesse per CAS e G+S;
// «Altro»: formazioni che non rientrano in una disciplina (quelle sanitarie hanno un ambito loro)
export const DISCIPLINE = { alpinismo: "Estivo", sci: "Invernale", arrampicata: "Arrampicata", altro: "Altro" };
// come si leggono nei moduli
export const NOMI_DISCIPLINE = { alpinismo: "Estivo (alpinismo)", sci: "Invernale (sci-escursionismo)", arrampicata: "Arrampicata (arrampicata sportiva)", altro: "Altro" };

export const CONTINUA = "Formazione continua";   // i gruppi che iniziano così sono aggiornamenti
export const CORSI_GS = {
  alpinismo: {   // 6009097223926466152
    "Formazione monitori": ["Corso monitori", "CIM per monitori G+S sci-escursionismo o arrampicata (passerelle)", "CIM per (aspirante-) guide", "CIM per capocorsi CAS Alpinismo, specialisti di montagna dell’esercito"],
    "Formazione continua 1 monitori": ["Modulo di perfezionamento per monitori", "Perfezionamento ASGM per le guide alpine", "Salvataggio", "Sport di montagna e ambiente", "Arrampicata senza chiodi", "Progredire a corda corta", "Alpinismo ludico per bambini dai 10 ai 14 anni", "Arrampicata su cascate di ghiaccio", "Costruzione di una tirolese", "Sviluppo delle competenze dei monitori G+S in alpinismo e sci escursionismo", "Condurre un gruppo", "Complemento di sicurezza Gite PD"],
    "Formazione continua 2 monitori": ["Complemento di sicurezza Gite di alta montagna"],
    "Formazione per esperti": ["Corso esperti 1a parte", "Corso esperti 2a parte", "Corso introduttivo per esperti"],
    "Formazione continua per esperti": ["Modulo di perfezionamento per esperti"],
  },
  sci: {   // -8958320126507861227
    "Formazione monitori": ["Corso monitori", "CIM per monitori G+S Alpinismo (Passerella)", "CI sistema sportivo svizzero", "CIM per capocorsi sci-esc. CAS, specialisti di montagna dell’esercito", "CIM per (aspirante-) guide"],
    "Formazione continua 1 monitori": ["Complemento di sicurezza Gite AD", "Modulo di perfezionamento per monitori", "Perfezionamento ASGM per le guide alpine", "Sport di montagna e ambiente", "Sviluppo delle competenze dei monitori G+S in alpinismo e sci escursionismo", "Competizioni di sci alpinismo", "Salvataggio", "Valanghe", "Physis", "Condurre un gruppo"],
    "Formazione continua 2 monitori": ["Introduzione allo sport di prestazione", "ComPass", "Complemento di sicurezza Gite scialpinistiche"],
    "Formazione per esperti": ["Corso esperti 1a parte", "Corso esperti 2a parte", "Corso introduttivo per esperti"],
    "Formazione continua per esperti": ["Modulo di perfezionamento per esperti"],
  },
  arrampicata: {   // -8964191318408238924
    "Formazione monitori": ["Corso monitori", "CIM per persone con formazione equivalente al corso monitori G+S arrampicata sportiva", "CI sistema sportivo svizzero", "CIM per insegnanti che insegnano sulle pareti di arrampicata della scuola"],
    "Formazione continua 1 monitori": ["Modulo di perfezionamento per monitori Arrampicata sportiva", "Perfezionamento ASGM per le guide alpine", "Salvataggio", "Pianificazione e condotta dell’allenamento", "Arrampicata indoor", "Preparazione delle vie", "Complemento di sicurezza Roccia"],
    "Formazione continua 2 monitori": ["Preparazione specializzazione", "Ammissione Talento", "Introduzione allo sport di prestazione", "ComPass"],
    "Formazione per esperti": ["Corso esperti 1a parte", "Corso esperti 2a parte"],
    "Formazione continua per esperti": ["Modulo di perfezionamento per esperti"],
  },
};
