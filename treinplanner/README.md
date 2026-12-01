# Trein naar het LUMC

Kleine, mobile-first webapp die in één oogopslag laat zien welke trein je vanuit Alkmaar moet nemen om op tijd (standaard vóór 08:00) bij het LUMC in Leiden te zijn, plus alle opties die tussen 08:00 en 08:30 aankomen. Gebaseerd op de NS Reisinformatie API.

Stack: Vite + React + TypeScript. De API-proxy is een kleine Node-middleware die als Vite-plugin draait. Er is dus maar één proces en één commando nodig.

## Starten

Vereist: Node.js 20 of nieuwer.

```bash
cd treinplanner
npm install
cp .env.example .env      # vul daarna NS_API_KEY in
npm run dev               # http://localhost:5173 (ook bereikbaar op je lokale netwerk)
```

Zonder API-sleutel kun je de app bekijken met voorbeeldgegevens:

```bash
npm run demo
```

Overige commando's:

| Commando | Wat het doet |
| --- | --- |
| `npm test` | unit-tests (rekenlogica, NS-omzetting, proxy) |
| `npm run typecheck` | TypeScript-controle |
| `npm run build` en daarna `npm start` | productiebuild bouwen en serveren op poort 4173, inclusief proxy |

## API-sleutel instellen

1. Maak een account aan op de [NS API Portal](https://apiportal.ns.nl).
2. Abonneer je op het product **Ns-App** (daarin zit de API *Reisinformatie*) en kopieer de *primary key*.
3. Zet de sleutel in `treinplanner/.env`:
   ```
   NS_API_KEY=jouw-sleutel
   ```
4. Herstart `npm run dev`.

De sleutel blijft op de server. Alleen `server/nsProxy.ts` leest hem, en die stuurt hem in de header `Ocp-Apim-Subscription-Key` mee naar `https://gateway.apiportal.ns.nl/reisinformatie-api/api/v3/trips`. De browser praat alleen met `/api/trips` en krijgt de sleutel nooit te zien. `.env` staat in `.gitignore`.

## Hoe het werkt

- **Ophalen**: de frontend vraagt via de proxy reisadviezen op met `searchForArrival=true` voor drie aankomstmomenten op het station: (doel − marge − laatste stuk), (doel − laatste stuk) en (doel + 30 min). Samen dekken die de hoofdkaart en het hele venster. De resultaten worden samengevoegd en ontdubbeld. De proxy bewaart antwoorden 30 seconden om de API te sparen.
- **Hoofdkaart "Neem deze trein"**: van alle niet-geannuleerde verbindingen met aankomst bij het LUMC ≤ doel − marge, de verbinding met het **laatste vertrek**. Bij gelijk vertrek wint de snelste. Aankomst bij het LUMC = aankomst op het station + reistijd van het laatste stuk.
- **Lijst "Opties 08:00–08:30"**: alle verbindingen die op het station óf bij het LUMC binnen [doel, doel + 30 min] aankomen (grenzen inclusief), oplopend gesorteerd op aankomsttijd. Het venster schuift mee met de ingestelde doelaankomst.
- **Kleurcodering** (marge = doelaankomst − aankomst bij het LUMC):
  - groen: 5 minuten of meer marge
  - oranje: 0 tot 5 minuten marge
  - rood: na de doelaankomst, of geannuleerd
- **Countdown**: tijd tot "vertrek van huis uiterlijk" = vertrek van de trein − reistijd van huis naar het station.
- **Verversen**: elke 60 seconden, en direct zodra het tabblad weer zichtbaar wordt of de verbinding terugkomt.
- **Foutafhandeling**: aparte meldingen voor geen verbindingen, API-fouten (ontbrekende of geweigerde sleutel, te veel verzoeken, onbekend station, time-out) en geen internet. Het laatst opgehaalde resultaat wordt in `localStorage` bewaard en met een waarschuwing getoond als ophalen mislukt.

De rekenlogica staat in `src/lib/plan.ts` en de omzetting van het NS-antwoord in `src/lib/trips.ts`. Beide zijn los van React getest.

## Aannames

- **Tijden**: er wordt gerekend met de actuele tijden (inclusief vertraging) als NS die levert, anders met de geplande tijden. Een vertraagde trein kan daardoor van de hoofdkaart verdwijnen.
- **Niet haalbaar**: dit geldt voor reizen met status `CANCELLED` of `CHANGE_NOT_POSSIBLE`, of met een deel dat geannuleerd of onbereikbaar is. Deze reizen komen nooit op de hoofdkaart. In de lijst blijven ze zichtbaar, doorgestreept en gemarkeerd als "Geannuleerd".
- **Grenzen van het venster**: "tussen 08:00 en 08:30 aankomen" betekent aankomst op het station óf bij het LUMC binnen dat venster, met inclusieve grenzen. Een trein die om 07:50 in Leiden aankomt (LUMC 08:05) staat dus in de lijst.
- **Drempel voor oranje**: die ligt vast op 5 minuten, zoals gevraagd, los van de instelbare veiligheidsmarge. Omdat de hoofdkaart al minstens de ingestelde marge heeft, is die bij een marge van 5 minuten of meer altijd groen. Oranje zie je pas bij een kleinere marge, of in de lijst.
- **Reistijd van huis naar het station**: dit is een extra instelling (standaard 10 minuten) voor de countdown "vertrek van huis uiterlijk". Postcode en huisnummer worden alleen getoond. Er is geen geocodering of routeplanning naar het station.
- **Stations**: je vult een NS-stationscode in (AMR = Alkmaar, LEDN = Leiden Centraal). Een keuzelijst helpt met stations op de route. Een ongeldige code geeft een foutmelding van de NS API.
- **Datum**: standaard vandaag (Europe/Amsterdam). Is het venster van vandaag al voorbij, dan stelt de app voor om naar morgen te kijken. De datum wordt niet opgeslagen. Alle andere instellingen staan in `localStorage`.
- **API-contract**: het endpoint, de parameters (`fromStation`, `toStation`, `dateTime`, `searchForArrival`, `lang`) en de velden die gelezen worden (`trips[].legs[].origin/destination.plannedDateTime/actualDateTime/plannedTrack/actualTrack`, `status`, `transfers`, `plannedDurationInMinutes`/`actualDurationInMinutes`, `legs[].cancelled`) zijn gecontroleerd aan de hand van de officiële typedefinities (`@nederlandse-spoorwegen/travel-information-api`) en de API Portal. Tijdens de ontwikkeling was de NS-gateway niet bereikbaar. **Er is dus niet getest tegen live data.** Valt het antwoord anders uit, dan is `src/lib/trips.ts` de enige plek die aangepast moet worden.
- **Locatie in de repository**: de app staat in de map `treinplanner/`, los van de bestaande app in de root, met een eigen `package.json`.

## Projectstructuur

```
treinplanner/
├── server/
│   ├── nsProxy.ts      proxy naar de NS API (Vite-middleware) + validatie
│   └── demoData.ts     voorbeeldgegevens voor npm run demo
└── src/
    ├── lib/
    │   ├── plan.ts     hoofdkaart, venster, marge, kleurcodering
    │   ├── trips.ts    NS-antwoord → Connection, samenvoegen/ontdubbelen
    │   ├── time.ts     tijdzone- en opmaakhulpjes
    │   ├── api.ts      ophalen via /api/trips, cache van laatst bekende data
    │   └── settings.ts instellingen + localStorage
    ├── components/     MainCard, OptionsList, SettingsPanel
    └── App.tsx
```
