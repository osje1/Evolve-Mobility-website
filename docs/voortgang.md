# Voortgang reserveersysteem

## Status per fase

- [x] Fase 0: verkenning en plan (akkoord van Oscar)
- [x] Fase 1: databaseschema, migraties, seed, testdatabase
- [ ] Fase 2: slotberekening en validatie
- [ ] Fase 3: publieke API en klantpagina's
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

## Wacht op Oscar

(zie de lijst onderaan dit bestand, die groeit per fase)
