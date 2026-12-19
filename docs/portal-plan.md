# Portal voor opdrachtnemers: plan

Bron van de opdracht: `docs/portal-opdracht.md`. Keuzes tijdens het bouwen: `docs/portal-beslissingen.md`.
Branch: `portal` (vanaf `main`, commit 13859df). Er gaat niets naar GitHub voordat Oscar letterlijk zegt dat het goedgekeurd is en live mag.

## Stand van zaken

| Onderdeel | Status |
|---|---|
| 1. Opdracht opgeslagen | klaar |
| 2. Plan | klaar |
| 3. Vragenronde | klaar, antwoorden hieronder (13 december 2026) |
| A. Opdrachtnemers, uitnodigen, aanmelden, inloggen, blokkeren, letter | klaar (database voor alle onderdelen, accounts, sessies, wachtwoord herstellen, dashboardpagina Opdrachtnemers; API 21 tests, e2e 2 tests) |
| B. Webapp-basis en homescherm | klaar (manifest, icoon, startschermen, service worker met melding nieuwe versie, uitleg beginscherm, Vandaag/Vooruitblik/Verleden, dagpagina met privacyregels in de backend; API 9 tests, e2e ook in WebKit en op tabletformaat) |
| C. Beschikbaarheid | klaar (losse dagen, meerdere dagen, periode, herhalend per weekdag; intrekken geblokkeerd op ingeplande dagen; unit 6, API 4, e2e 1 op 4 formaten) |
| D. Dagweergave en inplannen | klaar (dagweergave in het dashboard met locaties, beschikbare mensen, inplannen met vergoeding, verplaatsen, annuleren, bevestigen met projectnummers en vraag bij € 0,00; knop Dagweergave in de agenda; API 13 tests, e2e 1 op mobiel en desktop) |
| E. Vergoeding en projectnummer | gebouwd (Mijn vergoedingen met PDF, dashboardpagina Vergoedingen per maand en opdrachtnemer; API 5 tests, e2e 2) |
| F. Agendafeed, mail met .ics, herinnering, push | gebouwd (pagina Agenda koppelen per agenda-app, nieuwe link, dagelijkse taak 16:00 UTC met herinnering en opnieuw versturen, pushmeldingen, waarschuwing mislukte mails op Home; API 7 tests, e2e 1) |
| G. Klantgegevens in de portal | gebouwd (privacyregels zaten al in B; e2e 2 tests op 6 en 8 dagen) |
| H. Presentie en handtekening | gebouwd (Aanwezig? Ja/Nee, handtekening, Dag afronden, registreren en aanpassen in de dagweergave; API 7 tests, e2e 1) |
| I. Presentie in het dashboard met PDF | gebouwd (pagina Presentie met filters en PDF, waarschuwing in Opruimen; API 3 tests, e2e in de presentietest) |
| J. Authenticator en offline | gebouwd (authenticator in Account, wachtrij zonder internet, waarschuwing bij uitloggen; e2e 3) |
| K. Demo-omgeving | klaar (scripts/demo: database evolve_demo, vulscript met fictieve data, demo-inloglinks alleen lokaal, `dev-api.mjs --demo`; API 6 tests) |
| Controlerondes | klaar: ronde 4 vond niets meer, zie hieronder |
| Feedback Oscar 14 december: Agenda en ingeplande dag | klaar (menu Beschikbaarheid heet Agenda; oranje dag opent de dag; alle tijdsloten zichtbaar, ook lege en gesloten; vrije plekken bij meer trainers; verversen bij terugkeren in de app en door omlaag te trekken; API 3 tests, e2e 1 op 4 formaten) |
| Feedback Oscar 14 december: dagweergave dashboard | klaar (locaties ingeklapt met dealer en ingeplande mensen; uitklappen voor details en klanten; klant opent de boeking en Terug gaat naar de dag; Locatie toevoegen vraagt meteen de opdrachtnemer, alleen beschikbare plus Oscar; e2e 2 tests op mobiel en desktop) |
| Feedback Oscar 14 december: dag beheren in de Agenda | klaar (strook rechts: per vestiging een kaart met opdrachtnemers en X/Y ingeschreven, uitklappen naar alle tijdsloten met namen; lege dag: dealer, vestiging, opdrachtnemer, Bevestigen stuurt direct; Nog een vestiging inplannen; e2e 2 nieuwe tests, 5 aangepast) |
| Wens Oscar 19 december: dag bij een dealer annuleren | klaar (één knop per dealerkaart in Agenda en Dagweergave; venster met wie er gemaild wordt en optionele toelichting; klanten krijgen de annuleringsmail, bevestigde opdrachtnemers de annulering met agenda-item; per ongeluk toegevoegde dealer gaat weg zonder mail; API 4 tests, e2e 2 nieuwe en 1 aangepast) |

