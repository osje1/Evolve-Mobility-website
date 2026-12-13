# Portal: beslissingen

Keuzes die tijdens het bouwen zijn gemaakt, met de reden. Aanvullend op de antwoorden in `portal-plan.md`.

## Database
- **Eén migratie (0007) voor het hele portaal.** Alle tabellen in één keer, zodat de productiedatabase straks in één stap wordt bijgewerkt. Alles is toevoegend, op twee afgesproken punten na:
  - Een datum mag nu meerdere locaties hebben (antwoord 1a). De oude regel "één locatie per datum" is vervangen door "per dealer één locatie per datum" en "per locatie één rij per datum".
  - Een tijdslot kan meerdere klanten hebben als er meer trainers op de locatie staan (antwoord 2b). Elke boeking krijgt een plek (1, 2, ...); de database voorkomt dat dezelfde plek twee keer wordt geboekt. Bestaande boekingen krijgen plek 1, dus alles werkt zoals voorheen zolang er geen trainers zijn ingepland.
- **Letter via een databasereeks.** De letter (A tot Z, dan AA) komt uit een reeks die nooit terugloopt. Zo krijgen twee mensen nooit dezelfde letter, ook niet als ze tegelijk een account maken, en wordt een letter nooit opnieuw gebruikt. Een mislukte aanmelding kan wel een nummer overslaan; dat is bewust, liever een gat dan een dubbele letter.
- **Projectnummerteller per persoon per maand** met een enkele opdracht die ophoogt en het nieuwe nummer teruggeeft. Twee bevestigingen tegelijk krijgen daardoor nooit hetzelfde nummer, en een nummer van een geannuleerde dag wordt nooit opnieuw uitgegeven.
- **Bedragen in hele centen**, nooit kommagetallen.

## Accounts en beveiliging
- **Eigen sessiecookie voor het portaal** (`em_portal`, alleen geldig voor `/api/portal`), los van het dashboard. Een trainer kan daardoor nooit bij het dashboard en andersom.
- **Wachtwoorden met scrypt** (ingebouwd in Node, geen extra pakket), met een zware instelling. Bij een onbekend e-mailadres wordt even lang gerekend, zodat de reactietijd niet verraadt welke adressen bestaan.
- **Links met de token na het hekje** (`/portal/aanmelden#...`). Dat deel komt nooit in serverlogs of bij andere websites terecht. De token zelf wordt alleen als sleutel-hash opgeslagen; de uitnodiging daarnaast versleuteld, zodat het dashboard een open link opnieuw kan tonen.
- **Sessie 30 dagen na laatste gebruik**, en de verlenging wordt hooguit eens per uur opgeslagen om de database niet bij elke klik te belasten.
- **Wachtwoord vergeten** geeft altijd hetzelfde antwoord, ook bij een onbekend of geblokkeerd adres.
- **Blokkeren** logt direct overal uit, maakt de agendalink ongeldig en verwijdert pushabonnementen. Planningen, projectnummers, vergoedingen en presentie blijven bewaard.
- **Pogingen begrensd**: inloggen 20 per kwartier per IP en 10 per kwartier per e-mailadres, wachtwoord vergeten 3 per uur per adres, aanmelden 20 per uur per IP.

## App
- **Aparte pagina voor het portaal** (`portal/index.html`) met eigen scripts. Zo heeft het portaal straks een eigen manifest en service worker die alleen voor `/portal` gelden, en laadt de trainer niets van de rest van de site.
