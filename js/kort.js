// Pluggkorten: frågekort om det som står på papprena om Sverige (landskapen,
// landsdelarna, sjöarna, älvarna och lite fakta), och schemat som bestämmer
// när ett kort kommer tillbaka. Inget här rör DOM, så allt går att testa i Node.
//
// Varje kort har ett fast id, till exempel "peka:Jämtland" eller "namn:Vänern".
// Själva frågan byggs på nytt varje gång kortet visas, så att de felaktiga
// alternativen och deras ordning varierar.
import { pick, shuffle } from './random.js';
import { PART_NAMES } from './klur-data.js';
import { inRings, partCrop } from './klur-map.js';

export const TOPICS = [
  { id: 'landskap', title: 'Landskap', color: 'var(--sun)' },
  { id: 'landsdelar', title: 'Landsdelar', color: '#9fe3ff' },
  { id: 'sjoar', title: 'Sjöar', color: 'var(--mint)' },
  { id: 'alvar', title: 'Älvar', color: 'var(--lilac)' },
  { id: 'fakta', title: 'Fakta om Sverige', color: '#ffa94d' },
];

const PARTS = ['G', 'S', 'N'];
const partChoice = (part) => ({ kind: 'choice', options: PARTS.map((p) => PART_NAMES[p]), correct: PARTS.indexOf(part) });

function choice(rng, correct, wrong) {
  const options = shuffle(rng, [correct, ...wrong]);
  return { kind: 'choice', options, correct: options.indexOf(correct) };
}

// Kommunens uppgifter enligt boken, och sådant som staten sköter.
const KOMMUN_GOR = ['Förskola och skola', 'Äldrevård', 'Vatten och avlopp', 'Idrottsplatser', 'Bibliotek'];
const KOMMUN_GOR_INTE = ['Försvaret', 'Polisen', 'Tullen', 'Kungahuset'];

// Faktakorten. a är rätt svar och w de fel svaren. part: svaret är en
// landsdel, och då är alternativen alltid Götaland, Svealand och Norrland.
export const FACTS = [
  { id: 'landsdelar', q: 'Hur många landsdelar delas Sverige in i?', a: '3', w: ['2', '4', '5'], e: 'Tre landsdelar: Götaland, Svealand och Norrland.' },
  { id: 'soder', q: 'Vilken landsdel ligger längst i söder?', part: 'G', e: 'Götaland ligger längst i söder.' },
  { id: 'mitten', q: 'Vilken landsdel ligger i mitten?', part: 'S', e: 'Svealand heter den mellersta landsdelen.' },
  { id: 'norr', q: 'Vilken landsdel ligger längst i norr?', part: 'N', e: 'Den nordligaste delen kallas för Norrland.' },
  { id: 'halften', q: 'I vilken landsdel bor nästan hälften av alla människor i Sverige?', part: 'G', e: 'I Götaland bor nästan hälften av alla människor i Sverige.' },
  { id: 'glest', q: 'Vilken landsdel är stor, men där bor inte så många människor?', part: 'N', e: 'Norrland är stort, men där bor inte så många människor.' },
  { id: 'stockholm', q: 'I vilken landsdel ligger Stockholm?', part: 'S', e: 'Sveriges huvudstad Stockholm ligger i Svealand.' },
  { id: 'huvudstad', q: 'Vad heter Sveriges huvudstad?', a: 'Stockholm', w: ['Göteborg', 'Uppsala', 'Malmö'], e: 'Stockholm är Sveriges huvudstad.' },
  {
    id: 'vad-huvudstad',
    q: 'Vad är en huvudstad?',
    a: 'Orten där de som styr landet finns',
    w: ['Den äldsta staden i ett land', 'Staden som ligger mitt i landet', 'Den största staden i ett landskap'],
    e: 'Huvudstad är den ort i ett land där de som styr finns.',
  },
  { id: 'landskap', q: 'Hur många landskap finns det i Sverige?', a: '25', w: ['15', '21', '30'], e: 'Sverige brukar delas in i 25 landskap.' },
  { id: 'kommuner', q: 'Hur många kommuner finns det i Sverige?', a: '290', w: ['25', '120', '450'], e: 'Det finns 290 kommuner i Sverige.' },
  {
    id: 'forr',
    q: 'Vad var landskapen för länge sedan, innan Sverige blev ett land?',
    a: 'Små egna länder med egna lagar',
    w: ['Kommuner som skötte skolorna', 'Stora skogar där ingen bodde', 'Öar ute i havet'],
    e: 'För länge sedan var landskapen som små egna länder med egna lagar. Så är det inte längre.',
  },
  {
    id: 'nu',
    q: 'Vad använder vi landskapen till i dag?',
    a: 'Att berätta var en plats ligger och varifrån vi kommer',
    w: ['Att stifta egna lagar', 'Att välja en egen kung', 'Att sköta skolor och bibliotek'],
    e: 'Vi använder landskapen när vi berättar var en plats ligger och varifrån vi kommer. "Jag bor i Småland."',
  },
  {
    id: 'kommun-sköter',
    q: 'Vad av det här sköter kommunen?',
    a: KOMMUN_GOR,
    w: KOMMUN_GOR_INTE,
    e: 'Kommunen sköter till exempel förskola, skola, äldrevård, vatten och avlopp, idrottsplatser och bibliotek.',
  },
  {
    id: 'kommun-storlek',
    q: 'Vad stämmer om kommunerna?',
    a: 'De är olika stora och kan ha flera tätorter',
    w: ['Alla kommuner är lika stora', 'Varje kommun har bara en tätort', 'Det finns en kommun i varje landskap'],
    e: 'Kommunerna är olika stora, och i en och samma kommun kan det ligga flera tätorter.',
  },
];

