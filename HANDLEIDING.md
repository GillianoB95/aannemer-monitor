# Aannemer Monitor – Handleiding

Urenregistratie met GPS voor de hoofdaannemer en zijn werkers in Suriname, verdeeld over meerdere projecten, met een beheerpaneel voor uren en kosten.

- **Code:** https://github.com/GillianoB95/aannemer-monitor
- **Hosting:** Railway (project `striking-respect`, service `aannemer-monitor`)
- **Adres van de app:** het `.up.railway.app`-adres dat je in Railway hebt aangemaakt onder Settings → Networking

---

## 1. Hoe het werkt in het kort

| Wie | Wat |
|---|---|
| **Werkers** (Voorman, Vakman, Halfwas, Handlanger, Schilder; zelf uit te breiden) | Loggen in op hun telefoon, kiezen een project, drukken op **Start**. Als ze klaar zijn drukken ze op **Stoppen**. Beide momenten leggen tijd en GPS-locatie vast. Ze kunnen dit meerdere keren per dag doen, of met **Wissel van project** direct naar een ander project. |
| **Hoofdaannemer (Urrel)** | Klokt zijn dag in en uit met GPS. Na het stoppen vult hij in hoeveel uur hij op elk project was. |
| **Beheerders** (de partijen) | Zien per periode en per project de uren en kosten, met kaartlinks naar de GPS-locaties. Beheren gebruikers, daglonen, projecten en loonregels. Kunnen diensten corrigeren en een CSV-export maken. |

### Loonregels

- Iedereen heeft een **dagloon voor 8 uur**.
- Per dag gaat **1 uur pauze** (eigen rekening) van de geklokte tijd af, alleen als iemand die dag meer dan 5 uur heeft geklokt.
- **Kosten = betaalde uren × dagloon ÷ 8.**
- Werkt iemand op twee projecten op een dag, dan wordt de pauze naar rato over die projecten verdeeld.
- De kosten van de hoofdaannemer worden over de projecten verdeeld naar verhouding van de uren die hij zelf per project opgeeft.
- Alle regels zijn aan te passen onder **Instellingen**. Daar beheer je ook de **categorieën**: toevoegen, hernoemen, standaard dagloon wijzigen of afsluiten.

| Categorie | Standaard dagloon |
|---|---|
| Hoofdaannemer (Urrel) | SRD 5.000 |
| Voorman | SRD 2.000 |
| Vakman | SRD 1.600 |
| Halfwas | SRD 1.250 |
| Handlanger | SRD 1.000 |
| Schilder | SRD 1.750 |

Projecten die er al in staan: nr. 7, nr. 235, nr. 296, Resort, Dolly.

---

## 2. Eerste keer inloggen (beheerder)

1. Open het adres van de app in je browser.
2. Log in met gebruikersnaam `admin` en de pincode die je in Railway als `ADMIN_PIN` hebt ingesteld (zonder die variabele: `1234`).
3. Ga naar **Gebruikers** en klik bij `Urrel` op **Wijzig**. Geef een nieuwe pincode op (standaard is `0000`).
4. Wil je je eigen pincode wijzigen: **Instellingen → Pincode wijzigen**.

---

## 3. Werkers toevoegen

De eerste werkers (Ali, Yohan, Chacour, Raoel, Jamall, Jur, Sumba, Timoty, Carlo, Opa) staan er al in. Hun gebruikersnaam is hun voornaam in kleine letters, hun startpincode is `1111`. Laat iedereen die bij de eerste keer inloggen wijzigen via **Pincode wijzigen**.

1. **Gebruikers** → onderaan **Nieuwe gebruiker**.
2. Vul in: naam, gebruikersnaam (kort, zonder spaties, bijv. `ramon`), pincode (4 tot 8 cijfers), rol **Werker**, categorie.
3. Het dagloon wordt automatisch ingevuld op basis van de categorie. Pas het aan als deze persoon een ander loon heeft.
4. Klik **Toevoegen**. Geef de gebruikersnaam en pincode aan de werker.

Een werker die vertrekt zet je op **inactief** (Wijzig → vinkje "Actief" uit). Zijn uren blijven bewaard; hij kan alleen niet meer inloggen.

Extra beheerder (bijvoorbeeld een andere partij): zelfde formulier, rol **Beheerder**.

---

## 4. Instructie voor werkers en Urrel (op de telefoon)

1. Open het adres van de app in Chrome (Android) of Safari (iPhone).
2. Zet **locatie (GPS) aan** als de browser erom vraagt. Zonder GPS kan er niet gestart of gestopt worden.
3. Kies in het browsermenu **"Toevoegen aan startscherm"**. Er komt dan een icoon "Uren" op de telefoon.
4. Log in met gebruikersnaam en pincode. Je blijft ingelogd.

**Werker:**
- Kies het project en druk op **▶ Start**.
- Ga je naar een ander project: kies het project onder "Naar een ander project?" en druk op **⇄ Wissel van project**.
- Klaar: druk op **■ Stoppen**.

**Urrel:**
- Druk op **▶ Start** bij aankomst en **■ Stoppen** als je klaar bent.
- Daarna verschijnt "Je uren van vandaag": vul per project in hoeveel uur je daar was. Je kunt op **Later** drukken; de app herinnert je eraan tot het is ingevuld.

Onder "Laatste diensten" ziet iedereen zijn eigen diensten van de afgelopen drie weken.

---

## 5. Beheerpaneel

