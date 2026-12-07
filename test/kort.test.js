import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGeo, hitTest, insideCrop } from '../js/klur-map.js';
import { buildWorld, isRight } from '../js/klur-puzzles.js';
import { PART_NAMES } from '../js/klur-data.js';
import {
  TOPICS,
  FACTS,
  buildDeck,
  makeQuestion,
  grade,
  nextCard,
  extraCard,
  newSession,
  present,
  topicStats,
  nextDue,
  whenText,
  siblingOf,
  AGAIN_AFTER,
  LATER_AFTER,
  CHECK_AFTER,
  MAX_LEARNING,
  KNOWN_BOX,
} from '../js/kort.js';

const geo = buildGeo(JSON.parse(readFileSync(new URL('../data/sverige.json', import.meta.url))));
const world = buildWorld(geo);
const deck = buildDeck(world);
const DAY = 864e5;

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Korten ----------

test('det finns kort om allt på papprena', () => {
  const ids = new Set(deck.map((c) => c.id));
  assert.equal(ids.size, deck.length);
  for (const l of geo.landskap) {
    for (const k of ['namn', 'peka', 'del']) assert.ok(ids.has(`${k}:${l.id}`), `${k}:${l.id}`);
  }
  for (const it of [...geo.lakes, ...geo.rivers]) {
    for (const k of ['namn', 'peka']) assert.ok(ids.has(`${k}:${it.id}`), `${k}:${it.id}`);
  }
  assert.equal(deck.length, 25 * 3 + 9 * 2 + 14 * 2 + FACTS.length);
  for (const t of TOPICS) assert.ok(deck.some((c) => c.topic === t.id), t.id);
});

test('varje fråga har exakt ett rätt svar', () => {
  const rng = seeded(11);
  for (let round = 0; round < 20; round++) {
    for (const card of deck) {
      const q = makeQuestion(world, card, rng);
      const a = q.answer;
      if (a.kind === 'choice') {
        assert.equal(new Set(a.options).size, a.options.length, `${card.id}: dubbletter`);
        assert.ok(a.options.length >= 3, card.id);
        assert.equal(a.options[a.correct], q.solution, card.id);
        assert.ok(isRight(q, a.correct), card.id);
        for (let i = 0; i < a.options.length; i++) if (i !== a.correct) assert.ok(!isRight(q, i), card.id);
      } else {
        assert.equal(a.kind, 'map', card.id);
        assert.equal(a.target, card.item);
        assert.ok(isRight(q, card.item));
        assert.ok(!isRight(q, 'Skåne') || card.item === 'Skåne');
      }
    }
  }
});

test('felsvaren är troliga: grannar och sådant som ligger nära', () => {
  const rng = seeded(5);
  for (let round = 0; round < 30; round++) {
    for (const card of deck.filter((c) => c.kind === 'namn')) {
      const q = makeQuestion(world, card, rng);
      const wrong = q.answer.options.filter((o) => o !== card.item);
      const me = world.info.get(card.item);
      assert.equal(wrong.length, 3, card.id);
      for (const w of wrong) {
        const o = world.info.get(w);
        assert.equal(o.kind, me.kind, `${card.id}: ${w}`);
        if (me.kind === 'landskap') {
          const a = geo.byId.get(card.item).center;
          const b = geo.byId.get(w).center;
          const near = me.neighbors.includes(w) || o.part === me.part || Math.hypot(a[0] - b[0], a[1] - b[1]) < 250;
          assert.ok(near, `${card.id}: ${w} ligger för långt bort`);
        } else {
          assert.ok(Math.abs(o.num - me.num) <= 5, `${card.id}: ${w}`);
        }
      }
    }
  }
});

test('det markerade och det man ska trycka på syns på kartan', () => {
  for (const card of deck.filter((c) => c.kind === 'namn' || c.kind === 'peka')) {
    const q = makeQuestion(world, card, seeded(1));
    const map = q.show ?? q.answer.map;
    const crop = map.crop ?? geo.view;
    assert.ok(insideCrop(geo.byId.get(card.item), crop), card.id);
    if (card.kind === 'namn') assert.equal(map.classes[card.item], 'mark');
    else assert.equal(q.reveal.map.classes[card.item], 'right');
  }
  // Ett tryck mitt i landskapet träffar det, även på hela Sverigekartan.
  for (const l of geo.landskap) assert.equal(hitTest(geo, l.center, 'landskap', 5)?.id, l.id);
});

