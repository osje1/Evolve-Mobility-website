# Mailing in het beheerdersdashboard

Klanten van dealers die recht hebben op de gratis training krijgen een uitnodiging met de klantlink van hun dealer, daarna maximaal twee herinneringen. Alles zit onder **Mailing** in het dashboard.

## Plan (fase 0)

Gecontroleerd in de actuele documentatie (8 december 2026):

- **Resend gratis:** 100 mails per dag en 3.000 per maand. Boekingsmails tellen mee. 10 API verzoeken per seconde per account.
- **Resend idempotency:** header `Idempotency-Key`, 24 uur geldig. Zelfde sleutel en zelfde inhoud binnen 24 uur geeft het oorspronkelijke antwoord en geen tweede mail.
- **Resend webhooks:** ondertekend volgens Svix: headers `svix-id`, `svix-timestamp` en `svix-signature`, HMAC-SHA256 over `id.timestamp.body` met het geheim `whsec_...`. Ouder dan 5 minuten wordt geweigerd. Gebeurtenissen: `email.bounced` (met `bounce.type` `Permanent` of `Temporary`), `email.complained`, `email.suppressed`.
- **Afmeldheaders:** `List-Unsubscribe` met een https adres plus `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058), mee te geven in het `headers` veld van Resend.
- **Vercel Cron op Hobby:** een cron job draait hoogstens een keer per dag, en het exacte moment valt ergens binnen het gekozen uur. Vercel stuurt `Authorization: Bearer <CRON_SECRET>` mee. Cron tijden zijn in UTC.

Opzet:

1. Vijf nieuwe tabellen (alleen toevoegen): `mailing_klanten`, `mailing_templates`, `mailing_verzendingen`, `mailing_instellingen`, `mailing_afmeldingen`.
2. Gedeelde code in `shared/` voor templates (variabelen, opmaak, blokkades), planning en naamsplitsing, zodat het voorbeeld in de browser en de mail van de server hetzelfde zijn.
3. Server: `server/mailing/` met de verzendlogica (`processDueMailings`), templates, afmelden en webhook. Routes onder `/api/beheer/mailing/...` (met sessie) en `/api/mailing/...` (afmelden, cron, webhook).
4. Dashboard: `src/beheer/mailing/` met de tabs Klanten, Templates, Instellingen en Verzendlog. Klantpagina `/afmelden/<token>`.
5. Bestaande RDW koppeling (`server/services/vehicle.js`) uitgebreid met de datum van tenaamstelling, geen tweede koppeling.

## Gemaakte keuzes

(wordt per fase aangevuld)
