# Plan: Mailing overzichtelijker, tabblad Verzonden, uitnodigingen stoppen en een sneller dashboard

Branch: `mailing-overzicht-verzonden-snelheid` (vanaf `main`; alle andere branches zijn al in `main` opgenomen, er staat niets open).

Zie ook `docs/mailing.md` voor alle eerdere keuzes rond de mailing. Dit plan bouwt daarop voort.

## 1. Hoe het nu werkt

### Versturen van mail

- Alle mail gaat via `server/mail/mailer.js` (`sendMail`). Op Vercel is dat Resend (`RESEND_API_KEY`), lokaal een bestand in `.mail-outbox/` en in de API-tests het geheugen. Er is één verzendfunctie; elke soort mail gaat erdoorheen.
- Afzenders: mailing `Evolve Mobility <training@mail.evolvemobility.nl>`, boekingsmails `MAIL_FROM`, trainersportal `planning@mail.evolvemobility.nl`. Antwoorden gaan altijd naar `info@evolvemobility.nl`.
- Buiten productie (`VERCEL_ENV` niet `production`) gaan mailingmails naar `ADMIN_EMAIL` met [TEST] in het onderwerp. Een preview verwerkt de wachtrij nooit (de preview deelt de database met live).

### Soorten mail

Naar klanten:

| Soort | Wanneer | Code |
| --- | --- | --- |
| Uitnodiging | Na Verzenden in Mailing, direct verwerkt | `server/mailing/process.js` |
| Herinnering 1 en 2 | Automatisch: dagelijkse cron of Nu verwerken | `server/mailing/process.js` |
| Bevestiging van de boeking (met agenda-bijlage) | Direct na het boeken in het klantportaal | `server/services/notifications.js` |
| Afwijzing | Beheer wijst een boeking af | idem |
| Annulering | Beheer annuleert een boeking, of een hele dag/locatie wordt geannuleerd | idem, en `server/portal/planning.js` |
| Opnieuw versturen | Knop "Mail opnieuw" bij een boeking | `server/services/admin/bookings.js` |

Niet naar klanten (en dus ook niet in Verzonden): melding van een nieuwe boeking aan beheer, inloglink voor het dashboard, testmails naar uzelf, mails aan trainers (planningsmeldingen, wachtwoord herstellen).

Er bestaat **geen** wijzigingsmail en **geen** herinnering aan een afspraak. Een klant kan een boeking ook niet zelf wijzigen of annuleren: de bevestigingspagina zegt "reageer op de e-mail". Beheer kan goedkeuren, afwijzen en annuleren (zie vraag 5).

### Automatische herinneringen

- `vercel.json` start `/api/mailing/cron` elke dag om 09:00 UTC (10:00 of 11:00 Nederlandse tijd). In het weekend slaat de cron over als "Alleen op werkdagen" aan staat.
- `processDueMailings` claimt klanten waarvan de volgende stap is verlopen. Dat gebeurt in een transactie met een advisory lock en `FOR UPDATE SKIP LOCKED`. Unieke indexen staan één verzending per klant per stap en één per adres per dag toe.
- Vlak voor elke mail volgt een hercontrole: pauze, afgemeld, gestopt, ingepland, verwijderd en of de stap nog klopt. Is er iets veranderd, dan wordt de mail ingetrokken.
- Uitnodigingen gaan direct na Verzenden. Herinneringen gaan via de cron of via Nu verwerken. Er is een maximum per dag (standaard 80).

### Wat er nu al wordt opgeslagen van verstuurde mails

- `mailing_verzendingen`: per uitnodiging en herinnering de ingevulde tekst (onderwerp, tekst, knoptekst, link), status, tijdstip en Resend-id. De opgemaakte HTML zelf wordt niet bewaard, maar wordt altijd met dezelfde code uit deze gegevens gemaakt. Deze rijen bewaken ook dat niemand een mail twee keer krijgt.
- `boeking_mails`: per boeking en soort alleen status, aantal pogingen, tijdstip en foutcode. Geen onderwerp en geen inhoud.
- Mails aan trainers: niets.

### Stoppen en afmelden (bestaand)

