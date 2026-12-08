# Reserveersysteem Evolve Mobility

Dit document beschrijft hoe het reserveersysteem werkt, hoe je het lokaal draait en test, en welke keuzes er zijn gemaakt.

## Onderdelen

- Klantpagina: `/datuminplannen/<toegangscode>`, een link per dealer.
- Dashboard: `/beheer`, ook bereikbaar via `www.evolvemobility.nl/dashboard` (doorverwijzing in `vercel.json` en in `src/App.jsx`, nergens op de site gelinkt). Inloggen met e-mailadres en authenticator code, of met een inloglink per e-mail.
- Privacyverklaring: `/privacyverklaring`.
- API: Vercel serverless function in `api/`, met de logica in `server/`.
- Gedeelde code voor browser en server: `shared/` (configuratie, tijdzone, validatie, opmaak).
- Database: Neon Postgres via Drizzle ORM. Migraties staan in `drizzle/`.

## Hoe het werkt

1. Elke dealer heeft een eigen klantlink `/datuminplannen/<toegangscode>`. De code bepaalt welke dealer, vestigingen en datums de klant ziet. Een foute of ingetrokken code geeft "Pagina niet gevonden".
2. De klant kiest een datum (alleen dagen met beschikbaarheid bij een vestiging van die dealer, vanaf 24 uur vooruit tot 90 dagen), een tijdslot en vult zijn gegevens in. Het slot is direct bezet en de boeking krijgt de status `te_controleren`.
3. In het formulier vult de klant eerst postcode en huisnummer in; straat en woonplaats komen dan vanzelf (PDOK). Het kenteken typt de klant in een geel Nederlands kentekenplaatje; daaronder verschijnen merk, model en kleur uit de RDW, en het model (en zo mogelijk het merk) wordt ingevuld. Niets hiervan houdt de klant tegen: is een adres of kenteken onbekend, dan vult de klant het zelf in.
4. Na het boeken haalt de server de autogegevens bij de RDW op en bewaart ze bij de boeking, inclusief de brandstof (elektrisch, plug-in hybride, hybride, benzine, diesel). De brandstof is alleen in het dashboard zichtbaar, met symbolen: stekker (elektrisch), pomp en stekker (plug-in hybride), pomp (brandstof).
5. De klant krijgt een bevestiging met agendabijlage, het beheeradres krijgt een melding met de auto en een link naar de boeking in het dashboard.
6. In het dashboard (`/beheer`, inloggen met een link per mail) vergelijkt Oscar kenteken en naam met de lijst van de dealer en klikt "Kenteken klopt" (status `goedgekeurd`, geen mail) of "Afwijzen" (slot vrij, mail aan de klant, optioneel met toelichting). Een goedgekeurde boeking kan later nog worden geannuleerd (slot vrij, mail aan de klant).
7. In de **Agenda** klikt Oscar een dag aan en kiest waar hij die dag is: eerst het merk (zoekbare lijst), dan de dealer die dat merk voert, dan de vestiging. Daarnaast pauze aan of uit en losse sloten uit. Het dagpaneel toont ook de afspraken van die dag.
8. Bij **Dealers en merken** maakt Oscar een dealer aan met naam, merken (zoekbare lijst met alle automerken) en een of meer vestigingen. Straat en plaats worden ingevuld vanuit postcode en huisnummer (PDOK, het adressenregister van de overheid). Direct daarna staat de klantlink klaar met een kopieerknop. Nergens in de code staat een dealer.

Tijdsloten: 6 sloten van 75 minuten vanaf 09:00 met 30 minuten pauze na het derde slot. Deze waarden staan in `shared/config.js`.

## Omgevingsvariabelen

| Naam | Doel |
|---|---|
| `DATABASE_URL` | Database voor de app (pooled). Komt van de Neon koppeling in Vercel. |
| `DATABASE_URL_UNPOOLED` | Database voor migraties. Komt van de Neon koppeling. |
| `RESEND_API_KEY` | Versturen van e-mail via Resend. |
| `ADMIN_EMAIL` | Het enige adres dat een inloglink voor het dashboard krijgt, en dat meldingen van nieuwe boekingen ontvangt. |
| `SESSION_SECRET` | Geheim voor het hashen van inloglinks en sessies. Minimaal 32 willekeurige tekens. |
| `ACCESS_CODE_KEY` | Sleutel (32 bytes, base64url) waarmee de toegangscodes van dealers versleuteld worden opgeslagen. Moet in alle omgevingen die dezelfde database gebruiken exact gelijk zijn. |
| `APP_BASE_URL` | Basisadres voor links in e-mails, bijvoorbeeld `https://www.evolvemobility.nl`. Op een Vercel preview wordt automatisch `VERCEL_BRANCH_URL` gebruikt. |
| `MAIL_TRANSPORT` | Optioneel. `resend` (standaard op Vercel), `file` (standaard lokaal: mails worden in `.mail-outbox/` opgeslagen in plaats van verstuurd) of `memory` (tests). |