## Controlerondes

De democode (scripts/demo, `dev-api.mjs --demo` en de demolinks) is bij het live zetten op 14 december 2026 verwijderd, op verzoek van Oscar. De database `evolve_demo` bestaat nog in Neon en kan daar worden verwijderd.

### Ronde 1 (14 december 2026)
Alle schermen doorgelopen met de demodata in WebKit en Chromium op 390, 768 en 1440 pixels (screenshots in `screenshots/controle/`), plus Lighthouse op mobiel en een offline-test op de productiebuild. Gevonden en opgelost:
- Agenda koppelen: de lange agendalink maakte de pagina breder dan het scherm (tablet), waardoor het menu onderaan niet meer klikbaar was.
- Opdrachtnemers in het dashboard: horizontaal scrollen op 390 pixels door de regel met telefoon en e-mail.
- Dagweergave in het dashboard: klantregels op de telefoon ongelijk uitgelijnd en namen die afbraken; nu tijd en naam boven, aanwezigheid eronder.
- Kentekens braken af in het presentierapport en de dagweergave.
- Home in het dashboard: waarschuwing over dubbele sleutels in de lijst Agenda op een dag met twee locaties.
- Te kleine tikvlakken in de portal: adreslink, e-mailadres van de klant, "Wachtwoord vergeten?".
- Een scherm dat niet kon laden (zonder internet) liet de hele app leeg; nu een nette melding met "Opnieuw proberen".
- Service worker: schermen die later worden geladen, werden zonder internet niet uit de opslag gehaald als de server `Vary: Origin` meestuurt. Opgelost; offline getest op de productiebuild (nooit geopend scherm, opnieuw openen zonder internet, automatisch versturen).
- Niet aangepast: de menuknoppen van het bestaande dashboard zijn 36 pixels hoog. Dat is bestaande functionaliteit en geen onderdeel van de portal.

### Ronde 2 (14 december 2026)
Opnieuw alle schermen, plus de PDF's uit de demo bekeken en de telefoontest via de tunnel geprobeerd. Gevonden en opgelost:
- PDF Mijn vergoedingen: bedragen zonder spatie ("€320,00"); de vaste spatie uit de bedragnotatie werd door de standaardlettertypen zonder breedte getekend.
- PDF presentielijst: de locatie werd afgekapt; kolommen opnieuw verdeeld.
- Profiel van een opdrachtnemer in het dashboard: statuslabel uitgerekt naast de knop Vergoedingen.
- Opruimen: de uitleg noemt nu ook dat de handtekening wordt gewist.
- Agenda koppelen: twee gelijktijdige eerste bezoeken (bijvoorbeeld twee tabbladen) maakten elk een eigen link, waarna de getoonde link soms al ongeldig was. Het aanmaken is nu atomair, met een API-test.
- Telefoontest: `scripts/demo/telefoon.sh` toegevoegd en getest (portal en service worker via https, inloggen werkt, demolink geeft via de tunnel 404).

### Ronde 3 (14 december 2026)
Alle schermen opnieuw, in WebKit en Chromium op 390, 768 en 1440 px, als opdrachtnemer A en als eigenaar. Gevonden en opgelost:
- Demo: Daan (B) had op dag -4 klanten bij Autogroep Vliet, maar geen presentie en geen afgeronde dag, waardoor het presentierapport alleen dagen van Sanne liet zien. De seed laat B die dag nu ook registreren en afronden.

### Ronde 4 (14 december 2026)
Volledige ronde opnieuw na de aanpassing: geen horizontale scroll, geen consolefouten, geen te kleine knoppen (behalve de bestaande navigatie van het dashboard, bewust ongewijzigd) en bij het bekijken van de screenshots geen afwijkingen. Hiermee zijn de controlerondes klaar.

Lighthouse mobiel (productiebuild): home 99/100/100, dagoverzicht 99/100/100, Mijn vergoedingen 98/100/100, Agenda koppelen 98/100/100, inloggen 96/100/100 (Performance/Accessibility/Best Practices).

## Hoe de site nu werkt

**Techniek**
- React 18 met Vite en Tailwind. Eén single page app (`index.html`), met elke pagina in een eigen chunk. Het dashboard (`/beheer`) en de klantpagina (`/datuminplannen/<code>`) laden alleen als ze bezocht worden.
- De API is één Vercel-functie (`api/router.js`) die alle `/api/*`-verzoeken afhandelt. De routes staan in `server/app.js` en `server/routes/*.js`. Lokaal draait dezelfde handler in `scripts/dev-api.mjs` (poort 3001), en Vite stuurt `/api` daarheen door.
- Live zetten: Vercel bouwt en zet live vanaf `main`. Configuratie in `vercel.json`: rewrites, beveiligingsheaders per pad en één dagelijkse cron (`/api/mailing/cron`, 09:00 UTC).