- In `mailing_klanten` staat `gestopt_reden` (`handmatig`, `afgemeld`, `klacht`, `onbruikbaar`) met `gestopt_op`. Dit is al één status-kolom voor alle redenen.
- "Reeks stoppen" en "Reeks hervatten" bestaan al, maar alleen per klant op het klantscherm.
- Hervatten na een afmelding of spammelding wordt nu altijd geweigerd (409).
- De afgeleide status geeft voorrang aan "Ingepland" boven "Gestopt". Een gestopte klant die toch boekt, staat daarom in de lijst als Ingepland, en het gestopt-zijn is dan niet meer te zien.

### De afmeldlink (bestaand), gecontroleerd

- De link in de mail is `/afmelden/<token>`. Het token is de e-mailhash met een HMAC (sleutel afgeleid van `SESSION_SECRET`). Wie het adres niet kent, kan geen geldig token maken, en een aangepast token wordt geweigerd. Een token hoort bij een adres, niet bij een klantregel.
- Openen verandert niets, alleen de knop meldt af (POST). Mailprogramma's gebruiken de one-click header (RFC 8058).
- Na afmelden komt de hash in `mailing_afmeldingen`. Alle klantregels met dat adres krijgen `gestopt_reden = 'afgemeld'`. De verzendronde controleert dit nog eens vlak voor elke mail.
- De pagina toont daarna "U bent afgemeld. U ontvangt van ons geen herinneringen meer over de training."
- Tijdens de bouw test ik alle drie de eisen uit punt 4 met nieuwe tests. Gevonden fouten noteer ik hieronder bij "Gemaakte keuzes en gevonden fouten".

## 2. Alle huidige mailingfuncties en hun nieuwe plek

Nieuwe indeling van Mailing in zes subtabbladen: **Overzicht · Klanten · Versturen · Verzonden · Templates · Instellingen**. De knop Mailing pauzeren/hervatten en de meldingen (gepauzeerd, preview, testomgeving) blijven bovenaan, zichtbaar op elk subtabblad.

| # | Huidige functie | Nu | Nieuwe plek |
| --- | --- | --- | --- |
| 1 | Mailing pauzeren / hervatten (noodrem) | Kop van Mailing | Ongewijzigd: kop van Mailing |
| 2 | Melding "Mailing is gepauzeerd" | Boven de tellers | Ongewijzigd, boven de subtabbladen |
| 3 | Melding preview / testomgeving | Boven de tellers | Ongewijzigd |
| 4 | Tellers per status (10 tegels, klik filtert) | Boven elke tab | Overzicht, onder "Klanten per status". Klik opent Klanten met dat filter |
| 5 | Klant toevoegen (met RDW, merk en model) | Klanten | Klanten |
| 6 | Importeren (plakken, voorbeeld, RDW, merk per regel) | Klanten | Klanten |
| 7 | Nu verwerken | Klanten | Versturen (en blijft ook in Klanten) |
| 8 | CSV van deze selectie | Klanten | Klanten |
| 9 | Recent verwijderd (aantal, lijst, terugzetten, definitief verwijderen) | Link in Klanten | Klanten (zelfde link en pagina) |
| 10 | Zoeken, filters dealer/merk/status/lijst, sorteren, filters wissen | Klanten | Klanten, plus het nieuwe filter "Uitnodigingen actief / gestopt" |
| 11 | Selecteren, alles in deze filter, ook wat niet getoond wordt | Klanten | Klanten (werkt over het hele filter, ook nu de lijst in delen laadt) |
| 12 | Verwijderen van de selectie (naar Recent verwijderd) | Balk onderaan | Balk onderaan |
| 13 | Uitnodiging versturen (bevestigingsvenster met aantal, overgeslagen, template per merk, Wijzigen, spreiding, voorbeeld, testmail) | Balk onderaan | Balk onderaan, en via "Uitnodigingen versturen" op Versturen. Het venster toont nu ook "uitnodigingen gestopt" als eigen reden |
| 14 | Klantscherm: gegevens, RDW, tijdlijn, afspraken, Bewerken, RDW opnieuw ophalen, Verwijderen/Terugzetten | Klanten → klant | Ongewijzigd |
| 15 | Reeks stoppen / Reeks hervatten (per klant) | Klantscherm | Klantscherm, als "Stop uitnodigingen" / "Hervat uitnodigingen". Ook in bulk vanuit de lijst en vanuit Verzonden |
| 16 | Templates: matrix per merk, zoeken op merk | Templates | Templates |
| 17 | Template bewerken, kopiëren van, voorbeeld, testmail, terugzetten naar Standaard | Templates → template | Ongewijzigd |
| 18 | Instellingen: herinneringen aan/uit en dagen, verzendtijd, maximum per dag, alleen werkdagen, opruimtermijn | Instellingen | Instellingen |
| 19 | Verzendlog: lijst (laatste 500), filter op status, CSV | Verzendlog | Versturen, onderdeel "Verzendlog". Het oude adres `/beheer/mailing/log` blijft werken |
| 20 | Opruimen van mailingklanten en Lijst verwijderen | Pagina Opruimen | Ongewijzigd: pagina Opruimen |
| 21 | Mailingblok op Home | Home | Ongewijzigd |
| 22 | Afmeldpagina, one-click afmelden, webhook (bounce, spam) | Klantkant / server | Ongewijzigd, gekoppeld aan dezelfde status als Stop uitnodigingen |
| 23 | Dagelijkse cron, Nu verwerken, automatische goedkeuring bij kenteken in de mailinglijst | Server | Ongewijzigd |
| 24 | Oude adressen `/beheer/mailing?status=...` en `/beheer/mailing/klanten/:id` | | Blijven werken. `/beheer/mailing?status=x` gaat naar Klanten met dat filter |