// Alla kort. item är saken kortet handlar om. Två kort om samma sak visas
// inte tätt efter varandra, för då ger det ena bort svaret på det andra.
export function buildDeck(world) {
  const deck = [];
  const add = (topic, kind, item) => deck.push({ id: `${kind}:${item}`, topic, kind, item });
  for (const id of world.landskap) {
    add('landskap', 'namn', id);
    add('landskap', 'peka', id);
  }
  for (const id of world.landskap) add('landsdelar', 'del', id);
  for (const id of world.lakes) {
    add('sjoar', 'namn', id);
    add('sjoar', 'peka', id);
  }
  for (const id of world.rivers) {
    add('alvar', 'namn', id);
    add('alvar', 'peka', id);
  }
  for (const f of FACTS) add('fakta', 'fakta', f.id);
  return deck;
}

// ---------- Frågorna ----------

const PART_FILL = { G: '#ffd23f', S: '#7fe3bd', N: '#c3adff' };
const FLAT = { rivers: false, lakes: false };

// Namnet på kartan. Ett landskap vars namn står utanför får ett streck dit.
function label(geo, id) {
  const it = geo.byId.get(id);
  if (it.kind !== 'landskap') return { id, text: id, at: it.anchor };
  const far = Math.hypot(it.label[0] - it.center[0], it.label[1] - it.center[1]) > 30;
  return { id, text: id, at: it.label, from: far && !inRings(it.label, it.rings) ? it.center : undefined };
}

// Textstorlek i kartenheter som blir ungefär px bildpunkter på en karta som är h bildpunkter hög.
const fontFor = (crop, h, px) => (px * crop[3]) / h;

// Utsnittet där en älv eller sjö syns tydligt. Sjöarna i norr ligger glest,
// så där visas hela Norrland, som när man trycker på dem i Passa kartan.
function waterCrop(world, id) {
  const info = world.info.get(id);
  if (info.kind === 'lake' && info.region !== world.regions[2]) return partCrop(world.geo, 'N');
  return info.region.crop;
}

// Troliga felsvar: grannarna och de landskap som ligger närmast.
function nearLandskap(world, rng, id) {
  const geo = world.geo;
  const me = geo.byId.get(id);
  const dist = (x) => Math.hypot(geo.byId.get(x).center[0] - me.center[0], geo.byId.get(x).center[1] - me.center[1]);
  const close = world.landskap.filter((x) => x !== id).sort((a, b) => dist(a) - dist(b));
  const pool = [...new Set([...me.neighbors, ...close.slice(0, 4)])];
  return shuffle(rng, pool).slice(0, 3);
}

// Troliga felsvar för vatten: de som ligger närmast i ordningen från norr till söder.
function nearWater(world, rng, id) {
  const me = world.info.get(id);
  const pool = (me.kind === 'lake' ? world.lakes : world.rivers).filter((x) => x !== id);
  const gap = (x) => Math.abs(world.info.get(x).num - me.num);
  return shuffle(rng, pool.sort((a, b) => gap(a) - gap(b)).slice(0, 5)).slice(0, 3);
}

