# Voortgang reserveersysteem

## Status per fase

- [x] Fase 0: verkenning en plan (akkoord van Oscar)
- [x] Fase 1: databaseschema, migraties, seed, testdatabase
- [x] Fase 2: slotberekening en validatie
- [x] Fase 3: publieke API en klantpagina's
- [x] Fase 4: e-mails
- [x] Fase 5: beheerlogin
- [x] Fase 6: dashboard
- [x] Fase 7: eindcontrole

## Fase 1

Klaar:
- Schema in `server/db/schema.js`, migratie `drizzle/0000_init.sql` (11 tabellen).
- Migratie en seed toegepast op `neondb`: merken Ford en Mercedes, dealers Broekhuis (Ford) en Gomes (Mercedes), elk een vestiging met placeholder adres. Geen boekingen of beschikbaarheid.
- Aparte testdatabase `evolve_test` op dezelfde Neon server, wordt voor elke API testrun leeggemaakt en gemigreerd.
- Nieuwe lokale variabelen in `.env.local`: `ADMIN_EMAIL`, `SESSION_SECRET`, `ACCESS_CODE_KEY`, `APP_BASE_URL`.

Getest:
- `tests/unit/accessCode.test.js`: codes willekeurig, 24 tekens, URL veilig; versleutelen en ontsleutelen; andere sleutel of gemanipuleerde waarde faalt.
- `tests/api/schema.test.js` (tegen `evolve_test`): seed en idempotentie, unieke slotindex (dubbel boeken geweigerd, slot vrij na afwijzen of annuleren), statuscontrole, een dag per datum, merknamen hoofdletterongevoelig, DATE en TIME komen als tekst terug.
- Handmatig: DATE en TIME ook als tekst bij een proces in tijdzone America/Los_Angeles.

## Fase 2

Klaar:
- `shared/slots.js`: sloten per dag (pauze aan of uit, configuratie in `shared/config.js`), vrije sloten (uitgeschakeld, bezet, 24 uursgrens), boekvenster van 90 dagen.
- `shared/time.js`: Amsterdamse tijd, datumrekenen op tekst (geen UTC verschuiving), Nederlandse datumweergave.
- `shared/validation.js`: zod schema voor de boeking, normalisatie en controle van kenteken, mobiel nummer, postcode en e-mail, met de foutteksten.

Getest (50 unit tests, alle groen):
- Sloten met pauze aan en uit, uitgeschakelde sloten, bezette sloten per status, exact 24 uur en 1 minuut minder, de dag van de overgang naar zomertijd (23 uur) en wintertijd (25 uur), het 90 dagen venster.
- Tijdzone: omrekening winter en zomer, middernacht in Amsterdam tegenover UTC, datumrekenen rond de overgangen, dezelfde uitkomsten met de procestijdzone op UTC, Los Angeles, Kiritimati en Tokio.
- Validatie: alle varianten van 06, +316 en 00316, vaste nummers met de juiste melding, kentekens en hun opmaak, postcodes, e-mail, te lange invoer, verkeerde types.

## Fase 3

Klaar:
- API: `GET /api/boeken/<code>` (dealer, merken, kalender), `GET /api/boeken/<code>/dagen/<datum>` (vestiging en vrije sloten), `POST /api/boeken/<code>/boekingen` (boeken in een transactie, unieke index als laatste vangnet).
- Klantpagina `/datuminplannen/<code>` in vier stappen, privacypagina `/privacyverklaring` (placeholder), 404 bij een foute code.
- `vercel.json`: `/api/*` naar de API functie, de rest naar de single page app; `noindex` en veilige headers (onder andere CSP en `X-Frame-Options: DENY`) op de nieuwe paden.
- Aangepaste bestaande bestanden: `src/App.jsx` (nieuwe routes buiten de site layout), `vercel.json`, `vite.config.js` (proxy naar de lokale API), `package.json`.

