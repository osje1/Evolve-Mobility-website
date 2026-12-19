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
- **App-icoon**: de E met de onderstreping uit het logo, uitgesneden op de breedte van de E, in #F2611A op de donkere basis. Gemaakt met `scripts/portal-icons.mjs` uit het echte logobestand, inclusief startschermen voor de gangbare iPhones en iPads.
- **Service worker op `/portal-sw.js`** (en niet in de map `/portal/`), zodat hij zowel `/portal` als alles daaronder bedient. Per versie wordt de complete app op de telefoon bewaard. Een nieuwe versie wacht tot de trainer op "Nieuwe versie beschikbaar. Tik om te vernieuwen." tikt; oude en nieuwe bestanden worden nooit gemengd. Alleen Latijnse lettertypebestanden worden vooraf bewaard.
- **Bewaren voor offline gebruik**: alleen het homescherm en het dagoverzicht van vandaag worden op de telefoon bewaard (antwoord 8), per account. Andere dagen nooit. Bij uitloggen, een verlopen sessie of een ander account op dezelfde telefoon wordt alles gewist.
- **Privacy in de backend**: de server stuurt per dag alleen de velden mee die volgens de termijn zichtbaar mogen zijn (volledig tot 7 dagen na de dag, daarna naam en aanwezigheid tot een maand, daarna niets). De lijst op het homescherm bevat nooit contactgegevens.
- **Uitleg beginscherm** verschijnt op telefoons en tablets zolang de app in de browser draait, met aparte stappen voor iPhone/iPad en Android, en blijft weg na "Sluiten".
- **WebKit-tests**: de portaltests draaien ook in WebKit (de motor van Safari) op iPhone-formaat en in Chromium op tabletformaat.

## Beschikbaarheid
- **Tot ruim een jaar vooruit** (400 dagen), en niet in het verleden. Zo blijft een herhaalregel overzichtelijk en kan niemand per ongeluk duizenden dagen aanmaken.
- **Intrekken van een ingeplande dag** wordt geweigerd, ook als de planning nog niet bevestigd is (anders zou Oscar een concept kunnen maken voor iemand die net heeft ingetrokken). De trainer ziet dan alleen de vraag contact op te nemen; een nog niet bevestigde planning blijft voor hem onzichtbaar. Bij een periode of herhaling worden de andere dagen wel ingetrokken en staat erbij welke niet.

## Dagweergave en inplannen
- **Instellingen per locatie in de dagweergave.** Tijdsloten, pauze en zichtbaarheid voor klanten pas je per locatie aan in de dagweergave. De bestaande agenda-editor blijft voor dagen met één locatie werken zoals voorheen (antwoord 4). Op een dag met meerdere locaties toont de agenda een lijst en de knop Dagweergave, omdat de oude editor maar één locatie kent.
- **Een locatie weghalen** kan alleen als er niemand is ingepland en er geen boekingen zijn. Zo verdwijnt er nooit ongemerkt een klant of trainer.
- **Inplannen is eerst een concept.** De trainer ziet niets en krijgt niets tot Oscar op Bevestigen klikt. Een concept weghalen gaat stil; een bevestigde planning annuleren stuurt direct een melding en een agenda-annulering.
- **Projectnummer bij bevestigen**, in de volgorde van bevestigen binnen de maand. Verplaatsen naar een andere locatie op dezelfde dag houdt het nummer. Een geannuleerd nummer blijft bewaard en wordt nooit opnieuw uitgegeven.
- **Vergoeding van € 0,00** vraagt bij bevestigen eerst "Vergoeding is € 0,00, klopt dat?", met de namen erbij.
- **Vergoeding achteraf aanpassen** kan ook voor dagen in het verleden; de trainer krijgt dan een melding. Zo'n melding krijgt nooit de vermelding "op korte termijn", want die geldt alleen voor dagen die nog moeten komen.
- **Overboekt** (meer klanten in een tijdslot dan bevestigde trainers, bijvoorbeeld na een annulering) wordt in de dagweergave als waarschuwing getoond; er wordt nooit automatisch een klant verplaatst of geannuleerd.