**Database**
- Neon Postgres via `@neondatabase/serverless` (WebSocket) en Drizzle. Schema in `server/db/schema.js`, migraties in `drizzle/` (0000 tot en met 0006), uitvoeren met `npm run db:migrate`.
- Databases in hetzelfde Neon-project:
  - `neondb`: productie, ook gebruikt door previews;
  - `evolve_test`: de automatische tests, die hem bij elke test leegmaken;
  - `evolve_proef`: de lokale proefomgeving.
- De tests weigeren te draaien als de database niet `evolve_test` heet.

**Inloggen in het dashboard**
- Er is één beheerder (`ADMIN_EMAIL`). Inloggen gaat met een eenmalige link per mail (15 minuten geldig), of met een code uit een authenticator-app (TOTP).
- Daarna volgt een sessiecookie `em_beheer`: HttpOnly, Secure, SameSite=Lax, pad `/api/beheer`, 30 dagen vast geldig. In de database staat alleen een gesleutelde hash van het token.
- Elke `/api/beheer`-route vraagt standaard een sessie, ook routes die niet bestaan. Wijzigende verzoeken moeten van dezelfde origin komen.

**Agenda**
- Een "beschikbaarheidsdag" is één datum met één vestiging (dealerlocatie). De datum is uniek in de database: per dag is er precies één locatie, met als reden "Oscar kan maar op één plek tegelijk zijn".
- Per dag zijn er 6 tijdsloten van 75 minuten vanaf 09:00, met een pauze na het derde slot. Losse sloten kunnen uit. Het dashboard toont een maandagenda; een klik op een dag opent eronder een editor (locatie, pauze, sloten, verwijderen). Een dag kan niet weg zolang er boekingen op staan. De dagplanning (`/beheer/dagplanning/<datum>`) is af te drukken.

**Klantboekingen**
- Een boeking heeft een datum, start- en eindtijd, vestiging en dealer (bewaard op het moment van boeken), een merk, persoonsgegevens, kenteken, opmerking en RDW-gegevens.
- Status: te_controleren, goedgekeurd, afgewezen of geannuleerd.
- Dubbel boeken is in de database onmogelijk: per datum en starttijd mag er maar één boeking zijn die het slot bezet, landelijk en niet per locatie.
- Klanten boeken via een dealerlink en zien alleen de dagen van de vestigingen van die dealer.
- Persoonsgegevens worden opgeruimd via "Opruimen" (standaard na 6 maanden).

**Mail**
- Resend, vanaf het domein `mail.evolvemobility.nl`. Lokaal en in de tests worden mails niet verstuurd maar opgeslagen (in een map, of in het geheugen).
- Er is al een .ics-maker met de tijdzone Europe/Amsterdam (`server/mail/ics.js`), die nu wordt gebruikt bij de bevestiging aan de klant.
- De mailingmodule heeft een dagelijkse limiet van 80 mails, met het oog op het gratis plan van Resend (100 per dag, 3.000 per maand, inclusief alle andere mails).

## Wat ik ga bouwen

### Rollen en scheiding
- Er komt een aparte inlog voor opdrachtnemers, volledig los van het beheer:
  - een eigen sessietabel en een eigen cookie (`em_portal`, pad `/api/portal`);
  - een eigen routegroep `/api/portal/*` die standaard een portalsessie vraagt.
- Een portalsessie geeft nooit toegang tot `/api/beheer`, en een beheersessie nooit tot `/api/portal`. Het andere cookie wordt zelfs niet meegestuurd, omdat het pad verschilt.
- Elke portalquery filtert in de database op de ingelogde opdrachtnemer. Er is geen route die een id van een andere opdrachtnemer accepteert.

### Database (alleen nieuwe tabellen, behalve vraag 1)
- `opdrachtnemers`:
  - naam, e-mail (uniek, kleine letters), telefoon;
  - wachtwoordhash;
  - letter: uniek, wordt nooit hergebruikt;
  - aanmeldvolgnummer: een sequence, daar komt de letter uit;
  - standaardvergoeding in centen, standaard 0;
  - status (actief, geblokkeerd);
  - TOTP-geheim (versleuteld) met de laatst gebruikte stap;
  - het geheime token van de agendafeed (alleen als hash) en of de agenda gekoppeld is.