// Frågan på ett kort, i samma form som kluringarna, så att den ritas och
// rättas på samma sätt:
//   ask       frågan
//   show      karta att titta på (mapSvg-alternativ), eller null
//   answer    choice eller map
//   solution  rätt svar som text
//   explain   förklaringen efteråt
//   shown     kartan som visas i stället för show när svaret är givet
//   reveal    { map } facit på en karta, när man trycker på kartan
export function makeQuestion(world, card, rng = Math.random) {
  const geo = world.geo;
  const id = card.item;
  if (card.kind === 'fakta') {
    const f = FACTS.find((x) => x.id === id);
    const a = Array.isArray(f.a) ? pick(rng, f.a) : f.a;
    const w = f.part ? null : shuffle(rng, f.w).slice(0, 3);
    return {
      ask: f.q,
      show: null,
      answer: f.part ? partChoice(f.part) : choice(rng, a, w),
      solution: f.part ? PART_NAMES[f.part] : a,
      explain: f.e,
    };
  }
  if (card.kind === 'del') {
    const part = geo.byId.get(id).part;
    const parts = PARTS.map((p) => {
      const [x, y, w, h] = partCrop(geo, p);
      return { text: PART_NAMES[p], at: [x + w / 2, y + h / 2], cls: 'part' };
    });
    const fills = Object.fromEntries(geo.landskap.map((l) => [l.id, PART_FILL[l.part]]));
    return {
      ask: `I vilken landsdel ligger ${id}?`,
      show: null,
      answer: partChoice(part),
      solution: PART_NAMES[part],
      explain: `${id} ligger i ${PART_NAMES[part]}.`,
      shown: { ...FLAT, fills, classes: { [id]: 'mark' }, labels: parts, fontSize: fontFor(geo.view, 360, 15) },
    };
  }
  const kind = card.topic === 'landskap' ? 'landskap' : card.topic === 'sjoar' ? 'lake' : 'river';
  const crop = kind === 'landskap' ? geo.view : waterCrop(world, id);
  const base = kind === 'landskap' ? { ...FLAT, crop, plain: true } : { crop };
  const what = { landskap: 'landskap', lake: 'sjö', river: 'älv' }[kind];
  const here = kind === 'river' ? `Här rinner ${id}.` : `Här ligger ${id}.`;
  if (card.kind === 'namn') {
    const wrong = kind === 'landskap' ? nearLandskap(world, rng, id) : nearWater(world, rng, id);
    return {
      ask: kind === 'landskap' ? 'Vilket landskap är markerat?' : `Vilken ${what} är markerad?`,
      show: { ...base, plain: true, classes: { [id]: 'mark' } },
      answer: choice(rng, id, wrong),
      solution: id,
      explain: here,
      shown: { ...base, plain: true, classes: { [id]: 'right' }, labels: [label(geo, id)], fontSize: fontFor(crop, 300, 16) },
    };
  }
  return {
    ask: kind === 'landskap' ? `Var ligger ${id}? Tryck på kartan.` : kind === 'lake' ? `Var ligger ${id}? Tryck på sjön.` : `Var rinner ${id}? Tryck på älven.`,
    show: null,
    answer: { kind: 'map', pick: kind, target: id, map: base },
    solution: id,
    explain: here,
    reveal: { map: { ...base, classes: { [id]: 'right' }, labels: [label(geo, id)], fontSize: fontFor(crop, 300, 16) } },
  };
}

// ---------- Schemat ----------
//
// Varje kort ligger i en låda, box 0–6. Box 0 och 1 är kort man håller på att
// lära sig: de kommer igen i samma omgång, efter några andra kort. Från box 2
// räknas kortet som kunnat och kommer tillbaka efter allt fler dagar.
//
// Landskap, sjöar och älvar har kort åt båda hållen: namn (vad heter det
// markerade?) och peka (var ligger det?). De kontrollerar varandra.
//
//   Fel svar                  box 0, kortet kommer igen efter 3 andra kort.
//   Rätt första gången        kortet åt andra hållet kommer efter 10 andra
//                             kort. Kan man det också kan man båda (box 2).
//                             Saknas ett sådant kort kommer samma kort igen
//                             efter 10, och kan man det då kan man det.
//                             Kan man redan kortet åt andra hållet kan man
//                             det här direkt.
//   Rätt efter ett fel svar   box 1, en gång till efter 4 andra kort.
//   Rätt i box 1 eller mer    en låda upp och tillbaka om DAYS[box] dagar.