test('landsdelarna stämmer med kartan och boken', () => {
  for (const card of deck.filter((c) => c.kind === 'del')) {
    const q = makeQuestion(world, card, seeded(2));
    assert.equal(q.solution, PART_NAMES[geo.byId.get(card.item).part]);
    assert.deepEqual(q.answer.options, ['Götaland', 'Svealand', 'Norrland']);
  }
  const part = (id) => makeQuestion(world, deck.find((c) => c.id === `del:${id}`)).solution;
  assert.equal(part('Gästrikland'), 'Norrland');
  assert.equal(part('Dalarna'), 'Svealand');
  assert.equal(part('Värmland'), 'Svealand');
  assert.equal(part('Dalsland'), 'Götaland');
  assert.equal(part('Gotland'), 'Götaland');
});

// ---------- Schemat ----------

const byId = (id) => deck.find((c) => c.id === id);

// Spelar n kort. answer(card, i) avgör om svaret blir rätt. Ger korten i ordning.
function play(cards, session, n, answer, now = 0, rng = seeded(3)) {
  const shown = [];
  for (let i = 0; i < n; i++) {
    const card = nextCard(deck, cards, session, now, rng);
    if (!card) break;
    present(session, card);
    shown.push(card.id);
    grade(cards, card, answer(card, i), now, session);
  }
  return shown;
}

test('ett kort man missar kommer igen efter tre andra kort', () => {
  const cards = {};
  const s = newSession(['landskap']);
  let missed = null;
  const shown = play(cards, s, 12, (card, i) => {
    if (i === 0) {
      missed = card.id;
      return false;
    }
    return true;
  });
  assert.equal(shown.indexOf(missed, 1), AGAIN_AFTER + 1, shown.join(' '));
  assert.equal(cards[missed].wrong, 1);
});

test('kan man ett kort direkt kommer kortet åt andra hållet efter tio kort, och sedan kan man båda', () => {
  const cards = {};
  const s = newSession(['landskap']);
  const shown = play(cards, s, 40, () => true);
  const first = byId(shown[0]);
  const sib = siblingOf(first);
  assert.equal(shown.indexOf(sib), CHECK_AFTER + 1, shown.join(' '));
  assert.equal(shown.indexOf(first.id, 1), -1, 'kortet självt kommer inte igen samma omgång');
  assert.equal(cards[first.id].box, KNOWN_BOX);
  assert.equal(cards[sib].box, KNOWN_BOX);
  assert.ok(!cards[first.id].pair);
  assert.ok(cards[first.id].due > 0.5 * DAY && cards[first.id].due <= DAY);
  // Varje kort visas bara en gång när man kan allt direkt.
  assert.equal(new Set(shown).size, shown.length);
});

test('kort utan något åt andra hållet kommer själva igen efter tio kort', () => {
  const cards = {};
  const s = newSession(['landsdelar', 'fakta']);
  const shown = play(cards, s, 30, () => true);
  assert.equal(shown.indexOf(shown[0], 1), CHECK_AFTER + 1, shown.join(' '));
  assert.equal(cards[shown[0]].box, KNOWN_BOX);
});

test('missar man kontrollen övas båda korten igen', () => {
  const cards = {};
  const s = newSession(['sjoar']);
  const a = byId('namn:Vänern');
  present(s, a);
  assert.equal(grade(cards, a, true, 0, s), 'pair');
  assert.ok(cards['namn:Vänern'].pair);
  const b = byId('peka:Vänern');
  present(s, b);
  assert.equal(grade(cards, b, false, 0, s), 'wrong');
  assert.equal(cards['peka:Vänern'].box, 0);
  assert.equal(cards['namn:Vänern'].box, 1);
  assert.ok(!cards['namn:Vänern'].pair);
  assert.equal(s.wait.get('peka:Vänern'), s.turn + AGAIN_AFTER);
  assert.equal(s.wait.get('namn:Vänern'), s.turn + LATER_AFTER);
});

test('kan man redan kortet åt andra hållet kan man det nya direkt', () => {
  const cards = { 'peka:Siljan': { box: 3, due: 5 * DAY, right: 2, wrong: 0 } };
  assert.equal(grade(cards, byId('namn:Siljan'), true, 0), 'known');
  assert.equal(cards['namn:Siljan'].box, KNOWN_BOX);
});