Getest:
- 18 API tests tegen `evolve_test`: kalender per dealer (inactieve dagen, inactieve vestigingen, andere dealers, buiten 90 dagen, binnen 24 uur, volle dagen), sloten met pauze aan en uit, foute, misvormde en gedeactiveerde codes (identieke 404), boeken met normalisatie en geschiedenis, tien gelijktijdige boekingen (precies een slaagt), slot weer vrij na afwijzen of annuleren, uitgeschakelde en niet bestaande sloten, toegang tot een dag van een andere dealer, validatie per veld, merkkeuze bij een of meer merken, honeypot, ratelimit (10 per uur per IP), kapotte aanvragen, routering en headers.
- 19 end to end tests in Chromium op 375 en 1440 pixels: volledige flow, vast nummer met melding bij het veld, slot tussendoor bezet (gegevens blijven bewaard), foute code, geen datums, volle dag, merkkeuze, terugknop, volledige flow met alleen het toetsenbord (desktop), privacypagina. Geen fouten in de browserconsole.
- Screenshots op 375, 768 en 1440 pixels bekeken; verbeterd: lange plaatsnamen, mobiele datumlijst, bevestiging, postcode opmaak.

Nog niet getest: echte Vercel omgeving (rewrites en headers in `vercel.json`). Dat volgt in fase 7.

## Fase 4

Klaar:
- Mailmodule (`server/mail/`): Resend via `fetch`, afzender `Evolve Mobility <afspraken@mail.evolvemobility.nl>`, reply-to `info@evolvemobility.nl`, HTML in de huisstijl plus tekstversie, agendabijlage (.ics) met de tijdzone Europe/Amsterdam.
- Vier mails rond boekingen (bevestiging klant, melding aan beheer, afwijzing, annulering) en de inlogmail (voor fase 5).
- Na een boeking gaan de bevestiging en de melding direct uit. De status per mail staat in `boeking_mails`; een mislukte mail laat de boeking niet mislukken.
- Logo in de mails: komt van het logobestand dat de live site al gebruikt (zie Gemaakte keuzes in `docs/boekingssysteem.md`).

Getest:
- Unit tests: agendabijlage (lokale tijd met tijdzone, ook op de dag van de zomertijd, escaping, regels van max 75 bytes), templates (onderwerpen, inhoud in HTML en tekst, escaping van alle ingevulde waarden, geen gedachtestreepjes, aanspreekvorm u).
- API tests: na boeken twee mails met de juiste ontvanger, afzender, reply-to en bijlage; mislukte mails worden vastgelegd en de boeking blijft staan; opnieuw versturen werkt; ontbrekend `ADMIN_EMAIL` breekt niets.
- Echt verstuurd via Resend op 7 december 2026: van elk type een testmail naar info@evolvemobility.nl (onderwerp begint met "[Test]", fictieve klantgegevens). Resend accepteerde alle vijf. Of ze goed binnenkomen en er goed uitzien in de mailbox kon ik niet zelf zien.
- De HTML zelf bekeken in de browser op 375 en 700 pixels (screenshots `screenshots/mail-*.png`).

## Fase 5