export const DAYS = [0, 0, 1, 3, 7, 16, 35];
export const AGAIN_AFTER = 3;
export const LATER_AFTER = 4;
export const CHECK_AFTER = 10;
export const MAX_LEARNING = 5; // så många kort åt gången lär man sig innan nya släpps in
export const KNOWN_BOX = 2; // från den här lådan räknas kortet som kunnat
const MAX_BOX = DAYS.length - 1;
const DAY = 864e5;
// Ett kort som ska komma om en dag ska gå att ta redan på morgonen, även om
// man pluggade på kvällen.
const EARLY = 8 * 3600e3;

const dueAt = (box, now) => (DAYS[box] ? now + DAYS[box] * DAY - EARLY : now);

// Kortet åt andra hållet: namn:Vänern ↔ peka:Vänern. null för de andra.
export const siblingOf = (card) => (card.kind === 'namn' ? `peka:${card.item}` : card.kind === 'peka' ? `namn:${card.item}` : null);

export const newSession = (topics) => ({ topics: new Set(topics), turn: 0, wait: new Map(), recent: [], right: 0, wrong: 0, extra: false });

// Kortet visas nu.
export function present(session, card) {
  session.recent = [...session.recent.slice(-9), card.id];
}

// Ett svar på ett kort. cards är alla sparade lägen och ändras här, även för
// kortet åt andra hållet. session får veta när korten ska komma igen.
// early: kortet var inte på tur (Öva ändå). Då flyttar ett rätt svar inte upp
// det, men ett fel svar gör att det börjar om.
// Ger vad som hände:
//   wrong   fel svar, kortet kommer snart igen
//   pair    rätt första gången, kortet åt andra hållet kommer om en stund
//   again   rätt, men kortet kommer en gång till
//   both    rätt på kontrollen, nu kan man båda korten
//   known   rätt, kortet kommer tillbaka om några dagar
export function grade(cards, card, right, now, session = null, early = false) {
  const id = card.id;
  const rec = cards[id];
  const r = { box: 0, due: 0, right: 0, wrong: 0, ...rec };
  delete r.pair;
  delete r.probe;
  const sib = siblingOf(card);
  const other = sib && cards[sib];
  const wait = (x, n) => session?.wait.set(x, session.turn + n);
  const done = (x) => session?.wait.delete(x);
  if (session) {
    session.turn++;
    if (right) session.right++;
    else session.wrong++;
  }
  if (!right) {
    cards[id] = { ...r, box: 0, due: now, wrong: r.wrong + 1 };
    wait(id, AGAIN_AFTER);
    // Det var kontrollen: kortet åt andra hållet behöver också övas en gång till.
    if (other?.pair) {
      cards[sib] = { ...other, pair: undefined };
      wait(sib, LATER_AFTER);
    }
    return 'wrong';
  }
  if (early && r.box >= KNOWN_BOX) {
    cards[id] = { ...r, right: r.right + 1 };
    return 'known';
  }
  if (!rec) {
    if (other?.pair) {
      cards[id] = { ...r, box: KNOWN_BOX, due: dueAt(KNOWN_BOX, now), right: 1 };
      cards[sib] = { ...other, box: KNOWN_BOX, due: dueAt(KNOWN_BOX, now), pair: undefined };
      done(id);
      done(sib);
      return 'both';
    }
    if (other && other.box >= KNOWN_BOX) {
      cards[id] = { ...r, box: KNOWN_BOX, due: dueAt(KNOWN_BOX, now), right: 1 };
      done(id);
      return 'known';
    }
    if (sib && !other) {
      cards[id] = { ...r, box: 1, due: now, right: 1, pair: true };
      done(id);
      wait(sib, CHECK_AFTER);
      return 'pair';
    }
    cards[id] = { ...r, box: 1, due: now, right: 1, probe: true };
    wait(id, CHECK_AFTER);
    return 'again';
  }
  const box = Math.min(MAX_BOX, r.box + 1);
  cards[id] = { ...r, box, due: dueAt(box, now), right: r.right + 1 };
  if (box === 1) {
    wait(id, LATER_AFTER);
    return 'again';
  }
  done(id);
  return 'known';
}