test('en kontroll som väntar från förra gången kommer först nästa gång', () => {
  const cards = { 'namn:Hornavan': { box: 1, due: 0, right: 1, wrong: 0, pair: true } };
  const card = nextCard(deck, cards, newSession(['sjoar']), 0);
  assert.equal(card.id, 'peka:Hornavan');
  assert.deepEqual(topicStats(deck, cards, 'sjoar', 0).due, 0);
});

test('aldrig fler än fem kort att lära sig åt gången, och syskonkort hålls isär', () => {
  const cards = {};
  const s = newSession(TOPICS.map((t) => t.id));
  const rng = seeded(9);
  const r2 = seeded(3);
  const shown = [];
  for (let i = 0; i < 300; i++) {
    const card = nextCard(deck, cards, s, 0, r2);
    assert.ok(card);
    present(s, card);
    const learning = Object.values(cards).filter((r) => r.box < KNOWN_BOX && !r.pair && !r.probe).length;
    const isNew = !cards[card.id] && !cards[siblingOf(card)]?.pair;
    if (isNew) assert.ok(learning < MAX_LEARNING, `nytt kort med ${learning} i inlärning`);
    if (i) assert.notEqual(card.id, shown[i - 1], 'samma kort två gånger i rad');
    // Ett kort som väntar på sin kontroll visas inte.
    assert.ok(!cards[card.id]?.pair, card.id);
    shown.push(card.id);
    grade(cards, card, rng() < 0.6, 0, s);
  }
  // Kort om samma sak kommer aldrig som nya direkt efter varandra.
  const item = (id) => id.slice(id.indexOf(':') + 1);
  const seen = new Set();
  for (let i = 0; i < shown.length; i++) {
    if (!seen.has(shown[i])) {
      for (const prev of shown.slice(Math.max(0, i - 3), i)) {
        if (item(prev) === item(shown[i]) && !seen.has(siblingOf(byId(shown[i])))) assert.fail(`${prev} och ${shown[i]} kom tätt`);
      }
    }
    seen.add(shown[i]);
  }
});

test('rätt svar ger allt längre tid till nästa gång, fel svar börjar om', () => {
  const card = byId('del:Uppland');
  const cards = {};
  let now = 0;
  const gaps = [];
  for (let i = 0; i < 7; i++) {
    grade(cards, card, true, now);
    gaps.push(Math.round((cards[card.id].due - now) / DAY));
    now = cards[card.id].due;
  }
  assert.deepEqual(gaps, [0, 1, 3, 7, 16, 35, 35]);
  grade(cards, card, false, now);
  assert.equal(cards[card.id].box, 0);
  assert.equal(cards[card.id].due, now);
});

test('Öva ändå flyttar inte upp ett kort som inte var på tur', () => {
  const r = { box: 3, due: 5 * DAY, right: 2, wrong: 0 };
  const cards = { 'peka:Vänern': r, 'namn:Vänern': { ...r, box: 2 } };
  grade(cards, byId('peka:Vänern'), true, 0, null, true);
  assert.equal(cards['peka:Vänern'].box, 3);
  const s = newSession(['sjoar']);
  assert.equal(extraCard(deck, cards, s).id, 'namn:Vänern');
  grade(cards, byId('peka:Vänern'), false, 0, null, true);
  assert.equal(cards['peka:Vänern'].box, 0);
});

test('statistik och när nästa kort kommer', () => {
  const cards = { 'peka:Vänern': { box: 3, due: 2 * DAY }, 'namn:Vänern': { box: 0, due: 0 } };
  const s = topicStats(deck, cards, 'sjoar', 0);
  assert.deepEqual(s, { total: 18, known: 1, due: 1, fresh: 16 });
  assert.equal(nextDue(deck, cards, new Set(['sjoar']), 0), 0);
  const all = Object.fromEntries(deck.filter((c) => c.topic === 'sjoar').map((c) => [c.id, { box: 2, due: DAY }]));
  assert.equal(nextDue(deck, all, new Set(['sjoar']), 0), DAY);
  assert.equal(whenText(DAY, 0), 'i morgon');
  assert.equal(whenText(3 * 3600e3, 0), 'om 3 timmar');
  assert.equal(whenText(7 * DAY, 0), 'om 7 dagar');
});
