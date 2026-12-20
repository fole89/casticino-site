"""Adesione, protezione dei dati (privacy.html) e pagina offline del sito installabile."""
from comune import *
from pagine_capanne import HUTS, tc


def adesione():
    d = testi("adesione")
    cards = "\n".join(f"""<article class="price">
<h3 class="h3">{testo_campo(q, "nome")}</h3>
<p>{testo_campo(q, "chi")}</p>
<div class="amount"><small>CHF</small>{esc(q["quota"])}</div>
<p class="small">{tr("+ CHF {} alla prima iscrizione", "+ CHF {} beim ersten Beitritt", "+ CHF {} when you first join", "+ CHF {} à la première inscription").format(esc(q["tassa"]))}</p>
</article>""" for q in d["quote"])
    rows = [(testo_campo(v, "etichetta"), testo_md(v, "testo", in_riga=True)) for v in d["vantaggi"]]
    join = tr("https://portal.sac-cas.ch/it/groups/6783/self_registration", "https://portal.sac-cas.ch/de/groups/6783/self_registration",
              "https://portal.sac-cas.ch/it/groups/6783/self_registration",
              "https://portal.sac-cas.ch/fr/groups/6783/self_registration")
    iscriviti = tr("Iscriviti sul sito del CAS", "Auf der SAC-Website beitreten", "Join on the SAC website", "S’inscrire sur le site du CAS")
    body = page_hero([sez_crumb(), (tr("Adesione", "Mitgliedschaft", "Membership", "Adhésion"), None)], testo_campo(d, "titolo"), testo_campo(d, "introduzione"),
                     f'<div class="actions hero-actions"><a class="btn btn--primary" href="{join}">{iscriviti} <span class="arrow" aria-hidden="true">→</span></a></div>') + f"""

<figure class="band">
{pic("paesaggi/gruppo-ghiacciaio", tr("Gruppo di alpinisti in cammino su un ghiacciaio", "Eine Gruppe Bergsteiger unterwegs auf einem Gletscher", "A group of mountaineers walking on a glacier", "Un groupe d’alpinistes en marche sur un glacier"),
     mobile="paesaggi/gruppo-ghiacciaio-4x3", w=2000, h=1500, lazy=False, cls="pos-low")}
{credito()}
</figure>

<section class="section" aria-labelledby="quote-h">
<div class="container">
<div class="section-head"><h2 id="quote-h" class="h2">{tr("Quote annuali", "Jahresbeiträge", "Annual fees", "Cotisations annuelles")}</h2></div>
<div class="prices" data-reveal>
{cards}
</div>
<p class="note">{testo_campo(d, "nota")}</p>
</div>
</section>

<section class="section--surface" aria-labelledby="vantaggi-h">
<div class="container detail">
<div class="detail-intro">
<h2 id="vantaggi-h" class="h2">{tr("Cosa ricevi", "Ihre Vorteile", "Your benefits", "Vos avantages")}</h2>
<div><a class="btn btn--primary" href="{join}">{iscriviti} <span class="arrow" aria-hidden="true">→</span></a></div>
</div>
<div data-reveal>
{facts(rows)}
</div>
</div>
</section>"""
    return sezione_page("adesione.html", f'{testo_campo(d, "titolo", semplice=True)} | CAS Ticino',
                        tr("Diventa socio della Sezione Ticino del Club Alpino Svizzero: quote annuali per singoli, famiglie e giovani, e vantaggi per i soci.",
                           "Werden Sie Mitglied der Sektion Ticino des Schweizer Alpen-Clubs: Jahresbeiträge für Einzelne, Familien und Jugendliche, und die Vorteile für Mitglieder.",
                           "Become a member of the Ticino Section of the Swiss Alpine Club: annual fees for individuals, families and young people, and the benefits for members.",
                           "Devenez membre de la Section Ticino du Club Alpin Suisse : cotisations annuelles pour individuels, familles et jeunes, et avantages pour les membres."),
                        body, og="paesaggi/gruppo-ghiacciaio-2000")


# ------------------------------------------------------------------ protezione dei dati (privacy.html, de/, fr/, en/)
# Testo per lingua: titolo, descrizione, sommario e corpo (HTML, percorsi dalla radice). Tenere allineate le quattro versioni
# quando il sito cambia (nuovi servizi esterni, cookie, moduli…) e aggiornare PRIVACY_AGGIORNATA.

PRIVACY_AGGIORNATA = {"it": "dicembre 2026", "de": "Dezember 2026", "fr": "décembre 2026", "en": "December 2026"}