- `opdrachtnemer_uitnodigingen`: tokenhash, aangemaakt, verloopt na 7 dagen, gebruikt op, en welke opdrachtnemer eruit kwam.
- `opdrachtnemer_sessies`: tokenhash, laatst gebruikt en verloopt. De verloopdatum schuift bij gebruik op, maximaal één keer per uur geschreven.
- `opdrachtnemer_resetlinks`: tokenhash, verloopt na 1 uur, eenmalig.
- `beschikbaarheid_opdrachtnemer`: opdrachtnemer en datum, uniek per paar.
- `planningen`: één rij per persoon per dag.
  - Velden: datum, beschikbaarheidsdag (locatie), opdrachtnemer (leeg = Oscar zelf), vergoeding in centen, status (concept, bevestigd, geannuleerd), projectnummer, bevestigd op en dag afgerond op.
  - Databaseregels:
    - één actieve planning per persoon per datum (unieke index op opdrachtnemer en datum, voor niet-geannuleerde planningen);
    - projectnummer uniek in de hele tabel, ook voor geannuleerde planningen, zodat het nooit terugkomt.
- `projectnummer_tellers`: per opdrachtnemer per maand de laatst uitgegeven volgnummer, opgehoogd in dezelfde transactie als het bevestigen. Daardoor wordt een volgnummer nooit opnieuw gebruikt, ook niet na een annulering.
- `presentie`: per boeking één rij.
  - Velden: status (aanwezig, niet aanwezig), werkelijk tijdstip, door wie geregistreerd, handtekening (PNG), aangepast door beheer (ja/nee, wanneer).
- `push_abonnementen`: per apparaat van een opdrachtnemer.
- `planning_meldingen`: een logboek van verstuurde mails, push en herinneringen, zodat een herinnering nooit dubbel gaat.

### Projectnummer
- Het nummer wordt in één databasetransactie gemaakt bij "Bevestigen":
  1. de teller van die opdrachtnemer voor de maand van de werkdag gaat één omhoog;
  2. het nummer wordt `letter + MM + volgnummer (2 cijfers) + JJJJ`, bijvoorbeeld B04012027.
- Een al gegeven nummer wordt nooit aangeraakt. Na een annulering blijft het in de tabel staan (status geannuleerd), dus de unieke index voorkomt hergebruik.
- Verplaatsen naar een andere locatie op dezelfde dag wijzigt alleen de locatie van dezelfde rij, dus het nummer blijft.
- De letter wordt toegekend bij het afronden van de aanmelding, uit een databasesequence: 1 = A, 26 = Z, 27 = AA, enzovoort. Een sequence geeft nooit twee keer hetzelfde nummer.

### Vergoeding
- Alles in hele centen (integer). Op het scherm altijd "€ 320,00".
- Bij inplannen wordt de standaardvergoeding gekopieerd naar de planning. Een latere wijziging van de standaard raakt bestaande planningen niet.

### Beveiliging
- **Wachtwoorden:** scrypt uit Node zelf (geen extra pakket), met een eigen salt per wachtwoord en de parameters van OWASP. Minimaal 10 tekens.
- **Pogingen:** aanmelden, inloggen, resetten en TOTP krijgen een limiet op het aantal pogingen, via de bestaande ratelimit-tabel.
- **Foutmeldingen:** altijd dezelfde, zodat niet te zien is of een e-mailadres bestaat.
- **Tokens:** uitnodigingen, resetlinks, sessies en het agendafeedtoken zijn 32 willekeurige bytes. In de database staat alleen een gesleutelde hash (dezelfde aanpak als nu).
- **Blokkeren** gebeurt in één transactie:
  - status geblokkeerd;
  - alle sessies en resetlinks weg;
  - agendafeedtoken ongeldig;
  - pushabonnementen weg.
  
  Planningen, projectnummers, vergoedingen en presentie blijven staan. Deblokkeren zet de status terug. De opdrachtnemer kan daarna weer inloggen en maakt in de portal een nieuwe agendalink aan.
- **Sessies:** 30 dagen geldig, en bij elk gebruik weer 30 dagen vanaf dat moment. Op iPhone heeft een webapp op het homescherm een eigen cookieopslag. Een cookie dat de server zet, blijft daar gewoon bewaard, dus één keer inloggen in de app is genoeg.

### Portal (webapp)
- Adres: `www.evolvemobility.nl/portal` (zie vraag 13). Een eigen ingang (`portal/index.html`) met een eigen kleine bundel, manifest en service worker die alleen voor `/portal/` geldt. De gewone site en het dashboard merken daar niets van.
- Schermen:
  - inloggen, aanmelden via een uitnodiging, wachtwoord vergeten;
  - homescherm (Vandaag, Vooruitblik, Verleden);
  - dag;
  - klant: aanwezig ja/nee en handtekening;
  - beschikbaarheid;
  - mijn vergoedingen (met PDF per maand);
  - agenda koppelen;
  - instellingen (authenticator, meldingen, agendalink vernieuwen, uitloggen).
