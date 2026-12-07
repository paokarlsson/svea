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
  AGAIN_AFTER,
  LATER_AFTER,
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

// Spelar n kort. answer(card) avgör om svaret blir rätt. Ger korten i ordning.
function play(cards, session, n, answer, now = 0, rng = seeded(3)) {
  const shown = [];
  for (let i = 0; i < n; i++) {
    const card = nextCard(deck, cards, session, now, rng);
    if (!card) break;
    present(session, card);
    shown.push(card.id);
    cards[card.id] = grade(cards[card.id], answer(card, i), now, session);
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

test('ett nytt kort kommer en gång till samma omgång, sedan i morgon', () => {
  const cards = {};
  const s = newSession(['sjoar']);
  const shown = play(cards, s, 60, () => true);
  assert.equal(shown.length, 36, 'två gånger var för 18 kort');
  const first = shown[0];
  assert.equal(shown.indexOf(first, 1), LATER_AFTER + 1, shown.join(' '));
  assert.equal(cards[first].box, KNOWN_BOX);
  assert.ok(cards[first].due > 0.5 * DAY && cards[first].due <= DAY);
  // Allt i ämnet är kunnat, och inget är på tur förrän i morgon.
  assert.equal(nextCard(deck, cards, newSession(['sjoar']), 0), null);
  assert.ok(nextCard(deck, cards, newSession(['sjoar']), DAY));
});

test('aldrig fler än fem kort att lära sig åt gången, och syskonkort hålls isär', () => {
  const cards = {};
  const s = newSession(TOPICS.map((t) => t.id));
  const rng = seeded(9);
  const shown = play(cards, s, 200, () => rng() < 0.6, 0, rng);
  assert.equal(shown.length, 200);
  for (let i = 1; i < shown.length; i++) assert.notEqual(shown[i], shown[i - 1], 'samma kort två gånger i rad');
  // Räkna kort i inlärning efter varje steg.
  const replay = {};
  const s2 = newSession(TOPICS.map((t) => t.id));
  const rng2 = seeded(9);
  const r2 = seeded(3);
  for (let i = 0; i < 200; i++) {
    const card = nextCard(deck, replay, s2, 0, r2);
    present(s2, card);
    const before = Object.values(replay).filter((r) => r.box < KNOWN_BOX).length;
    if (!replay[card.id]) assert.ok(before < MAX_LEARNING, `nytt kort med ${before} i inlärning`);
    replay[card.id] = grade(replay[card.id], rng2() < 0.6, 0, s2);
  }
  // Kort om samma sak kommer aldrig som nya direkt efter varandra.
  const item = (id) => id.slice(id.indexOf(':') + 1);
  const seen = new Set();
  for (let i = 0; i < shown.length; i++) {
    if (!seen.has(shown[i])) {
      for (const prev of shown.slice(Math.max(0, i - 3), i)) {
        if (item(prev) === item(shown[i])) assert.fail(`${prev} och ${shown[i]} kom tätt`);
      }
    }
    seen.add(shown[i]);
  }
});

test('rätt svar ger allt längre tid till nästa gång, fel svar börjar om', () => {
  let r;
  let now = 0;
  const gaps = [];
  for (let i = 0; i < 7; i++) {
    r = grade(r, true, now);
    gaps.push(Math.round((r.due - now) / DAY));
    now = r.due;
  }
  assert.deepEqual(gaps, [0, 1, 3, 7, 16, 35, 35]);
  r = grade(r, false, now);
  assert.equal(r.box, 0);
  assert.equal(r.due, now);
});

test('Öva ändå flyttar inte upp ett kort som inte var på tur', () => {
  const r = { box: 3, due: 5 * DAY, right: 2, wrong: 0 };
  assert.equal(grade(r, true, 0, null, true).box, 3);
  assert.equal(grade(r, false, 0, null, true).box, 0);
  const cards = { 'peka:Vänern': r, 'namn:Vänern': { ...r, box: 2 } };
  const s = newSession(['sjoar']);
  assert.equal(extraCard(deck, cards, s).id, 'namn:Vänern');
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
