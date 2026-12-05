# Kluriga kartan

Sällskapsspel för en mobil och ett helt sällskap, med Sveriges landskap, älvar
och sjöar som spelbräde. Ordlekar, mönster, landsdelar, orter och kartor som
har ställts på huvudet.

Allt handlar om de 25 landskapen, 14 älvar, 9 sjöar och 72 orter. De flesta
frågorna är kluringar där man ska lista ut svaret. I Sjöar och älvar,
Landsdelar och Orter får man också visa vad man kan om kartan.

Spelet är en installerbar webbapp utan konton eller server, och fungerar helt
offline när det har öppnats en gång. Det ligger på
<https://paokarlsson.github.io/svea/>.

## Passa kartan

Mobilen är en bomb med dold timer. Lös kluringen och skicka mobilen till den
vars namn dyker upp. Den som håller mobilen när det smäller förlorar ett liv.
Sist kvar vinner. Spelet är byggt på samma sätt som
[Passa flaggan](https://github.com/paokarlsson/passa-flaggan), med kluringar i
stället för flaggor.

- 2–8 spelare med alias och ålder. Åldern föreslår en nivå (under 9 Barn,
  9–14 Normal, 15+ Nörd) som går att ändra.
- Alla har 3 liv. Bomben har en dold timer: 2,5–4 minuter första rundan, och
  varje runda blir cirka 10 % kortare, ner till 75 sekunder.
- De första varven tickar pulsen lugnt (två varv, eller ett med 5 spelare eller
  fler). Sedan ökar tempot fram till smällen. Det lugna läget slutar senast när
  halva tiden har gått.
- På startskärmen kryssar man i en eller flera sorters kluringar. De blandas
  fråga för fråga. Den som sprängs väljer en eller två av dem till nästa runda,
  på skärmen före rundan, eller ingen och får då alla blandade.
- Rätt svar: nästa spelares namn visas och mobilen skickas. Timern tickar under
  överlämningen, och smäller det då är det mottagaren som förlorar livet.
- Fel svar: facit visas under 3 sekunders spärr, 5 sekunder dras från bomben
  och sedan kommer en ny kluring.
- Ungefär var tionde kluring byts mot ett frikort som skickar vidare direkt.
- Ordningen slumpas, men alla får en tur per varv och ingen får mobilen två gånger i rad.
- Matchen sparas hela tiden. Stängs appen mitt i en runda fortsätter den
  pausad nästa gång.

### Sorterna

| Sort | Vad man gör |
| --- | --- |
| Kluringar | Ordvitsar och tankenötter om namnen |
| Baklänges | Läs namnet från fel håll |
| Vokaltjuven | Någon har stulit alla vokaler |
| Bokstavssoppa | Reda ut ett omkastat namn |
| Ordmatte | Lägg ihop ledtrådar till ett namn |
| Gömda namn | Hitta namnet som gömmer sig i en mening |
| Vad kommer sen? | Fortsätt mönstret av bokstäver, ord eller namn |
| Udda fågeln | Vilken hör inte hit, och varför? |
| Flätan | Två namn har flätats ihop |
| Bokstavsjakten | Räkna bokstäver utan att tappa bort sig |
| Detektiven | Uteslut landskap med ledtrådar tills ett är kvar |
| Sjöar och älvar | Var ligger sjön, var rinner älven och var mynnar den? |
| Landsdelar | Götaland, Svealand och Norrland: vad hör vart? |
| Orter | Vilket landskap, vilken landsdel, vid vilken sjö och var på kartan? |
| Skuggan | Känn igen formen, även när den är vriden |
| Galna kartan | Kartan är spegelvänd eller upp och ner |
| Felkartan | Någon har bytt plats på skyltarna |
| Zoomen | Var är vi? Kartan är inzoomad |

### Svårighetstrappa

Varje sort har fem nivåer. På de svårare skriver man svaret med
bokstavsbrickor eller trycker på kartan i stället för att välja bland
alternativ, och ibland vänds uppgiften upp och ner eller börjar skaka.

Svårigheten följer rundan. Trappan har lika många steg som matchen kan ha
rundor (liv × spelare − 1), men minst 10, så att den inte blir för brant med få
spelare. Revansch börjar om från första steget. Spelarens nivå styr var i
trappan kluringarna ligger:

| Nivå | Kluringarnas nivå | Alternativ |
|---|---|---|
| Barn | 1–2 | 3 |
| Normal | 1–4 | 4 |
| Nörd | 2–5 | 4 |

## Spela själv

- **Resan norrut:** 15 stopp längs en slumpad väg genom grannlandskap från
  Skåne till Lappland. Varje stopp är en kluring, och de blir svårare ju längre
  norrut man kommer. Fel svar kostar ett av tre liv. Från början spelar man
  utan tid. Med tid påslagen har man 40–75 sekunder per kluring beroende på
  sort. Rekordet sparas på mobilen.
- **Sverigepusslet:** dra landskapen på plats i Götaland, Svealand, Norrland
  eller hela Sverige. Gränserna kan döljas, och i galet läge ligger bitarna
  vridna och snurras med ett tryck. Bästa tiden sparas.

## Kluringarna

Alla kluringar byggs av data. Kartfrågorna, grannarna och bokstavslekarna
räknas fram ur `data/sverige.json`, och testerna kontrollerar att varje sort
på varje nivå har exakt ett rätt svar. Gåtorna, ordmatten, de gömda orden och
bokstavsmönstren är skrivna för hand i `js/klur-data.js`.

Sjöar och älvar, Landsdelar och Orter har både textfrågor och kartfrågor. På
kartan kan en älv, en sjö, ett landskap eller en ort vara markerad, eller så
trycker man själv på rätt ställe. En landsdel kan också visas som en silhuett.
Frågor där svaret är en landsdel har tre svarsalternativ, eftersom
landsdelarna bara är tre. Vilken sjö som är störst räknas fram ur sjöarnas
former på kartan, och frågan ställs bara när skillnaden är tydlig.

Orterna står i `js/klur-data.js` med plats på kartan, landskap och sjö.
Testerna kontrollerar att varje ort ligger i sitt landskap och vid sin sjö
på kartan. En ort räknas bara som fel svar på en sjöfråga om den ligger minst
25 kilometer från sjön, så att till exempel Uppsala aldrig sägs ligga långt
från Mälaren. Stockholm och Göteborg ligger i två landskap var och finns
därför inte med i frågor om landskap.

Spelare, valda sorter, pågående match, rekord och inställningar sparas bara i
webbläsaren (localStorage). Kluringarna låg tidigare som ett eget spel i Passa
flaggan, och rekordet på Resan norrut därifrån tas med första gången Kluriga
kartan öppnas.

## Tyck till

Längst ner i menyn finns **Tyck till om spelet**, ett formulär för den som
provspelar (först ut är vår systemtestare Vira, 10 år). Elva korta frågor: hur
kul spelen var (ansikten 1–5 per spel), hur svåra kluringarna var, bästa och
tråkigaste sorterna, bombens tempo, pusslets drag-och-släpp, ljudet, buggar
och önskemål. Allt är frivilligt.

Spelet har ingen server, så **Skicka svaren** gör om svaren till text och
öppnar mobilens dela-meny (sms, mejl, chatt). Finns ingen dela-meny kopieras
texten i stället, och går inte det heller visas den för att kopieras för
hand. Längst ner i texten står datum, version, skärmstorlek, webbläsare och om
spelet körs som hemskärmsapp, så att det går att leta fel. Svaren sparas i
webbläsaren medan man fyller i, så inget försvinner om appen stängs.

## Ljud

Ljudeffekterna syntetiseras med Web Audio API, bara musiken är ljudfiler. Det
är gjort för en stor Bluetooth-högtalare men mixat så att det hörs även i
mobilens egen högtalare.

- **Puls:** ett hjärtslag som ligger lugnt på 60 slag per minut de första
  varven och sedan ökar till 180 slag per minut fram till smällen. Ibland
  saktar det in en stund (en fint) så att man inte kan räkna ut timern. Ett
  fel svar får tempot att hoppa upp direkt.
- **Rätt, fel och frikort:** korta ljud under 200 ms.
- **Smällen:** allt tystnar och skärmen fryser i cirka 0,3 s plus
  Bluetooth-fördröjningen. Sedan kommer smällen i ljud och bild samtidigt.
- **Musik:** menyn och startskärmen har låg musik (`ljud/meny.mp3`) och
  vinnaren en vinnarlåt (`ljud/vinnare.mp3`). Under matchen spelas ingen musik.
- Ljud av/på finns i menyn, på startskärmen och i pausrutan.

## Utveckling

Inga beroenden behövs, bara Node 22 och Python för den lokala servern.

```sh
npm start        # http://localhost:8000
npm test         # tester av spelmotorn, kluringarna, kartan och pulsen
npm run build    # efter ändringar i data/, js/, css/, index.html eller icons/
```

`npm run build` genererar `precache.js` (listan med filer som sparas för
offline-läge, med en version som ändras när innehållet ändras) och skriver
versionen i `sw.js`. Båda ska checkas in. CI kontrollerar att de är aktuella.

### Struktur

- `js/main.js`: start, ljud av/på, blinkningar, konfetti, bakåtknappen och uppdateringar
- `js/game.js`: spelmotorn för Passa kartan (faser, bomb, liv, frikort, nivåer), utan DOM
- `js/order.js`: turordningen
- `js/passa.js`: skärmarna i Passa kartan (startskärm, överlämning, smäll, vinnare)
- `js/klur.js`: menyn och Resan norrut
- `js/klur-view.js`: det spelen ritar kluringar med (uppgift, svarsdel, facit)
- `js/klur-puzzles.js`: bygger kluringarna och rättar svaren, utan DOM
- `js/klur-data.js`: sorterna, orterna och de handskrivna kluringarna
- `js/klur-map.js`: kartgeometri, träfftest och kartritning, utan DOM
- `js/klur-pussel.js`: Sverigepusslet
- `js/tyck.js`: Tyck till, formuläret för provspelare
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
- Bombens tider och straffet för fel svar är valda på känn och inte provade
  med ett riktigt sällskap. De står i `RULES` i `js/game.js`.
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