- Snelheid:
  - geen zware bibliotheken; de handtekening is een eigen canvas met pointer events;
  - een skelet tijdens het laden;
  - de service worker bewaart de app zelf, zodat hij daarna direct opent;
  - bij een nieuwe versie verschijnt de melding "Nieuwe versie, tik om te vernieuwen".
- Overig: trekken om te verversen, safe areas voor de notch en de balk onderaan, invoervelden van 16px, knoppen van minimaal 44px, en de uitleg over het homescherm voor iPhone en Android.

### Beheerdashboard (alleen erbij)
- Nieuwe menu-items: **Opdrachtnemers** (overzicht, uitnodigen, profiel met standaardvergoeding, blokkeren, vergoedingen per maand) en **Presentie** (filters en PDF).
- **Dagweergave:** `/beheer/dag/<datum>`, met:
  - locaties toevoegen;
  - per locatie de beschikbare opdrachtnemers;
  - inplannen, ook Oscar zelf;
  - vergoeding per persoon, met het vinkje "Maak dit de standaardvergoeding van [naam]";
  - de knoppen Bevestigen, Wijzigen en Annuleren;
  - het presentierapport.
- Zie vraag 1 tot en met 4 voor wat dit betekent voor de huidige agenda.

### Agenda-synchronisatie
- **Feed:** `GET /api/portal/agenda/<token>.ics`, zonder inloggen. Bevat één item per bevestigde planning.
  - UID: `planning-<id>@evolvemobility.nl`, vast per planning.
  - SEQUENCE en LAST-MODIFIED worden bij elke wijziging opgehoogd.
  - Inhoud: locatie met volledig adres en een link naar de dag in de portal.
  - Geen klantgegevens en geen vergoeding.
  - Geannuleerde planningen staan niet meer in de feed.
  - Verversen: `REFRESH-INTERVAL;VALUE=DURATION:PT1H` en `X-PUBLISHED-TTL:PT1H`.
- **Knoppen:**
  - Apple: `webcal://...`
  - Google: `https://calendar.google.com/calendar/r?cid=webcal://...`
  - Outlook: `https://outlook.live.com/calendar/0/addfromweb?url=...` (en voor werkaccounts `outlook.office.com`)
  - een kopieerknop.
- **Mail** bij bevestigen, wijzigen, annuleren en een gewijzigde vergoeding:
  - met een .ics-bijlage (dezelfde UID, en METHOD:CANCEL bij annuleren) en een "Toevoegen aan Google Agenda"-link;
  - binnen 48 uur voor de dag begint het onderwerp met "Wijziging op korte termijn:".
- **Herinnering** de dag ervoor rond 18:00: mail en push (zie vraag 14). Het logboek voorkomt dat er dubbel wordt verstuurd.
- **Pushmeldingen:** Web Push met VAPID-sleutels via het pakket `web-push`. Werkt op Android en op iPhone of iPad vanaf iOS 16.4, als de app op het homescherm staat. Toestemming wordt pas gevraagd na het koppelen van de agenda.

### Klantgegevens in de portal
- De server bepaalt per verzoek wat de opdrachtnemer ziet:
  - **vanaf bevestigen tot en met 7 dagen na de dag:** alle gegevens;
  - **van 8 dagen tot één maand na de dag:** alleen voornaam, achternaam en status;
  - **ouder dan één maand:** geen klantgegevens (alleen de eigen dag, het projectnummer en de vergoeding).
- Alleen boekingen op de locatie en datum van zijn eigen bevestigde planning.

### Presentie
- **Registreren:** elke klant van die dag kan op elk moment van die dag worden geregistreerd, zonder blokkade op tijd of volgorde. Het werkelijke tijdstip wordt opgeslagen naast het geplande tijdslot.
- **Dubbel tikken:** elke registratie heeft een sleutel die de app aanmaakt, en de server negeert een tweede verzoek met dezelfde sleutel.
- **Na het opslaan:**
  - een handtekening kan de opdrachtnemer niet meer wijzigen;
  - "Niet aanwezig" kan hij tot "Dag afronden" nog omzetten naar Ja;
  - na "Dag afronden" staat alles vast voor hem, alleen het beheer kan nog iets aanpassen (gemarkeerd als "aangepast door beheer").
- **PDF:** de presentie-PDF en de PDF met de maandvergoedingen worden op de server gemaakt met `pdf-lib`. Dat is gratis en open source, en draait alleen op de server, dus de app wordt er niet groter van.
  - De presentie-PDF bevat: het logo, de dealer, de periode, het totaal aanwezig en per regel datum, tijdstip, locatie, klant, kenteken, trainer, status en handtekening.
  - Er staan geen telefoonnummers, e-mailadressen, vergoedingen of projectnummers in.

