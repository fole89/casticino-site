// Noleggio materiale, nel browser: il prezzo si aggiorna mentre si scelgono materiale e tipologia. noleggio.js mette la
// funzione nella pagina così com'è: non può usare niente che stia fuori da lei. Senza JavaScript il prezzo lo calcola il
// servizio all'invio, con le stesse regole (crea() in scripts/noleggio/worker.js).

function browser() {
  const modulo = document.querySelector("form[data-giorni]");
  if (!modulo) return;
  const giorni = Number(modulo.dataset.giorni), { tipo, totale: campo } = modulo.elements;
  const riga = modulo.querySelector("[data-prezzo-riga]"), aiuto = modulo.querySelector("[data-prezzo-aiuto]");
  const pezzi = [...modulo.querySelectorAll("select[data-prezzo]")], durata = giorni === 1 ? "1 giorno" : `${giorni} giorni`;
  let scritto = null;   // l'ultimo prezzo messo qui: se nel campo ce n'è un altro l'ha scritto chi compila, e resta

  function aggiorna() {
    const scelti = pezzi.some((x) => Number(x.value) > 0), t = tipo.value;
    const somma = pezzi.reduce((s, x) => s + (Number(x.value) || 0) * Number(x.dataset.prezzo), 0) * giorni;
    const pronto = t && scelti;
    if (riga) {   // capigita: solo da leggere
      riga.hidden = !pronto;
      riga.textContent = t === "giovani" ? "Prezzo: gratuito" : t === "corso" ? "Prezzo: forfettario, te lo scriviamo con la conferma" : `Prezzo indicativo: Fr. ${somma}.– per ${durata}`;
    }
    if (!campo) return;
    const calcolato = !pronto || t === "corso" ? "" : t === "giovani" ? "0" : String(somma);
    if (campo.value === "" || campo.value === scritto || scritto === null && campo.value === calcolato) campo.value = scritto = calcolato;
    campo.required = t === "corso";
    aiuto.textContent = !pronto ? "Si calcola da solo quando hai scelto il materiale e la tipologia."
      : t === "giovani" ? "Gratuito per i giovani."
      : t === "corso" ? `Scrivi il prezzo forfettario. Con le tariffe sarebbero Fr. ${somma}.– per ${durata}.`
      : `Con le tariffe: Fr. ${somma}.– per ${durata}. Correggilo se serve.`;
  }
  for (const x of pezzi) x.addEventListener("input", aggiorna);
  tipo.addEventListener("change", () => { if (campo) campo.value = ""; aggiorna(); });   // altra tipologia, altro prezzo
  if (campo) campo.addEventListener("change", aggiorna);   // svuotato: torna quello calcolato
  aggiorna();
}

export const SCRIPT = `(${browser})();`;
