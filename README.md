# Kluriga kartan

Kluringar och pussel för en spelare, med Sveriges landskap, älvar och sjöar
som spelbräde. Ordlekar, koder, mönster och kartor som har ställts på huvudet,
plus ett pussel av landskapen.

Allt handlar om de 25 landskapen, 14 älvar och 9 sjöar, men ingen fråga är ett
rent förhör. Man ska klura ut svaret.

Spelet är en installerbar webbapp utan konton eller server, och fungerar helt
offline när det har öppnats en gång. Det ligger på
<https://paokarlsson.github.io/svea/>.

## Spelet

- **Resan norrut:** 15 stopp längs en slumpad väg genom grannlandskap från
  Skåne till Lappland. Varje stopp är en kluring, och de blir svårare ju längre
  norrut man kommer. Fel svar eller slut på tid kostar ett av tre liv. Rekordet
  sparas på mobilen.
- **Fritt spel:** välj en sorts kluring och spela åtta i rad med stigande
  svårighet. Resultatet ger upp till tre stjärnor per sort. **Blandat kaos**
  blandar alla sorter.
- **Sverigepusslet:** dra landskapen på plats i Götaland, Svealand, Norrland
  eller hela Sverige. Gränserna kan döljas, och i galet läge ligger bitarna
  vridna och snurras med ett tryck. Bästa tiden sparas.

Det finns 16 sorters kluringar:

| Sort | Vad man gör |
| --- | --- |
| Kluringar | Ordvitsar och tankenötter om namnen |
| Baklänges | Läs namnet från fel håll |
| Vokaltjuven | Någon har stulit alla vokaler |
| Bokstavssoppa | Reda ut ett omkastat namn |
| Ordmatte | Lägg ihop ledtrådar till ett namn |
| Gömda namn | Hitta namnet som gömmer sig i en mening |
| Vad kommer sen? | Fortsätt mönstret |
| Udda fågeln | Vilken hör inte hit, och varför? |
| Flätan | Två namn har flätats ihop |
| Hemlig kod | Knäck chiffret |
| Bokstavsjakten | Räkna bokstäver utan att tappa bort sig |
| Detektiven | Uteslut landskap med ledtrådar tills ett är kvar |
| Skuggan | Känn igen formen, även när den är vriden |
| Galna kartan | Kartan är spegelvänd eller upp och ner |
| Felkartan | Någon har bytt plats på skyltarna |
| Zoomen | Var är vi? Kartan är inzoomad |

Från början spelar man utan tid. Med tid påslagen i menyn har man 40–75
sekunder per kluring beroende på sort. På de svårare nivåerna skriver man svaret med
bokstavsbrickor i stället för att välja bland alternativ, och ibland vänds
uppgiften upp och ner eller börjar skaka.

Alla kluringar byggs av data. Kartfrågorna, grannarna och bokstavslekarna
räknas fram ur `data/sverige.json`, och testerna kontrollerar att varje sort
på varje nivå har exakt ett rätt svar. Gåtorna, ordmatten och de gömda orden
är skrivna för hand i `js/klur-data.js`.

Rekord, stjärnor och inställningar sparas bara i webbläsaren (localStorage).
Spelet låg tidigare i Passa flaggan, och rekord och stjärnor som sparades där
tas med första gången Kluriga kartan öppnas.

## Ljud

Ljudeffekterna syntetiseras med Web Audio API, bara musiken är ljudfiler. När
klockan går tickar en puls som ökar mot slutet, och tar tiden slut tystnar allt
innan det smäller. Rätt och fel svar har varsitt kort ljud. Menyn har låg
musik (`ljud/meny.mp3`) och vinsterna en vinnarlåt (`ljud/vinnare.mp3`). Ljud
av/på finns i menyn.

## Utveckling

Inga beroenden behövs, bara Node 22 och Python för den lokala servern.

```sh
npm start        # http://localhost:8000
npm test         # tester av kluringarna, kartan och pulsen
npm run build    # efter ändringar i data/, js/, css/, index.html eller icons/
```

`npm run build` genererar `precache.js` (listan med filer som sparas för
offline-läge, med en version som ändras när innehållet ändras) och skriver
versionen i `sw.js`. Båda ska checkas in. CI kontrollerar att de är aktuella.

### Struktur

- `js/main.js`: start, ljud av/på, blinkningar, konfetti, bakåtknappen och uppdateringar
- `js/klur.js`: skärmarna (meny, resa, fritt spel)
- `js/klur-puzzles.js`: bygger kluringarna och rättar svaren, utan DOM
- `js/klur-data.js`: sorterna och de handskrivna kluringarna
- `js/klur-map.js`: kartgeometri, träfftest och kartritning, utan DOM
- `js/klur-pussel.js`: Sverigepusslet
- `js/audio.js`: ljudmotorn (puls, effekter, smäll, musik) och vibration
- `js/tempo.js`: pulsens tempo och finter
- `sw.js`: service worker för offline-läge
- `data/sverige.json`: landskap, älvar och sjöar som förenklade former i
  SWEREF 99 TM, där en enhet är en kilometer

## Publicering

Workflowen `.github/workflows/pages.yml` testar och publicerar till GitHub Pages
vid push till `main`. Det kräver att **Settings → Pages → Source** står på
**GitHub Actions**.

## Kända begränsningar

- Spelet är provspelat i en mobilstor webbläsare med mus, inte på en riktig
  pekskärm. Pusslets drag-och-släpp är det som mest behöver provas där.
- Vibration fungerar inte på iPhone (Safari saknar Vibration API).
- På iPhone sätts `navigator.audioSession.type = "playback"` så att ljudet
  hörs trots ljudlöst läge. Det kräver iOS 16.4 eller senare.

## Källor och licenser

- Kartan: landskap, älvar och sjöar från
  [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap-bidragsgivare,
  ODbL. Rikets kontur från Natural Earth (public domain).
- Typsnitt: [Lilita One](https://fonts.google.com/specimen/Lilita+One) och
  [Nunito](https://fonts.google.com/specimen/Nunito), SIL Open Font License
  (`fonts/OFL-*.txt`). Ligger lokalt så att de fungerar offline.
- Musik: skapad med [Suno](https://suno.com). Vilka rättigheter som gäller beror
  på vilket Suno-abonnemang låtarna gjordes med.