Nieuw:

- **Overzicht** (eerste subtabblad):
  - verstuurde uitnodigingen en herinneringen in de afgelopen 7 en 30 dagen;
  - wat klaarstaat: in de wachtrij, herinneringen die nu aan de beurt zijn, en herinneringen in de komende 7 dagen;
  - klanten die nog niets hebben ingepland (in de reeks, niet gestopt);
  - gestopte uitnodigingen (door u en door de klant zelf);
  - mislukte mails in de afgelopen 30 dagen, met een link naar Verzonden gefilterd op Mislukt;
  - verbruik vandaag tegenover het maximum per dag;
  - daaronder de tellers per status.
- **Versturen**: wachtrij en planning, Nu verwerken, "Uitnodigingen versturen" (opent hetzelfde bevestigingsvenster voor een gekozen dealer, merk of lijst), en het Verzendlog.
- **Verzonden**: zie punt 3 hieronder.

## 3. Eerste snelheidsmeting (voor de wijzigingen)

Testdatabase `evolve_test` tijdelijk gevuld met `scripts/perf/seed.mjs`:

- 2.000 mailingklanten en 2.427 mailingverzendingen;
- 2.979 boekingen, met 5.958 boekingsmails en 8.937 gebeurtenissen;
- 376 trainingsdagen over 12 maanden;
- 35 trainers, 540 planningen en 2.347 presentieregistraties.

Daarna weer leeggemaakt. De meting liep vanaf een laptop in Nederland naar de Neon-database in Frankfurt (eu-central-1). Daar komt één databaseverbinding openen op ongeveer 93 ms, en één opvraging op ongeveer 29 ms (`scripts/perf/measure-connect.mjs`).

### Per tabblad: browser (productiebuild, 20 ms netwerkvertraging), tijd tot bruikbare inhoud

Mediaan van 3 rondes (`scripts/perf/measure-browser.mjs`). De uitschieters staan erbij omdat die het "soms een paar seconden" verklaren.

| Tabblad | Mediaan | Uitschieters |
| --- | --- | --- |
| Eerste keer openen (Home) | 853 ms | |
| Home | 569 ms | 4.314 ms |
| Agenda | 407 ms | 4.675 ms |
| Dagweergave | 884 ms | 4.321 ms |
| Te controleren | 556 ms | |
| Boekingen | 503 ms | 4.165 ms |
| Dealers en merken | 320 ms | |
| Opdrachtnemers | 248 ms | |
| Presentie | 2.150 ms | |
| Vergoedingen | 474 ms | |
| Mailing | 733 ms | 5.616 ms |
| Mailing, klant | 595 ms | |
| Mailing, templates | 608 ms | |
| Mailing, verzendlog | 588 ms | |
| Opruimen | 1.399 ms | 4.128 ms |
| Beveiliging | 227 ms | |

### Per tabblad: server (API, testdatabase), tijd, aantal opvragingen en grootte

