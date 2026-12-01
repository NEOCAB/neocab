# Trein naar LUMC

Kleine webapp (mobile-first) die in één oogopslag laat zien welke trein je vanuit Alkmaar moet nemen om vóór 08:00 in het LUMC (Albinusdreef 2, Leiden) te zijn, plus alle verbindingen die tussen 08:00 en 08:30 aankomen. Losstaand van de rest van deze repository; geen build-stap en geen npm-afhankelijkheden.

## Starten

Vereist Node.js 18 of nieuwer.

```bash
cd trein-lumc
NS_API_KEY=jouw-sleutel npm start     # http://localhost:8080
npm run demo                          # fictieve treinen, geen sleutel nodig
npm test                              # unit-tests van de rekenlogica
```

Sleutel aanvragen: maak een account op de NS Developer Portal (apiportal.ns.nl) en abonneer je op het product met de **Reisinformatie API** (Ns-App). Gebruik de primaire sleutel.

Zonder `NS_API_KEY` op de server kun je de sleutel ook bij *Instellingen* invullen. Hij wordt dan in `localStorage` van die browser bewaard en per verzoek (header `X-NS-Key`) via je eigen server naar NS gestuurd. Demomodus kan ook met `?demo=1` in de URL of via de knop *Demo bekijken*.

**Let op bij publiek hosten:** met `NS_API_KEY` op de server kan iedereen die de URL kent jouw sleutel via de proxy gebruiken. Zet de app achter een wachtwoord (bijv. basic auth bij je hosting) of laat de sleutel op de server weg en vul hem alleen op je eigen telefoon in.

## Waarom een server?

De NS-API vraagt een sleutel in de header `Ocp-Apim-Subscription-Key` en is niet bedoeld om rechtstreeks vanuit de browser aan te roepen (CORS). `server.js` serveert de statische app en stuurt `/api/trips` en `/api/stations` door naar NS, met 30 seconden cache per URL om het quotum te sparen.

## Gebruikte NS-endpoints

| App | NS |
| --- | --- |
| `/api/trips` | `GET /reisinformatie-api/api/v3/trips?fromStation=AMR&toStation=LEDN&dateTime=2026-12-02T07:40:00+01:00&searchForArrival=true&lang=nl` |
| `/api/stations` | `GET /reisinformatie-api/api/v2/stations?q=…` |

Per verversing doet de app twee trips-verzoeken (aankomst rond *doeltijd − station→LUMC − marge* en rond *doeltijd + 30 min*); de resultaten worden samengevoegd en ontdubbeld. Velden die gebruikt worden: `trips[].status`, `transfers`, `plannedDurationInMinutes`, `actualDurationInMinutes`, `primaryMessage`, en per `legs[]`: `cancelled`, `partCancelled`, `product`, `origin`/`destination` met `plannedDateTime`, `actualDateTime`, `plannedTrack`, `actualTrack`. Ontbrekende velden worden opgevangen (bijv. reistijd uit de tijden berekend).

> De documentatie op apiportal.ns.nl was tijdens het bouwen niet bereikbaar vanuit de ontwikkelomgeving. De koppeling volgt de bekende v3-structuur; controleer bij de eerste echte aanroep of de velden overeenkomen. De basis-URL is aan te passen met `NS_BASE_URL`.

## Rekenregels

- **Aankomst LUMC** = (actuele) aankomst op het eindstation + *station → LUMC* (standaard 15 min).
- **Marge** = doelaankomst − aankomst LUMC.
- **Hoofdkaart "Neem deze trein"**: van de niet-geannuleerde, nog niet vertrokken treinen die met de laatste vertrektijd waarbij de marge ≥ de veiligheidsmarge (standaard 5 min). Is die er niet, dan de laatste trein met marge ≥ 0 (oranje, met toelichting). Anders de melding dat het niet meer haalbaar is.
- **Kleuren**: groen = marge ≥ 5 min; oranje = 0–4 min; rood = niet haalbaar (geannuleerd of al vertrokken); grijs = komt na de doeltijd aan (in de lijst 08:00–08:30).
- **Lijst "Opties 08:00–08:30"**: alle verbindingen waarvan de aankomst op het station óf bij het LUMC in het venster valt, gesorteerd op aankomsttijd.
- **Aftelklok**: tot de (actuele) vertrektijd van de hoofdkaart, min de optionele instelling *van huis naar station*.
- **Datum**: standaard vandaag; zodra het venster van vandaag voorbij is (na 08:30) automatisch morgen. Met de datumkiezer kies je een andere dag. Alle tijden in Europe/Amsterdam, inclusief zomer-/wintertijdwissel.
- Verversen elke 60 seconden (alleen als het tabblad zichtbaar is), bij terugkeren naar het tabblad en bij herstel van de verbinding.

## Foutafhandeling

Geen internet, server onbereikbaar, ongeldige of ontbrekende sleutel, rate limit en NS-fouten krijgen elk een eigen melding. De laatst opgehaalde gegevens per route en datum staan in `localStorage` en worden bij een storing getoond met een waarschuwing en het tijdstip van ophalen.

## Bestanden

```
server.js          statische server + NS-proxy (zonder afhankelijkheden)
demo.js            fictieve reisadviezen in NS-formaat (demomodus en tests)
public/index.html  pagina
public/style.css   opmaak, licht/donker
public/app.js      ophalen, weergave, instellingen
public/logic.js    pure logica: tijdzone, normaliseren, kiezen (getest)
test/              node:test unit-tests
```