## Vergoedingen
- **Alleen bevestigde dagen tellen mee.** Concepten en geannuleerde dagen staan niet in Mijn vergoedingen, het dashboardoverzicht of de PDF. Oscar zelf komt er nooit in voor.
- **De opdrachtnemer komt altijd uit de sessie.** De route voor Mijn vergoedingen en de PDF negeert elk ander id in het verzoek, dus niemand kan de vergoedingen of projectnummers van een ander opvragen.
- **PDF met pdf-lib en de standaardlettertypen** (geen lettertypebestanden nodig op de server). Tekens die die lettertypen niet kennen, worden zonder accent geschreven (bijvoorbeeld Ł wordt L), zodat een naam de PDF nooit laat mislukken.
- **Logo in de PDF** is een donkere versie van het echte logo, gemaakt met `scripts/pdf-logo.mjs` en opgeslagen als JS-bestand. Zo neemt de Vercel-functie het altijd mee.
- **Zzp'ers zien "excl. btw"** bij elk bedrag en in de PDF (antwoord 9). Loondienst ziet alleen het bedrag.
- **Dashboard:** een pagina Vergoedingen (via Opdrachtnemers), met filters op maand en opdrachtnemer in het adres. Zo kan Oscar een gefilterde weergave bewaren of terugvinden.

## Agenda, herinnering en meldingen
- **De agendafeed toont ook de afgelopen 90 dagen.** Een gekoppelde agenda houdt zo de gewerkte dagen van de laatste maanden, zonder dat de feed elk jaar langer wordt.
- **De link werkt alleen voor een actieve opdrachtnemer.** Na blokkeren of na "Nieuwe link maken" geeft de oude link direct "niet gevonden". De link staat alleen als sleutel-hash en versleuteld in de database.
- **"Je agenda is gekoppeld"** verschijnt zodra een agenda de feed één keer heeft opgehaald. Het moment wordt hooguit eens per uur opgeslagen. Een nieuwe link zet dit terug, want de agenda moet dan opnieuw worden gekoppeld.
- **De dagelijkse taak draait om 16:00 UTC** (antwoord 14): 17:00 in de winter en 18:00 in de zomer. In één ronde worden eerst mislukte mails opnieuw verstuurd, daarna de herinneringen voor morgen, en daarna worden verlopen links opgeruimd. Het logboek voorkomt dubbele herinneringen, ook als de taak twee keer draait.
- **Een mislukte mail blijft zichtbaar op Home in het dashboard** (antwoord 15), met de knop "Nu opnieuw versturen". Een mislukte herinnering voor een dag die al voorbij is, wordt niet meer getoond of opnieuw verstuurd; die heeft geen zin meer.
- **Meldingen aanzetten** wordt pas gevraagd nadat de agenda is gekoppeld, op de pagina Agenda koppelen. Op een iPhone of iPad die de app nog niet op het beginscherm heeft, staat uitleg in plaats van een knop.
- **De agendalink wordt in één stap aangemaakt.** Opent een opdrachtnemer Agenda koppelen voor het eerst in twee tabbladen tegelijk, dan krijgen beide dezelfde link. Zonder dit kon het ene tabblad een link tonen die het andere al had vervangen.
- **Eén controle voor de geheime sleutel** van de dagelijkse taken (`server/lib/bearer.js`). De mailing en het portaal gebruiken dezelfde code; het gedrag van de mailing is niet veranderd.

## Presentie
- **De handtekening moet een echte PNG-afbeelding zijn.** De server controleert dit en weigert de rest, zodat een kapotte afbeelding nooit de PDF laat mislukken. Mocht het toch misgaan, dan staat er in de PDF "kon niet worden getoond" en wordt de PDF wel gemaakt.
- **Nog niet verstuurd (antwoord 8).** Registraties zonder verbinding worden op de telefoon bewaard, per account, en automatisch verstuurd zodra er weer verbinding is (en elke 30 seconden). Elke registratie heeft een eigen sleutel, dus opnieuw versturen geeft nooit een dubbele registratie. Het tijdstip van de telefoon wordt meegestuurd; de server accepteert dat alleen als het op de dag zelf ligt.
- **"Dag afronden"** kan vanaf de dag zelf. Het is geblokkeerd zolang er iets nog niet verstuurd is, en vooraf staat erbij welke klanten nog geen status hebben.
- **Oscar registreert of wijzigt in de dagweergave** (antwoord 7a), ook na "Dag afronden". De regel krijgt dan "aangepast door beheer", en in de PDF een sterretje met uitleg. Oscar kan een afgeronde dag ook weer openen.