Mediaan van 5 rondes (`scripts/perf/measure-api.mjs`). Het aantal opvragingen is inclusief de sessiecontrole.

| Tabblad | Tijd | Opvragingen | Data |
| --- | --- | --- | --- |
| Home | 540 ms | 17, allemaal na elkaar | 9 kB |
| Te controleren | 245 ms | 4 | 48 kB |
| Agenda | 265 ms | 6 | 32 kB |
| Dagweergave | 408 ms | 12 | 11 kB |
| Boekingen | 267 ms | 16 (2 verzoeken) | 406 kB |
| Dealers en merken | 242 ms | 12 (2 verzoeken) | 15 kB |
| Opdrachtnemers | 188 ms | 7 | 12 kB |
| Presentie | 1.976 ms | **71** (3 per afgeronde dag) | 56 kB, plus 1 verzoek per handtekening |
| Vergoedingen | 201 ms | 3 | 22 kB |
| Mailing (klanten) | 718 ms | 12, in 2 rondes na elkaar | **1.322 kB** (alle 2.000 klanten) |
| Mailing, klant | 538 ms | 13, in 2 rondes | 4 kB |
| Mailing, templates | 592 ms | 16, in 2 rondes | 17 kB |
| Mailing, verzendlog | 557 ms | 11, in 2 rondes | 165 kB |
| Opruimen | 461 ms | 31 (5 verzoeken) | 1 kB |
| Beveiliging | 151 ms | 2 | 0 kB |

### Oorzaken

1. **Uitschieters van 4 tot 6 seconden: handtekeningen op Presentie.**
   - Elke handtekening is een apart verzoek en elk verzoek opent een eigen databaseverbinding. Tientallen tegelijk lopen op tot 3 à 5,8 s per verzoek.
   - Klikt u in die tijd naar een ander tabblad, dan wacht dat tabblad achter die rij. Gemeten: Mailing wachtte 5,5 s op de server terwijl de handtekeningen nog liepen.
   - Handtekeningen worden ook nooit onthouden (`no-store`), dus bij elk bezoek opnieuw opgehaald.
2. **Presentie: 3 opvragingen per afgeronde dag** (boekingen, presentie, trainers). Bij een jaar aan dagen is dat 71 opvragingen na elkaar, 2 s op de server.
3. **Veel opvragingen na elkaar.**
   - Home doet er 17, één voor één.
   - Elke opvraging kost een volle rondgang naar de database: hier rond 29 ms. Vanaf Vercel is dat meer als de functie niet in Frankfurt draait (zie vraag 6).
4. **Wachtketens in de browser.**
   - Het dashboard controleert eerst de sessie, laadt daarna de code van het tabblad, en haalt pas dan de gegevens op.
   - Mailing wacht bovendien eerst op het overzicht voordat de klantenlijst of de templates worden opgehaald.
5. **Te veel gegevens.**
   - De klantenlijst stuurt alle 2.000 klanten mee: 1,3 MB per keer, en opnieuw na elke wijziging.
   - Boekingen stuurt 406 kB.
6. **Telkens een nieuwe databaseverbinding per verzoek** (ongeveer 93 ms hier). Dat is bewust zo gebouwd voor Vercel en blijft zo. De winst komt uit minder verzoeken en minder opvragingen per verzoek.
7. **Zware tellingen.**
   - De status van elke mailingklant wordt per klant afgeleid met zoekopdrachten in de boekingen, op kenteken en op e-mail.
   - Daar is geen passende index voor.
8. **Code**: is al per tabblad apart opgedeeld (lazy loading). De grootste tabbladcode is de klantenlijst met 7,8 kB gzip. Hier valt weinig te winnen. Wel ontbreekt een skelet: tijdens het laden is het scherm leeg of staat er alleen "Bezig met laden...".

## 4. Hoe ik het bouw

### Database (alleen toevoegen, niets bestaands verandert of verdwijnt)

Migratie `0008_mailing_verzonden.sql`:

- Nieuwe tabel `verzonden_mails`. Per mail aan een klant:
  - `soort`, `status`, `ontvanger_email`, `ontvanger_naam`, `afzender`, `onderwerp`;
  - `html`, `tekst` en de namen van bijlagen;
  - `verstuurd_op`, `omgeleid` (testomgeving) en `fout`;
  - koppelingen naar `mailing_klant_id`, `boeking_id` en `mailing_verzending_id`. Die worden leeg als de klant of boeking verdwijnt.
