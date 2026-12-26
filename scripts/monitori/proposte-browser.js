// Proposte di gite, nel browser. proposte.js mette la funzione nella pagina così com'è: non può usare niente che stia fuori da lei.
// - Modulo: la difficoltà mostra solo la scala della tipologia scelta; gli asterischi seguono i campi obbligatori; il gruppo «Tutti» toglie gli altri; per un corso nuovo
//   al posto della data ci sono la giornata di prova e le uscite, una riga alla volta; sotto il titolo quanti caratteri ha e gli esempi della tipologia; la data fine
//   segue la data d'inizio tenendo la durata (una gita di un giorno resta di un giorno; allungata a mano, resta lunga così). Senza JavaScript si vedono tutte le scale e controlla il servizio.
// - Calendario: i dodici mesi uno sotto l'altro, a tutta larghezza, con le gite come barre su più giorni, come calendario.js di
//   cas-calendario senza la proiezione (quella resta là). Su schermo stretto (STRETTO) le barre non si leggono più: allora un
//   elenco per mese, con il colore della tipologia; cambia da solo se la finestra si allarga o si stringe. Senza JavaScript resta
//   l'elenco delle gite.

function browser() {
  const nodo = (tag, classe, testo) => { const e = document.createElement(tag); if (classe) e.className = classe; if (testo !== undefined) e.textContent = testo; return e; };

  // ------------------------------------------------ modulo
  const form = document.getElementById("proposta");
  if (form) {
    const tipo = form.elements.tipologia, dif = form.elements.difficolta, scale = JSON.parse(dif.dataset.scale), vecchia = dif.dataset.valore;
    const obbligo = (nome, si) => { form.elements[nome].required = si; const s = form.querySelector(`[data-obbligo="${nome}"]`); if (s) s.hidden = !si; };
    const uscite = [...form.querySelectorAll("[data-uscita]")], esempi = document.getElementById("esempi"), titoli = JSON.parse(esempi.dataset.esempi);
    const aggiorna = (tieni) => {
      const corso = tipo.value === "COR" && uscite.length > 0;
      // i campi nascosti (lo fa il CSS) non si mandano e non bloccano l'invio
      for (const n of ["data_inizio", "data_fine"]) form.elements[n].disabled = corso;
      if (uscite.length) {
        form.elements.prova.disabled = !corso;
        uscite.forEach((u, i) => u.querySelectorAll("input").forEach((x) => { x.disabled = !corso; x.required = corso && !i; }));
      }
      const riserva = !["COR", "EVE"].includes(tipo.value);
      form.elements.data_alternativa.disabled = !riserva; form.elements.data_alternativa.required = riserva;
      const suoi = titoli[tipo.value];
      esempi.hidden = !suoi;
      esempi.textContent = suoi ? `Per esempio: ${suoi.map((x) => `«${x}»`).join(", ")}.` : "";
      // obbligatori finché non si sceglie «Evento», anche prima di scegliere la tipologia
      const a = scale[tipo.value] || [], serve = tipo.value !== "EVE";
      const prima = tieni ? vecchia : dif.value;
      dif.replaceChildren(new Option(a.length ? "Scegli…" : "Non prevista", ""));
      a.forEach((x) => dif.add(new Option(x, x)));
      dif.disabled = !a.length;
      if (a.includes(prima)) dif.value = prima;
      obbligo("difficolta", serve && (!tipo.value || !!a.length));
      for (const n of ["condizione", "numero_partecipanti", "descrizione"]) obbligo(n, serve);
    };
    tipo.addEventListener("change", () => aggiorna(false));
    aggiorna(true);
    // «Tutti» esclude gli altri gruppi, e viceversa (soloTutti() in proposte.js)
    const gruppi = [...form.querySelectorAll('[name="gruppi"]')];
    gruppi.forEach((x) => x.addEventListener("change", () => {
      if (x.checked) gruppi.forEach((y) => { if ((x.value === "Tutti") !== (y.value === "Tutti")) y.checked = false; });
    }));
    // quanti caratteri ha il titolo; per un corso nuovo meno il posto di quello che si aggiunge da solo (vociCorso() in proposte.js)
    const titolo = form.elements.titolo, conto = document.getElementById("conta-titolo"), massimo = titolo.maxLength;
    const conta = () => {
      const nuovo = tipo.value === "COR" && uscite.length > 0, date = uscite.filter((u) => u.querySelector("input").value).length;
      const coda = !nuovo ? "" : form.elements.prova.value ? ", giornata di prova" : date > 1 ? ", 1a uscita" : "";
      const max = massimo - coda.length, n = titolo.value.length;
      titolo.maxLength = max;
      conto.hidden = false;
      conto.className = n > max ? "errore" : "";
      conto.textContent = `${n} caratteri su ${max}${coda ? ` (gli altri ${coda.length} servono per «${coda}»)` : ""}${n > max ? `: togline ${n - max}` : n === max ? ": limite raggiunto" : ""}`;
    };
    form.addEventListener("input", conta);
    conta();
    const giorno = (x) => Date.parse(`${x}T00:00:00Z`), adIso = (t) => new Date(t).toISOString().slice(0, 10);
    // «giorni»: quanto dura in più finché non si è scelta una fine (le uscite dei corsi sono di solito weekend)
    const segue = (inizio, fine, giorni) => {
      let prima = inizio.value;
      inizio.addEventListener("change", () => {
        if (!inizio.value) return;
        const durata = prima && fine.value && fine.value >= prima ? giorno(fine.value) - giorno(prima) : giorni * 864e5;
        fine.min = inizio.value;
        fine.value = adIso(giorno(inizio.value) + durata);
        prima = inizio.value;
      });
      if (inizio.value) fine.min = inizio.value;
    };
    segue(form.elements.data_inizio, form.elements.data_fine, 0);
    if (uscite.length) {
      const altra = document.getElementById("altra-uscita");
      let viste = Math.max(1, uscite.findLastIndex((u) => [...u.querySelectorAll("input")].some((x) => x.value)) + 1);
      const mostra = () => { uscite.forEach((u, i) => { u.hidden = i >= viste; }); altra.hidden = viste >= uscite.length; };
      uscite.forEach((u) => segue(...u.querySelectorAll("input"), 1));
      altra.addEventListener("click", () => { viste++; mostra(); uscite[viste - 1].querySelector("input").focus(); });
      mostra();
    }
  }

  // ------------------------------------------------ calendario
  const dove = document.getElementById("calendario"), datiNodo = document.getElementById("dati-calendario");
  if (!dove || !datiNodo) return;
  const { anno, colori, nomi, gite } = JSON.parse(datiNodo.textContent);
  const MESI = ["Gennaio", "Febbraio", "Marzo", "Aprile", "Maggio", "Giugno", "Luglio", "Agosto", "Settembre", "Ottobre", "Novembre", "Dicembre"];
  const SETT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  const iso = (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  const piu = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const leggi = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const capi = (t) => t.capogita + (t.co ? ` + ${t.co}` : "");

  const limiti = (m) => {
    const primo = new Date(anno, m, 1), ultimo = new Date(anno, m + 1, 0);
    const inizio = piu(primo, -((primo.getDay() + 6) % 7)), fine = piu(ultimo, 6 - (ultimo.getDay() + 6) % 7);
    return { inizio, settimane: Math.round(((fine - inizio) / 864e5 + 1) / 7) };
  };
  // pezzi di gita dentro una settimana (e dentro il mese, se dato): colonna e larghezza
  const pezzi = (ws, we, ms, me) => gite.map((t) => {
    let a = iso(ws) > t.dal ? iso(ws) : t.dal, b = iso(we) < t.fine ? iso(we) : t.fine;
    if (ms && ms > a) a = ms;
    if (me && me < b) b = me;
    if (b <= a) return null;
    const sx = leggi(a), larghezza = Math.round((leggi(b) - sx) / 864e5);
    return larghezza > 0 ? { t, col: Math.round((sx - ws) / 864e5) + 1, larghezza } : null;
  }).filter(Boolean);
  // ogni pezzo nella prima corsia libera
  const corsie = (lista) => {
    const occupate = [];
    return lista.map((p) => {
      let c = 0;
      while (occupate[c] && occupate[c].some((q) => p.col < q.fine && p.col + p.larghezza > q.inizio)) c++;
      (occupate[c] ||= []).push({ inizio: p.col, fine: p.col + p.larghezza });
      return { ...p, corsia: c + 1 };
    });
  };
  const barra = (p) => {
    const a = nodo("a", "pg-barra");
    a.href = p.t.url; a.title = `${p.t.nome} — ${capi(p.t)}`;
    a.style.background = colori[p.t.tipo] || "#537c70";
    a.style.gridColumn = `${p.col} / span ${p.larghezza}`; a.style.gridRow = String(p.corsia);
    a.append(nodo("span", "", p.t.nome), nodo("span", "", capi(p.t)));
    return a;
  };
  // un mese per riga, a tutta larghezza; le barre si fermano ai bordi del mese
  const meseCarta = (m) => {
    const carta = nodo("div", "pg-mese"), ms = iso(new Date(anno, m, 1)), me = iso(new Date(anno, m + 1, 1));
    carta.append(nodo("h3", "", `${MESI[m]} ${anno}`));
    const nomi = nodo("div", "pg-sett-nomi"); SETT.forEach((x) => nomi.append(nodo("span", "", x))); carta.append(nomi);
    const { inizio, settimane } = limiti(m);
    for (let w = 0; w < settimane; w++) {
      const ws = piu(inizio, w * 7), we = piu(ws, 7), giorni = nodo("div", "pg-giorni");
      for (let i = 0; i < 7; i++) { const d = piu(ws, i); giorni.append(nodo("span", d.getMonth() === m ? "" : "pg-fuori", String(d.getDate()))); }
      carta.append(giorni);
      const lista = corsie(pezzi(ws, we, ms, me));
      if (lista.length) { const b = nodo("div", "pg-barre"); lista.forEach((p) => b.append(barra(p))); carta.append(b); }
    }
    return carta;
  };
  // elenco: ogni gita sotto il mese in cui comincia (quelle cominciate l'anno prima sotto gennaio)
  const SETT_LUNGA = ["dom", "lun", "mar", "mer", "gio", "ven", "sab"];
  const giorno = (d) => `${SETT_LUNGA[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`;
  const quando = (t) => { const a = leggi(t.dal), b = piu(leggi(t.fine), -1); return iso(a) === iso(b) ? giorno(a) : `${giorno(a)} – ${giorno(b)}`; };
  const elenco = () => {
    const tutto = nodo("div", "pg-elenco"), inizio = `${anno}-01-01`, fine = `${anno + 1}-01-01`;
    const dellAnno = gite.filter((t) => t.dal < fine && t.fine > inizio);
    for (let m = 0; m < 12; m++) {
      const sue = dellAnno.filter((t) => (t.dal < inizio ? 0 : Number(t.dal.slice(5, 7)) - 1) === m);
      if (!sue.length) continue;
      const mese = nodo("div", "pg-mese-elenco");
      mese.append(nodo("h3", "", `${MESI[m]} ${anno}`));
      const ul = nodo("ul", "");
      for (const t of sue) {
        const li = nodo("li", ""), a = nodo("a", "");
        a.href = t.url;
        li.style.setProperty("--pg-colore", colori[t.tipo] || "#537c70");
        a.append(nodo("strong", "", t.nome), nodo("span", "pg-quando", quando(t)), nodo("span", "pg-chi", `${nomi[t.tipo] || t.tipo} · ${capi(t)}`));
        li.append(a); ul.append(li);
      }
      mese.append(ul); tutto.append(mese);
    }
    if (!tutto.children.length) tutto.append(nodo("p", "muted", `Ancora nessuna gita per il ${anno}.`));
    return tutto;
  };
  const calendario = () => { const anni = nodo("div", "pg-anno"); for (let m = 0; m < 12; m++) anni.append(meseCarta(m)); return anni; };
  const STRETTO = matchMedia("(max-width: 720px)");
  const disegna = () => dove.replaceChildren(STRETTO.matches ? elenco() : calendario());
  STRETTO.addEventListener("change", disegna);
  disegna();
}

export const SCRIPT = `(${browser})();`;