## Presentie in het dashboard
- **Menu-item Presentie** in het dashboard, direct na Opdrachtnemers. Alleen afgeronde dagen staan erin, met filters op periode, dealer en trainer in het adres.
- **De PDF wordt in liggend formaat gemaakt**, zodat de handtekening per regel goed zichtbaar is. Telefoon, e-mail, vergoeding en projectnummer staan er nooit in.
- **Opruimen waarschuwt** (antwoord 20) als er afgeronde dagen in de op te ruimen periode zitten waarvan nog nooit een PDF is gedownload. Die controle is een aparte vraag aan de server, zodat het bestaande Opruimen precies hetzelfde blijft werken. Bij het opruimen van een boeking wordt ook de handtekening gewist; de status (aanwezig of niet) blijft bewaard, zonder naam.

## Authenticator en offline
- **Authenticator in Account**, niet verplicht. Instellen met een QR-code, een link die de app op dezelfde telefoon opent, of de sleutel met de hand. Activeren met een eerste code; uitzetten vraagt het wachtwoord. Daarna vraagt het inloggen na het wachtwoord om een code.
- **Uitloggen met registraties die nog niet verstuurd zijn** vraagt eerst of je zeker bent, want die registraties staan alleen op de telefoon en gaan bij uitloggen verloren. Standaardkeuze is "Niet uitloggen".

## Volgorde van de commits
- **E tot en met J staan in één commit.** De onderdelen delen dezelfde routebestanden (`server/routes/portal.js`, `server/routes/portalAdmin.js`) en meldingencode. Een losse commit per onderdeel zou tussenversies opleveren die niet werken of waarvan de tests niet slagen. In het commitbericht staat per onderdeel wat er is gebouwd.

## Demo-omgeving (tijdelijk)
- **Alle democode staat in `scripts/demo/`**, plus de optie `--demo` in `scripts/dev-api.mjs`. Bij het live zetten (stap 8a) gaan die map en die optie eruit; verder hoeft er niets te worden verwijderd. Een test controleert dat geen enkel bestand van de live site naar de democode verwijst.
- **Database `evolve_demo`** (antwoord 16). Het script weigert elke andere databasenaam. Om de database aan te maken is een verbinding met een andere database nodig; daarvoor wordt `evolve_test` gebruikt, nooit `neondb`.
- **Mails in de demo** worden alleen opgeslagen in `.mail-outbox/demo`. De sleutels voor de mailservice worden in het demoproces gewist, zodat er technisch geen mail naar buiten kan.
- **Demo-inloglinks** werken alleen als het verzoek binnenkomt op `localhost`, `127.0.0.1` of een adres uit het eigen thuisnetwerk (192.168.x.x, 10.x.x.x, 172.16 tot en met 172.31), op de database `evolve_demo`, en niet op Vercel. Zo opent Oscar ze ook op een telefoon in dezelfde wifi, bijvoorbeeld `http://192.168.68.105:5173/api/demo/portal`. Via de tunnel (Cloudflare) of een openbaar adres werken ze niet; daar log je in met het demowachtwoord. Wie in dezelfde wifi zit, kan de demo dus ook openen; er staan alleen verzonnen gegevens in.
- **Pushmeldingen in de demo** gebruiken eigen sleutels in `.demo/` (niet in git), los van de sleutels die straks op Vercel komen.
- **Fictieve klanten** hebben kentekens met een Q. Nederlandse kentekens bevatten nooit een Q, dus er kan geen echte auto bij horen.
- **Testen op de eigen telefoon** (antwoord 17) gaat met `scripts/demo/telefoon.sh`. Dat maakt een productiebuild (nodig voor de app op het beginscherm, offline werken en push), start die op poort 4173 en opent een tijdelijke Cloudflare-tunnel met een willekeurig https-adres op trycloudflare.com. Er is geen Cloudflare-account voor nodig en het kost niets. Achter de tunnel zit alleen de demodatabase. De demo-inloglinks werken via de tunnel niet; op de telefoon log je in met het demowachtwoord. Het adres stopt zodra het script stopt.

