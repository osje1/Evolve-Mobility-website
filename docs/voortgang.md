# Voortgang reserveersysteem

## Status per fase

- [x] Fase 0: verkenning en plan (akkoord van Oscar)
- [x] Fase 1: databaseschema, migraties, seed, testdatabase
- [x] Fase 2: slotberekening en validatie
- [x] Fase 3: publieke API en klantpagina's
- [ ] Fase 4: e-mails
- [ ] Fase 5: beheerlogin
- [ ] Fase 6: dashboard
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

## Wacht op Oscar

(zie de lijst onderaan dit bestand, die groeit per fase)
