# Voortgang reserveersysteem

## Status per fase

- [x] Fase 0: verkenning en plan (akkoord van Oscar)
- [x] Fase 1: databaseschema, migraties, seed, testdatabase
- [x] Fase 2: slotberekening en validatie
- [x] Fase 3: publieke API en klantpagina's
- [x] Fase 4: e-mails
- [x] Fase 5: beheerlogin
- [x] Fase 6: dashboard
- [ ] Fase 7: eindcontrole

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
- `public/mail-logo.png` (nieuw bestand): logo voor in de mails, wordt na livegang geladen vanaf `https://www.evolvemobility.nl/mail-logo.png`.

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

## Wacht op Oscar

Dingen die alleen jij kunt doen of goedkeuren. Niets hiervan blokkeert het bouwen.

1. **Testmails bekijken.** In info@evolvemobility.nl staan vijf mails met "[Test]" in het onderwerp (bevestiging met agendabijlage, melding nieuwe reservering, afwijzing, annulering, inloglink). Controleer opmaak, logo en of ze niet in spam belanden. Het logo in deze testmails komt van het bestaande logo bestand op de live site; na livegang komt het van `/mail-logo.png`.
2. **Omgevingsvariabelen in Vercel** (zie de volledige lijst in het eindrapport onderaan, zodra fase 7 klaar is).
