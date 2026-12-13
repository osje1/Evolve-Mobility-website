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

### Datamodel (fase 1)

- Migratie `0004_mailing.sql` maakt alleen nieuwe tabellen, indexen en koppelingen aan. Bestaande tabellen blijven ongewijzigd.
- Migratie `0005_mailing_model.sql` voegt alleen de kolom `model` toe aan `mailing_klanten`. Het klantformulier vraagt eerst het kenteken, vult merk en model in vanuit de RDW, en beide zijn daarna met de hand aan te passen. Een leeg model betekent: gebruik het model van de RDW.
- De drie Standaard templates en de instellingen worden automatisch aangemaakt bij het eerste gebruik (`ensureMailingDefaults`). Op `neondb` hoeft daarom geen seed te draaien, en er komen geen testklanten in.
- De afsluiting ("Met vriendelijke groet, Evolve Mobility, info@evolvemobility.nl") en de voettekst met de afmeldlink staan vast in de code (`shared/config.js`) en zijn niet per template aan te passen.
- **E-mailhash:** HMAC-SHA256 van het adres (kleine letters, zonder spaties) met een geheime pepper. De pepper is afgeleid van `ACCESS_CODE_KEY`. Die moet al gelijk zijn in alle omgevingen die de database delen (vanwege de dealercodes), dus de hash is overal dezelfde.
- **Afmeldtoken:** de e-mailhash plus een HMAC met een sleutel afgeleid van `SESSION_SECRET`. Het token hoort bij het adres, niet bij de klantregel, dus de link blijft werken nadat een klant is opgeruimd.
- Na een afmelding blijft de klantregel staan met status Afgemeld. In `mailing_afmeldingen` staat alleen de hash, met bron en datum. Opruimen verwijdert de klantregel, de hash blijft, zodat een nieuwe import van hetzelfde adres wordt tegengehouden.

### Klanten, RDW en import (fase 2)

- De status wordt niet opgeslagen maar elke keer afgeleid in SQL. Een afmelding gaat altijd voor, daarna een lopende boeking. "Ingepland" wordt dus nooit vastgelegd: wordt de boeking geannuleerd of afgewezen, dan loopt de reeks gewoon verder.
- Dubbel is dezelfde dealer met hetzelfde kenteken. Hetzelfde e-mailadres bij een ander kenteken mag, met een waarschuwing.
- RDW: de bestaande koppeling, met een korte time-out. Niet elektrisch of onbekend geeft een waarschuwing, geen blokkade. Is de RDW niet bereikbaar, dan gaat alles gewoon door.
- Het RDW merk wordt via een uitbreidbare lijst (`shared/brandAliases.js`, bijvoorbeeld VW naar Volkswagen) aan onze merken gekoppeld. Bij een import met een ander merk dan de RDW kiest Oscar per regel.
- Import: plakken uit Excel of CSV (tab, puntkomma of komma), met of zonder kopregel, maximaal 1000 regels per keer. De RDW wordt in groepjes van 10 opgehaald. Importeren verstuurt nooit iets.
- Naamsplitsing: "de Vries, Jan", tussenvoegsels, hoofdletters ("JANSEN, Piet" wordt Piet Jansen) en initialen. Met alleen initialen blijft de voornaam leeg en wordt de aanhef "Beste klant". Typt Oscar een voornaam in, dan verdwijnen de initialen uit de achternaam.

### Templates (fase 3)