- Indexen op `verstuurd_op` en op `(soort, verstuurd_op)`.
- `mailing_klanten`: nieuwe kolom `gestopt_door` (`beheer` of `klant`). Bestaande rijen worden bij de migratie ingevuld vanuit `gestopt_reden`. De bestaande kolommen blijven gelijk.
- Indexen voor snelheid:
  - `boekingen (dealer_id, kenteken)`;
  - `boekingen (dealer_id, lower(email))`;
  - `mailing_klanten (verwijderd_op)`;
  - `presentie_dagen (afgerond_op)`;
  - `boekingen (datum, vestiging_id)`.

### Verzonden

- Elke mail aan een klant wordt na het versturen vastgelegd, precies zoals verstuurd, ook bij een mislukte poging. Dat gebeurt op één plek: een vastlegfunctie die de mailing (`process.js`) en de boekingsmails (`notifications.js`) aanroepen.
- Bewaartermijn: één maand. Verwijderen gebeurt bij de dagelijkse cron en bij het openen van Verzonden, dus ook zonder cron. Het overzicht toont nooit iets ouder dan een maand.
- Lijst:
  - per 50, nieuwste bovenaan, met "Meer laden";
  - zoeken op naam, e-mail en onderwerp;
  - filters op soort en status.
- Klik op een regel: onderwerp, afzender, ontvanger, datum en de mail zelf.
  - De mail staat in een afgeschermd venster (iframe met sandbox, geen scripts). De HTML komt van een eigen adres met een strikte beveiligingsinstelling, zodat de mail er precies zo uitziet als bij de klant.
  - Knoppen: "Naar klant", en "Stop uitnodigingen" als er een mailingklant bij hoort.

### Uitnodigingen stoppen en hervatten

- Eén status: `gestopt_reden` met `gestopt_op`, plus `gestopt_door` (beheer of klant).
  - "Stop uitnodigingen" zet `handmatig` / `beheer`.
  - De afmeldlink en een spammelding zetten `afgemeld` of `klacht` / `klant`.
- Bulkacties in de klantenlijst: Stop uitnodigingen en Hervat uitnodigingen, voor de aangevinkte klanten of voor alles in het filter.
- In de lijst komt een label "Uitnodigingen gestopt op <datum>" met "door u" of "door de klant", los van de status. Ook een gestopte klant die toch boekte, is zo herkenbaar.
- Nieuw filter: Uitnodigingen actief / gestopt.
- Wat stoppen doet: de reeks staat stil, een mail die al klaarstaat wordt overgeslagen (bestaande hercontrole), en boekingsmails gaan gewoon door. Boekingsmails kijken niet naar de mailing.
- Hervatten:
  - de volgende stap wordt gepland vanaf het moment van hervatten, zie vraag 2;
  - nooit meer dan één mail tegelijk.
- Hervatten na een afmelding door de klant zelf kan alleen na een waarschuwing en een bevestiging, zie vraag 1.

### Snelheid (zonder dat er iets aan uiterlijk of functie verandert)

1. **Handtekeningen**:
   - Het adres van een handtekening krijgt een versie (het tijdstip van de laatste wijziging). Daardoor mag de browser hem bewaren. Verandert de handtekening, dan verandert het adres en ziet u direct de nieuwe.
   - Lazy loading blijft. Er zijn nooit meer dan een paar verzoeken tegelijk.
2. **Presentie**: 3 opvragingen in plaats van 3 per dag.
3. **Home, Mailing-overzicht en andere samenstellingen**: tellingen samenvoegen tot één of enkele opvragingen.
4. **Sessiecontrole en gegevens tegelijk** in plaats van na elkaar. Zonder sessie gaat u nog steeds naar het inlogscherm.
5. **Mailing**: subtabbladen laden hun eigen gegevens meteen, zonder eerst op het overzicht te wachten.
6. **Klantenlijst in delen van 50**, met "Meer laden". Alles selecteren in het filter blijft werken via de server. Verzendlog idem.
7. **Indexen** (zie hierboven).
8. **Skelet** van de pagina tijdens het laden, in de stijl van het dashboard: grijze vlakken op de plek van de inhoud, in plaats van een leeg scherm of alleen tekst.
9. **Code van andere tabbladen** wordt alvast op de achtergrond geladen als de browser niets te doen heeft, en direct bij aanwijzen van een tab.
10. **Kort onthouden alleen voor gegevens die niet veranderen** (lijst van dealers en merken voor de filters):
    - maximaal 60 seconden;
    - en direct vergeten na elke wijziging in het dashboard.
    - Boekingen, klanten en tellingen worden altijd vers opgehaald. Na een wijziging ziet u dus direct de nieuwe stand.

