# Sverigekartan – plugga inför provet

En övningskarta för provet om **landskap, älvar och sjöar**: 48 namn som ska
placeras rätt på kartan.

| Del      | Antal | Godkänt |
|----------|-------|---------|
| Landskap | 25    | minst 13 |
| Älvar    | 14    | minst 8  |
| Sjöar    | 9     | minst 6  |

Älvarna och sjöarna är numrerade som på bladet från skolan (älvarna norr till söder).

## Öppna

Kartan ligger på <https://paokarlsson.github.io/svea/> och övningsbladet på
<https://paokarlsson.github.io/svea/ovningsblad.pdf>.

Det går också att öppna `index.html` direkt i en webbläsare (dubbelklicka,
fungerar utan server). `mapdata.js` måste ligga i samma mapp.

## Publicering

Workflowen `.github/workflows/pages.yml` publicerar `index.html`, `mapdata.js`
och `ovningsblad.pdf` till GitHub Pages vid push till `main`. Det kräver att
**Settings → Pages → Source** står på **GitHub Actions**.

## Lägen

- **Plugga** – tryck på ett landskap, en älv eller en sjö och se vad den heter,
  vilken landsdel den ligger i, vilka grannar den har och ett minnestips.
  Namnlistan visar vad du redan kan (grönt = rätt två gånger i rad).
- **Hitta** – du får ett namn och trycker där det ligger på kartan.
  Det du missar kommer tillbaka senare i samma runda.
- **Namnge** – något lyser orange. Välj bland fyra namn eller skriv själv
  (stavningen kontrolleras, små stavfel godkänns men rättas).
- **Provet** – alla 48 i blandad ordning utan ledtrådar. Resultatet visas per
  del med gränsen för godkänt, och felen kan övas på direkt.
- **Fakta** – det som också står i häftet (landsdelar, huvudstad, kommuner)
  och ett litet förhör, där landskapen ska placeras i rätt landsdel.

Resultaten sparas bara i webbläsaren (localStorage).

## Övningsblad på papper

`ovningsblad.pdf` (A4, 4 sidor): tom karta med bokstäver för landskapen och
nummer för älvar och sjöar, skrivrader, frågor om landsdelarna och facit.

## Bygga om kartdata

```sh
pip install shapely pyproj
python3 tools/fetch_osm.py   # hämtar data (behövs bara om data/ ska uppdateras)
python3 tools/build_map.py   # skriver mapdata.js
node tools/make_pdf.js       # skriver ovningsblad.pdf (kräver Playwright)
```

Landskapsgränserna kommer från OpenStreetMap. Där OpenStreetMap saknar en
egen landskapsgräns används länet (Skåne, Blekinge, Halland, Värmland, Dalarna),
kommunen (Gotland, Härjedalen) eller ön (Öland). Jämtland är Jämtlands län utan
Härjedalens kommun, och Lappland är det som blir kvar av Norrbottens och
Västerbottens län när kustlandskapen är borttagna. Det ger små avvikelser mot
de exakta landskapsgränserna men ingen som syns på en skolkarta.

Kartdata © [OpenStreetMap-bidragsgivare](https://www.openstreetmap.org/copyright)
(ODbL) och [Natural Earth](https://www.naturalearthdata.com/) (public domain).
