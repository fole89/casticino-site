// CAS Ticino - modulo «Pubblica un annuncio» del mercatino (mercatino.html, de/, fr/, en/): invia l'annuncio al servizio
// (form#ann[data-api], scripts/monitori/annunci.js), dove un redattore lo approva. Le foto si rimpiccioliscono qui e
// perdono i dati nascosti (luogo dello scatto). Cloudflare Turnstile si carica solo quando si inizia a compilare.
(function () {
  var form = document.getElementById('ann');
  if (!form || !window.fetch || !window.createImageBitmap) return;
  var MAX_FOTO = 3, LATO = 1600;
  var LINGUA = (document.documentElement.lang || 'it').slice(0, 2);
  var TX = {
    it: {
      ok: function (m) { return 'Annuncio inviato. Ti abbiamo mandato una ricevuta a ' + m + ': lo controlliamo e ti scriviamo quando è online.'; },
      nuovo: 'Invia un altro annuncio', togli: 'Togli', foto: 'Foto', invio: 'Invio in corso…', preparo: 'Preparo le foto…',
      errori: {
        titolo: 'Scrivi un titolo, senza link.', testo: 'Scrivi una breve descrizione.', nome: 'Scrivi il tuo nome.',
        contatto: 'Scrivi un’e-mail o un numero di telefono da pubblicare.', email: 'Controlla l’indirizzo e-mail per le comunicazioni.',
        consenso: 'Per pubblicare l’annuncio serve il tuo consenso.', foto: 'Questa foto non si può usare: scegli un file JPG, PNG o WebP.',
        troppe: 'Al massimo 3 foto.', verifica: 'Conferma il controllo «non sono un robot» qui sopra e riprova.',
        troppi: 'Hai già mandato diversi annunci: aspetta un po’ e riprova.', rete: 'Il servizio non risponde: riprova più tardi.'
      }
    },
    de: {
      ok: function (m) { return 'Inserat gesendet. Wir haben Ihnen eine Empfangsbestätigung an ' + m + ' geschickt: Wir prüfen das Inserat und schreiben Ihnen, sobald es online ist.'; },
      nuovo: 'Weiteres Inserat senden', togli: 'Entfernen', foto: 'Foto', invio: 'Wird gesendet…', preparo: 'Fotos werden vorbereitet…',
      errori: {
        titolo: 'Geben Sie einen Titel ohne Links an.', testo: 'Schreiben Sie eine kurze Beschreibung.', nome: 'Geben Sie Ihren Namen an.',
        contatto: 'Geben Sie eine E-Mail-Adresse oder Telefonnummer an, die veröffentlicht wird.', email: 'Prüfen Sie die E-Mail-Adresse für Mitteilungen.',
        consenso: 'Für die Veröffentlichung brauchen wir Ihre Zustimmung.', foto: 'Dieses Foto kann nicht verwendet werden: Wählen Sie eine JPG-, PNG- oder WebP-Datei.',
        troppe: 'Höchstens 3 Fotos.', verifica: 'Bestätigen Sie oben die Prüfung «Ich bin kein Roboter» und versuchen Sie es nochmals.',
        troppi: 'Sie haben bereits mehrere Inserate gesendet: Warten Sie etwas und versuchen Sie es nochmals.', rete: 'Der Dienst antwortet nicht: Versuchen Sie es später nochmals.'
      }
    },
    fr: {
      ok: function (m) { return 'Annonce envoyée. Nous vous avons envoyé un accusé de réception à ' + m + ' : nous vérifions l’annonce et vous écrivons dès qu’elle est en ligne.'; },
      nuovo: 'Envoyer une autre annonce', togli: 'Retirer', foto: 'Photo', invio: 'Envoi en cours…', preparo: 'Préparation des photos…',
      errori: {
        titolo: 'Indiquez un titre, sans lien.', testo: 'Écrivez une brève description.', nome: 'Indiquez votre nom.',
        contatto: 'Indiquez un e-mail ou un numéro de téléphone à publier.', email: 'Vérifiez l’adresse e-mail pour les communications.',
        consenso: 'Votre accord est nécessaire pour publier l’annonce.', foto: 'Cette photo ne peut pas être utilisée : choisissez un fichier JPG, PNG ou WebP.',
        troppe: 'Au maximum 3 photos.', verifica: 'Confirmez le contrôle « Je ne suis pas un robot » ci-dessus et réessayez.',
        troppi: 'Vous avez déjà envoyé plusieurs annonces : attendez un peu et réessayez.', rete: 'Le service ne répond pas : réessayez plus tard.'
      }
    },
    en: {
      ok: function (m) { return 'Listing sent. We have e-mailed a receipt to ' + m + ': we will check the listing and write to you once it is online.'; },
      nuovo: 'Send another listing', togli: 'Remove', foto: 'Photo', invio: 'Sending…', preparo: 'Preparing the photos…',
      errori: {
        titolo: 'Enter a title, without links.', testo: 'Write a short description.', nome: 'Enter your name.',
        contatto: 'Enter an e-mail address or phone number to publish.', email: 'Check the e-mail address for messages.',
        consenso: 'We need your consent to publish the listing.', foto: 'This photo cannot be used: choose a JPG, PNG or WebP file.',
        troppe: 'At most 3 photos.', verifica: 'Complete the “I am not a robot” check above and try again.',
        troppi: 'You have already sent several listings: wait a while and try again.', rete: 'The service is not responding: try again later.'
      }
    }
  };
  if (!TX[LINGUA]) LINGUA = 'it';
  var T = TX[LINGUA];
  var f = form.elements, bottone = form.querySelector('button[type="submit"]'), scritta = bottone.innerHTML;
  var elEsito = document.getElementById('ann-esito'), elFoto = document.getElementById('ann-foto');
  var foto = [];          // [{ file, url }], già rimpicciolite
  var token = '', widget = null;

  document.getElementById('ann-alt').hidden = true;
  form.hidden = false;

  function messaggio(testo, errore) {
    elEsito.textContent = testo;
    elEsito.classList.toggle('is-errore', !!errore);
  }
  function occupato(testo) {
    bottone.disabled = !!testo;
    if (testo) bottone.textContent = testo; else bottone.innerHTML = scritta;
  }

  // ------------------------------------------------------------ foto
  function riduci(file) {
    return createImageBitmap(file).then(function (b) {
      var k = Math.min(1, LATO / Math.max(b.width, b.height)), tela = document.createElement('canvas'), x = tela.getContext('2d');
      tela.width = Math.max(1, Math.round(b.width * k));
      tela.height = Math.max(1, Math.round(b.height * k));
      x.fillStyle = '#fff';                       // i PNG trasparenti diventerebbero neri
      x.fillRect(0, 0, tela.width, tela.height);
      x.drawImage(b, 0, 0, tela.width, tela.height);
      return new Promise(function (ok, no) { tela.toBlob(function (r) { if (r) ok(r); else no(); }, 'image/jpeg', 0.85); });
    });
  }

  function disegna() {
    elFoto.replaceChildren.apply(elFoto, foto.map(function (x, i) {
      var li = document.createElement('li'), im = document.createElement('img'), b = document.createElement('button');
      im.src = x.url;
      im.alt = T.foto + ' ' + (i + 1);
      b.type = 'button';
      b.textContent = T.togli;
      b.setAttribute('aria-label', T.togli + ': ' + T.foto + ' ' + (i + 1));
      b.addEventListener('click', function () {
        URL.revokeObjectURL(x.url);
        foto.splice(i, 1);
        messaggio('');
        disegna();
        f.scegli.focus();
      });
      li.append(im, b);
      return li;
    }));
  }

  f.scegli.addEventListener('change', function () {
    var nuove = Array.prototype.slice.call(f.scegli.files), posto = MAX_FOTO - foto.length;
    f.scegli.value = '';
    messaggio(nuove.length > posto ? T.errori.troppe : '', true);
    nuove = nuove.slice(0, posto);
    if (!nuove.length) return;
    occupato(T.preparo);
    Promise.all(nuove.map(function (x) { return riduci(x).catch(function () { return null; }); })).then(function (pronte) {
      pronte.forEach(function (x) {
        if (x) foto.push({ file: x, url: URL.createObjectURL(x) });
        else messaggio(T.errori.foto, true);
      });
      foto.splice(MAX_FOTO);
      disegna();
      occupato('');
    });
  });

  // ------------------------------------------------------------ verifica anti-robot (Cloudflare Turnstile)
  var caricato = false;
  function caricaTurnstile() {
    if (caricato) return;
    caricato = true;
    window.annTurnstile = function () {
      widget = window.turnstile.render('#ann-verifica', {
        sitekey: form.dataset.sitekey, language: LINGUA, theme: 'light',
        callback: function (t) { token = t; },
        'expired-callback': function () { token = ''; },
        'error-callback': function () { token = ''; }
      });
    };
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=annTurnstile';
    s.async = true;
    document.head.appendChild(s);
  }
  form.addEventListener('focusin', caricaTurnstile);
  form.addEventListener('pointerdown', caricaTurnstile);

  // ------------------------------------------------------------ invio
  function sbagliato(errore) {
    messaggio(T.errori[errore] || T.errori.rete, true);
    (f[errore] && f[errore].focus ? f[errore] : elEsito).focus();
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (k) { return f[k].value.trim(); };
    var errore = v('titolo').length < 3 ? 'titolo'
      : v('testo').length < 3 ? 'testo'
      : v('nome').length < 2 ? 'nome'
      : !/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(v('contatto')) && v('contatto').replace(/\D/g, '').length < 7 ? 'contatto'
      : !v('email') || !f.email.checkValidity() ? 'email'
      : !f.consenso.checked ? 'consenso'
      : !token ? 'verifica' : '';
    if (errore) return sbagliato(errore);
    var d = new FormData();
    ['tipo', 'titolo', 'testo', 'prezzo', 'luogo', 'nome', 'contatto', 'email'].forEach(function (k) { d.append(k, f[k].value); });
    d.append('socio', f.socio.checked ? '1' : '');
    d.append('consenso', '1');
    d.append('lingua', LINGUA);
    d.append('token', token);
    foto.forEach(function (x, i) { d.append('foto', x.file, 'foto-' + (i + 1) + '.jpg'); });
    occupato(T.invio);
    messaggio('');
    fetch(form.dataset.api, { method: 'POST', body: d })
      .then(function (r) { return r.json().then(function (x) { if (!r.ok) throw x; return x; }); })
      .then(function () { fatto(v('email')); })
      .catch(function (x) {
        occupato('');
        if (window.turnstile && widget !== null) { window.turnstile.reset(widget); token = ''; }
        sbagliato(x && x.errore);
      });
  });

  function fatto(mail) {
    var box = document.createElement('div'), p = document.createElement('p'), nuovo = document.createElement('button');
    box.className = 'nol-fatto';
    box.tabIndex = -1;
    box.setAttribute('role', 'status');
    p.textContent = T.ok(mail);
    nuovo.className = 'btn btn--secondary';
    nuovo.type = 'button';
    nuovo.textContent = T.nuovo;
    nuovo.addEventListener('click', function () { location.reload(); });
    box.append(p, nuovo);
    form.hidden = true;
    form.parentNode.insertBefore(box, form);
    box.focus();
  }
})();