### Testen

- API-tests:
  - stoppen, ook automatisch en voor mails die al klaarstonden;
  - boekingsmails gaan door na stoppen;
  - hervatten zonder mails in te halen;
  - hervatten na zelf afmelden alleen met bevestiging;
  - afmeldlink: bevestiging, effect en misbruik;
  - Verzonden: juiste inhoud, filters en het verdwijnen na een maand;
  - verse gegevens na elke wijziging.
- Alle bestaande mailingtests blijven en moeten slagen.
- E2e (Playwright): de schermen op 390 en 1440 px, en de volledige ketentest a t/m g.

## 5. Vragen en antwoorden

1. Hervatten na zelf afmelden: alleen na een rode waarschuwing én een verplicht vinkje ("De klant heeft zelf gevraagd weer uitnodigingen te ontvangen"). Een spammelding krijgt dezelfde behandeling.
2. Schema na hervatten: de volgende stap wordt gepland vanaf het moment van hervatten. Gemiste herinneringen worden nooit ingehaald.
3. Verzonden: uitnodigingen en herinneringen van de afgelopen maand worden getoond (opnieuw opgebouwd uit wat er is verstuurd), boekingsmails pas vanaf de livegang. Er wordt niets verzonnen.
4. De Verzendlog blijft bestaan, als onderdeel van Versturen. Het oude adres `/beheer/mailing/log` blijft werken.
5. Niets nieuws bouwen voor wijzigen of annuleren door de klant. Keten c wordt getest via annuleren in het dashboard.
6. Eén verzoek naar `/api/gezondheid` om de regio te lezen. Draait de server niet in Frankfurt, dan wordt Frankfurt ingesteld in `vercel.json`.
7. De zin over het bewaren van mails komt in de concepttekst van de privacyverklaring, nog niet live.
8. "Gestopt" betekent: gestopt door u, zelf afgemeld of als spam gemeld. "E-mail onbruikbaar" blijft apart.
9. Stoppen mag ook bij klanten die al hebben ingepland.
10. Mailing opent op Overzicht. De volgorde is Overzicht, Klanten, Versturen, Verzonden, Templates, Instellingen. Oude links blijven werken.

## 6. Gemaakte keuzes en gevonden fouten

### Keuzes tijdens de bouw

- **Regio van de server.**
  - De live site draaide in Washington (Vercel-regio `iad1`), niet in Frankfurt. Dat stond in de header `x-vercel-id` van één verzoek naar `/api/gezondheid`.
  - Elke databaseopvraging ging zo twee keer over de oceaan.
  - In `vercel.json` staat nu `"regions": ["fra1"]` (Frankfurt, naast de database). Dit werkt pas na de livegang.
- **Geen tijdelijk onthouden van gegevens in de browser.**
  - Het plan noemde 60 seconden onthouden voor de lijst van dealers en merken (punt 10 hierboven). Dat is niet gedaan: elk tabblad haalt alles vers op, zodat u nooit een verouderde versie ziet.
  - De snelheid komt uit gelijktijdig laden, minder opvragingen, kleinere antwoorden en indexen.
- **Handtekeningen niet in de browser bewaren.**
  - Het plan noemde een versie in het adres zodat de browser ze mag bewaren (punt 1 hierboven). Om privacyredenen is dat niet gedaan: een handtekening blijft niet in de browsercache achter.
  - In plaats daarvan worden alle handtekeningen van één dag in één verzoek opgehaald, pas als die dag in beeld komt.
  - Het oude adres per handtekening blijft werken.