**Overzicht**
- Kies een periode (Van / Tot en met) of gebruik "Deze maand", "Vorige maand", "Laatste 7 dagen". Filter eventueel op één project.
- Bovenaan: betaalde uren en kosten van werkers en aannemer, en het totaal.
- Tabel per project: betaalde uren per categorie, kosten werkers, uren en kosten aannemer, totaal.
- "Aannemer per dag": per dag hoe zijn uren en kosten over de projecten zijn verdeeld, en of hij dat zelf heeft ingevuld of dat het automatisch is (dan staat er "automatisch" of "niet toegewezen"). Met **Aanpassen** kun je het corrigeren.

**Diensten**
- Alle diensten in de periode met start, einde, geklokte en betaalde uren, dagloon, kosten en **kaart**-links naar de GPS-locatie van start en einde (opent Google Maps).
- Labels: "bezig" (nog niet gestopt), "handmatig" (door een beheerder aangepast of toegevoegd), waarschuwing bij diensten langer dan 14 uur of korter dan 6 minuten.
- **Wijzig**: tijden, project, dagloon of opmerking aanpassen. Vergeten uit te klokken? Vul hier de eindtijd in.
- **✕**: dienst verwijderen (met bevestiging).
- **Dienst handmatig toevoegen**: voor als iemand zijn telefoon niet bij zich had.
- **CSV export**: downloadt een bestand voor Excel met alle diensten, de verdeling van de aannemer en het overzicht per project.

**Gebruikers / Projecten / Instellingen**
- Projecten kun je toevoegen, hernoemen en afsluiten (afgesloten projecten zijn niet meer te kiezen, maar de uren blijven in de rapporten).
- Instellingen: valuta, uren per dagloon, pauzeregel, en het beheer van categorieën (toevoegen, hernoemen, standaard dagloon, afsluiten). Hernoemen werkt direct door bij de werkers; een afgesloten categorie is niet meer te kiezen, maar bestaande uren en werkers blijven bewaard.

Alle tijden zijn in Surinaamse tijd (America/Paramaribo).

---

## 6. Hoe het online staat (Railway)

Zo is het ingericht, voor als je het ooit opnieuw moet doen of wilt uitleggen:

1. De code staat in de GitHub-repository `GillianoB95/aannemer-monitor`.
2. In Railway is een project aangemaakt via **New Project → Deploy from GitHub repo**. Railway bouwt de app met de `Dockerfile` uit de repository.
3. Er is een **Volume** gekoppeld aan de service met mount path `/data`. Daar staat de database (`monitor.db`). Zonder dit volume zouden alle uren verdwijnen bij elke nieuwe build. (Een volume maak je via rechtsklik op het canvas → Volume, niet via de Dockerfile: Railway weigert de `VOLUME`-instructie.)
4. Variabele `ADMIN_PIN` bepaalt de pincode van de beheerder bij de allereerste start. Daarna wijzig je pincodes in de app zelf.
5. Onder **Settings → Networking → Generate Domain** is het https-adres aangemaakt (poort 3000). Https is nodig, anders geven telefoons geen GPS vrij.

**Updates:** elke wijziging die naar de `main`-branch op GitHub wordt gepusht, bouwt Railway automatisch opnieuw. De gegevens op het volume blijven staan.

**Kosten:** Railway Hobby-abonnement, ongeveer 5 dollar per maand inclusief gebruik voor een app van deze omvang.

---

## 7. Back-up en herstel

- De database is één bestand: `/data/monitor.db` op het Railway-volume.
- Maak regelmatig een **CSV-export** (Diensten → CSV export) voor de hele periode als extra back-up buiten Railway. Die bevat alle uren, kosten en GPS-coördinaten.
- Railway biedt onder het volume ook back-ups aan (klik op het volume-blokje → Backups).

---

## 8. Veelvoorkomende vragen

**Een werker krijgt "GPS is geweigerd".**
Locatie staat uit voor de browser. Android: Instellingen → Apps → Chrome → Machtigingen → Locatie → Toestaan. iPhone: Instellingen → Privacy → Locatievoorzieningen → Safari → Bij gebruik van de app. Daarna de pagina vernieuwen.

**Iemand is vergeten te stoppen.**
Beheerder: Diensten → bij die dienst **Wijzig** → eindtijd invullen. De dienst krijgt het label "handmatig".

**Iemand is op het verkeerde project gestart.**
Beheerder: Diensten → **Wijzig** → ander project kiezen.

**Pincode vergeten.**
Beheerder: Gebruikers → **Wijzig** → nieuwe pincode invullen.

**De "bron" bij de aannemer staat op "automatisch".**
Urrel heeft zijn uren voor die dag nog niet verdeeld. De app herinnert hem eraan op zijn scherm; een beheerder kan het ook zelf invullen via **Aanpassen**.

**Een nieuw dagloon geldt niet voor oude diensten.**
Klopt. Elke dienst bewaart het dagloon dat gold op het moment van stoppen. Oude diensten pas je per dienst aan via Wijzig.

**Te veel foute inlogpogingen.**
Na 8 foute pogingen wordt een telefoon 10 minuten geblokkeerd. Daarna gewoon opnieuw proberen.

---

## 9. Technische informatie

- Node.js 22 met ingebouwde SQLite, Express, en een enkele pagina met gewone HTML/JavaScript. Geen externe database en geen frameworks.
- Bestanden: `server.js` (API en kostenberekening), `db.js` (database en startgegevens), `public/` (de app zelf), `Dockerfile` (voor Railway).
- Omgevingsvariabelen: `PORT` (standaard 3000), `DATA_DIR` (standaard `./data`, in Docker `/data`), `ADMIN_PIN`, `START_PIN` (startpincode van vooraf aangemaakte werkers, standaard 1111), `TZ_LOCAL` (standaard `America/Paramaribo`).
- Lokaal draaien: `npm install` en daarna `npm start`, open http://localhost:3000.