- Een merk zonder eigen tekst gebruikt de Standaard tekst. Terugzetten naar Standaard verwijdert de eigen tekst.
- Een onbekende variabele of een kapotte accolade kan niet worden opgeslagen. Tekst tussen vierkante haken kan wel worden opgeslagen, maar blokkeert het verzenden. De geldigheidszin stond eerst tussen haken; op verzoek van Oscar is dat sinds 2026-12-09 gewone tekst, zodat de standaardteksten direct verstuurd kunnen worden. `ensureMailingDefaults` haalt in opgeslagen teksten alleen de haken rond precies die oude zin weg.
- De uitnodiging opent met "Namens Evolve Mobility van harte gefeliciteerd met uw nieuwe {{auto}}." `{{auto}}` is merk plus model (het eigen model van de klant, anders het RDW-model), of alleen het merk als het model onbekend is. Opgeslagen teksten met de oude openingszin worden door `ensureMailingDefaults` bijgewerkt; andere tekst blijft gelijk.
- Klanten verwijderen (aanvinken, Verwijderen, of op het klantscherm) zet `verwijderd_op` (migratie 0006). Ze staan dan onder Recent verwijderd, krijgen geen mail en tellen nergens mee. Terugzetten kan 30 dagen; de reeks gaat dan verder waar hij was. Daarna verwijdert `purgeDeletedCustomers` ze definitief met hun verzendlog. Dat gebeurt bij de dagelijkse cron en bij het openen van de Mailing pagina of Recent verwijderd, dus ook zonder cron. Lijst verwijderen onder Opruimen blijft direct definitief.
- In het verzendscherm staat per merk een knop Wijzigen. Die past de uitnodiging aan vlak voor het versturen en slaat hem op als eigen tekst van dat merk, zodat de Standaard tekst voor andere merken niet verandert.
- Bij Templates zoekt een zoekveld op merk: merken die met de getypte letters beginnen komen bovenaan.
- Een testmail naar uzelf kan altijd, ook met haken, en gaat altijd naar het beheeradres met [TEST] in het onderwerp.
- Het voorbeeld in het dashboard gebruikt dezelfde code als de echte mail (`shared/mailingTemplate.js`), met de gegevens van de eerste klant van dat merk of anders voorbeeldgegevens.

### Verzendlogica en cron (fase 4)

- **Alleen productie mailt klanten.** Overal waar `VERCEL_ENV` niet `production` is, gaat een mailingmail naar `ADMIN_EMAIL` met [TEST] in het onderwerp (of naar een bestand).
- **Een preview verwerkt nooit.** Preview en live delen de database. Zou een preview de wachtrij verwerken, dan zouden echte klanten als "verstuurd" worden gemarkeerd terwijl de mail naar het beheeradres ging. Op een preview kunt u wel klanten beheren en testmails naar uzelf sturen.
- **Uitnodigingen gaan direct.** Na Verzenden worden ze meteen verwerkt, tot het maximum per dag. Wat overblijft gaat mee met de volgende ronde. Herinneringen gaan via de dagelijkse cron of via Nu verwerken.
- **Nooit dubbel.** Claimen gebeurt in een transactie met een advisory lock en `FOR UPDATE SKIP LOCKED`. Unieke indexen staan maar één verzending per klant per stap toe, en één per adres per dag. Elke verzending heeft een vaste idempotency key (`mailing-<id>`) voor Resend. Getest met tien gelijktijdige rondes.
- **Geen antwoord van Resend** (time-out, netwerkfout of 5xx): de verzending blijft "bezig" en wordt na minstens 10 minuten opnieuw geprobeerd met dezelfde sleutel, dus zonder tweede mail. Na 23 uur (de sleutel is 24 uur geldig) wordt hij "onbekend" en telt als verstuurd. Een gemiste herinnering is beter dan een dubbele.
- **Weigering van Resend:**
  - 422 betekent dat het adres niet bruikbaar is: de klant krijgt "E-mail onbruikbaar".
  - 401, 403 en 429 wijzen op de sleutel, het domein of de limiet: de ronde stopt en de rest wacht op de volgende ronde.
  - Drie weigeringen op rij stoppen de ronde ook. De "onbruikbaar" markeringen uit die reeks worden dan teruggedraaid, omdat de oorzaak waarschijnlijk niet bij de adressen ligt.
  - Een mislukte klant wordt pas in de volgende ronde opnieuw geprobeerd, zodat één klant nooit een hele ronde kan opmaken.