## Agenda en ingeplande dag (feedback Oscar, 14 december 2026)
- **"Beschikbaarheid" heet in het portaal nu "Agenda"**, in het menu onderaan, op Home en als titel. Het adres blijft `/portal/beschikbaarheid`, omdat `/portal/agenda` al de pagina Agenda koppelen is. De knop "Beschikbaarheid doorgeven" op Home (als er nog niets gepland is) houdt die naam, omdat hij precies zegt wat je daar doet.
- **Een oranje (ingeplande) dag opent die dag**: locatie, tijden, vergoeding, projectnummer en de klanten. Dat geldt ook voor ingeplande dagen die al voorbij zijn (iets lichter van kleur); daar gelden de bestaande privacyregels. Witte en groene dagen werken zoals voorheen. Intrekken van een ingeplande dag via Periode of Herhalend blijft geweigerd met het verzoek contact op te nemen.
- **"Terug" gaat naar de Agenda in dezelfde maand** als je de dag vanuit de Agenda opende; vanaf Home gaat hij naar Home.
- **De dag toont alle tijdsloten**, uit dezelfde instellingen als de klantpagina (pauze en uitgeschakelde tijdsloten in de dagweergave). Een tijdslot zonder klant toont "Er heeft zich nog niemand ingeschreven." (bij een voorbije dag "Niemand ingeschreven."). Een tijdslot dat in de dagweergave is uitgezet, toont "Dit tijdslot is gesloten voor inschrijving."; staat de locatie op die dag niet open voor klanten, dan zijn alle tijdsloten gesloten.
- **Bij meer trainers op een locatie** heeft elk tijdslot meer plekken (antwoord 2b). Is een tijdslot deels gevuld, dan staat er "Nog 1 plek vrij in dit tijdslot.", zodat de trainer ziet dat er nog iemand bij kan komen.
- **Altijd actueel**: de dag wordt bij elk openen van de server gehaald, opnieuw zodra je terugkomt in de app (vanuit een andere app of het vergrendelscherm), en door omlaag te trekken, net als op Home. Een boeking via de klantlink staat daardoor direct bij de trainer en in het dashboard; dezelfde telling bepaalt hoeveel klanten per tijdslot kunnen boeken.

## Dag beheren in de Agenda (feedback Oscar, 14 december 2026)
- **De strook rechts in de Agenda is nu de plek om een dag te beheren.** De oude editor ("Waar bent u deze dag?") en de lijst "Afspraken deze dag", waarin de klanten van meerdere vestigingen door elkaar stonden, zijn vervallen.
- **Lege dag**: de vraag "Waar wilt u beschikbaarheid openzetten?". Eerst de dealers; een dealer klapt open naar zijn vestigingen (met één vestiging is die meteen gekozen). Bij meer dan vijf dealers staat er een zoekveld boven. Dealers die die dag al op de agenda staan, staan er niet tussen (per dealer één vestiging per dag).
- **Daarna "Opdrachtnemer selecteren"**: alleen opdrachtnemers die die dag in hun portaal beschikbaar zijn en nog nergens staan ingepland, plus Oscar zelf. De standaardvergoeding staat ingevuld en kan worden aangepast. "Nog niemand" mag ook; dan heet de knop "Openzetten zonder opdrachtnemer".
- **Bevestigen stuurt direct**: Bevestigen zet de vestiging open, plant de opdrachtnemer in en bevestigt meteen, zodat die direct de mail en het agenda-item krijgt. Bij een vergoeding van € 0 komt eerst de bekende vraag. Voor Oscar zelf gaat er geen mail uit.
- **Per vestiging een kaart**: dealer, vestiging, de gekoppelde opdrachtnemers en "X/Y ingeschreven". Y is het aantal plekken: open tijdsloten maal het aantal mensen per tijdslot (bij twee trainers dus 12). Het pijltje klapt alle tijdsloten uit, met naam, kenteken en auto, of "Nog niemand ingeschreven" / "Gesloten".
- **In de uitgeklapte kaart** staan ook "Opdrachtnemer toevoegen", "Tijdsloten en zichtbaarheid" en "Dealer weghalen" of "Dag bij dealer annuleren" (zie hieronder). Vergoedingen aanpassen, verplaatsen, annuleren en presentie blijven in de Dagweergave.
- **Onderaan "Nog een vestiging inplannen"**, met dezelfde stappen.
- **Een andere vestiging op een dag zetten** gaat voortaan via Dealer weghalen en opnieuw inplannen, in plaats van de vestiging in de oude editor te wijzigen.
- **Klant openen en Terug**: een naam in een tijdslot opent de boeking; "Terug naar de dag" brengt Oscar naar dezelfde dag in de Agenda, met dezelfde kaart uitgeklapt.
- **Meerdere datums tegelijk** werkt zoals voorheen (met het merkfilter).