Klaar:
- Inloggen op `/beheer` met een link per e-mail: alleen `ADMIN_EMAIL` krijgt een link, de pagina toont altijd "Als dit adres bekend is, is er een inloglink verstuurd."
- Link 15 minuten geldig en eenmalig, token alleen gehasht opgeslagen. De link opent een pagina met een knop "Inloggen" (zodat virusscanners in mailprogramma's de link niet kunnen opgebruiken). Het token staat achter `#`, dus niet in serverlogs.
- Sessiecookie `em_beheer`: httpOnly, Secure, SameSite=Lax, 30 dagen, alleen meegestuurd naar `/api/beheer`. Uitlogknop.
- Ratelimits: 5 inloglinks per uur per IP en per adres; 20 bevestigpogingen per uur per IP.
- Alle `/api/beheer/*` routes vereisen een sessie (standaard dicht, ook onbekende paden). Wijzigende verzoeken moeten van dezelfde herkomst komen (Origin controle).
- Na inloggen terug naar de pagina waar je naartoe wilde (bijvoorbeeld de link uit de melding van een nieuwe boeking).

Getest:
- 11 API tests: link alleen voor het beheeradres (ook met hoofdletters en spaties), gelijke melding voor onbekende adressen, veilig terugpad, ratelimit per IP en per adres, cookie eigenschappen, eenmalig gebruik, verlopen na 15 minuten, verzonnen tokens, sessie verloopt na 30 dagen, uitloggen, 401 op 29 beheerroutes zonder of met een ongeldige sessie, 403 bij een andere herkomst.
- 2 end to end tests (mobiel en desktop): volledige inlogflow via de mail, terug naar de gevraagde pagina, token weg uit de adresbalk, sessie blijft na herladen, link werkt geen tweede keer, uitloggen; onbekend adres krijgt dezelfde melding en geen mail.
- Gevonden en opgelost: een inloglink die in hetzelfde tabblad als de inlogpagina werd geopend, deed niets (alleen het deel na `#` veranderde).

## Fase 6

Klaar en getest:
- Dashboard API (alle onderdelen) met 22 API tests: te controleren per dealer, goedkeuren, afwijzen en annuleren met mails (en slot vrij of bezet daarna), mislukte mail zichtbaar en opnieuw te versturen, notitie, geschiedenis zonder persoonsgegevens, filters en zoeken, CSV (Excel, formule-injectie), dagplanning, beschikbaarheid met bescherming van dagen met boekingen, meerdere datums tegelijk, overzicht, dealers met directe werkende link, code vernieuwen, merken, opruimen.
- Dashboard schermen: Te controleren, Overzicht, Beschikbaarheid, Boekingen, Detail, Dagplanning (afdrukbaar), Dealers en merken, Opruimen.
- 14 end to end tests (mobiel en desktop): snel afwerken zonder herladen met focus op de volgende boeking, kentekens kopieren, afwijzen met toelichting tot in de mail, beschikbaarheid enkel en in bulk, dag met boeking niet te verwijderen, nieuwe dealer aanmaken en direct via de link boeken, code vernieuwen (oude link 404), detailscherm (notitie, annuleren, geschiedenis, mail), filters en dagplanning.
- Gevonden en opgelost tijdens het testen: dialoogvensters zonder toegankelijke naam, formulier binnen formulier, klikken op een oude maand tijdens het laden van een nieuwe, zoekresultaten die door een trager ouder antwoord werden overschreven, hangende verzoeken bij wegvallende databaseverbindingen.

- End to end test opruimscherm (bevestigen, terug verandert niets, daarna definitief).
- Screenshots van alle 8 dashboardschermen op 375, 768 en 1440 pixels bekeken, met een automatische controle op horizontale overloop. Verbeterd: overzicht liep 213 pixels over op de telefoon (verborgen tabeltekst buiten de scrollcontainer), acties op het detailscherm staan op de telefoon nu direct onder de afspraak, filters bij Boekingen compacter, knoppen bij Te controleren op een regel.

## Fase 7

Gedaan:
- Alle tests opnieuw (`npm test`): 62 unit tests, 61 API tests, 39 end to end tests groen; 5 bewust overgeslagen (toetsenbordtest op mobiel, screenshot specs).
- Tien gelijktijdige boekingen op hetzelfde slot: drie extra keren gedraaid, steeds precies een geslaagd.
- Toegang tussen dealers: getest in de API tests (andere dealer, foute, misvormde en gedeactiveerde code).
- Branch `boekingssysteem` naar GitHub gepusht (niet `main`); Vercel heeft een preview gebouwd.
- Gevonden en opgelost: de `:path*` notatie in `vercel.json` gaf een path-to-regexp fout, waardoor de noindex- en beveiligingsheaders op de HTML-pagina's ontbraken. Omgezet naar regex-bronnen en met `vercel build` gecontroleerd: de headers worden toegepast voor de bestandsstap, statische bestanden gaan voor de SPA rewrite, `/api/*` gaat naar de functie (Node 24).
- De gebouwde Vercel functie zelf aangeroepen (uit de bundel, tegen de testdatabase): routering, databasetoegang, 401 zonder sessie en 403 bij een andere herkomst werken.
- Gecontroleerd dat er geen geheimen in de build zitten en dat `neondb` alleen de seed bevat (geen boekingen, sessies of andere testdata).

Niet zelf kunnen testen:
- **De preview in een browser.** De preview zit achter Vercel login (Deployment Protection). `vercel curl` zou daarvoor een bypass geheim in je projectinstellingen aanmaken; dat heb ik niet gedaan zonder jouw akkoord. De headers op de preview, een echte boeking op Vercel en het inloggen op de preview staan daarom in jouw testlijst hieronder.
- **Of de testmails goed aankomen** in info@evolvemobility.nl (Resend accepteerde ze).
- Safari en Firefox: de end to end tests draaien in Chromium.

## Aanpassingen na de eerste rondgang (8 december 2026)

Op verzoek van Oscar:
- **Agenda** in plaats van Beschikbaarheid en Overzicht: maandagenda, dag aanklikken, dan merk, dealer en vestiging kiezen; afspraken van de dag in hetzelfde paneel; op de telefoon een stip per dag en een lijst eronder.
- **Merkkeuze als zoekbare lijst** met 103 automerken (van Abarth tot Zeekr), ook in de agenda als filter.
- **Dealer toevoegen** met alleen naam, merken en een of meer vestigingen; contactpersoon, e-mail en notities zijn uit het scherm.
- **Adres automatisch** vanuit postcode en huisnummer (PDOK).
- **Voorbeelddata verwijderd** uit `neondb`: Broekhuis, Gomes, hun vestigingen en de merken Ford en Mercedes. Daarna de 103 merken toegevoegd. Gecontroleerd dat er geen boekingen of dagen aan hingen.

Getest: `npm test` met 67 unit, 70 API en 43 end to end tests groen. Nieuw: zoeken in de merkenlijst, straat en huisnummer splitsen, de adresroute (gevonden, niet gevonden, ongeldige invoer, dienst onbereikbaar, zonder sessie), merken per dealer in de agenda, een dealer met meerdere vestigingen, het merkfilter in de agenda met een dealer die twee merken voert, de afspraken in het dagpaneel, een nieuwe dealer met een nieuw merk en twee vestigingen die direct via zijn link geboekt kan worden, en doorverwijzing van de oude adressen. Screenshots bekeken op 375, 768 en 1440 pixels. De echte PDOK een keer handmatig geprobeerd (1071XX 1 gaf Museumstraat, Amsterdam).

Opgemerkt: een keer duurde het ophalen van de dealers in een testrun langer dan een minuut (de wisselende verbinding met Neon van eerder). Bij de herhaling ging het goed.

## RDW en adres in het klantformulier (8 december 2026)

- Klantformulier: postcode en huisnummer eerst, straat en woonplaats vanzelf (PDOK). Kenteken in een geel Nederlands kentekenplaatje met merk, model en kleur uit de RDW; model en merk worden ingevuld.
- Dashboard: bij elke boeking de auto volgens de RDW met brandstofsymbolen (stekker, pomp en stekker, pomp), in Te controleren, Boekingen, het detailscherm (met "Opnieuw ophalen bij RDW"), de dagplanning en de afspraken in de agenda. Ook in de melding per mail.
- Database: zes nieuwe kolommen in `boekingen` (migratie `0002_rdw_voertuig.sql`), toegepast op `neondb` en `evolve_test`. Alleen toegevoegd, niets verwijderd.
- Privacyverklaring (placeholder) aangevuld met de opzoeking bij PDOK en RDW.

Getest: `npm test` met 71 unit, 81 API en 53 end to end tests groen. Nieuw getest: brandstofindeling (elektrisch, plug-in, hybride, benzine, diesel, LPG, waterstof), leesbare merk- en modelnamen, de opzoekroutes (gevonden, onbekend, onbereikbaar, ongeldig, foute dealerlink, limiet van 60 per uur), dat de klant geen brandstof te zien krijgt, opslaan na het boeken, opnieuw ophalen, mail met de auto, wissen bij opruimen, het formulier in de browser (adres en auto vullen zich, onbekend adres of kenteken houdt niet tegen, ontbrekend huisnummer bij het veld, merk automatisch gekozen) en de symbolen in het dashboard. Een keer tegen de echte RDW gecontroleerd met willekeurige kentekens: Tesla Model 3 elektrisch, Volvo V60 en Mercedes C 350 e plug-in hybride, Honda Insight hybride, Ford Fiesta benzine.

## Inloggen met een authenticator app (8 december 2026)

- Pagina **Beveiliging** in het dashboard: QR-code scannen (of sleutel invoeren, of op de telefoon direct openen in de app), code invullen, klaar. Opnieuw instellen voor een nieuwe telefoon en uitzetten kan daar ook.
- Inlogscherm: standaard e-mailadres en code uit de app; het adres wordt op het apparaat onthouden. Inloglink per e-mail blijft als reserve.
- Database: nieuwe tabel `beheer_authenticator` (migratie `0003`), toegepast op `neondb`.
- Lokale proefomgeving gebruikt voortaan `evolve_proef`. Let op: bij het testen van deze wijziging zijn de lokale proefgegevens in `evolve_test` gewist (de tests resetten die database); `neondb` is niet geraakt.

Getest: 79 unit, 92 API en 55 end to end tests groen. Nieuw: TOTP tegen de RFC testwaarden, base32, het venster van een tijdstap, hergebruik van een code (ook bij gelijktijdige verzoeken), instellen en bevestigen, verlopen instelling, oude authenticator blijft werken tot de nieuwe bevestigd is, gelijke foutmelding, grenzen per apparaat en per dag, uitzetten, 401 zonder sessie, 403 van een andere herkomst, en de hele flow in de browser (instellen, uitloggen, inloggen met e-mailadres en code, adres onthouden).

## Eindcontrole (8 december 2026)

Gecontroleerd en waar nodig aangepast:
- Code: geen ongebruikte imports, geen debugcode, geen gedachtestreepjes (91 bestanden automatisch gecontroleerd). Verwijderd: de ongebruikte route `/api/beheer/overzicht` en `public/mail-logo.png`.
- Teksten van klantpagina's, dashboard, mails en foutmeldingen nagelezen. Aangepast: de bevestigingsmail zei "Uw afspraak is bevestigd" terwijl een afwijzing daarna "kon niet worden bevestigd" zegt; nu "Uw afspraak is ingepland" met de zin dat het kenteken nog bij de dealer wordt gecontroleerd en de klant alleen iets hoort als er iets niet klopt (ook op het bevestigingsscherm). Verder "werkt één keer", "We nemen rustig de functies door", "authenticator-app", "minstens één datum".
- Schermen opnieuw bekeken op 375, 768 en 1440 pixels. Aangepast: de dagplanning toont op de telefoon kaarten per afspraak in plaats van een tabel die opzij scrolt (afdrukken blijft een tabel).
- Tests: 79 unit, 92 API en 59 end to end tests groen; build zonder waarschuwingen.
- Echte doorloop op de lokale proefomgeving met de echte PDOK, RDW en mail: dealer met adres via postcode, dag in de agenda via merk, boeking met echt kenteken (Mercedes-Benz EQA, elektrisch herkend), mails verzonden, auto met stekkersymbool in het dashboard. Daarna alles opgeruimd.

## Live gezet (8 december 2026)

Op verzoek van Oscar:
- In Vercel toegevoegd (type Config): `ADMIN_EMAIL`, `SESSION_SECRET` (nieuw, anders dan lokaal) en `ACCESS_CODE_KEY` (gelijk aan lokaal, gecontroleerd met een vingerafdruk) voor Production, Preview en Development; `APP_BASE_URL=https://www.evolvemobility.nl` voor Production.
- Alle migraties op `neondb` (4), 103 merken, geen dealers of boekingen.
- `boekingssysteem` gemerged naar `main` en gepusht; productie gebouwd.
- Live gecontroleerd: bestaande pagina's 200, `/dashboard` stuurt door naar `/beheer`, noindex en beveiligingsheaders op beheer-, klant- en privacypagina's, API 401 zonder inlog, 403 van een andere herkomst, 404 bij een foute code, inlogverzoek werkt op het echte domein, geen fouten in de browser, sitemap en robots.txt noemen het systeem niet.

Nog te doen door Oscar: inloggen via `www.evolvemobility.nl/dashboard` (eerst met een link per e-mail), daarna onder Beveiliging de authenticator instellen, echte dealers en dagen toevoegen, de privacytekst afmaken, verwerkersafspraken met dealers, en Vercel Pro voordat klanten een link krijgen.

## Mailing (branch `mailing`, december 2026)

Zie `docs/mailing.md` voor het plan en alle gemaakte keuzes.

- [x] Fase 0: plan
- [x] Fase 1: datamodel, migratie 0004 (alleen nieuwe tabellen), standaardtemplates
- [x] Fase 2: klanten, RDW, import
- [x] Fase 3: templates (testmails per type naar info@evolvemobility.nl verstuurd)
- [x] Fase 4: verzendlogica en cron
- [x] Fase 5: selecteren en verzenden, statussen, log, instellingen
- [x] Fase 6: afmelden, bounces, opruimen, privacy
- [x] Fase 7: koppeling met boekingen, weergave bij Te controleren, eindcontrole

## Home in het dashboard (13 december 2026)

- De eerste knop in het dashboard heet nu Home (`/beheer`). Home toont een stukje van alles:
  - vier tegels: te controleren, komende trainingen, nieuwe boekingen in de afgelopen 7 dagen en mailing vandaag ten opzichte van het maximum;
  - de komende trainingsdagen met afspraken en vrije plekken;
  - de eerstvolgende afspraken en de laatste boekingen;
  - de mailing: wanneer er voor het laatst is verstuurd, de aantallen per stand en de laatste mails.
- Te controleren staat niet meer in het menu. De pagina is te bereiken via de tegel op Home, op `/beheer/te-controleren`.
- Alle gegevens komen uit één route: `GET /api/beheer/home` (`server/services/admin/home.js`). Er is niets aan de database veranderd.
- Er is een API-test bij gekomen. De end-to-endtests gaan uit van Home als startpagina. Screenshots zijn gemaakt op 375, 768 en 1440 pixels, zonder horizontale overloop.

## Wacht op Oscar

### 1. Omgevingsvariabelen in Vercel

Project evolve-mobility-website, Settings, Environment Variables. De variabelen voor de database en `RESEND_API_KEY` staan er al via de koppelingen.

| Naam | Waarde | Omgevingen |
|---|---|---|
| `ADMIN_EMAIL` | `info@evolvemobility.nl` | Production, Preview, Development |
| `SESSION_SECRET` | een nieuwe willekeurige waarde, maak hem met `openssl rand -base64 48` | Production, Preview, Development |
| `ACCESS_CODE_KEY` | **exact** de waarde uit `.env.local` | Production, Preview, Development |
| `APP_BASE_URL` | `https://www.evolvemobility.nl` | alleen Production |

- `ACCESS_CODE_KEY` moet overal gelijk zijn aan die in `.env.local`: de toegangscodes van Broekhuis en Gomes in `neondb` zijn daarmee versleuteld. Met een andere waarde werken de klantlinks wel, maar kan het dashboard ze niet tonen (dan helpt "Code vernieuwen").
- `SESSION_SECRET` en `ACCESS_CODE_KEY` zijn geheimen; kies daarvoor bij voorkeur het type Sensitive als Vercel dat aanbiedt.
- Voor Preview wordt het adres in links automatisch `VERCEL_BRANCH_URL`. Daarvoor moet in Vercel "Automatically expose System Environment Variables" aan staan (standaard aan).
- Zonder `SESSION_SECRET` en `ADMIN_EMAIL` werken op de preview het boeken en inloggen niet (de ratelimit en het inloggen hebben het geheim nodig).
- Na het toevoegen: de preview opnieuw laten bouwen (Redeploy), anders ziet de functie de nieuwe variabelen niet.

### 2. Testmails bekijken

In info@evolvemobility.nl staan vijf mails met "[Test]" in het onderwerp. Controleer opmaak, logo en of ze niet in spam belanden. Inmiddels zijn de mails omgezet naar een donker thema; de laatste testmails hebben "[Test 2]" in het onderwerp.

### 3. Testlijst voor de preview

Preview van de branch: https://evolve-mobility-website-git-boekingssysteem-osje1.vercel.app (of de nieuwste via Vercel, Deployments). Eerst punt 1 doen en opnieuw laten bouwen.

1. Open `/dashboard`, kies "Stuur een inloglink per e-mail", open de link uit de mail en klik "Inloggen". Stel daarna onder Beveiliging de authenticator in; vanaf dan log je in met e-mailadres en code.
2. Ga naar Dealers en merken, klik "Nieuwe dealer toevoegen". Vul de naam in, kies de merken, vul per vestiging naam, postcode en huisnummer in (straat en plaats komen vanzelf). Kopieer de klantlink.
3. Ga naar Agenda, klik een dag minstens twee dagen vooruit, kies merk, dealer en vestiging en sla op.
4. Open de klantlink in een privevenster op je telefoon. Controleer: naam van de dealer bovenaan, de datum met plaats, de vrije tijden, het adres. Boek met je eigen e-mailadres en je eigen mobiele nummer.
5. Probeer bij het mobiele nummer eerst een vast nummer (bijvoorbeeld 020 1234567): je moet de melding "Dit lijkt geen mobiel nummer..." zien.
6. Controleer de bevestigingsmail (met agendabijlage: zet hem in je agenda en kijk of de tijd klopt) en de melding in info@evolvemobility.nl. Klik in de melding op "Bekijk in het dashboard".
7. In "Te controleren": klik "Kopieer kentekens" en plak ergens. Wijs de boeking af met een toelichting. Controleer de afwijzingsmail en dat het tijdslot op de klantpagina weer vrij is.
8. Boek nog een keer, keur goed met "Kenteken klopt", en annuleer daarna via Boekingen, detailscherm. Controleer de annuleringsmail.
9. Open de dagplanning van die dag en probeer Afdrukken. Download een CSV en open hem in Excel.
10. Headers: open in Chrome de ontwikkelaarstools, tab Network, herlaad de klantpagina en klik op het eerste verzoek. Bij Response Headers moeten staan: `x-robots-tag: noindex, nofollow`, `x-frame-options: DENY` en `content-security-policy`. Kijk ook in de Console of er geen rode foutmeldingen staan.
11. Uitloggen.

### 4. Voor livegang

1. Vercel upgraden naar Pro voordat de eerste klant een link krijgt (Hobby is voor niet-commercieel gebruik).
2. De omgevingsvariabelen voor Production controleren (punt 1).
3. De echte dealers en vestigingen aanmaken (punt 3.2) en de privacytekst op `/privacyverklaring` afmaken. Die staat nu op noindex met een melding dat het een voorlopige tekst is.
4. Verwerkersafspraak met de dealers regelen: je verwerkt persoonsgegevens van hun klanten en wisselt kentekens en namen met hen uit.
5. Zelf een echte testboeking doen op de preview en weer afwijzen (testlijst).
6. Merge naar `main` (doe jij). Daarna staat `/mail-logo.png` live voor de mails.
7. Na de merge op productie: een keer inloggen op https://www.evolvemobility.nl/beheer en een klantlink openen.
8. Eens per maand (of vaker) "Opruimen" draaien in het dashboard; dat gebeurt niet automatisch.
9. Overweeg het voorstel om de preview een eigen database te geven (zie `docs/boekingssysteem.md`, "Voorstel: preview veilig testen").

### 5. Mailing (branch `mailing`)

Niets hiervan is al gedaan. Volgorde aanhouden.

1. **Testmails bekijken.** In info@evolvemobility.nl staan drie mails met "[TEST]": de uitnodiging, herinnering 1 en herinnering 2. Ze komen van `training@mail.evolvemobility.nl`. Controleer opmaak, donkere modus en de map spam.
2. ~~**Geldigheidszin vervangen.**~~ Gedaan op 2026-12-09: op verzoek van Oscar staat de zin "Let op: dit aanbod is geldig tot 3 maanden na de tenaamstelling van uw {{merk}}." nu zonder haken in de standaardteksten. Opgeslagen teksten met de oude zin tussen haken worden automatisch bijgewerkt.
3. **Voettekst controleren.** Elke mail eindigt met: "U ontvangt deze e-mail in opdracht van uw dealer {{dealer}}, omdat u een nieuwe auto heeft gekocht. Wilt u geen herinneringen meer ontvangen? Meld u dan af via deze link." Deze tekst staat vast in `shared/config.js` (`MAILING_FOOTER`). Laat weten als hij anders moet.
4. **Privacytekst controleren.** Op `/privacyverklaring` staat een nieuwe alinea over de uitnodigingen namens de dealer, gemarkeerd als concept. Controleer vooral de rol van Evolve Mobility (verwerker namens de dealer) en de bewaartermijn.
5. **Omgevingsvariabelen in Vercel** (Settings, Environment Variables, niet zelf door Claude toegevoegd):

   | Naam | Waarde | Omgevingen |
   |---|---|---|
   | `CRON_SECRET` | een nieuwe willekeurige waarde, maak hem met `openssl rand -hex 32` | alleen Production |
   | `RESEND_WEBHOOK_SECRET` | het geheim `whsec_...` uit Resend (punt 6), optioneel | alleen Production |

   Zonder `CRON_SECRET` weigert de dagelijkse ronde (401) en gaan herinneringen alleen via "Nu verwerken". Zonder `RESEND_WEBHOOK_SECRET` werkt alles, alleen stopt een reeks niet automatisch na een harde bounce of een spammelding.
6. **Resend webhook (optioneel).** In Resend, Webhooks, Add endpoint: adres `https://www.evolvemobility.nl/api/mailing/webhook/resend`, gebeurtenissen `email.bounced`, `email.complained` en `email.suppressed`. Kopieer daarna het Signing secret (`whsec_...`) naar `RESEND_WEBHOOK_SECRET`.
7. **Migraties 0004, 0005 en 0006 op `neondb`, voor de merge.** 0006 voegt alleen de lege kolom `verwijderd_op` toe aan `mailing_klanten`. 0004 maakt vijf nieuwe tabellen aan en wijzigt niets aan bestaande tabellen (zie `drizzle/0004_mailing.sql`). 0005 voegt alleen een lege kolom `model` toe aan de nieuwe tabel `mailing_klanten` (zie `drizzle/0005_mailing_model.sql`). Eén keer `npm run db:migrate` draait beide. Moet voor de merge, omdat Te controleren na de merge ook in `mailing_klanten` kijkt. Opdracht: `npm run db:migrate` met de gewone `.env.local` (die wijst naar `neondb`). Claude heeft dit niet gedaan.
8. **Merge** van `mailing` naar `main` (doe jij). Vercel maakt dan de cron aan: dagelijks om 09:00 UTC (10:00 in de winter, 11:00 in de zomer).
9. **Eerste proef in productie**, zie de veilige testlijst in het eindrapport: eerst een klant met je eigen e-mailadres, pas daarna een echte dealerlijst.