### Demo-omgeving
- Een aparte database `evolve_demo` in hetzelfde Neon-project, net als `evolve_test` en `evolve_proef` (zie vraag 16).
- Het demoscript weigert te draaien als de database niet precies `evolve_demo` heet. `neondb` wordt dus niet gelezen en niet beschreven.
- De demo-inloglinks bestaan alleen in het lokale serverscript (`scripts/dev-api.mjs --demo`), als extra routes:
  - `createApp` weigert extra routes als `VERCEL_ENV=production`;
  - de Vercel-functie laadt ze nooit;
  - de links werken alleen met Host `localhost` of `127.0.0.1`.
  
  Tests controleren dit, en controleren ook dat de productiebuild geen democode bevat.
- Mails in de demo worden niet verstuurd maar opgeslagen in `.mail-outbox/demo`. Er gaat dus nooit een echte mail uit.

### Tests
- Nieuwe API- en unittests voor alle punten uit de werkwijze (rechten, privacy, één locatie per dag, verlopen van links en sessies, presentie, feed, projectnummers, letters, vergoedingen, demolinks).
- Daarnaast end-to-endtests in Chromium en WebKit, op 375, 390, 768, 1024 en 1440 pixels.
- De bestaande tests blijven ongewijzigd slagen; dat is de controle dat het dashboard werkt zoals voorheen. Alleen als Oscar bij vraag 1 tot en met 4 kiest voor een wijziging van de huidige agenda, pas ik de bestaande tests aan die precies dat gedrag testen.

## Vragen

De antwoorden komen hieronder, zodra Oscar ze heeft gegeven.

1. **Meerdere locaties op één dag.** Nu kan er per datum maar één locatie zijn (in de database vastgelegd), en mag per datum en starttijd maar één klant boeken, landelijk. Voor twee locaties op één dag moet dat veranderen. Dit is geen pure toevoeging: twee bestaande databaseregels worden vervangen door ruimere. De bestaande gegevens blijven geldig.
   - **a.** Per datum meerdere locaties toestaan, maar per dealer maximaal één locatie per dag. De dubbelboekregel wordt dan "per locatie per starttijd". Voor klanten verandert er niets: via hun dealerlink zien ze per dag nog steeds één locatie.
   - **b.** Alles laten zoals het is: één locatie per dag. Dan kan de demo met twee locaties op één dag niet.
   - Advies: a.
2. **Klanten bij twee of meer trainers op één locatie.** Hoeveel klanten per tijdslot?
   - **a.** Eén klant per slot, zoals nu; de trainers delen de lijst.
   - **b.** Evenveel klanten per slot als er bevestigde trainers zijn. Bij twee trainers kunnen dus twee klanten hetzelfde slot boeken.
   - Advies: b als je met twee trainers meer klanten wilt helpen, a als de tweede trainer vooral meeloopt of inwerkt.
3. **Verdeling van de klanten** als er meerdere trainers op één locatie staan:
   - **a.** Iedereen op die locatie ziet de hele klantenlijst en kan elke klant registreren. In het rapport staat wie de klant heeft geregistreerd.
   - **b.** Elke klant wordt automatisch aan één trainer gekoppeld (bij keuze 2b: per slot de eerste boeking naar trainer 1, de tweede naar trainer 2). Elke trainer ziet dan alleen zijn eigen klanten.
   - Advies: a. Dat werkt ook als klanten onderling wisselen of invallen, wat je in punt 8 noemt.
4. **De agenda in het dashboard.** Nu opent een klik op een dag een editor onder de maandkalender. Mag een klik voortaan naar de nieuwe dagweergave gaan, waarin ook alles staat wat de editor nu kan (locatie, pauze, sloten aan en uit, dag verwijderen)? Kies je "nee", dan zet ik een knop "Dagweergave" in de huidige editor en blijft de rest gelijk. Advies: knop in de huidige editor. Dan verandert er niets aan wat je gewend bent.
5. **Locatie toevoegen in de dagweergave.** Is dat hetzelfde als nu een dag openzetten voor klantboekingen bij die dealer (de klant kan dan via de dealerlink boeken)? Of wil je trainers ook kunnen inplannen op een locatie waar klanten niet zelf boeken? Advies: hetzelfde, zodat er één agenda is.
6. **Begin- en eindtijd in de agendafeed en de mail.** De opdracht noemt de eerste en de laatste klant. Maar klanten boeken vaak pas na het inplannen, en dan verschuift de tijd telkens, terwijl Google traag ververst.
   - **a.** De vaste dagtijden van de locatie (eerste open slot tot einde laatste open slot, bijvoorbeeld 09:00 tot 17:00).
   - **b.** De eerste en de laatste geboekte klant, en zolang er geen boekingen zijn de vaste dagtijden.
   - Advies: a in de agenda en de mail. In de portal toon ik daarnaast altijd de actuele eerste afspraaktijd.