// Nästa kort, eller null när inget är på tur. cards är de sparade lägena.
//   1. Kort man håller på att lära sig, eller kontroller åt andra hållet,
//      som har väntat färdigt.
//   2. Kort som ska repeteras i dag, det som har väntat längst först.
//   3. Ett nytt kort, om man inte redan lär sig MAX_LEARNING kort.
//   4. Ett kort eller en kontroll som inte har väntat färdigt.
//   5. Ett nytt kort ändå.
// Ett kort som väntar på sin kontroll åt andra hållet (pair) visas inte själv.
// Ett kort utan något åt andra hållet (probe) är sin egen kontroll.
export function nextCard(deck, cards, session, now, rng = Math.random) {
  const pool = deck.filter((c) => session.topics.has(c.topic));
  const last = session.recent[session.recent.length - 1];
  const close = new Set(session.recent.slice(-6).map((id) => itemOf(id)));
  const waitOf = (c) => session.wait.get(c.id) ?? -1;
  const isCheck = (c) => !cards[c.id] && !!cards[siblingOf(c)]?.pair;
  const learning = pool.filter((c) => cards[c.id] && cards[c.id].box < KNOWN_BOX && !cards[c.id].pair);
  const queue = [...learning, ...pool.filter(isCheck)].filter((c) => c.id !== last).sort((a, b) => waitOf(a) - waitOf(b));
  const ready = queue.find((c) => waitOf(c) <= session.turn);
  if (ready) return ready;
  const due = pool.filter((c) => cards[c.id]?.box >= KNOWN_BOX && cards[c.id].due <= now && c.id !== last).sort((a, b) => cards[a.id].due - cards[b.id].due);
  if (due.length) return due[0];
  const fresh = pool.filter((c) => !cards[c.id] && !isCheck(c));
  const spaced = fresh.filter((c) => !close.has(c.item));
  // Kort man kunde direkt och som bara väntar på en kontroll räknas inte.
  const busy = learning.filter((c) => !cards[c.id].probe).length;
  if (busy < MAX_LEARNING && spaced.length) return pick(rng, spaced);
  if (queue.length) return queue[0];
  if (spaced.length) return pick(rng, spaced);
  if (fresh.length) return pick(rng, fresh);
  return null;
}

const itemOf = (id) => id.slice(id.indexOf(':') + 1);

// Öva ändå: när inget är på tur tas de kort som snart ska komma, de svagaste först.
export function extraCard(deck, cards, session) {
  const close = new Set(session.recent.slice(-3).map((id) => itemOf(id)));
  const seen = deck.filter((c) => session.topics.has(c.topic) && cards[c.id]);
  const list = seen.filter((c) => !close.has(c.item)).length ? seen.filter((c) => !close.has(c.item)) : seen;
  return list.sort((a, b) => cards[a.id].box - cards[b.id].box || cards[a.id].due - cards[b.id].due)[0] ?? null;
}

// Hur det går i ett ämne: antal kort, hur många man kan, hur många som är på
// tur nu och hur många som är nya.
export function topicStats(deck, cards, topic, now) {
  const list = deck.filter((c) => c.topic === topic);
  let known = 0;
  let due = 0;
  let fresh = 0;
  for (const c of list) {
    const r = cards[c.id];
    if (!r) fresh++;
    else if (r.box < KNOWN_BOX ? !r.pair : r.due <= now) due++;
    if (r && r.box >= KNOWN_BOX) known++;
  }
  return { total: list.length, known, due, fresh };
}

// När nästa kort i de valda ämnena blir på tur, eller null om det finns nya kort.
export function nextDue(deck, cards, topics, now) {
  let first = Infinity;
  for (const c of deck) {
    if (!topics.has(c.topic)) continue;
    const r = cards[c.id];
    if (!r || r.box < KNOWN_BOX) return now;
    first = Math.min(first, r.due);
  }
  return first === Infinity ? null : first;
}

// "om 3 timmar", "i morgon" …
export function whenText(due, now) {
  const h = (due - now) / 3600e3;
  if (h <= 0) return 'nu';
  if (h < 1) return `om ${Math.max(1, Math.round(h * 60))} minuter`;
  if (h < 20) return `om ${Math.round(h)} ${Math.round(h) === 1 ? 'timme' : 'timmar'}`;
  const d = Math.round(h / 24);
  return d <= 1 ? 'i morgon' : `om ${d} dagar`;
}