## Database

- `npm run db:migrate` past de migraties toe op de database uit `.env.local` (`DATABASE_URL_UNPOOLED`).
- `npm run db:seed` voegt de lijst met automerken toe (`server/data/carBrands.js`), alleen merken die nog ontbreken. Maakt geen dealers aan. Veilig om vaker te draaien.
- Na een wijziging in `server/db/schema.js`: `npm run db:generate` maakt een nieuw migratiebestand.
- Tests gebruiken de aparte database `evolve_test` op dezelfde Neon server. `npm run db:test-reset` maakt die leeg en migreert hem opnieuw. De testcode weigert te draaien op een database met een andere naam.

## Lokaal draaien

1. `npm run dev:api` start de API op poort 3001 met de database uit `.env.local`. Mails worden niet verstuurd maar als JSON opgeslagen in `.mail-outbox/`.
2. `npm run dev` start de site op http://localhost:5173 en stuurt `/api` door naar de API.
3. Open `http://localhost:5173/datuminplannen/<toegangscode>` of `http://localhost:5173/beheer`.

Let op: lokaal werk je dan met de echte database `neondb`. Gebruik voor proefwerk liever de testdatabase: `node scripts/dev-api.mjs --test`.

Als alternatief bootst `npx vercel dev` Vercel zo precies mogelijk na (rewrites, headers, functie).

## Testen

- `npm test` draait alles: unit tests, API tests tegen de testdatabase en end-to-end tests met Playwright.
- `npm run test:unit`, `npm run test:api` en `npm run test:e2e` draaien de onderdelen los.
- De end-to-end tests starten zelf een API op poort 3101 (testdatabase) en Vite op poort 5174, en stoppen die na afloop. Ze draaien op 375 pixels breed (mobiel, touch) en 1440 pixels (desktop). Een foutmelding in de browserconsole laat een test falen, tenzij die test de melding verwacht.
- Screenshots voor een visuele controle: `SCREENSHOTS=1 npx playwright test screens --project desktop`, resultaat in `screenshots/`.

## Gemaakte keuzes

