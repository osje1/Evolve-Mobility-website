Ik wil mijn site uitbreiden met een portal voor opdrachtnemers (zzp'ers en personeel die trainingen voor mij geven). Lees eerst de code, maak een plan en stel me AL je vragen in één keer. Na mijn antwoorden bouw je alles in één keer door, zelfstandig en zonder tussendoor te stoppen, tot er een werkende en zelf gecontroleerde demo klaarstaat (zie WERKWIJZE onderaan).

== CONTEXT ==
- Het beheerdashboard werkt goed. Ik gebruik dat als eigenaar en blijf dat doen. Ik gebruik de portal zelf niet.
- Het beheerdashboard mag NIET kapotgaan of anders gaan werken. Alles wat er nu is, blijft hetzelfde werken. Je bouwt erbij, je verbouwt niet.
- Zoek eerst uit hoe de site nu werkt: techniek, database, hoe inloggen werkt, hoe de agenda werkt, hoe klantboekingen zijn opgeslagen en hoe ze aan een dealer/locatie en tijd gekoppeld zijn, of er al iets is om mail te versturen, en hoe de site live wordt gezet.

== ROLLEN ==
- Eigenaar (ik): beheerdashboard, kan alles.
- Opdrachtnemer: eigen portal, ziet alleen wat hieronder staat. Kan NOOIT bij het beheerdashboard of bij gegevens van andere opdrachtnemers.

== 1. OPDRACHTNEMERS BEHEREN (in mijn dashboard) ==
- Nieuw onderdeel "Opdrachtnemers" in mijn dashboard.
- Ik maak een uitnodiging aan en krijg een unieke link die ik zelf kan delen (kopieerknop). De link werkt maar één keer en verloopt na 7 dagen.
- Overzicht van alle opdrachtnemers met status (uitgenodigd, actief, geblokkeerd), hun vaste letter (zie punt 10) en hun standaardvergoeding.
- Ik kan iemand blokkeren. Dan is die persoon direct overal uitgelogd, kan niet meer inloggen en zijn agendafeed werkt niet meer. Blokkeren is NIET verwijderen: ingeplande dagen uit het verleden, projectnummers, vergoedingen, presentielijsten en handtekeningen blijven bewaard.
- Ik kan iemand weer deblokkeren.

== 2. AANMELDEN EN INLOGGEN ==
- Via de unieke link vult de opdrachtnemer in: voornaam, achternaam, e-mailadres, telefoonnummer, wachtwoord (twee keer).
- Daarna inloggen met e-mail en wachtwoord.
- Wachtwoord vergeten via een resetlink per mail.
- Ingelogd blijven: een sessie blijft 30 dagen geldig en wordt bij elk gebruik verlengd. Wie 30 dagen niets doet, wordt uitgelogd. Geen andere automatische uitlog.
- Dit moet ook werken in de webapp op het homescherm (zie punt 12), op iPhone en Android. Let op: op iPhone heeft een webapp op het homescherm eigen opslag, los van Safari. Zorg dat iemand daar één keer inlogt en daarna ingelogd blijft.
- In instellingen: optioneel een authenticator-app (TOTP) koppelen. De code wordt alleen gevraagd bij het inloggen, niet bij elk bezoek.
- Gebruik bewezen en veilige oplossingen voor wachtwoorden en sessies. Verzin zelf geen beveiliging.

== 3. BESCHIKBAARHEID (in de portal) ==
- De opdrachtnemer ziet een agenda en zet beschikbaarheid open of dicht. Meer niet. Hij kiest GEEN locatie of dealer.
- Mogelijkheden:
  - één dag aanklikken
  - meerdere losse dagen selecteren
  - een periode (van datum tot datum)
  - herhalend: bijvoorbeeld "elke zaterdag", "elke vrijdag in juni", met een begin- en einddatum
- Beschikbaarheid is per hele dag. Denk je dat een tijdvak per dag nodig is, zet dat dan in je vragenronde.
- Beschikbaarheid intrekken kan, behalve voor een dag waarop hij al is ingepland. Dan ziet hij de melding dat hij contact met mij moet opnemen.

== 4. INPLANNEN (in mijn dashboard, agenda) ==
- Ik klik in mijn agenda op een dag. Die dag opent in een eigen dagweergave.
- In die dagweergave kan ik:
  - één of meer locaties (dealers) voor die dag toevoegen
  - per locatie zien welke opdrachtnemers die dag beschikbaar zijn
  - per locatie één of meer mensen inplannen, ook mezelf
  - per ingeplande opdrachtnemer de vergoeding voor die dag zien en aanpassen (zie punt 10)
- Regels:
  - een opdrachtnemer kan per dag op maar één locatie staan
  - wie al op een locatie staat, kan ik niet nog eens ergens anders inplannen die dag
  - ik kan alleen mensen inplannen die beschikbaar zijn (mezelf altijd)
- Pas als ik op "Bevestigen" klik, is de planning definitief, wordt het projectnummer aangemaakt en gaan de meldingen eruit (zie punt 5).
- Ik kan een planning ook weer wijzigen of annuleren. De opdrachtnemer krijgt dan direct een melding met de wijziging.
- VRAAG (in de vragenronde): als er twee of meer mensen op dezelfde locatie staan, hoe verdelen we de klanten?

== 5. AGENDA-SYNCHRONISATIE EN MELDINGEN ==
Doel: een opdrachtnemer mag NOOIT een dag vergeten omdat zijn eigen agenda niets toonde. Dit moet werken, ook als hij uitgelogd is uit de portal. Gebruik daarom drie lagen tegelijk:

A. Agenda-abonnement (verplicht, kern van deze functie)
- Elke opdrachtnemer heeft een persoonlijke agendafeed (iCalendar/.ics-abonnement) met al zijn ingeplande dagen.
- De feed werkt via een lange, geheime link en is NIET afhankelijk van inloggen in de portal. Uitgelogd zijn heeft geen invloed.
- In de portal onder "Agenda koppelen" een knop per agenda, met korte uitleg per stap:
  - Apple Agenda (iPhone, iPad, Mac): via een webcal-link, één tik.
  - Google Agenda: via de abonneerlink van Google.
  - Outlook: via de abonneerlink van Outlook.
  - Plus een kopieerknop voor de link, voor andere agenda's.
- Per ingeplande dag één agenda-item met: datum, begintijd (eerste klant) en eindtijd (laatste klant), locatie met volledig adres zodat navigatie werkt, en een link naar die dag in de portal.
- GEEN klantgegevens en GEEN vergoeding in de feed. Die staat op servers van Google, Apple of Microsoft.
- Gewijzigde dagen worden in de feed bijgewerkt, geannuleerde dagen verdwijnen. Gebruik vaste unieke ID's per agenda-item zodat agenda's bijwerken in plaats van dubbel tonen.
- Stel in de feed in dat agenda-apps zo vaak mogelijk verversen (bijvoorbeeld elk uur). Leg mij in de oplevering uit wat elke agenda-app hier in de praktijk mee doet.
- De opdrachtnemer kan zijn link vernieuwen (de oude link stopt dan met werken). Bij blokkeren stopt de link direct.
- Agenda-apps verversen een abonnement met vertraging, bij Google soms een halve dag of langer. Daarom zijn B en C ook verplicht.

B. Mail bij elke wijziging (directe melding)
- Na bevestigen, wijzigen of annuleren krijgt de opdrachtnemer direct een mail met: datum, locatie met adres, eerste afspraaktijd, projectnummer, vergoeding en een link naar de portal.
- In de mail zit een .ics-bijlage en een "Toevoegen aan Google Agenda"-link, voor wie geen abonnement heeft.
- Bij een wijziging binnen 48 uur voor de dag staat in de onderwerpregel duidelijk dat het om een wijziging op korte termijn gaat.

C. Herinnering de dag ervoor
- De dag voor een ingeplande dag, rond 18:00, krijgt de opdrachtnemer een herinnering per mail met locatie, adres en eerste afspraaktijd.
- Daarnaast een pushmelding via de webapp als hij die heeft toegestaan (zie punt 12). Op iPhone werkt dit alleen als de webapp op het homescherm staat.
- Vertrouw NIET op herinneringen in de agendafeed zelf, Google negeert die bij abonnementen.

- Gebruik de mailoplossing die er al is. Is die er niet, zet dan in de vragenronde welke je voorstelt en wat het kost.
- Zie je een betere oplossing voor de agenda-synchronisatie, zet dat dan in de vragenronde. Bouw een directe koppeling met Google- of Microsoft-accounts (OAuth) NIET zonder mijn akkoord.

== 6. HOMESCHERM (DASHBOARD) VAN DE PORTAL ==
- Na inloggen komt de opdrachtnemer op zijn homescherm. Dat is één doorlopende pagina met van boven naar beneden:
  1. VANDAAG: alleen als hij vandaag is ingepland. Locatie met adres (aanklikbaar voor navigatie), projectnummer, vergoeding en direct zijn klanten van vandaag op volgorde van tijd, met per klant de status (nog open, aanwezig, niet aanwezig). Tikken op een klant opent de presentieregistratie (zie punt 8). Is hij vandaag niet ingepland, dan valt dit blok helemaal weg en begint de pagina met Vooruitblik.
  2. VOORUITBLIK: alle komende dagen waarop hij is ingepland, met per dag datum, locatie, projectnummer, vergoeding en aantal klanten dat al is ingeschreven. Tikken op een dag opent die dag met de klanten die zich tot nu toe hebben ingeschreven.
  3. VERLEDEN: de dagen waarop hij is ingepland geweest, tot maximaal één maand terug. Per dag datum, locatie, projectnummer, vergoeding en het aantal aanwezig en niet aanwezig. Tikken opent die dag.
- Lege situaties netjes afhandelen, bijvoorbeeld "Je bent nog niet ingepland" met een knop naar beschikbaarheid.
- Zolang hij nog geen agenda-abonnement heeft gekoppeld, staat bovenaan een duidelijke melding met een knop naar "Agenda koppelen". Die kan hij wegklikken.
- Beschikbaarheid, Mijn vergoedingen, agenda koppelen en instellingen zijn vanaf het homescherm met één tik bereikbaar.

== 7. KLANTGEGEVENS EN PRIVACY ==
- Op een dag waarop hij is ingepland ziet hij per klant: tijd, voornaam, achternaam, kenteken, telefoonnummer, e-mailadres en alles wat de klant bij het boeken heeft ingevuld.
- Telefoonnummer is aanklikbaar om direct te bellen.
- Hij ziet ALLEEN klanten van dagen en locaties waarop hij is ingepland.
- Volledige klantgegevens zijn zichtbaar vanaf de bevestigde planning tot 7 dagen na de dag.
- Daarna, in Verleden (tot één maand terug), ziet hij alleen nog naam van de klant en status. Geen telefoonnummer, e-mail of kenteken.
- Ouder dan één maand ziet hij geen klantgegevens meer. Zijn eigen projectnummers en vergoedingen blijven wel altijd zichtbaar in Mijn vergoedingen (zie punt 10).
- Controleer dit in de backend, niet alleen in de weergave.

== 8. PRESENTIE EN HANDTEKENING ==
- De opdrachtnemer tikt in zijn dagoverzicht op een klant om de aanwezigheid te registreren.
- Eerste scherm: de vraag "Aanwezig?" met twee grote knoppen: Ja en Nee.
  - Nee: de klant krijgt direct de status "Niet aanwezig" en hij is terug in het dagoverzicht. Geen extra schermen, geen handtekening.
  - Ja: het handtekeningscherm opent. De klant zet met de vinger een handtekening op het scherm van de telefoon. Daarbij staan de naam van de klant en de datum. Na opslaan krijgt de klant de status "Aanwezig" en is hij terug in het dagoverzicht.
- Volgorde en tijd zijn vrij: elke klant van die dag kan op elk moment van die dag worden geregistreerd, ook vóór zijn tijdslot begint. Klanten wisselen soms onderling van tijd of vallen in voor iemand die uitvalt. Dat hoeft NIET in de agenda te worden aangepast. Er zit dus GEEN blokkade op tijd of volgorde.
- Sla bij elke registratie het werkelijke tijdstip op, naast het geplande tijdslot.
- Een handtekening kan na het opslaan niet meer worden gewijzigd door de opdrachtnemer. Ik kan dat wel, met een vermelding dat het is aangepast.
- Een "Niet aanwezig" kan de opdrachtnemer tot "Dag afronden" nog omzetten naar Ja (voor als de klant toch nog komt). Dan volgt alsnog het handtekeningscherm.
- Het dagoverzicht laat per klant duidelijk de status zien: nog open, aanwezig (met vinkje) of niet aanwezig.
- Het handtekeningveld moet goed werken op iPhone, Android en iPad, ook met het scherm rechtop. Scrollen of inzoomen van de pagina mag niet gebeuren tijdens het tekenen.
- Aan het eind van de dag klikt de opdrachtnemer op "Dag afronden". Klanten zonder status ziet hij dan als waarschuwing. Na "Dag afronden" kan hij niets meer wijzigen. Ik kan dat wel.
- VRAAG (in de vragenronde): in een showroom of parkeergarage is het bereik soms slecht. Mijn voorstel: de planning van vandaag blijft zichtbaar zonder internet, en een registratie of handtekening zonder internet wordt op de telefoon bewaard en automatisch verstuurd zodra er weer verbinding is, met een duidelijke melding "nog niet verstuurd". Leg uit hoeveel extra werk en risico dit geeft, zodat ik kan kiezen of je het bouwt.

== 9. PRESENTIE IN MIJN DASHBOARD ==
- Na "Dag afronden" staat het presentierapport van die dag in mijn dashboard. Geen mail.
- Zichtbaar op twee plekken: in de dagweergave van de agenda, en in een nieuw onderdeel "Presentie".
- In "Presentie" kan ik filteren op datum of periode, op locatie/dealer en op opdrachtnemer.
- Knop "Download PDF" voor de gefilterde selectie. Ik gebruik deze PDF als bijlage bij mijn factuur aan de dealer, dus filteren op één dealer en een periode is het belangrijkste.
- PDF-inhoud per regel: datum, tijdstip van registratie, locatie, naam klant, kenteken, naam trainer, status en handtekening. Bovenaan mijn logo, de dealer, de periode en het totaal aantal aanwezige klanten. GEEN telefoonnummers, e-mailadressen, vergoedingen of projectnummers van opdrachtnemers in deze PDF.
- Opmaak in de stijl van de site.

== 10. VERGOEDING EN PROJECTNUMMER ==
Doel: de opdrachtnemer ziet per ingeplande dag wat hij verdient en met welk projectnummer hij die dag bij mij factureert.

A. Vaste letter per opdrachtnemer
- Elke opdrachtnemer krijgt bij het aanmelden automatisch een vaste letter, in volgorde van aanmelden: de eerste A, de tweede B, enzovoort. Na Z volgen AA, AB, AC enzovoort.
- Een letter verandert nooit en wordt NOOIT opnieuw uitgedeeld, ook niet als iemand is geblokkeerd.
- De letter staat in mijn overzicht van opdrachtnemers.

B. Projectnummer
- Opbouw: [letter][maand, 2 cijfers][volgnummer werkdag in die maand voor die opdrachtnemer, 2 cijfers][jaar, 4 cijfers].
- Voorbeelden:
  - werkdag 1 in april 2027 voor opdrachtnemer B: B04012027
  - werkdag 2 in oktober 2027 voor opdrachtnemer A: A10022027
- Het projectnummer wordt automatisch aangemaakt op het moment dat ik een planning bevestig. Niet eerder.
- Het volgnummer telt per opdrachtnemer per maand op in de volgorde waarin ik bevestig, niet op datum. Een eenmaal gegeven projectnummer verandert NOOIT meer.
- Wordt een geplande dag geannuleerd, dan vervalt dat projectnummer en wordt het nooit opnieuw gebruikt. Gaten in de nummering zijn dus normaal.
- Verplaats ik een opdrachtnemer naar een andere locatie op dezelfde dag, dan blijft het projectnummer hetzelfde. Verplaats ik hem naar een andere datum, dan is dat een annulering plus een nieuwe planning met een nieuw projectnummer.
- Elk projectnummer is uniek in het hele systeem. Bewaak dit in de database.
- Ik plan mezelf soms ook in. Ik krijg GEEN letter, GEEN projectnummer en GEEN vergoeding.

C. Vergoeding
- Elke opdrachtnemer heeft een standaardvergoeding per dag. Die staat bij aanmaken op €0,00. Ik vul het bedrag zelf in. Verzin GEEN bedragen in het echte systeem.
- Ik kan de standaardvergoeding aanpassen in het profiel van de opdrachtnemer in mijn dashboard.
- Bij inplannen wordt de vergoeding voor die dag automatisch ingevuld met zijn standaardvergoeding. Ik kan het bedrag voor die ene dag aanpassen, bijvoorbeeld voor een halve dag.
- Naast het bedrag bij inplannen staat een vinkje "Maak dit de standaardvergoeding van [naam]". Aangevinkt wordt het bedrag zijn nieuwe standaard voor toekomstige planningen.
- Een gewijzigde standaard verandert NIETS aan dagen die al zijn ingepland.
- Ik kan de vergoeding van een geplande of gewerkte dag later nog aanpassen. De opdrachtnemer krijgt dan een melding.
- Is de vergoeding €0,00 als ik op Bevestigen klik, dan vraagt het systeem: "Vergoeding is €0,00, klopt dat?"
- Bedragen in euro met komma als decimaalteken (bijvoorbeeld € 320,00). Reken met hele centen, nooit met kommagetallen.

D. Wat de opdrachtnemer ziet
- Bij elke ingeplande en gewerkte dag: "Vergoeding: € ..." en "Projectnummer: ...", met een kopieerknop voor het projectnummer.
- Een pagina "Mijn vergoedingen" met per maand een lijst van zijn dagen: datum, locatie, projectnummer, vergoeding en het totaal van die maand. Zo kan hij zijn factuur aan mij makkelijk opstellen.
- Op die pagina een knop om het maandoverzicht te downloaden als PDF.
- Hij ziet ALLEEN zijn eigen vergoedingen en projectnummers. Controleer dit in de backend.

E. Wat ik zie in mijn dashboard
- Per opdrachtnemer per maand: alle dagen met projectnummer, locatie, vergoeding en het totaal. Zo kan ik zijn factuur aan mij controleren.
- Filteren op maand en op opdrachtnemer.

F. VRAGEN (in de vragenronde):
- Is de vergoeding inclusief of exclusief btw? Zzp'ers rekenen meestal btw bovenop hun tarief, personeel niet.
- Krijgen opdrachtnemers een kilometervergoeding? Zo ja: een vast bedrag per km dat ik per opdrachtnemer instel, en het aantal km per locatie?
- Moet een opdrachtnemer (zzp of loondienst) een vlag krijgen, zodat ik dat onderscheid kan maken?

== 11. SNELHEID EN KWALITEIT VAN DE WEBAPP ==
De portal moet voelen als een goede, snelle app. Concreet:
- Snelheid:
  - Lighthouse op mobiel: Performance, Accessibility en Best Practices allemaal minimaal 90.
  - Homescherm zichtbaar binnen 2 seconden op een gemiddelde telefoon met 4G.
  - Na de eerste keer laden opent de app vrijwel direct (slim cachen van de app zelf).
  - Alleen laden wat nodig is per scherm. Geen zware bibliotheken voor kleine dingen.
- Gevoel:
  - Tijdens het laden een skelet van de pagina, geen leeg scherm of draaiend rondje.
  - Knoppen reageren direct op een tik (zichtbare reactie), ook als het opslaan nog bezig is.
  - Naar beneden trekken om te verversen op het homescherm.
  - Terugknop en veeggebaren werken zoals mensen verwachten.
- Betrouwbaarheid:
  - Duidelijke foutmeldingen in gewone taal, met wat de gebruiker kan doen. Nooit technische foutcodes.
  - Melding als er geen internet is, en een nette pagina in plaats van een browserfout.
  - Komt er een nieuwe versie van de app, dan wordt die automatisch geladen of verschijnt er een melding "Nieuwe versie, tik om te vernieuwen". Nooit een kapotte mix van oud en nieuw.
  - Niets mag dubbel worden opgeslagen als iemand twee keer tikt.
- Toegankelijkheid: goed leesbaar contrast, werkt met grotere tekst op de telefoon, knoppen met duidelijke labels.

== 12. WEBAPP OP HET HOMESCHERM ==
- De portal moet als webapp (PWA) op het homescherm te zetten zijn, met een eigen icoon en naam, en openen zonder adresbalk, als een echte app.
- Moet vlekkeloos werken op iPhone (Safari), Android (Chrome) en iPad.
- Zorg voor: manifest, app-iconen in alle benodigde formaten (ook voor iPhone), een passende kleur voor de statusbalk en een startscherm.
- iPhone toont geen automatische installatieknop. Laat daarom bij de eerste keer inloggen op een telefoon een korte uitleg zien: hoe je de app op je homescherm zet op iPhone en op Android. Die melding kan weggeklikt worden en komt dan niet meer terug.
- Pushmeldingen: vraag pas toestemming op een logisch moment (bijvoorbeeld na het koppelen van de agenda), niet direct bij de eerste keer openen. Gebruik ze alleen voor: ingepland, wijziging, annulering, gewijzigde vergoeding en de herinnering van de dag ervoor.
- Houd rekening met de notch en de balk onderaan op iPhone (safe areas), zodat er niets achter valt.
- Invoervelden minimaal 16px tekst, zodat iPhone niet automatisch inzoomt.

== 13. ONTWERP ==
- De portal krijgt dezelfde stijl als de site.
- Mobile-first: opdrachtnemers gebruiken dit vooral op de telefoon in een showroom of auto. Grote knoppen (minimaal 44 bij 44 pixels), weinig tekst, snel.
- Moet er ook fantastisch uitzien op een iPad en een laptop. Op grotere schermen mag de ruimte beter benut worden, maar de werking blijft gelijk.
- Test op deze breedtes: 375 en 390 (telefoon), 768 en 1024 (iPad), 1440 (laptop).
- Alle teksten in het Nederlands.

== 14. DEMO-OMGEVING (LOKAAL, TIJDELIJK) ==
Als alles gebouwd is, wil ik het lokaal kunnen bekijken en testen met voorbeelddata.
- VEILIGHEID: de demo draait op een LOKALE of aparte testdatabase. Raak de echte (productie)database NOOIT aan, niet om te lezen en niet om te schrijven. Zet in de vragenronde hoe je dat regelt.
- Vul de demo met fictieve voorbeelddata (geen echte namen, kentekens of telefoonnummers):
  - 3 opdrachtnemers (letters A, B en C), één daarvan geblokkeerd
  - voor opdrachtnemer A: vandaag een ingeplande dag met 6 klanten (2 aanwezig met handtekening, 1 niet aanwezig, 3 nog open), 3 dagen in Vooruitblik, 3 dagen in Verleden waarvan één ouder dan 7 dagen (om de privacyregel te zien)
  - één dag in de komende week met 2 locaties en meerdere opdrachtnemers ingepland
  - beschikbaarheid open voor de komende weken, ook een herhalende (bijvoorbeeld elke zaterdag)
  - fictieve vergoedingen en projectnummers volgens de regels uit punt 10, plus een afgeronde dag met presentierapport
- Maak twee demo-inloglinks die mij direct binnenlaten zonder wachtwoord:
  - één die mij direct in de portal brengt als opdrachtnemer A
  - één die mij direct in het beheerdashboard brengt, met dezelfde demodata
- Deze demolinks en de demodata werken ALLEEN lokaal in ontwikkelmodus. Ze mogen technisch onmogelijk werken op de live site. Schrijf daar een test voor.
- Start de lokale server zelf en geef mij de werkende localhost-links.
- Leg ook uit hoe ik de portal op mijn eigen telefoon kan testen, inclusief de app op het homescherm zetten en pushmeldingen, zonder dat er echte gegevens worden geraakt. Kies de veiligste manier en zeg wat ervoor nodig is.

== WERKWIJZE ==
1. Sla deze volledige opdracht eerst letterlijk op in docs/portal-opdracht.md. Dat bestand is de bron voor alle volgende sessies. Wijzig het alleen als ik daar om vraag.
2. Lees de code en beschrijf in docs/portal-plan.md hoe het nu werkt en hoe je dit wilt bouwen (database, rollen, pagina's, beveiliging, agenda-synchronisatie, projectnummers, demo-omgeving).
3. VRAGENRONDE (het enige moment dat je stopt vóór de oplevering): zet AL je vragen in één genummerde lijst, in de chat en onderaan het plan. Dus ook de vragen die in deze opdracht met VRAAG zijn gemarkeerd. Geef bij elke vraag jouw advies, zodat ik snel kan kiezen. Verzin geen antwoorden. Wacht op mijn antwoorden en zet ze in docs/portal-plan.md.
4. BOUWEN: na mijn antwoorden bouw je ALLES in één keer door. Ik ben dan niet beschikbaar, dus werk volledig zelfstandig tot de oplevering. Volgorde:
   A. Opdrachtnemers, uitnodigen, aanmelden, inloggen, blokkeren, vaste letter
   B. Webapp-basis (PWA, iconen, homescherm-uitleg, snelheid) en het homescherm met Vandaag, Vooruitblik en Verleden
   C. Beschikbaarheid
   D. Dagweergave en inplannen in mijn agenda
   E. Vergoeding en projectnummer, Mijn vergoedingen en mijn overzicht per opdrachtnemer
   F. Agenda-abonnement, mail met .ics, herinnering de dag ervoor en pushmeldingen
   G. Klantgegevens in de portal
   H. Presentie en handtekening
   I. Presentie in mijn dashboard met PDF-export
   J. Authenticator, en offline werken als ik daarvoor heb gekozen
   K. Demo-omgeving (punt 14)
   - Werk op een aparte git-branch. Een commit per afgerond onderdeel. Alle tests moeten slagen voordat je aan het volgende onderdeel begint.
   - Houd in docs/portal-plan.md bij welke onderdelen af zijn, zodat een nieuwe sessie precies weet waar je bent.
   - Kom je iets tegen wat niet in deze opdracht staat: kies de meest logische oplossing, schrijf je keuze met reden op in docs/portal-beslissingen.md en ga door.
   - Stop ALLEEN tussendoor als: bestaande functionaliteit kapot zou gaan, echte gegevens in gevaar komen, of iets geld kost. Leg dan uit wat er speelt en wacht.
5. TESTS: schrijf tests voor in elk geval:
   - rechten: een opdrachtnemer kan nooit bij klanten, vergoedingen of projectnummers van een ander, of bij het beheer
   - de privacyregels uit punt 7 (7 dagen en één maand)
   - de regel van één locatie per persoon per dag
   - het verlopen van uitnodigingslinks en van sessies
   - presentie registreren op elk moment van de dag, ook vóór het tijdslot
   - de agendafeed: werkt zonder ingelogd te zijn, bevat geen klantgegevens en geen vergoeding, verwerkt wijzigingen en annuleringen, stopt bij blokkeren of een vernieuwde link
   - projectnummers: juiste opbouw (beide voorbeelden uit punt 10), uniek, veranderen nooit, worden na annulering nooit hergebruikt, letters na Z gaan verder met AA, letters worden nooit hergebruikt
   - vergoeding: standaard start op €0,00, een gewijzigde standaard verandert bestaande planningen niet, totalen per maand kloppen tot op de cent
   - demolinks werken niet buiten de lokale ontwikkelmodus
   - het bestaande beheerdashboard werkt nog precies zoals voorheen
6. CONTROLERONDE: als alles gebouwd is, doe je deze ronde en herhaal je die tot een volledige ronde niets meer oplevert (maximaal 5 rondes):
   a. Draai alle tests en een productie-build. Fouten los je op.
   b. Start de lokale server met de demodata en loop met Playwright elk scherm door, in WebKit (iPhone/Safari) en Chromium (Android), op 390, 768 en 1440 pixels breed. Maak screenshots en bekijk ze zelf kritisch: overlappende of afgebroken tekst, horizontaal scrollen, te kleine knoppen, rommelige uitlijning, lege of half geladen schermen, afwijkingen van de stijl van de site.
   c. Doorloop alle stappen als opdrachtnemer (inloggen, beschikbaarheid zetten, dag openen, klant aanwezig met handtekening, klant niet aanwezig, dag afronden, Mijn vergoedingen, Agenda koppelen) en als eigenaar (opdrachtnemer uitnodigen, inplannen op twee locaties, vergoeding aanpassen, bevestigen, presentie-PDF downloaden, opdrachtnemer blokkeren). Alles moet werken zonder foutmeldingen in de console.
   d. Vergelijk het resultaat punt voor punt met docs/portal-opdracht.md. Mist er iets, bouw het.
   e. Draai Lighthouse op mobiel. Onder de 90? Verbeteren.
   f. Wat je verbetert, voer je direct uit. Schrijf per ronde in docs/portal-plan.md wat je hebt gevonden en opgelost.
7. OPLEVERING: start de server, controleer dat beide demolinks werken en laat de server draaien. Geef mij dan in één bericht:
   - de twee werkende localhost-links (portal als opdrachtnemer A, en beheerdashboard)
   - wat er gebouwd is, in gewone taal
   - een testlijst: wat ik moet aanklikken om alles te controleren
   - de keuzes uit docs/portal-beslissingen.md
   - de Lighthouse-scores en screenshots van het homescherm, het dagoverzicht, het handtekeningscherm, "Agenda koppelen" en "Mijn vergoedingen"
   - hoe ik op mijn telefoon test (zie punt 14)
   - wat ik vóór livegang moet regelen (bijvoorbeeld instellingen of sleutels bij de hosting, mailinstellingen, databasewijzigingen)
   Wacht daarna op mijn feedback. Verwerk mijn feedback, doe opnieuw de controleronde en lever opnieuw op, tot ik akkoord geef.
8. LIVE ZETTEN: push NIETS naar GitHub voordat ik letterlijk zeg dat het goedgekeurd is en live mag. Dan:
   a. Verwijder de demo-omgeving volledig: demo-inloglinks, demodata, het script dat de demodata aanmaakt en alle demo-code. Controleer dat er niets van in de live versie terechtkomt.
   b. Raak de bestaande echte gegevens niet aan. Moet de echte database worden aangepast, zeg dan precies wat er gebeurt, adviseer me eerst een back-up te maken en wacht op mijn akkoord.
   c. Draai alle tests en een productie-build. Alles moet slagen.
   d. Voeg de branch samen met de hoofdbranch en push.
   e. Controleer daarna of de live site en het bestaande beheerdashboard werken, en meld mij het resultaat.
9. Raak geen bestaande functionaliteit aan zonder het eerst te vragen.
