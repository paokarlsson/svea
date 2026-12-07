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
  newSession,
  present,
  topicStats,
  warmup,
  siblingOf,
  GAPS,
  AGAIN_AFTER,
  CHECK_AFTER,
  MAX_LEARNING,
  KNOWN_BOX,
} from '../js/kort.js';

const geo = buildGeo(JSON.parse(readFileSync(new URL('../data/sverige.json', import.meta.url))));
const world = buildWorld(geo);
const deck = buildDeck(world);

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
function play(cards, session, n, answer, rng = seeded(3)) {
  const shown = [];
  for (let i = 0; i < n; i++) {
    const card = nextCard(deck, cards, session, rng);
    if (!card) break;
    present(session, card);
    shown.push(card.id);
    grade(cards, card, answer(card, i), session);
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
  assert.equal(shown.indexOf(first.id, 1), -1, 'kortet självt kommer inte igen så snart');
  assert.equal(cards[first.id].box, KNOWN_BOX);
  assert.equal(cards[sib].box, KNOWN_BOX);
  assert.ok(!cards[first.id].pair);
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
  assert.equal(grade(cards, byId('namn:Vänern'), true, s), 'pair');
  assert.ok(cards['namn:Vänern'].pair);
  assert.equal(nextCard(deck, cards, { ...s, turn: s.turn + CHECK_AFTER, recent: [] }).id, 'peka:Vänern');
  assert.equal(grade(cards, byId('peka:Vänern'), false, s), 'wrong');
  assert.equal(cards['peka:Vänern'].box, 0);
  assert.equal(cards['peka:Vänern'].at, s.turn + AGAIN_AFTER);
  assert.equal(cards['namn:Vänern'].box, 1);
  assert.ok(!cards['namn:Vänern'].pair);
});

test('kan man redan kortet åt andra hållet kan man det nya direkt', () => {
  const cards = { 'peka:Siljan': { box: 3, at: 500, right: 2, wrong: 0 } };
  assert.equal(grade(cards, byId('namn:Siljan'), true, newSession(['sjoar'])), 'known');
  assert.equal(cards['namn:Siljan'].box, KNOWN_BOX);
});

test('allt räknas i kort: repetitionerna glesas ut, och fel svar börjar om', () => {
  const card = byId('del:Uppland');
  const cards = {};
  const s = newSession(['landsdelar']);
  const gaps = [];
  for (let i = 0; i < 7; i++) {
    s.turn = cards[card.id]?.at ?? 0; // kortet är på tur
    grade(cards, card, true, s);
    gaps.push(cards[card.id].at - s.turn);
  }
  assert.deepEqual(gaps, [CHECK_AFTER, ...GAPS.slice(2), GAPS[6]]);
  grade(cards, card, false, s);
  assert.equal(cards[card.id].box, 0);
  assert.equal(cards[card.id].at, s.turn + AGAIN_AFTER);
});

test('ett kunnat kort som kommer före sin tur stannar i sin låda', () => {
  const cards = { 'del:Uppland': { box: 3, at: 100, right: 2, wrong: 0 } };
  const s = newSession(['landsdelar'], 50);
  assert.equal(grade(cards, byId('del:Uppland'), true, s), 'kept');
  assert.equal(cards['del:Uppland'].box, 3);
  assert.equal(cards['del:Uppland'].at, 51 + GAPS[3]);
});

test('korten tar aldrig slut, och det som är på tur kommer först', () => {
  const cards = Object.fromEntries(deck.filter((c) => c.topic === 'fakta').map((c, i) => [c.id, { box: 4, at: 1000 + i, right: 3, wrong: 0 }]));
  cards['fakta:norr'].at = 5;
  const s = newSession(['fakta'], 10);
  assert.equal(nextCard(deck, cards, s).id, 'fakta:norr');
  const shown = play(cards, s, 60, () => true);
  assert.equal(shown.length, 60);
});

test('en ny dag börjar med de svagaste korten', () => {
  const cards = {
    'del:Skåne': { box: 4, at: 900 },
    'del:Dalarna': { box: 0, at: 300 },
    'del:Uppland': { box: 2, at: 120 },
    'del:Närke': { box: 1, at: 200 },
    'namn:Öland': { box: 1, at: 50, pair: true, checkAt: 50 },
  };
  const warm = warmup(deck, cards, new Set(['landskap', 'landsdelar']));
  assert.deepEqual(warm, ['del:Dalarna', 'peka:Öland', 'del:Närke', 'del:Uppland']);
  const s = newSession(['landskap', 'landsdelar'], 100, warm);
  assert.deepEqual(play(cards, s, 4, () => true).slice(0, 4), warm);
});

test('aldrig fler än fem missade kort åt gången, och syskonkort hålls isär', () => {
  const cards = {};
  const s = newSession(TOPICS.map((t) => t.id));
  const rng = seeded(9);
  const r2 = seeded(3);
  const shown = [];
  const learns = (r) => r.box < KNOWN_BOX && !r.pair && !r.probe;
  for (let i = 0; i < 400; i++) {
    const card = nextCard(deck, cards, s, r2);
    assert.ok(card);
    present(s, card);
    const learning = Object.values(cards).filter(learns).length;
    const isNew = !cards[card.id] && !cards[siblingOf(card)]?.pair;
    if (isNew) assert.ok(learning < MAX_LEARNING, `nytt kort med ${learning} i inlärning`);
    if (i) assert.notEqual(card.id, shown[i - 1], 'samma kort två gånger i rad');
    assert.ok(!cards[card.id]?.pair, `${card.id} väntar på sin kontroll`);
    shown.push(card.id);
    grade(cards, card, rng() < 0.6, s);
  }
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

test('statistik per ämne', () => {
  const cards = { 'peka:Vänern': { box: 3, at: 200 }, 'namn:Vänern': { box: 0, at: 5 }, 'namn:Siljan': { box: 1, at: 50, pair: true, checkAt: 50 } };
  assert.deepEqual(topicStats(deck, cards, 'sjoar', 10), { total: 18, known: 1, due: 1, fresh: 14 });
  assert.deepEqual(topicStats(deck, cards, 'sjoar', 60), { total: 18, known: 1, due: 2, fresh: 14 });
});