## Dagweergave in het dashboard (feedback Oscar, 14 december 2026)
- **Elke locatie is ingeklapt** als je een dag opent: je ziet de dealer, de vestiging, de telling (geboekt, vrije tijdsloten, klanten per tijdslot) en wie er is ingepland, met de status bevestigd of nog niet bevestigd. Waarschuwingen over te veel klanten in een tijdslot blijven altijd zichtbaar.
- **Uitklappen** gaat met de knop "Klanten en details tonen" (met het aantal klanten en een pijltje). Uitgeklapt staat alles wat er al was: tijdsloten en zichtbaarheid, vergoedingen, verplaatsen, iemand inplannen, dag afronden en de klantenlijst.
- **Een klant aanklikken opent de boeking** (het klantprofiel in het dashboard). Daar staat dan "Terug naar de dag" in plaats van "Naar alle boekingen", en die brengt je terug naar dezelfde dag met dezelfde locatie uitgeklapt.
- **Een vestiging inplannen gaat in de Dagweergave met dezelfde stappen als in de Agenda** (dealer, vestiging, opdrachtnemer, Bevestigen). Iemand inplannen bij een bestaande locatie in de Dagweergave blijft een concept tot Bevestigen onderaan.
- **Lukt het inplannen niet** (bijvoorbeeld omdat iemand net zijn beschikbaarheid heeft ingetrokken), dan blijft de locatie wel toegevoegd en staat de reden in de melding.

## Live zetten (14 december 2026)
- **Democode verwijderd** (keuze Oscar): `scripts/demo`, de optie `--demo` in `scripts/dev-api.mjs` en de demotest. De database `evolve_demo` is niet verwijderd; die staat los van de site.
- **Back-up vóór de migratie** (keuze Oscar): een volledige kopie van neondb in de nieuwe database `neondb_backup_20261214` in hetzelfde Neon-project (schema via migraties 0000 tot en met 0006, alle rijen en reekstellers, aantallen per tabel gecontroleerd). Eerst als generale repetitie gedaan op `evolve_proef`.
- **Volgorde**: back-up, dan migratie 0007 op neondb, dan pas de code naar main. Omgekeerd zou het boeken door klanten breken, omdat de nieuwe code de nieuwe tabellen gebruikt.
- **`evolve_proef` staat ook op 0007**, zodat de lokale proefomgeving bij de code past.
- **Pushmeldingen** staan live nog uit tot de VAPID-sleutels in Vercel staan (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). Zonder die sleutels slaat de site push stil over; mail en agenda werken gewoon.

## Dag bij een dealer annuleren (wens Oscar, 19 december 2026)
- **Eén knop per dealerkaart**, in de Agenda (uitgeklapte kaart) en in de Dagweergave, voor elke dag vanaf vandaag. Zijn er klanten of bevestigde mensen, dan heet hij "Dag bij {dealer} annuleren"; anders "Dealer weghalen" (een dealer die per ongeluk is toegevoegd).
- **Eerst een venster** dat precies zegt wat er gebeurt: welke klanten een annuleringsmail krijgen (met tijd en naam), welke opdrachtnemers een mail krijgen dat de dag niet doorgaat, en dat klanten van die dealer de datum daarna niet meer kunnen kiezen. Zonder klanten en bevestigde opdrachtnemers staat er "Er gaat geen mail uit."
- **Klanten** (te controleren en goedgekeurd) krijgen de bestaande mail "Uw afspraak is geannuleerd", met een optionele toelichting die Oscar in het venster kan typen. De boeking blijft in Boekingen staan met de status geannuleerd en een regel in de historie.
- **Opdrachtnemers met een bevestigde planning** krijgen dezelfde annulering als bij losse annulering: mail "Geannuleerd: ..." met een agenda-item dat de afspraak weghaalt, plus push als die aanstaat. Het projectnummer blijft bewaard en wordt nooit opnieuw gebruikt. Concepten verdwijnen zonder bericht; Oscar zelf krijgt geen mail.
- **Alles in één keer**: de dag sluit, boekingen en planningen worden geannuleerd, daarna gaan de mails uit. Een mislukte mail laat de annulering niet mislukken: klantmails zijn opnieuw te versturen bij de boeking, berichten aan opdrachtnemers staan in de melding op Home en worden opnieuw geprobeerd.
- **Tussen de klantmails zit een korte pauze** (0,6 seconde), omdat Resend maar een paar mails per seconde toestaat.
- **Een klant die precies tijdens het annuleren boekt**, wacht tot de annulering klaar is en krijgt dan de melding dat de dag niet meer beschikbaar is (de boeking zet een lock op de dag).
- **Een dag die al is afgerond** (presentie) kan niet worden geannuleerd; eerst in de Dagweergave opnieuw openen. Een dag in het verleden ook niet.