7. **Als je jezelf inplant: hoe registreer je dan de presentie en handtekeningen** op jouw locatie?
   - **a.** In de dagweergave van het dashboard, met hetzelfde aanwezig- en handtekeningscherm (werkt ook op je telefoon).
   - **b.** Niet; jouw dagen hebben geen presentie.
   - Advies: a, anders ontbreken jouw dagen in de presentie-PDF voor de dealer.
8. **Offline werken.** Wat het betekent:
   - **Werk:** ongeveer 15 tot 20 procent extra op de portal. Het gaat om:
     - de planning van vandaag op de telefoon bewaren;
     - registraties en handtekeningen in een wachtrij op de telefoon;
     - automatisch versturen zodra er weer verbinding is;
     - de melding "nog niet verstuurd";
     - "Dag afronden" blokkeren zolang er iets in de wachtrij staat.
   - **Risico's:**
     - klantgegevens en handtekeningen staan tijdelijk op de telefoon;
     - verwijdert iemand de app vóór het versturen, dan is de registratie weg (de melding waarschuwt daarvoor);
     - iPhone kent geen versturen op de achtergrond, dus het gebeurt zodra de app weer open is;
     - als jij intussen de dag wijzigt, wint de server en ziet de opdrachtnemer een melding.
   - **Advies:** bouwen, met het blokkeren van "Dag afronden" en de waarschuwing erbij. In showrooms en parkeergarages is slecht bereik normaal.
9. **Btw.** Is de vergoeding inclusief of exclusief btw? Advies: het bedrag dat je invult is het bedrag dat je betaalt, exclusief btw. Bij zzp'ers staat "excl. btw" erbij, bij personeel niets.
10. **Kilometervergoeding.**
    - **a.** Niet.
    - **b.** Een bedrag per km per opdrachtnemer, met de afstand per locatie per opdrachtnemer.
    - **c.** Een vast reiskostenbedrag dat je per planning invult.
    - Advies: a voor nu. Het is later makkelijk toe te voegen, en b vraagt veel invulwerk per locatie per persoon.
11. **Vlag zzp of loondienst.** Advies: ja, één keuze in het profiel. Die bepaalt alleen de tekst "excl. btw" en een filter in het overzicht.
12. **Beschikbaarheid per hele dag of met een tijdvak.** Advies: per hele dag, zoals gevraagd. Je trainingsdagen zijn altijd volle dagen.
13. **Adres, naam en icoon van de app.**
    - Adres: `www.evolvemobility.nl/portal` of een subdomein zoals `portal.evolvemobility.nl` (vraagt een DNS-instelling).
    - Naam onder het icoon, bijvoorbeeld "Evolve Trainer".
    - Icoon: de letter E uit `Evolve letter E kopie.png` op een donkere achtergrond.
    - Advies: `/portal`, de naam "Evolve Trainer" en de letter E.
14. **De herinnering om 18:00.** Op welk Vercel-abonnement zit je (Hobby, dus gratis, of Pro)? Hobby kent één cronmoment per dag per taak, en Vercel start hem ergens binnen het opgegeven uur. Een vaste UTC-tijd verschuift met de zomertijd mee. Mogelijkheden:
    - **a.** Hobby, cron om 16:00 UTC: de herinnering komt tussen 17:00 en 18:00 in de winter, en tussen 18:00 en 19:00 in de zomer.
    - **b.** Pro (ongeveer $20 per maand): precies op tijd, elk uur te draaien.
    - **c.** Een gratis externe dienst (bijvoorbeeld cron-job.org) die elk uur een beveiligde link aanroept.
    - Advies: a om te beginnen. Gaat het om precies 18:00, dan c.