- **Hercontrole vlak voor elke mail:** pauze, afgemeld, gestopt, ingepland en of de stap nog klopt. Bij pauze stopt de ronde direct. Of de template bruikbaar is en of de stap aan staat, wordt bij het claimen gecontroleerd, een paar seconden eerder, en de tekst wordt op dat moment vastgelegd.
- **Volgorde:** eerst uitnodigingen, dan herinneringen. Per ronde gaan maximaal 10 mails tegelijk, met een tijdsbudget: 45 seconden voor de cron en 20 voor de knoppen. Vercel geeft de functie 60 seconden.
- **Planning:** een herinnering is de Nederlandse datum van de vorige mail plus het aantal dagen, op de verzendtijd (standaard 10:00). Met "Alleen op werkdagen" schuift een herinnering uit het weekend naar maandag, en de cron slaat zaterdag en zondag over.
- **Gewijzigde instellingen** gelden voor herinneringen die nog niet zijn verstuurd: die worden opnieuw gepland vanaf de laatst verstuurde mail. Uitnodigingen in de wachtrij en afgelopen reeksen veranderen niet.
- **Cron:** `vercel.json` plant `/api/mailing/cron` dagelijks om `0 9 * * *` (UTC). Dat is 10:00 in de winter en 11:00 in de zomer, dus altijd op of na de verzendtijd van 10:00. Hobby draait een cron hoogstens een keer per dag, ergens binnen dat uur. Zonder geldige `CRON_SECRET` weigert de route met 401.
- **Vaker laten draaien:** met een Vercel Pro abonnement kan het schema in `vercel.json` bijvoorbeeld `0 8-16 * * 1-5` worden (elk uur op werkdagen). Meer is niet nodig: de logica is veilig bij elke frequentie. Zonder Pro kan een externe dienst (zoals cron-job.org) `/api/mailing/cron` aanroepen met de header `Authorization: Bearer <CRON_SECRET>`. Tot die tijd kan Oscar ook op Nu verwerken klikken.
- **Geen tracking:** geen open- of kliktracking en geen verkorte links. De knop gaat direct naar `/datuminplannen/<code>`.
- **Afzender:** `Evolve Mobility <training@mail.evolvemobility.nl>`, antwoorden naar `info@evolvemobility.nl`. Beide staan op één plek: `shared/config.js`.
- **Testklok:** `createApp` weigert een ingespoten klok of extra routes als `VERCEL_ENV=production`. De klok bestaat alleen in de lokale testserver (`node scripts/dev-api.mjs --test`).

### Verzenden, statussen en log (fase 5)

- Selecteren met vinkjes of "Alles in deze filter". Het bevestigingsvenster toont het aantal, wie wordt overgeslagen en waarom, de template per merk, een voorbeeld en hoe het maximum per dag de mails verdeelt. Testmail naar uzelf kan vanuit hetzelfde venster.
- Alleen klanten met status Nieuw worden in de wachtrij gezet. Een dubbele klik of een tweede keer versturen doet niets extra.
- Het verzendlog toont de laatste 500 mails, met een filter op status en een CSV van alles.

### Afmelden, bounces en opruimen (fase 6)

- De afmeldpagina `/afmelden/<token>` staat op noindex. Openen verandert niets; alleen de knop meldt af (POST). Mailprogramma's gebruiken de one-click header, ook een POST.
- Een afmelding stopt alle klantregels met hetzelfde adres, bij elke dealer.
- Webhook: harde bounce of onderdrukt adres geeft "E-mail onbruikbaar". Een spammelding telt als afmelding. Een zachte bounce doet niets. Mails die naar het beheeradres zijn omgeleid, worden genegeerd.
- Opruimen (pagina Opruimen, met bevestiging): klanten zonder toevoeging, mail of afspraak in het gekozen aantal maanden (standaard 6), plus hun log. Daarnaast "Lijst verwijderen". Opruimen gebeurt nooit automatisch.
- De privacyverklaring heeft een nieuwe alinea, gemarkeerd als concepttekst.

### Koppeling met boekingen (fase 7)

- Ingepland: dezelfde dealer heeft een boeking met status te controleren of goedgekeurd, met hetzelfde kenteken of hetzelfde e-mailadres. Een match alleen op e-mailadres staat apart vermeld ("op e-mail").
- Sinds 2026-12-10, op verzoek van Oscar: een boeking waarvan het kenteken in de mailinglijst van dezelfde dealer staat, wordt direct goedgekeurd (gebeurtenis door "systeem", reden `kenteken_in_mailinglijst`). De klant krijgt dan geen zin "Wij controleren uw kenteken nog", en de melding aan Oscar heet "Nieuwe reservering (automatisch goedgekeurd)". De naam telt niet mee: het kenteken komt van de dealer. Een ander kenteken blijft in Te controleren, met "Kenteken staat niet in de mailinglijst van <dealer>. Controleer deze boeking." Klanten onder Recent verwijderd tellen niet mee.
- Sinds 2026-12-13: onder Recent verwijderd kunnen klanten ook met de hand definitief worden verwijderd (aanvinken, Definitief verwijderen, bevestigen). Dat kan alleen voor klanten die al onder Recent verwijderd staan, met hun verzendgeschiedenis, en is niet terug te draaien. Route: `POST /api/beheer/mailing/verwijderd/definitief`.