- **Drizzle ORM met `@neondatabase/serverless` (Pool via WebSocket).** De HTTP variant van de driver ondersteunt geen echte transacties. Per verzoek wordt een pool geopend en weer gesloten, omdat een serverless functie tussen aanroepen kan worden bevroren.
- **Tabel- en kolomnamen in het Nederlands, code in het Engels.** De namen volgen de opdracht, de code volgt de regel uit `Claude.MD`.
- **Dubbel boeken** wordt in de database onmogelijk gemaakt met een gedeeltelijke unieke index op (datum, starttijd) voor de statussen `te_controleren` en `goedgekeurd`. Afgewezen en geannuleerde boekingen tellen niet mee, dus het slot komt vanzelf vrij.
- **Toegangscode van een dealer.** Opgeslagen als SHA-256 hash (voor het opzoeken) en versleuteld met AES-256-GCM (om de klantlink in het dashboard altijd opnieuw te kunnen tonen). Daarvoor is een eigen sleutel gekozen (`ACCESS_CODE_KEY`) en niet `SESSION_SECRET`: lokaal, preview en productie gebruiken dezelfde database, dus de sleutel moet overal gelijk zijn, terwijl het sessiegeheim per omgeving mag verschillen en vernieuwd moet kunnen worden zonder dat alle dealerlinks onleesbaar worden. Kan een code niet worden ontsleuteld, dan toont het dashboard dat en kan de code worden vernieuwd.
- **Persoonsgegevens in `boekingen` zijn nullable** in de database, zodat de opruimfunctie ze kan wissen. Bij het boeken zijn ze verplicht via de validatie.
- **Mailstatus** staat in een aparte tabel `boeking_mails` (een rij per boeking per type mail). Dat maakt opnieuw versturen en tonen eenvoudig.
- **Geschiedenis** staat in `boeking_gebeurtenissen` (tijdstip, actor, type). Daar komen geen persoonsgegevens in.
- **Uitgeschakelde sloten** worden per dag opgeslagen als starttijden (`'13:15'`).
- **Vitest 3** in plaats van de nieuwste versie, omdat de site op Vite 5 draait en die niet wordt geupgraded.
- **Migraties draaien niet automatisch** bij een build, maar met `npm run db:migrate`. Zo verandert een preview deploy nooit ongemerkt de gedeelde database.
- **Een Vercel functie voor de hele API** (`api/router.js`), met een eigen kleine router in `server/app.js`. Vercel Hobby staat maximaal 12 functies toe en het aantal routes is groter. `vercel.json` herschrijft `/api/*` naar `/api/router?__route=...`. De handlers gebruiken de standaard `Request` en `Response`, zodat de API tests ze direct kunnen aanroepen.
- **Lokaal een eigen kleine API server** (`scripts/dev-api.mjs`) met precies dezelfde handler, in plaats van alleen `vercel dev`. Dat is sneller, werkt zonder Vercel login en is betrouwbaar in geautomatiseerde tests.
- **Stappen van de klantflow staan in de URL** (`?datum=...&tijd=...`), zodat de terugknop van de browser werkt. De ingevulde gegevens blijven in de pagina bewaard bij heen en weer gaan en bij een slot dat tussendoor bezet raakt.
- **Op smalle schermen een lijst in plaats van een maandkalender.** Op een telefoon passen lange plaatsnamen (zoals Alphen aan den Rijn) niet in een kalendercel en zijn de tikdoelen te klein.
- **Dagen zonder enig boekbaar slot (alles uitgeschakeld of binnen 24 uur) worden niet getoond.** Alleen dagen die vol zijn door boekingen tonen "vol".
- **Foute of ingetrokken toegangscode:** de API geeft een 404 en de pagina toont "Pagina niet gevonden". De HTML zelf komt als 200 terug (single page app), maar onbekend, onjuist en gedeactiveerd zijn niet van elkaar te onderscheiden.
- **Honeypot gevuld:** de API antwoordt met een algemene foutmelding (400) en slaat niets op.
- **Ratelimit telt elke boekpoging**, ook met een foute code, en gebruikt een gehasht IP adres.
- **Primaire knoppen in flare-700** (`#B53D0F`) in plaats van het flare-500 van de site, voor voldoende contrast met witte tekst (5,8:1). Akkoord van Oscar.
- **Focus naar de kop van elke nieuwe stap**, met `useLayoutEffect` zodat de focus nooit terugspringt nadat de gebruiker al verder is gegaan.
- **Geen framer-motion op de klantpagina's**: alleen CSS overgangen op `transform`, zodat de pagina licht blijft en onder een strikte Content Security Policy werkt.
- **Mails worden verstuurd na het vastleggen van de boeking**, binnen dezelfde aanroep (met een time-out van 10 seconden per mail). Een mislukte mail wordt vastgelegd en kan in het dashboard opnieuw worden verstuurd.
- **Resend via `fetch` in plaats van de Resend SDK**: een afhankelijkheid minder.
- **Mailtransport lokaal standaard `file`**: lokaal ontwikkelen of testen verstuurt nooit per ongeluk echte mails. Op Vercel is het standaard `resend`.
- **Agendabijlage met `METHOD:PUBLISH`** (geen uitnodiging), zodat agenda's geen "accepteren of weigeren" vragen en er geen antwoordmail naar de afzender gaat.
- **Testmails**: `node scripts/send-test-mails.mjs [logo-url]` stuurt van elk type een voorbeeld naar info@evolvemobility.nl en weigert andere adressen.
- **Inloglink opent een pagina met een knop**, en het token wordt pas bij die klik (POST) gebruikt. Mailbeveiliging zoals Outlook Safe Links opent links vooraf; als een gewone GET het token al verbruikte, werkte de link daarna niet meer.
- **Token in het fragment (`#token=...`)**: komt niet in serverlogs of in de Referer header.
- **Sessiecookie alleen voor `/api/beheer`** (Path), zodat de cookie nergens anders heen gaat.
- **Origin controle op wijzigende dashboardverzoeken**, naast SameSite=Lax. Lokaal staat `changeOrigin` van de Vite proxy daarom uit, zodat de Host header net als op Vercel ongewijzigd aankomt.
- **Dashboardroutes standaard dicht**: zonder sessie geeft elk `/api/beheer` pad 401, behalve inloggen, bevestigen en uitloggen.
- **Tijdslimieten op de database** (migratie `0001_database_timeouts.sql`): een transactie die stil blijft staan wordt na 30 seconden afgebroken, wachten op een lock na 10 seconden, een query na 30 seconden. Aanleiding: tijdens het testen viel de verbinding met Neon af en toe weg (ongeveer 1 op 100 nieuwe verbindingen in een slecht uur). Een verbinding die midden in een transactie wegviel, liet rijen vergrendeld achter, waarna volgende verzoeken eindeloos wachtten. Ongedaan maken: `ALTER DATABASE <naam> RESET <instelling>`.
- **Verbinding vooraf openen, met een herhaalpoging.** Mislukt het opbouwen van de verbinding, dan wordt dat een keer opnieuw geprobeerd; dat is veilig omdat er dan nog niets is uitgevoerd. Een fout tijdens een query wordt niet herhaald, omdat niet zeker is of een wijziging al is doorgevoerd.
- **Afsluiten van de databasepool begrensd op 2 seconden.** Bij een dode verbinding wachtte `pool.end()` tot de TCP time-out van het besturingssysteem (ongeveer 15 minuten) en hield zo het antwoord vast.
- **Foutlogging zonder query's.** Databasefouten bevatten de query met parameters (namen, e-mailadressen). Die worden nooit gelogd, alleen de foutcode en een ingekorte oorzaak.
- **CSV export**: puntkomma als scheidingsteken en een BOM, zodat Nederlandse Excel de kolommen en accenten goed toont. Cellen die met `=`, `+`, `-` of `@` beginnen krijgen een apostrof ervoor, tegen formule-injectie.
- **Beschikbaarheid beschermd**: een dag met actieve boekingen kan niet van vestiging wisselen, niet uit of weg, en geen geboekt slot kan worden uitgezet. Ook een pauzewijziging waardoor een boeking buiten de sloten valt, wordt geweigerd.
- **Opruimen** wist naam, adres, e-mail, telefoon, kenteken, model, opmerking, interne notitie en toelichting. Datum, tijd, vestiging, dealer, merk en status blijven. "Ouder dan N maanden" betekent: afspraakdatum ligt voor vandaag min N maanden.