PRIVACY = {
    "it": dict(
        title="Protezione dei dati | CAS Ticino", h1="Protezione dei dati",
        desc="Informativa sulla protezione dei dati del sito del CAS Ticino: quali dati si trattano, cookie, servizi esterni e i tuoi diritti.",
        lead="Raccogliamo solo i dati che servono, senza statistiche né pubblicità. Qui trovi quali sono, a cosa servono e quali sono i tuoi diritti.",
        corpo="""<h2>Chi è responsabile</h2>
<p>Club Alpino Svizzero, Sezione Ticino<br>Casella postale 112, 6998 Monteggio 2<br><a href="mailto:info@casticino.ch">info@casticino.ch</a></p>
<p>Ci atteniamo alla legge federale sulla protezione dei dati (LPD).</p>

<h2>Cookie e memoria del browser</h2>
<p>Per visitare il sito non servono cookie. L’<a href="#area-riservata">area riservata</a> usa quelli necessari per l’accesso. Il browser può salvare sul tuo dispositivo alcune pagine e preferenze, per aprire il sito più in fretta e anche senza rete: a noi non arrivano.</p>

<h2>Fornitori</h2>
<p>Per il sito, i moduli e le e-mail ci affidiamo a fornitori di servizi informatici in Svizzera, nell’Unione europea e negli Stati Uniti. Quelli americani aderiscono al Data Privacy Framework Svizzera–USA. Per far funzionare il servizio e per la sicurezza registrano dati tecnici come l’indirizzo IP.</p>

<h2>Programma gite e foto</h2>
<p>Il programma gite e le foto delle uscite vengono caricati da Droptour (ssl.dropnet.ch, in Svizzera), il servizio con cui la sezione gestisce gite e iscrizioni: aprendo queste pagine il tuo browser si collega a Droptour, che riceve il tuo indirizzo IP. L’iscrizione alle gite avviene su Droptour; i dati che inserisci lì servono a organizzare la gita e sono visibili ai capigita.</p>

<h2>Facebook</h2>
<p>Nelle pagine delle capanne i post da Facebook vengono caricati solo se clicchi «Mostra i post». Prima di quel clic a Facebook non arriva nulla; dopo, Meta Platforms riceve dati sulla tua visita (tra cui l’indirizzo IP) e può impostare cookie, secondo la sua <a href="https://www.facebook.com/privacy/policy/" rel="noopener">informativa sulla privacy</a>. I link a Instagram, Facebook, hut-reservation.org e ad altri siti sono semplici link: i tuoi dati li tratta il sito che apri.</p>

<h2>Contatti</h2>
<p>Se ci scrivi per e-mail usiamo il tuo messaggio solo per rispondere e per dare seguito alla richiesta (per esempio inoltrandolo al custode di una capanna o al responsabile di un corso).</p>

<h2 id="noleggio">Noleggio materiale</h2>
<p>Usiamo i dati del modulo (nome, e-mail, telefono, eventuale gita, note, date e materiale) per confermare la richiesta e per il ritiro e la riconsegna. Li vede solo chi gestisce il noleggio e li cancelliamo 12 mesi dopo la fine del noleggio. Per proteggere il modulo dai programmi automatici, quando inizi a compilarlo viene caricato Cloudflare Turnstile, che riceve l’indirizzo IP e alcune informazioni tecniche sul browser, secondo l’<a href="https://www.cloudflare.com/privacypolicy/" rel="noopener">informativa sulla privacy di Cloudflare</a> (in inglese).</p>

<h2 id="mercatino">Mercatino</h2>
<p>Gli annunci vengono pubblicati, dopo un controllo, con le foto, il nome e il contatto che indichi tu, e restano online fino alla scadenza. Puoi toglierli prima con il link ricevuto per e-mail, oppure scrivendoci. Le versioni passate del sito sono pubbliche: una copia può restare lì anche dopo. L’e-mail per le comunicazioni non viene pubblicata: la vedono solo i redattori e la cancelliamo 30 giorni dopo che l’annuncio è stato rifiutato o tolto, al più tardi 12 mesi dopo la pubblicazione. Anche questo modulo è protetto da Cloudflare Turnstile, come quello del <a href="#noleggio">noleggio</a>.</p>

<h2 id="area-riservata">Area riservata</h2>
<p>Per i capigita e i monitori del gruppo giovani trattiamo nome, e-mail e i dati inseriti per le comande di materiale, il materiale per gite e corsi, i corsi di formazione e i rimborsi, compresi IBAN e attestati, con i passaggi di ogni pratica. Li vede solo chi se ne occupa. Cancelliamo le comande e le richieste di materiale 12 mesi e i rimborsi 24 mesi dopo la conclusione, salvo quanto va conservato per la contabilità; restano solo i totali dell’anno, senza nomi. I corsi fatti restano finché la persona ha un posto nell’area riservata, le richieste non accolte o annullate 12 mesi. Di chi scrive sul sito registriamo per 12 mesi le modifiche pubblicate. Di ogni persona registriamo il giorno dell’ultimo accesso, che vede solo l’amministrazione. Di chi chiede l’accesso trattiamo nome, e-mail e motivo; se non viene dato, li cancelliamo al più tardi dopo 60 giorni. Chi lo chiede riceve un indirizzo segreto per il proprio calendario, con le sue gite e le scadenze delle qualifiche: lo può cambiare o spegnere quando vuole. Le gite proposte per il programma (titolo, date, capigita e dettagli) sono salvate nel database dell’area riservata. Le gite del programma (titolo, date, tipo, difficoltà, gruppi, nomi dei capigita e numero di iscritti) restano anche negli anni seguenti, per le statistiche del programma che vede solo chi lo gestisce. Le idee mandate con la casella delle idee le leggono i redattori del sito; quelle anonime sono salvate senza nome né e-mail. Le cancelliamo 24 mesi dopo l’invio.</p>

<h2>Persone sul sito</h2>
<p>Nomi, foto e presentazioni dei membri del comitato, dei dicasteri e dei capigita sono pubblicati con il loro consenso. Nelle news e nei resoconti delle gite possono comparire foto di partecipanti. Se vuoi che una tua foto o il tuo nome venga tolto, scrivici.</p>

<h2>Soci</h2>
<p>L’adesione e i dati dei soci sono gestiti con il Club Alpino Svizzero (portal.sac-cas.ch), secondo la sua <a href="https://www.sac-cas.ch/it/datenschutz/" rel="noopener">informativa sulla protezione dei dati</a>.</p>

<h2>I tuoi diritti</h2>
<p>Puoi chiedere quali dati abbiamo su di te, farli correggere o cancellare e opporti al loro uso, scrivendo a <a href="mailto:info@casticino.ch">info@casticino.ch</a>. Puoi anche rivolgerti all’<a href="https://www.edoeb.admin.ch/it" rel="noopener">Incaricato federale della protezione dei dati e della trasparenza (IFPDT)</a>.</p>"""),
    "de": dict(
        title="Datenschutz | CAS Ticino", h1="Datenschutz",
        desc="Datenschutzerklärung der Website der SAC-Sektion Ticino: welche Daten bearbeitet werden, Cookies, externe Dienste und Ihre Rechte.",
        lead="Wir erheben nur die Daten, die es braucht, ohne Statistik und ohne Werbung. Hier steht, welche das sind, wozu sie dienen und welche Rechte Sie haben.",
        corpo="""<h2>Verantwortlich</h2>
<p>Schweizer Alpen-Club SAC, Sektion Ticino<br>Postfach 112, 6998 Monteggio 2<br><a href="mailto:info@casticino.ch">info@casticino.ch</a></p>
<p>Wir halten uns an das Bundesgesetz über den Datenschutz (DSG).</p>

<h2>Cookies und Browserspeicher</h2>
<p>Für den Besuch der Website braucht es keine Cookies. Der <a href="#area-riservata">interne Bereich</a> verwendet die für den Zugang nötigen. Der Browser kann einige Seiten und Einstellungen auf Ihrem Gerät speichern, damit die Website schneller und auch ohne Netz erscheint: Wir erhalten sie nicht.</p>

<h2>Dienstleister</h2>
<p>Für die Website, die Formulare und die E-Mails arbeiten wir mit Informatikdienstleistern in der Schweiz, in der Europäischen Union und in den USA. Die amerikanischen sind dem Swiss-U.S. Data Privacy Framework beigetreten. Für den Betrieb und die Sicherheit des Dienstes speichern sie technische Daten wie die IP-Adresse.</p>

<h2>Tourenprogramm und Fotos</h2>
<p>Das Tourenprogramm und die Tourenfotos werden von Droptour geladen (ssl.dropnet.ch, Schweiz), dem Dienst, mit dem die Sektion Touren und Anmeldungen verwaltet: Beim Öffnen dieser Seiten verbindet sich Ihr Browser mit Droptour, das Ihre IP-Adresse erhält. Die Anmeldung zu den Touren erfolgt auf Droptour; die dort eingegebenen Daten dienen der Organisation der Tour und sind für die Tourenleitenden sichtbar.</p>

<h2>Facebook</h2>
<p>Auf den Hüttenseiten werden die Facebook-Beiträge erst geladen, wenn Sie auf «Beiträge anzeigen» klicken. Vorher geht nichts an Facebook; danach erhält Meta Platforms Daten über Ihren Besuch (darunter die IP-Adresse) und kann Cookies setzen, gemäss seiner <a href="https://www.facebook.com/privacy/policy/" rel="noopener">Datenschutzrichtlinie</a>. Links zu Instagram, Facebook, hut-reservation.org und anderen Websites sind einfache Links: Ihre Daten bearbeitet dann die Website, die Sie öffnen.</p>

<h2>Kontakt</h2>
<p>Wenn Sie uns per E-Mail schreiben, verwenden wir Ihre Nachricht nur, um zu antworten und Ihr Anliegen zu bearbeiten (zum Beispiel durch Weiterleitung an das Hüttenteam oder an die Kursleitung).</p>

<h2 id="noleggio">Materialvermietung</h2>
<p>Wir verwenden die Angaben aus dem Formular (Name, E-Mail, Telefon, allfällige Tour, Bemerkungen, Daten und Material) für die Bestätigung der Anfrage sowie für Abholung und Rückgabe. Sie sind nur für die Materialverantwortlichen sichtbar und werden 12 Monate nach Ende der Miete gelöscht. Zum Schutz des Formulars vor automatisierten Programmen wird Cloudflare Turnstile geladen, sobald Sie mit dem Ausfüllen beginnen; Cloudflare erhält dabei die IP-Adresse und einige technische Angaben zum Browser, gemäss seiner <a href="https://www.cloudflare.com/de-de/privacypolicy/" rel="noopener">Datenschutzrichtlinie</a>.</p>

<h2 id="mercatino">Marktplatz</h2>
<p>Inserate werden nach einer Prüfung mit den Fotos, dem Namen und dem Kontakt veröffentlicht, die Sie angeben, und bleiben bis zum Ablaufdatum online. Sie können sie vorher mit dem Link entfernen, den Sie per E-Mail erhalten, oder uns schreiben. Frühere Versionen der Website sind öffentlich: Eine Kopie kann dort auch danach bestehen bleiben. Die E-Mail-Adresse für Mitteilungen wird nicht veröffentlicht: Nur die Redaktion sieht sie, und wir löschen sie 30 Tage nachdem das Inserat abgelehnt oder entfernt wurde, spätestens 12 Monate nach der Veröffentlichung. Auch dieses Formular wird durch Cloudflare Turnstile geschützt, wie jenes der <a href="#noleggio">Materialvermietung</a>.</p>

<h2 id="area-riservata">Interner Bereich</h2>
<p>Von den Tourenleitenden und den Leitenden der Jugendgruppe bearbeiten wir Name, E-Mail-Adresse und die Angaben für Materialbestellungen, Material für Touren und Kurse, Ausbildungskurse und Beiträge an die Ausbildung, einschliesslich IBAN und Kursbestätigungen, sowie die einzelnen Bearbeitungsschritte. Sichtbar sind sie nur für die zuständigen Personen. Bestellungen und Materialanfragen löschen wir 12 Monate und Beitragsgesuche 24 Monate nach Abschluss, ausser was für die Buchhaltung aufbewahrt werden muss; es bleiben nur die Jahrestotale ohne Namen. Besuchte Kurse bleiben gespeichert, solange die Person im internen Bereich erfasst ist, abgelehnte oder stornierte Kursanfragen 12 Monate. Bei Personen, die Inhalte der Website bearbeiten, speichern wir die veröffentlichten Änderungen 12 Monate. Von allen Personen speichern wir den Tag des letzten Zugriffs, den nur die Administration sieht. Wer den Zugang beantragt, gibt Name, E-Mail-Adresse und Grund an; wird er nicht gewährt, löschen wir diese Angaben spätestens nach 60 Tagen. Wer möchte, erhält eine geheime Adresse für den eigenen Kalender mit den eigenen Touren und den Ablaufdaten der Qualifikationen; sie lässt sich jederzeit ändern oder abschalten. Für das Tourenprogramm vorgeschlagene Touren (Titel, Daten, Tourenleitende und Details) werden in der Datenbank des internen Bereichs gespeichert. Die Touren des Programms (Titel, Daten, Art, Schwierigkeit, Gruppen, Namen der Tourenleitenden und Anzahl Anmeldungen) bleiben auch in den folgenden Jahren gespeichert, für die Programmstatistik, die nur sieht, wer das Programm betreut. Ideen aus dem Ideenbriefkasten lesen die Redaktorinnen und Redaktoren der Website; anonyme werden ohne Name und E-Mail-Adresse gespeichert. Wir löschen sie 24 Monate nach dem Einsenden.</p>

<h2>Personen auf der Website</h2>
<p>Namen, Fotos und Vorstellungen der Mitglieder von Vorstand und Ressorts sowie der Tourenleitenden werden mit ihrem Einverständnis veröffentlicht. In News und Tourenberichten können Fotos von Teilnehmenden erscheinen. Wenn ein Foto von Ihnen oder Ihr Name entfernt werden soll, schreiben Sie uns.</p>

<h2>Mitglieder</h2>
<p>Mitgliedschaft und Mitgliederdaten werden mit dem Schweizer Alpen-Club verwaltet (portal.sac-cas.ch), gemäss dessen <a href="https://www.sac-cas.ch/de/meta/datenschutz/" rel="noopener">Datenschutzerklärung</a>.</p>

<h2>Ihre Rechte</h2>
<p>Sie können Auskunft über Ihre Daten verlangen, sie berichtigen oder löschen lassen und der Bearbeitung widersprechen: Schreiben Sie an <a href="mailto:info@casticino.ch">info@casticino.ch</a>. Sie können sich auch an den <a href="https://www.edoeb.admin.ch/de" rel="noopener">Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB)</a> wenden.</p>"""),
    "fr": dict(
        title="Protection des données | CAS Ticino", h1="Protection des données",
        desc="Déclaration de protection des données du site du CAS Ticino : quelles données sont traitées, cookies, services externes et vos droits.",
        lead="Nous ne recueillons que les données nécessaires, sans statistiques ni publicité. Vous trouverez ici lesquelles, à quoi elles servent et quels sont vos droits.",
        corpo="""<h2>Responsable</h2>
<p>Club Alpin Suisse CAS, Section Ticino<br>Case postale 112, 6998 Monteggio 2<br><a href="mailto:info@casticino.ch">info@casticino.ch</a></p>
<p>Nous respectons la loi fédérale sur la protection des données (LPD).</p>

<h2>Cookies et mémoire du navigateur</h2>
<p>La visite du site ne nécessite pas de cookies. L’<a href="#area-riservata">espace réservé</a> utilise ceux qui sont nécessaires à l’accès. Le navigateur peut enregistrer sur votre appareil certaines pages et préférences, pour ouvrir le site plus vite et même sans réseau : nous ne les recevons pas.</p>

<h2>Prestataires</h2>
<p>Pour le site, les formulaires et les e-mails, nous faisons appel à des prestataires informatiques en Suisse, dans l’Union européenne et aux États-Unis. Les prestataires américains adhèrent au Swiss-U.S. Data Privacy Framework. Pour faire fonctionner le service et pour la sécurité, ils enregistrent des données techniques comme l’adresse IP.</p>

<h2>Programme des courses et photos</h2>
<p>Le programme des courses et les photos des sorties sont chargés depuis Droptour (ssl.dropnet.ch, en Suisse), le service avec lequel la section gère les courses et les inscriptions : en ouvrant ces pages, votre navigateur se connecte à Droptour, qui reçoit votre adresse IP. L’inscription aux courses se fait sur Droptour ; les données que vous y saisissez servent à organiser la course et sont visibles pour les chefs de course.</p>

<h2>Facebook</h2>
<p>Sur les pages des cabanes, les publications de Facebook ne sont chargées que si vous cliquez sur « Afficher les publications ». Avant ce clic, rien n’est envoyé à Facebook ; ensuite, Meta Platforms reçoit des données sur votre visite (dont l’adresse IP) et peut placer des cookies, selon sa <a href="https://www.facebook.com/privacy/policy/" rel="noopener">politique de confidentialité</a>. Les liens vers Instagram, Facebook, hut-reservation.org et d’autres sites sont de simples liens : vos données sont alors traitées par le site que vous ouvrez.</p>

<h2>Contact</h2>
<p>Si vous nous écrivez par e-mail, nous utilisons votre message uniquement pour vous répondre et donner suite à votre demande (par exemple en le transmettant au gardien d’une cabane ou au responsable d’un cours).</p>

<h2 id="noleggio">Location de matériel</h2>
<p>Nous utilisons les données du formulaire (nom, e-mail, téléphone, course éventuelle, remarques, dates et matériel) pour confirmer la demande ainsi que pour le retrait et le retour. Seules les personnes qui gèrent la location les voient ; elles sont effacées 12 mois après la fin de la location. Pour protéger le formulaire des programmes automatiques, Cloudflare Turnstile est chargé quand vous commencez à le remplir ; Cloudflare reçoit alors l’adresse IP et quelques informations techniques sur le navigateur, selon sa <a href="https://www.cloudflare.com/fr-fr/privacypolicy/" rel="noopener">politique de confidentialité</a>.</p>

<h2 id="mercatino">Petites annonces</h2>
<p>Après vérification, les annonces sont publiées avec les photos, le nom et le contact que vous indiquez et restent en ligne jusqu’à leur échéance. Vous pouvez les retirer avant avec le lien reçu par e-mail, ou en nous écrivant. Les versions antérieures du site sont publiques : une copie peut y rester même après. L’e-mail pour les communications n’est pas publié : seule la rédaction le voit et nous l’effaçons 30 jours après le refus ou le retrait de l’annonce, au plus tard 12 mois après la publication. Ce formulaire est lui aussi protégé par Cloudflare Turnstile, comme celui de la <a href="#noleggio">location</a>.</p>

<h2 id="area-riservata">Espace réservé</h2>
<p>Pour les chefs de course et les moniteurs du groupe jeunesse, nous traitons le nom, l’e-mail et les données saisies pour les commandes de matériel, le matériel des courses et des cours, les cours de formation et les contributions à la formation, y compris l’IBAN et les attestations, ainsi que les étapes de chaque dossier. Seules les personnes qui s’en occupent les voient. Nous effaçons les commandes et les demandes de matériel 12 mois et les demandes de contribution 24 mois après leur clôture, sauf ce qui doit être conservé pour la comptabilité ; seuls restent les totaux annuels, sans noms. Les cours suivis sont conservés tant que la personne est enregistrée dans l’espace réservé, les demandes de cours refusées ou annulées pendant 12 mois. Pour les personnes qui rédigent les contenus du site, nous conservons pendant 12 mois la liste des modifications publiées. Pour chaque personne, nous enregistrons le jour de son dernier accès, visible uniquement par l’administration. Pour les personnes qui demandent un accès, nous traitons le nom, l’e-mail et le motif ; s’il n’est pas accordé, nous effaçons ces données au plus tard après 60 jours. Qui le souhaite reçoit une adresse secrète pour son propre calendrier, avec ses courses et les échéances de ses qualifications ; il peut la changer ou la désactiver quand il veut. Les courses proposées pour le programme (titre, dates, chefs de course et détails) sont enregistrées dans la base de données de l’espace réservé. Les courses du programme (titre, dates, type, difficulté, groupes, noms des chefs de course et nombre d’inscrits) sont conservées aussi les années suivantes, pour les statistiques du programme que voient seulement les personnes qui le gèrent. Les idées envoyées par la boîte à idées sont lues par la rédaction du site ; les idées anonymes sont enregistrées sans nom ni e-mail. Nous les effaçons 24 mois après leur envoi.</p>

<h2>Personnes sur le site</h2>
<p>Les noms, photos et présentations des membres du comité, des départements et des chefs de course sont publiés avec leur accord. Des photos de participants peuvent paraître dans les news et les récits de courses. Si vous souhaitez qu’une photo de vous ou votre nom soit retiré, écrivez-nous.</p>

<h2>Membres</h2>
<p>L’adhésion et les données des membres sont gérées avec le Club Alpin Suisse (portal.sac-cas.ch), selon sa <a href="https://www.sac-cas.ch/fr/meta/protection-des-donnees/" rel="noopener">déclaration de protection des données</a>.</p>

<h2>Vos droits</h2>
<p>Vous pouvez demander quelles données nous avons sur vous, les faire corriger ou effacer et vous opposer à leur utilisation, en écrivant à <a href="mailto:info@casticino.ch">info@casticino.ch</a>. Vous pouvez aussi vous adresser au <a href="https://www.edoeb.admin.ch/fr" rel="noopener">Préposé fédéral à la protection des données et à la transparence (PFPDT)</a>.</p>"""),
    "en": dict(
        title="Privacy policy | CAS Ticino", h1="Privacy policy",
        desc="Privacy policy of the website of the Ticino Section of the Swiss Alpine Club: what data is processed, cookies, external services and your rights.",
        lead="We only collect the data we need, with no analytics and no advertising. This page explains what it is, what it is for and what your rights are.",
        corpo="""<h2>Who is responsible</h2>
<p>Swiss Alpine Club SAC, Ticino Section<br>PO Box 112, 6998 Monteggio 2<br><a href="mailto:info@casticino.ch">info@casticino.ch</a></p>
<p>We comply with the Swiss Federal Act on Data Protection (FADP).</p>

<h2>Cookies and browser storage</h2>
<p>You can visit the website without cookies. The <a href="#area-riservata">internal area</a> uses those needed to sign in. Your browser may save some pages and preferences on your device, so that the site opens faster and also without a connection: we do not receive them.</p>

<h2>Service providers</h2>
<p>For the website, the forms and e-mail we rely on IT service providers in Switzerland, the European Union and the United States. The American ones participate in the Swiss-U.S. Data Privacy Framework. To run the service and for security, they log technical data such as your IP address.</p>

<h2>Trip programme and photos</h2>
<p>The trip programme and the trip photos are loaded from Droptour (ssl.dropnet.ch, Switzerland), the service the Section uses to manage trips and registrations: when you open these pages, your browser connects to Droptour, which receives your IP address. Registration for trips takes place on Droptour; the data you enter there is used to organise the trip and is visible to the trip leaders.</p>

<h2>Facebook</h2>
<p>On the hut pages, posts from Facebook are only loaded if you click «Show posts». Before that click nothing is sent to Facebook; afterwards Meta Platforms receives data about your visit (including your IP address) and may set cookies, under its <a href="https://www.facebook.com/privacy/policy/" rel="noopener">privacy policy</a>. Links to Instagram, Facebook, hut-reservation.org and other websites are plain links: your data is then processed by the website you open.</p>

<h2>Contact</h2>
<p>If you e-mail us, we use your message only to reply and to deal with your request (for example by forwarding it to a hut keeper or to a course leader).</p>

<h2 id="noleggio">Equipment hire</h2>
<p>We use the details from the form (name, e-mail, phone number, the trip if any, notes, dates and equipment) to confirm the request and for pick-up and return. Only the people who manage equipment hire see them, and we delete them 12 months after the end of the hire. To protect the form from automated programs, Cloudflare Turnstile is loaded when you start filling it in; Cloudflare receives your IP address and some technical information about your browser, under its <a href="https://www.cloudflare.com/privacypolicy/" rel="noopener">privacy policy</a>.</p>

<h2 id="mercatino">Gear market</h2>
<p>After a check, listings are published with the photos, name and contact details you give us, and stay online until they expire. You can remove them sooner with the link you receive by e-mail, or by writing to us. Past versions of the website are public: a copy may remain there even afterwards. The e-mail address for messages is not published: only the editors see it, and we delete it 30 days after the listing is rejected or removed, and at the latest 12 months after publication. This form is also protected by Cloudflare Turnstile, like the one for <a href="#noleggio">equipment hire</a>.</p>

<h2 id="area-riservata">Internal area</h2>
<p>For the Section’s trip leaders and youth group leaders we process name, e-mail address and the details entered for equipment orders, equipment for trips and courses, training courses and training contributions, including IBAN and certificates, along with the steps taken on each request. Only the people who deal with them can see them. We delete orders and equipment requests 12 months and contribution requests 24 months after they are closed, except for what must be kept for the accounts; only yearly totals without names remain. Courses attended are kept for as long as the person is registered in the internal area, rejected or cancelled course requests for 12 months. For people who edit the website, we keep a record of the changes they publish for 12 months. For everyone, we record the day of their last visit, which only the administrators can see. For people who request access we process name, e-mail address and reason; if it is not granted, we delete these details after 60 days at the latest. Anyone who asks for it gets a secret address for their own calendar, with their trips and the expiry dates of their qualifications; it can be changed or switched off at any time. Trips proposed for the programme (title, dates, leaders and details) are stored in the database of the internal area. Programme trips (title, dates, type, difficulty, groups, leaders’ names and number of participants) are also kept in later years, for the programme statistics, which only those who run the programme can see. Ideas sent through the suggestion box are read by the website editors; anonymous ones are stored without name or e-mail. We delete them 24 months after they are sent.</p>

<h2>People on the website</h2>
<p>Names, photos and introductions of the members of the committee, the departments and the trip leaders are published with their consent. Photos of participants may appear in the news and trip reports. If you would like a photo of you or your name removed, write to us.</p>

<h2>Members</h2>
<p>Membership and members’ data are managed with the Swiss Alpine Club (portal.sac-cas.ch), under its <a href="https://www.sac-cas.ch/en/meta/data-protection/" rel="noopener">privacy policy</a>.</p>

<h2>Your rights</h2>
<p>You can ask what data we hold about you, have it corrected or deleted, and object to its use, by writing to <a href="mailto:info@casticino.ch">info@casticino.ch</a>. You can also contact the <a href="https://www.edoeb.admin.ch/en" rel="noopener">Federal Data Protection and Information Commissioner (FDPIC)</a>.</p>"""),
}


