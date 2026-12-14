# Aannemer Monitor

Eenvoudige web-app om een aannemer en zijn werkers in Suriname te volgen: in- en uitklokken met GPS, per project, en een beheerpaneel met uren en kosten.

Zie **HANDLEIDING.md** voor de volledige gebruikershandleiding.

## Loonregels

Iedereen heeft een **dagloon voor 8 uur**. Per dag gaat **1 uur pauze** (eigen rekening) van de geklokte tijd af, alleen als iemand die dag meer dan 5 uur heeft geklokt. Kosten = betaalde uren × dagloon ÷ 8. Bij meerdere diensten op een dag wordt de pauze naar rato over de projecten verdeeld. Deze regels zijn aan te passen onder **Instellingen**.

| Categorie | Standaard dagloon |
|---|---|
| Hoofdaannemer (Urrel) | SRD 5.000 |
| Voorman | SRD 2.000 |
| Vakman | SRD 1.600 |
| Halfwas | SRD 1.250 |
| Handlanger | SRD 1.000 |
| Schilder | SRD 1.750 |

Bij het aanmaken van een werker wordt het dagloon van zijn categorie voorgesteld; per persoon aan te passen. Categorieën en hun standaard dagloon beheer je onder **Instellingen → Categorieën**.

## Wat kan het?

**Werkers** (Voorman, Vakman, Halfwas, Handlanger, Schilder; zelf uit te breiden)
- Loggen in met gebruikersnaam + pincode op hun telefoon.
- Kiezen een project en drukken op **Start**. Tijd + GPS-locatie worden vastgelegd.
- Drukken op **Stoppen** als ze klaar zijn. Tijd + GPS-locatie worden opnieuw vastgelegd.
- Gaan ze dezelfde dag naar een ander project, dan kiezen ze dat project en drukken op **Wissel van project**: de lopende dienst wordt gestopt en er start direct een nieuwe. Ze kunnen ook gewoon stoppen en later opnieuw starten. Zo kunnen er meerdere diensten per dag zijn, elk op één project.
- Zonder GPS kan er niet gestart, gewisseld of gestopt worden.
- Kosten = betaalde uren (geklokt min pauze) × dagloon ÷ 8.

**Hoofdaannemer (Urrel)**
- Klokt eenmaal per dag in en uit (ook met GPS). Zijn kosten volgen dezelfde regel: betaalde uren × 5.000 ÷ 8.
- Na het stoppen vult hij in hoeveel van zijn eigen uren hij op elk project was (bijv. 3 uur Resort, 1 uur Dolly). Hij kan dat ook later doen; de app herinnert hem eraan.
- Zijn kosten van die dag worden naar verhouding van die uren over de projecten verdeeld.
- Zolang hij niets heeft ingevuld, gebruikt het overzicht voorlopig de verhouding van de werkersuren van die dag, met de bron "automatisch", zodat beheerders het zien en kunnen corrigeren.

**Beheerders** (de partijen die de aannemer gebruiken)
- Overzicht per periode en per project: betaalde uren per categorie, kosten werkers, uren en kosten aannemer, totaal.
- Dienstenlijst met start-/eindtijd, uren, kosten en een kaartlink naar de GPS-locatie van start en einde.
- Diensten corrigeren (vergeten uit te klokken, verkeerd project) of handmatig toevoegen. Zulke diensten krijgen het label "handmatig".
- Verdeling van het dagloon achteraf aanpassen.
- Gebruikers, daglonen, loonregels en projecten beheren. CSV-export (opent in Excel).

Alle tijden zijn in Surinaamse tijd (America/Paramaribo).

## Standaard accounts (eerste start)

| Rol      | Gebruikersnaam | Pincode |
|----------|----------------|---------|
| Beheerder | admin         | 1234 (of de waarde van `ADMIN_PIN`) |
| Hoofdaannemer (Urrel) | urrel | 0000 |

Wijzig beide pincodes meteen na de eerste keer inloggen (Instellingen / Gebruikers).
De vijf projecten (nr. 7, nr. 235, nr. 296, Resort, Dolly) staan er al in. Werkers voeg je toe onder **Gebruikers** zodra je hun namen hebt.

## Online zetten (aanbevolen: Railway)

GPS werkt in de browser alleen via **https**. Hostingdiensten zoals Railway regelen dat automatisch.

1. Maak een account op https://railway.app en een gratis GitHub-account.
2. Zet deze map in een GitHub-repository (of upload hem via de Railway CLI).
3. Railway: **New Project → Deploy from GitHub repo** → kies de repository. Railway herkent de Dockerfile.
4. Voeg een **Volume** toe: rechtsklik op een lege plek van het project-canvas → "Volume" → koppel aan de service → mount path `/data`. Daar staat de database, zodat gegevens bewaard blijven bij updates. (Railway weigert een `VOLUME`-regel in de Dockerfile; daarom staat die er niet in.)
5. Zet bij **Variables** eventueel `ADMIN_PIN` op een eigen pincode.
6. Bij **Settings → Networking → Generate Domain** krijg je een https-adres. Dat adres deel je met de aannemer en de werkers.

Elke andere host die een Docker-container met een permanente schijf kan draaien werkt ook (Fly.io, Render met disk, een eigen VPS met Docker).

### Eigen server / Docker

```bash
docker build -t aannemer-monitor .
docker run -d -p 3000:3000 -v aannemer-data:/data -e ADMIN_PIN=5678 aannemer-monitor
```

Zet er dan een reverse proxy met https voor (bijv. Caddy), anders geeft de telefoon geen GPS vrij.

### Lokaal uitproberen

```bash
npm install
npm start
```

Open http://localhost:3000. Op `localhost` staat de browser GPS wel toe zonder https.

## Op de telefoon

Open het adres in Chrome/Safari, en kies "Toevoegen aan beginscherm". Dan staat er een icoon "Uren" op de telefoon. Zet locatie (GPS) aan voor de browser.

## Instellingen

| Variabele  | Betekenis | Standaard |
|------------|-----------|-----------|
| `PORT`     | Poort waarop de app draait | 3000 |
| `DATA_DIR` | Map voor de database | `./data` (in Docker: `/data`) |
| `ADMIN_PIN`| Pincode van de eerste beheerder | 1234 |
| `START_PIN`| Startpincode van de werkers die bij de eerste start worden aangemaakt | 1111 |
| `TZ_LOCAL` | Tijdzone voor dagen en tijden | America/Paramaribo |

## Techniek

Node.js 22 (ingebouwde SQLite, geen externe database nodig), Express, en een enkele pagina met gewone HTML/JS. Geen frameworks, dus makkelijk aan te passen.

- `server.js` – API en kostenberekening
- `db.js` – database en standaardgegevens
- `public/` – de app voor telefoon en beheerders