15. **Mailvolume.** Op welk Resend-abonnement zit je? Het gratis plan geeft 100 mails per dag en 3.000 per maand, voor alles samen (boekingen, mailing en nu de portal). De mailing gebruikt er maximaal 80 per dag. Advies: voorlopig gratis blijven. Ik zet de portalmails op een eigen afzender (`planning@mail.evolvemobility.nl`). Merk je dat de limiet wordt geraakt, dan het maximum van de mailing iets omlaag of Resend Pro (ongeveer $20 per maand).
16. **Demodatabase.** Mag ik een nieuwe, lege database `evolve_demo` aanmaken in je Neon-project, naast `evolve_test` en `evolve_proef`? Dat kost niets, en `neondb` wordt niet aangeraakt. Lokaal een eigen Postgres draaien kan niet goed met de databasedriver die de site gebruikt. Advies: ja.
17. **Testen op je eigen telefoon.** Een app op het homescherm, de service worker en pushmeldingen werken alleen via https.
    - Veiligste manier: een tijdelijke tunnel met Cloudflare (`cloudflared`, gratis, installeren via Homebrew) naar de lokale demo. Je krijgt dan een tijdelijk https-adres dat alleen werkt zolang de tunnel aan staat, met alleen demodata.
    - De demo-inloglinks werken via de tunnel niet (alleen op localhost). Op je telefoon log je in met het demowachtwoord van opdrachtnemer A.
    - Een Vercel-preview is niet veilig, omdat die de echte database gebruikt.
    - Advies: cloudflared. Mag ik het installeren?
18. **Nieuwe pakketten.** `pdf-lib` (PDF's maken) en `web-push` (pushmeldingen) draaien alleen op de server, zijn gratis en veelgebruikt. Akkoord? Advies: ja.
19. **Klanten met status "Te controleren".** Moet de trainer die ook zien? Advies: ja, met het label "nog niet gecontroleerd". Het slot is bezet, dus de klant komt waarschijnlijk. Afgewezen en geannuleerde klanten toon ik niet.
20. **Bewaren van presentie en handtekeningen.** Hoe lang? Advies: net zo lang als de boeking. "Opruimen" (nu standaard na 6 maanden) wist dan ook de handtekening en de naam in de presentie. Telling, datum, locatie en trainer blijven staan. Dit voegt iets toe aan de bestaande opruimfunctie; daarom vraag ik het.
21. **Privacy.** Trainers zien klantgegevens, en er worden handtekeningen bewaard. Zal ik een conceptalinea voor de privacyverklaring schrijven (gemarkeerd als concept, net als bij de mailing)? Met opdrachtnemers heb je een geheimhoudings- of verwerkersafspraak nodig; die regel ik niet in de code. Advies: ja, concepttekst.
22. **Jouw naam als trainer** in de PDF en de dagweergave, als je jezelf inplant: "Oscar Spermon"? Advies: ja.

## Antwoorden van Oscar (13 december 2026)

1. a. Meerdere locaties per dag, maximaal één locatie per dealer per dag.
2. b. Evenveel klanten per tijdslot als er trainers op die locatie zijn.
3. a. Iedereen op die locatie ziet de hele lijst en kan elke klant registreren. In het rapport staat wie het deed.
4. Alleen een knop "Dagweergave" in de huidige editor.
5. Ja, locatie toevoegen in de dagweergave is hetzelfde als de dag openzetten voor klantboekingen bij die dealer. Eén agenda.
6. a. Vaste dagtijden in feed en mail. De portal toont daarnaast de actuele eerste afspraak.
7. a. Ik registreer presentie en handtekeningen in de dagweergave van het dashboard, met hetzelfde scherm.
8. Offline werken: bouwen, met "Dag afronden" geblokkeerd zolang er nog iets niet verstuurd is. Toon duidelijk hoeveel registraties nog niet verstuurd zijn.
9. Het bedrag is exclusief btw. Bij zzp'ers staat "excl. btw" erbij.
10. Kilometervergoeding nu niet.
11. Ja, keuze zzp of loondienst per opdrachtnemer, alleen voor de btw-tekst en een filter.
12. Beschikbaarheid per hele dag.
13. www.evolvemobility.nl/portal, naam "Evolve Trainer". Icoon: een E in de oranje huisstijlkleur (#F2611A), in de stijl van mijn logo.
14. a. Vercel Hobby, de herinnering mag binnen dat uur vallen.
15. Resend gratis plan voorlopig, afzender planning@mail.evolvemobility.nl. Omdat mijn mailing al tot 80 mails per dag gebruikt: houd bij welke mails mislukken door de limiet en toon dat duidelijk in mijn dashboard. Planningsmails, wijzigingen en herinneringen mogen nooit stilletjes wegvallen.
16. Ja, maak de lege database evolve_demo aan. Raak neondb niet aan.
17. Ja, installeer cloudflared voor het testen op mijn telefoon, alleen met demodata.
18. Ja, pdf-lib en web-push.
19. Ja, trainers zien klanten met status "Te controleren", met het label "nog niet gecontroleerd".
20. Ja, even lang bewaren als de boeking. Laat "Opruimen" wel waarschuwen als er presentie bij zit waarvan ik de PDF nog niet heb gedownload.
21. Ja, schrijf een conceptalinea voor de privacyverklaring, duidelijk gemarkeerd als concept. Zet hem nog niet live.
22. Ja, "Oscar Spermon".