def privacy():
    tx = PRIVACY[LINGUA["lang"]]
    agg = tr("Ultimo aggiornamento", "Letzte Änderung", "Last updated", "Dernière mise à jour") + ": " + PRIVACY_AGGIORNATA[LINGUA["lang"]]
    body = page_hero([(tx["h1"], None)], tx["h1"], tx["lead"]) + f"""

<section class="section section--tight" aria-label="{tr("Testo dell’informativa", "Text der Datenschutzerklärung", "Full policy", "Texte complet")}">
<div class="container article article--noimg">
<div class="prose">
{tx["corpo"]}
<p class="small">{agg}</p>
</div>
</div>
</section>"""
    return sezione_page("privacy.html", tx["title"], tx["desc"], body)


def offline_pagina():
    """Pagina mostrata dal service worker (sw.js, pwa.py) quando non c'è rete e la pagina chiesta non è salvata:
    le pagine che il telefono ha sempre (home, capanne, Partecipare, Soccorso) e i numeri d'emergenza."""
    huts = {"it": HUTS, "de": HUTS_DE, "fr": HUTS_FR, "en": HUTS_EN}[LINGUA["lang"]]
    links = [(tr("Home", "Startseite", "Home", "Accueil"), L("index.html"))]
    links += [(f'{tc("capanna")} {h[1]}' if h[0] != "baitadelluca.html" else h[1], L(h[0])) for h in huts]
    links += [(tr("Prima di partire", "Vor dem Aufbruch", "Before you set off", "Avant de partir"), L("partecipare.html") + "#prima-di-partire"),
              (tr("Soccorso", "Bergrettung", "Mountain rescue", "Secours en montagne"), L("soccorso.html"))]
    lista = "\n".join(f'<a href="{h}"><span>{x}</span></a>' for x, h in links)
    numeri = [("1414", tr("Rega, soccorso aereo", "Rega, Luftrettung", "Rega, air rescue", "Rega, sauvetage aérien")),
              ("144", tr("Ambulanza", "Sanitätsnotruf", "Ambulance", "Ambulance")),
              ("112", tr("Numero d’emergenza europeo", "Europäische Notrufnummer", "European emergency number", "Numéro d’urgence européen"))]
    numeri = "\n".join(f'<a href="tel:{n}"><strong class="num">{n}</strong><span>{x}</span></a>' for n, x in numeri)
    titolo = tr("Sei offline", "Sie sind offline", "You are offline", "Vous êtes hors ligne")
    body = page_hero([(titolo, None)], titolo, tr(
        "Senza connessione questa pagina non si può aprire. Restano consultabili le pagine già visitate e queste, salvate sul telefono.",
        "Ohne Verbindung lässt sich diese Seite nicht öffnen. Abrufbar bleiben die schon besuchten Seiten und diese, auf dem Telefon gespeichert.",
        "This page cannot be opened without a connection. Pages you have already visited are still available, and so are these, saved on your phone.",
        "Sans connexion, cette page ne peut pas s’ouvrir. Les pages déjà visitées restent consultables, ainsi que celles-ci, enregistrées sur votre téléphone.")) + f"""

<section class="section section--tight" aria-label="{tr("Pagine salvate", "Gespeicherte Seiten", "Saved pages", "Pages enregistrées")}">
<div class="container detail">
<div class="linklist">
{lista}
</div>
<div class="emergenza">
<h2 class="label">{tr("In caso di emergenza", "Im Notfall", "In an emergency", "En cas d’urgence")}</h2>
<div class="emergenza-numeri">
{numeri}
</div>
</div>
</div>
</section>"""
    nome = L("offline.html")
    html = page(nome, f"{titolo} | CAS Ticino", titolo, body)
    return pubblica(nome, html.replace("<head>\n", '<head>\n<meta name="robots" content="noindex">\n', 1))