- **Mails van vóór de livegang** (uitnodigingen en herinneringen van de afgelopen maand) worden bij het openen van Verzonden opgebouwd uit de verzendgegevens, met dezelfde template-instellingen als bij het versturen. Ze krijgen de melding dat ze zijn herbouwd.
  - Boekingsmails van vóór de livegang worden niet opgebouwd. Daarvan is niet zeker meer welke tekst precies is verstuurd.
- **Filter "Uitnodigingen actief"**: alle klanten die niet gestopt zijn. "E-mail onbruikbaar" telt niet als gestopt en niet als actief. Die klanten vindt u met het statusfilter.
- **Klantenlijst in delen.** Er komen er 50 tegelijk, met "Meer laden". "Alles in deze filter selecteren" werkt via de server, dus voor alle klanten in het filter en niet alleen voor de geladen 50.
- **Een bestaande test is aangepast**, omdat het gevraagde gedrag verandert: "handmatig stoppen en hervatten". Vroeger ging na hervatten de gemiste herinnering direct uit. Nu wordt de volgende stap gepland vanaf het moment van hervatten (antwoord 2).
- **Privacyverklaring.** De zin over het één maand bewaren van verstuurde mails staat in de concepttekst. Die is alleen zichtbaar in de ontwikkelomgeving (`npm run dev`), niet in de productiebuild.
- **Wie heeft gestopt.** Een nieuwe kolom `gestopt_door` legt vast wie heeft gestopt: `beheer`, `klant` of `systeem` (onbruikbaar adres). Bestaande gestopte klanten krijgen bij de migratie de juiste waarde uit `gestopt_reden`.

### Gevonden fouten en verbeteringen

- **Afmeldlink, tekst na afmelden.** Er stond "U ontvangt van ons geen herinneringen meer over de training". De uitnodigingen werden niet genoemd, terwijl die ook stoppen.
  - Nu staat er: "U bent afgemeld. U ontvangt van ons geen uitnodigingen of herinneringen meer over de training."
- **Afmeldlink, beveiliging: geen fout gevonden.**
  - De link bevat een ondertekende code van het e-mailadres. Zonder de geheime sleutel valt die niet na te maken; een vervalste of aangepaste code geeft "niet geldig".
  - Alleen de knop meldt af. Het openen van de link (bijvoorbeeld door een virusscanner in de mailbox) verandert niets.
  - Afmelden geldt voor alle klantregels met dat e-mailadres. Daarna gaat er geen uitnodiging of herinnering meer uit, ook niet automatisch.
- **Zoeken en filteren tegelijk (bestaande fout, opgelost).**
  - Typte u in het zoekveld van Boekingen of Mailing-klanten en koos u binnen 0,3 seconde een filter (dealer, status en dergelijke)? Dan zette de vertraagde zoekactie de oude filters terug. Het gekozen filter verdween dan.
  - Gevonden door de nieuwe test van Verzonden, die hetzelfde patroon gebruikte. Opgelost in Boekingen, Klanten en Verzonden.
- **Boekingsmails kregen in Verzonden de echte klok in plaats van de klok van de server-app.** In productie is dat hetzelfde moment, in de tests niet. Nu krijgen alle mails het tijdstip van de app, zodat de bewaartermijn overal precies gelijk loopt.
- **Hervatten na zelf afmelden** was eerst helemaal niet mogelijk. Nu kan het, maar alleen met een waarschuwing en een verplicht vinkje. Het adres gaat dan van de afmeldlijst af.

## 7. Snelheid voor en na

Zelfde opzet als de eerste meting (hoofdstuk 3):
- testdatabase gevuld met `scripts/perf/seed.mjs`, nu ook met een maand aan verzonden mails (1.680 stuks);
- productiebuild, 20 ms netwerkvertraging;
- laptop in Nederland naar de database in Frankfurt.

De testdata is daarna weer verwijderd (`seed.mjs --clear`).

Na de livegang draait de server in Frankfurt, naast de database. Elke opvraging is daar sneller dan vanaf deze laptop.

### Browser: tijd tot bruikbare inhoud

Voor: mediaan van 3 rondes, met de uitschieters. Na: mediaan en de traagste van 5 rondes.

