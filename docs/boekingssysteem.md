# Reserveersysteem Evolve Mobility

Dit document beschrijft hoe het reserveersysteem werkt, hoe je het lokaal draait en test, en welke keuzes er zijn gemaakt.

## Onderdelen

- Klantpagina: `/datuminplannen/<toegangscode>`, een link per dealer.
- Dashboard: `/beheer`, inloggen met een inloglink per e-mail.
- Privacyverklaring: `/privacyverklaring`.
- API: Vercel serverless function in `api/`, met de logica in `server/`.
- Gedeelde code voor browser en server: `shared/` (configuratie, tijdzone, validatie, opmaak).
- Database: Neon Postgres via Drizzle ORM. Migraties staan in `drizzle/`.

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
- `npm run db:seed` zet de beginsituatie neer (Ford en Mercedes, Broekhuis en Gomes, elk met een vestiging). Veilig om vaker te draaien.
- Na een wijziging in `server/db/schema.js`: `npm run db:generate` maakt een nieuw migratiebestand.
- Tests gebruiken de aparte database `evolve_test` op dezelfde Neon server. `npm run db:test-reset` maakt die leeg en migreert hem opnieuw. De testcode weigert te draaien op een database met een andere naam.

## Testen

- `npm test` draait alles: unit tests, API tests tegen de testdatabase en end-to-end tests met Playwright.
- `npm run test:unit`, `npm run test:api` en `npm run test:e2e` draaien de onderdelen los.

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