## Voorstel: preview veilig testen

Preview en productie gebruiken nu dezelfde database. Een testboeking op de preview komt dus in de echte database (en verstuurt echte mails naar het ingevulde adres). Voorstel:

1. In de Neon koppeling van Vercel de optie aanzetten om per preview deployment een eigen Neon branch te maken (in Vercel onder Storage bij de Neon database; de precieze naam van de optie kan per versie van de koppeling verschillen). Elke preview krijgt dan een kopie van de productiedata waarin vrij getest kan worden, zonder de echte data te raken.
2. Migraties moeten dan ook op die branch draaien: `DATABASE_URL_UNPOOLED` van de preview gebruiken met `npm run db:migrate`, of een build stap toevoegen die alleen op Preview migreert.
3. Op Preview `MAIL_TRANSPORT=file` zetten, dan worden er vanaf de preview geen mails verstuurd. Wil je de mails juist wel zien, gebruik dan als klantadres je eigen adres.

Tot die tijd: test op de preview alleen met je eigen e-mailadres en wijs de testboeking daarna af.

## Later: automatisch controleren tegen een dealerlijst

Niet gebouwd in versie 1. Zo zou het passen in de huidige opzet:

1. Nieuwe tabel `dealerlijst_regels` (dealer_id, kenteken genormaliseerd, naam, geupload_op), met een unieke index op (dealer_id, kenteken).
2. In het dashboard per dealer een CSV upload; de kentekens worden met `normalizeLicensePlate` genormaliseerd, zodat schrijfwijzen met of zonder streepjes gelijk zijn.
3. Bij "Te controleren" per boeking een label: "Staat op de lijst", "Kenteken staat erop, naam wijkt af" of "Niet gevonden". Oscar blijft zelf klikken; later kan een boeking met een exacte match automatisch worden goedgekeurd.
4. Een optioneel veld voor een dealerreferentie of klantnummer kan op dezelfde manier: een nullable kolom in `boekingen`, een veld in `customerDetailsSchema` en een extra kolom in de lijst.
- **Agenda vervangt Beschikbaarheid en Overzicht** (akkoord Oscar). Oude adressen sturen door naar `/beheer/agenda`. Het merk in de agenda is alleen een filter om de dealer te vinden; een dag staat open voor alle klanten van die dealer, want de klantlink is per dealer.
- **Merkkeuze als zoekbare lijst** (combobox), zoals op AutoScout24: typen filtert, beginletters eerst, accenten tellen niet mee. Een ontbrekend merk kan vanuit de lijst worden toegevoegd. De merkenlijst zelf is data in de database (seed), geen code, zodat merken in het dashboard te beheren blijven.
- **Adres via postcode en huisnummer met PDOK** (gratis, geen sleutel, overheidsdata) in plaats van Google Maps (betaald, sleutel nodig). De browser vraagt het adres op via onze eigen API (`/api/beheer/adres`), zodat de strenge Content Security Policy blijft staan. Straat en huisnummer blijven samen opgeslagen in `straat_huisnummer`; het formulier haalt ze bij bewerken weer uit elkaar. Tests gebruiken vaste antwoorden (`ADDRESS_LOOKUP=fake`) en hangen niet van internet af.
- **Contactpersoon, e-mail en notities van een dealer** staan niet meer in het scherm (op verzoek van Oscar). De kolommen blijven in de database, zodat ze later zonder migratie terug kunnen.
- **RDW koppeling** via de open data van de RDW (gratis, geen sleutel): dataset gekentekende voertuigen (merk, handelsbenaming, kleur) en dataset brandstof. Plug-in en gewone hybride hebben bij de RDW allebei de brandstoffen benzine en elektriciteit; het onderscheid zit in het veld `klasse_hybride_elektrisch_voertuig` (OVC-HEV is plug-in, NOVC-HEV niet). Indeling in `shared/vehicle.js`, met unit tests en een controle op echte RDW data.
- **RDW gegevens worden na het boeken op de server opgehaald en bewaard** (kolommen `rdw_*`, migratie `0002`), niet overgenomen uit de browser. Is de RDW niet bereikbaar, dan staat de boeking gewoon en kan de opzoeking in het detailscherm opnieuw. Bij opruimen worden de RDW gegevens mee gewist.
- **De klant ziet nooit de brandstof**, alleen merk, model en kleur. Een auto die niet elektrisch is houdt de klant niet tegen; Oscar ziet het in het dashboard.
- **Opzoeken in het klantformulier** gaat via onze eigen API (`/api/boeken/<code>/adres` en `/voertuig`), alleen met een geldige dealerlink en met een limiet van 60 opzoekingen per uur per IP adres. De Content Security Policy blijft streng. Bij een fout of de limiet krijgt de klant gewoon de lege velden.
- **Merknamen uit de RDW** ("MERCEDES-BENZ", "KIA") worden in de schrijfwijze van onze merkenlijst getoond; modelnamen worden leesbaar gemaakt ("MUSTANG MACH-E" wordt "Mustang Mach-E"), codes zoals "EQA 250" blijven staan.
- **Mails in een donker thema** (op verzoek van Oscar): zwarte achtergrond, witte tekst, oranje links en knoppen zoals op de site. Knoptekst 18px vet, zodat witte tekst op het oranje voldoende contrast heeft (grote tekst). Met `color-scheme: dark` en een regel tegen automatische blauwe links van adressen op telefoons.
- **Logo in de mails** komt van het logobestand dat de live site al serveert (`/assets/evolve-mobility-logo-BWZL1Ywx.png`). `/mail-logo.png` bestond pas na de merge, waardoor mailprogramma's een vraagteken toonden. Vite noemt het bestand naar de inhoud, dus de naam blijft gelijk zolang het logo niet verandert; bij een nieuw logo de naam in `shared/config.js` bijwerken.
- **Inloggen met een authenticator app (TOTP)**, op verzoek van Oscar, naast de inloglink per e-mail (die blijft als reserve). Eigen kleine TOTP implementatie (`server/lib/totp.js`, HMAC-SHA1, 6 cijfers, 30 seconden), gecontroleerd met de testwaarden uit RFC 4226 en RFC 6238. Het geheim staat versleuteld (AES-256-GCM met `ACCESS_CODE_KEY`) in `beheer_authenticator` (migratie `0003`). Een code werkt een keer (laatst gebruikte tijdstap wordt opgeslagen, atomisch). Een tijdstap verschil wordt geaccepteerd voor een klok die iets afwijkt.
- **Grenzen bij inloggen met een code**: 5 pogingen per 15 minuten per IP adres en 10 foute codes per dag in totaal; daarna kan alleen nog de inloglink per e-mail. Reden: het e-mailadres is openbaar, dus de beveiliging rust op de code van zes cijfers. Een fout antwoord is altijd hetzelfde ("Het e-mailadres of de code klopt niet."), of het adres nu onbekend is, er geen authenticator is of de code fout is.
- **QR-code** wordt op de server als SVG gemaakt (pakket `qrcode`) en als `data:` afbeelding getoond, zodat de Content Security Policy streng blijft. Een nieuwe authenticator instellen laat de oude werken tot de nieuwe is bevestigd; een niet bevestigde instelling verloopt na 30 minuten.
- **Lokale proefomgeving in een eigen database** (`evolve_proef`), apart van de testdatabase `evolve_test`, zodat de automatische tests nooit proefgegevens wissen.