| Tabblad | Voor | Uitschieter voor | Na | Traagste na |
| --- | --- | --- | --- | --- |
| Eerste keer openen (Home) | 853 ms | | 619 ms | 683 ms |
| Home | 569 ms | 4.314 ms | 495 ms | 498 ms |
| Agenda | 407 ms | 4.675 ms | 359 ms | 370 ms |
| Dagweergave | 884 ms | 4.321 ms | 541 ms | 564 ms |
| Te controleren | 556 ms | | 390 ms | 395 ms |
| Boekingen | 503 ms | 4.165 ms | 493 ms | 511 ms |
| Dealers en merken | 320 ms | | 279 ms | 284 ms |
| Opdrachtnemers | 248 ms | | 232 ms | 234 ms |
| Presentie | 2.150 ms | | 398 ms | 424 ms |
| Vergoedingen | 474 ms | | 330 ms | 342 ms |
| Mailing (opent nu op Overzicht) | 733 ms | 5.616 ms | 256 ms | 260 ms |
| Mailing, Klanten | 733 ms | 5.616 ms | 452 ms | 476 ms |
| Mailing, klant | 595 ms | | 425 ms | 441 ms |
| Mailing, Versturen (met verzendlog) | 588 ms | | 351 ms | 370 ms |
| Mailing, Verzonden (nieuw) | | | 386 ms | 422 ms |
| Mailing, Templates | 608 ms | | 452 ms | 466 ms |
| Mailing, Instellingen | | | 334 ms | 1.034 ms |
| Opruimen | 1.399 ms | 4.128 ms | 280 ms | 935 ms |
| Beveiliging | 227 ms | | 200 ms | 216 ms |

Elk tabblad heeft nu binnen ongeveer een halve seconde bruikbare inhoud. De traagste meting van alle 100 was 1,03 s. De uitschieters van 4 tot 6 seconden komen niet meer voor.

### Server: tijd, opvragingen en grootte

| Tabblad | Voor | Na |
| --- | --- | --- |
| Home | 540 ms, 17 opvragingen na elkaar | 440 ms, 14 opvragingen |
| Presentie | 1.976 ms, 71 opvragingen, plus 1 verzoek per handtekening | 319 ms, 8 opvragingen, handtekeningen per dag in 1 verzoek |
| Mailing, Klanten | 718 ms, 1.322 kB | 207 ms, 36 kB (50 klanten, "Meer laden") |
| Mailing, klant | 538 ms | 226 ms |
| Mailing, Templates | 592 ms | 271 ms |
| Mailing, verzendlog / Versturen | 557 ms, 165 kB | 359 ms, 16 kB |
| Mailing, Verzonden (nieuw) | | 214 ms, 17 kB |
| Opruimen | 461 ms | 383 ms |
| Dagweergave | 408 ms | 382 ms |
| Overige tabbladen | 150 tot 270 ms | gelijk |

### Wat het verschil maakte

1. **Presentie:** 8 opvragingen in plaats van 3 per dag. Handtekeningen worden per dag in één verzoek opgehaald, pas als die dag in beeld komt.
2. **Mailing:** de bovenkant en het tabblad laden tegelijk, de klantenlijst in delen van 50, en tellingen zijn samengevoegd.
3. **Indexen** voor de mailingstatus en de agenda.
4. **Sessiecontrole, code en gegevens tegelijk** in plaats van na elkaar. De code van andere tabbladen wordt alvast geladen.
5. **De uitschieters van 4 tot 6 seconden.**
   - Oorzaak: het openen van een databaseverbinding bleef af en toe 3 tot 5 seconden hangen. Dat gebeurde vooral als er meerdere tegelijk werden geopend, door een verloren netwerkpakket. De database zelf en DNS waren snel.
   - Daar kwam bij dat de server na het antwoord nog wachtte tot een hangende verbinding dicht was, tot 2 seconden.
   - Nu gebeurt het volgende:
     - duurt het openen langer dan 0,7 s, dan wordt er tegelijk een tweede verbinding geopend en wint de snelste;
     - een verzoek opent daarna geen extra verbindingen meer;
     - een verbinding die nog in opbouw is, wordt bij het afsluiten direct afgebroken.
   - Gemeten met 120 verzoeken waarvan steeds 6 tegelijk: openen hoogstens 127 ms, afsluiten 0 ms.
6. **Skelet tijdens het laden** in de stijl van het dashboard, in plaats van een leeg scherm.
