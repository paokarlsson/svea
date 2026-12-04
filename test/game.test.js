import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game, RULES, LEVELS, levelForAge, maxRounds, difficultyForRound, puzzleLevel, trimOptions } from '../js/game.js';
import { TurnOrder } from '../js/order.js';
import { buildGeo } from '../js/klur-map.js';
import { buildWorld, makePuzzle, isRight, lettersOf, TYPE_IDS } from '../js/klur-puzzles.js';

const world = buildWorld(buildGeo(JSON.parse(readFileSync(new URL('../data/sverige.json', import.meta.url)))));

// Deterministisk slump (mulberry32) så att testerna går att upprepa.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(players, { seed = 1, rules = {}, categories } = {}) {
  let time = 0;
  const clock = () => time;
  const game = new Game({ players, world, categories, rng: seeded(seed), clock, rules: { ...RULES, ...rules } });
  return {
    game,
    advance: (ms) => {
      time += ms;
      game.tick();
    },
  };
}

const trio = [
  { alias: 'Ada', level: 'barn' },
  { alias: 'Bo', level: 'normal' },
  { alias: 'Cy', level: 'nord' },
];

// Rätt och fel svar på en kluring, vilket sätt den än besvaras på.
function rightAnswer(puzzle) {
  const a = puzzle.answer;
  if (a.kind === 'choice' || a.kind === 'shapes') return a.correct;
  if (a.kind === 'tiles') return lettersOf(a.word);
  if (a.kind === 'map') return a.target;
  return [...a.targets];
}

function wrongAnswer(puzzle) {
  const a = puzzle.answer;
  if (a.kind === 'choice' || a.kind === 'shapes') return (a.correct + 1) % a.options.length;
  if (a.kind === 'tiles') return lettersOf(a.word).slice(1);
  if (a.kind === 'map') return 'Ingenstans';
  return a.targets.slice(1);
}

function answerCorrectly(game) {
  if (game.current.type === 'frikort') return game.useFrikort();
  return game.answer(rightAnswer(game.current.puzzle));
}

test('ålder ger förvald nivå', () => {
  assert.equal(levelForAge(6), 'barn');
  assert.equal(levelForAge(9), 'normal');
  assert.equal(levelForAge(14), 'normal');
  assert.equal(levelForAge(15), 'nord');
  assert.equal(levelForAge(NaN), 'normal');
});

test('trappan har lika många steg som matchen kan ha rundor', () => {
  assert.equal(maxRounds(2, 3), 5);
  assert.equal(maxRounds(3, 3), 8);
  assert.equal(maxRounds(8, 3), 23);
  assert.equal(difficultyForRound(1, 5), 0);
  assert.equal(difficultyForRound(3, 5), 0.5);
  assert.equal(difficultyForRound(5, 5), 1);
});

test('nivån styr hur kluriga uppgifterna blir', () => {
  for (const [key, l] of Object.entries(LEVELS)) {
    assert.equal(puzzleLevel(key, 0), l.from);
    assert.equal(puzzleLevel(key, 1), l.to);
    let last = 0;
    for (let d = 0; d <= 1; d += 0.05) {
      const lv = puzzleLevel(key, d);
      assert.ok(Number.isInteger(lv) && lv >= 1 && lv <= 5 && lv >= last, `${key} ${d}`);
      last = lv;
    }
  }
  assert.ok(puzzleLevel('barn', 0.5) <= puzzleLevel('normal', 0.5));
  assert.ok(puzzleLevel('normal', 0.5) <= puzzleLevel('nord', 0.5));
});

test('färre alternativ: rätt svar är kvar och ordningen behålls', () => {
  const rng = seeded(2);
  for (const type of TYPE_IDS) {
    for (let i = 0; i < 60; i++) {
      const full = makePuzzle(world, type, 1 + (i % 5), rng);
      const p = trimOptions(full, 3, rng);
      const a = p.answer;
      if (a.kind !== 'choice' && a.kind !== 'shapes') {
        assert.equal(p, full);
        continue;
      }
      // Landsdelarna har bara tre alternativ från början. Då tas inget bort.
      const before = full.answer.options.length;
      assert.ok(before === 4 || (full.answer.options.includes('Norrland') && before === 3), type);
      assert.equal(a.options.length, 3);
      assert.deepEqual(a.options[a.correct], full.answer.options[full.answer.correct]);
      assert.ok(isRight(p, a.correct) && !isRight(p, (a.correct + 1) % 3));
      const at = a.options.map((o) => full.answer.options.indexOf(o));
      assert.deepEqual(at, [...at].sort((x, y) => x - y), 'samma ordning som förut');
      assert.equal(full.answer.options.length, before, 'originalet är orört');
    }
  }
});

test('kluringen följer nivån för den som håller mobilen', () => {
  const { game } = setup(trio, { rules: { frikortChance: 0 } });
  game.startRound();
  for (let i = 0; i < 40; i++) {
    const { level, puzzle } = game.current;
    assert.equal(level, game.player().level);
    assert.equal(puzzle.level, puzzleLevel(level, game.difficulty()));
    const a = puzzle.answer;
    if (a.kind === 'choice' || a.kind === 'shapes') {
      const three = a.options.includes('Norrland') && a.options.includes('Götaland');
      assert.equal(a.options.length, three ? 3 : LEVELS[level].options);
    }
    assert.equal(answerCorrectly(game), 'correct');
    game.ready();
  }
});

test('bara de ikryssade sorterna kommer, och alla kommer med', () => {
  const picked = ['baklanges', 'udda', 'galna'];
  const { game } = setup(trio, { rules: { frikortChance: 0 }, categories: [...picked, 'finns-inte'] });
  assert.deepEqual(game.categories, picked);
  game.startRound();
  const types = [];
  for (let i = 0; i < 30; i++) {
    types.push(game.current.puzzle.type);
    answerCorrectly(game);
    game.ready();
  }
  assert.deepEqual([...new Set(types)].sort(), [...picked].sort());
  for (let i = 1; i < types.length; i++) assert.notEqual(types[i], types[i - 1], 'inte samma sort två gånger i rad');
});

test('utan ikryssade sorter spelas alla', () => {
  const { game } = setup(trio, { categories: [] });
  assert.deepEqual(game.categories, TYPE_IDS);
});

test('matchen blir svårare för varje runda', () => {
  const { game, advance } = setup(trio, { seed: 8 });
  const levels = [];
  while (game.phase !== 'over') {
    game.startRound();
    levels.push(game.difficulty());
    advance(RULES.fuseMaxMs);
    game.nextRound();
  }
  assert.equal(levels[0], 0);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] > levels[i - 1]);
  game.newMatch();
  game.startRound();
  assert.equal(game.difficulty(), 0, 'revansch börjar om från början');
});

test('turordning: alla får en tur per varv, aldrig samma två gånger i rad', () => {
  const order = new TurnOrder(seeded(5));
  const alive = [0, 1, 2, 3, 4];
  let current = 2;
  order.reset(alive, current);
  const turns = [current];
  for (let i = 0; i < 4; i++) turns.push((current = order.next(alive, current)));
  assert.deepEqual([...turns].sort(), alive, 'första varvet');
  for (let i = 0; i < 200; i++) {
    const next = order.next(alive, current);
    assert.notEqual(next, current);
    current = next;
  }
});

test('turordning med två spelare växlar', () => {
  const order = new TurnOrder(seeded(6));
  let current = 0;
  order.reset([0, 1], current);
  for (let i = 0; i < 10; i++) {
    const next = order.next([0, 1], current);
    assert.equal(next, 1 - current);
    current = next;
  }
});

test('rätt svar skickar vidare, fel svar ger straff, spärr och ny kluring', () => {
  const { game, advance } = setup(trio, { rules: { frikortChance: 0 } });
  game.startRound();
  const first = game.holder;
  const before = game.remainingMs();
  const q = game.current;
  const wrong = wrongAnswer(q.puzzle);
  assert.equal(game.answer(wrong), 'wrong');
  assert.equal(game.remainingMs(), before - RULES.wrongPenaltyMs);
  assert.equal(game.answer(rightAnswer(q.puzzle)), null, 'spärrad efter fel svar');
  assert.equal(game.current, q, 'samma kluring under spärren, så att facit kan visas');
  assert.deepEqual(q.given, wrong);
  assert.ok(game.wrongPending);
  advance(RULES.lockMs);
  assert.notEqual(game.current, q, 'ny kluring efter spärren');
  assert.ok(!game.wrongPending);
  assert.equal(game.holder, first);
  assert.equal(answerCorrectly(game), 'correct');
  assert.equal(game.phase, 'handover');
  assert.notEqual(game.holder, first);
});

test('alla sätt att svara räknas rätt', () => {
  const { game } = setup(trio, { seed: 4, rules: { frikortChance: 0 } });
  game.startRound();
  const kinds = new Set();
  for (let i = 0; i < 300; i++) {
    kinds.add(game.current.puzzle.answer.kind);
    assert.equal(answerCorrectly(game), 'correct', game.current?.puzzle.ask);
    game.ready();
    if (game.phase !== 'question') break;
  }
  // Barn får inga brickor eller kartor på de första nivåerna, men de andra får det.
  assert.ok(kinds.has('choice') && kinds.has('map'), [...kinds].join());
});

test('bomben smäller hos den som håller mobilen', () => {
  const { game, advance } = setup(trio);
  game.startRound();
  const holder = game.holder;
  advance(RULES.fuseMaxMs);
  assert.equal(game.phase, 'exploded');
  assert.equal(game.explosion.loser, holder);
  assert.equal(game.player(holder).lives, RULES.lives - 1);
  game.nextRound();
  assert.equal(game.phase, 'intro');
  assert.equal(game.holder, holder, 'förloraren startar nästa runda');
});

test('smäller det under överlämningen förlorar mottagaren', () => {
  const { game, advance } = setup(trio);
  game.startRound();
  answerCorrectly(game);
  const receiver = game.holder;
  advance(RULES.fuseMaxMs);
  assert.equal(game.explosion.loser, receiver);
  assert.ok(game.explosion.duringHandover);
  assert.equal(game.explosion.question, null);
});

test('fel svar kan spräcka bomben direkt, och facit följer med', () => {
  const { game } = setup(trio, { rules: { frikortChance: 0, fuseMinMs: 2000, fuseMaxMs: 2000, fuseFloorMs: 0 } });
  game.startRound();
  const { puzzle } = game.current;
  assert.equal(game.answer(wrongAnswer(puzzle)), 'wrong');
  assert.equal(game.phase, 'exploded');
  assert.deepEqual(game.explosion.question, { type: puzzle.type, solution: puzzle.solution, explain: puzzle.explain });
});

test('frikort dyker upp ibland och skickar vidare utan svar', () => {
  const { game } = setup(trio, { seed: 7 });
  game.startRound();
  let cards = 0;
  for (let i = 0; i < 500; i++) {
    if (game.current.type === 'frikort') {
      cards++;
      const holder = game.holder;
      assert.equal(game.answer(0), null);
      assert.ok(game.useFrikort());
      assert.notEqual(game.holder, holder);
    } else {
      answerCorrectly(game);
    }
    game.ready();
  }
  assert.ok(cards > 20 && cards < 100, `${cards} frikort på 500 frågor`);
});

test('paus stoppar timern', () => {
  const { game, advance } = setup(trio);
  game.startRound();
  const left = game.remainingMs();
  game.pause();
  advance(RULES.fuseMaxMs * 2);
  assert.equal(game.phase, 'question');
  game.resume();
  assert.equal(game.remainingMs(), left);
});

test('hel match: sist kvar vinner och revansch nollställer', () => {
  const { game, advance } = setup(trio, { seed: 8 });
  let rounds = 0;
  while (game.phase !== 'over') {
    game.startRound();
    for (let i = 0; i < 3; i++) {
      answerCorrectly(game);
      game.ready();
    }
    advance(RULES.fuseMaxMs);
    assert.equal(game.phase, 'exploded');
    game.nextRound();
    // Två spelare ska ut (6 liv) och vinnaren kan ha tappat 2: 6–8 rundor.
    assert.ok(++rounds <= 8, 'matchen tar högst 8 rundor med 3 spelare');
  }
  assert.ok(rounds >= 6);
  assert.equal(game.alive().length, 1);
  assert.equal(game.winner, game.alive()[0].id);
  game.newMatch();
  assert.equal(game.phase, 'intro');
  assert.ok(game.players.every((p) => p.lives === RULES.lives));
});

test('utslagna spelare får aldrig mobilen', () => {
  const { game, advance } = setup(trio, { seed: 9 });
  while (game.phase !== 'over') {
    game.startRound();
    for (let i = 0; i < 10; i++) {
      assert.ok(game.player().lives > 0);
      answerCorrectly(game);
      assert.ok(game.player().lives > 0);
      game.ready();
    }
    advance(RULES.fuseMaxMs);
    game.nextRound();
  }
});

test('rundan varar så länge reglerna säger och blir kortare, men aldrig för kort', () => {
  for (let seed = 1; seed < 50; seed++) {
    const { game } = setup(trio, { seed });
    game.startRound();
    assert.ok(game.fuseMs >= RULES.fuseMinMs && game.fuseMs <= RULES.fuseMaxMs);
    assert.ok(game.fuseFor(5) < RULES.fuseMaxMs * RULES.fuseDecay ** 4 + 1);
    assert.ok(game.fuseFor(40) >= RULES.fuseFloorMs);
  }
});

test('den som sprängs väljer högst två av matchens sorter till nästa runda', () => {
  const picked = ['gator', 'vatten', 'skuggan', 'zoomen'];
  const { game, advance } = setup(trio, { rules: { frikortChance: 0 }, categories: picked });
  game.startRound();
  advance(RULES.fuseMaxMs);
  const loser = game.explosion.loser;
  assert.equal(game.chooser, loser);
  game.nextRound();
  game.chooseCategories(['vatten', 'udda', 'zoomen', 'gator']);
  assert.deepEqual(game.roundCategories, ['vatten', 'zoomen'], 'bara matchens sorter, högst två');
  game.startRound();
  for (let i = 0; i < 12; i++) {
    assert.ok(['vatten', 'zoomen'].includes(game.current.puzzle.type));
    answerCorrectly(game);
    game.ready();
  }
  advance(RULES.fuseMaxMs);
  game.nextRound();
  game.chooseCategories([]);
  assert.deepEqual(game.roundCategories, picked, 'ingen vald: alla matchens sorter blandas');
  game.chooseCategories(['vatten']);
  game.newMatch();
  assert.deepEqual(game.roundCategories, picked, 'revansch börjar med alla matchens sorter');
});

test('pulsen är lugn de två första varven och ökar sedan mot smällen', () => {
  const { game, advance } = setup(trio, { rules: { frikortChance: 0 } });
  game.startRound();
  // Två hela varv med tre spelare: starten plus fem överlämningar.
  for (let i = 0; i < 5; i++) {
    advance(1000);
    assert.equal(game.progress(), 0, `lugnt efter ${i + 1} överlämningar`);
    answerCorrectly(game);
    game.ready();
  }
  advance(1000);
  answerCorrectly(game); // första överlämningen i tredje varvet
  assert.ok(!game.isCalm());
  assert.equal(game.progress(), 0);
  advance(5000);
  const p1 = game.progress();
  advance(5000);
  const p2 = game.progress();
  assert.ok(p1 > 0 && p2 > p1, 'ökar efter det lugna läget');
  advance(game.remainingMs() - 1);
  assert.ok(game.progress() > 0.99);
});

test('det lugna läget slutar senast halvvägs', () => {
  const { game, advance } = setup(trio, { rules: { frikortChance: 0 } });
  game.startRound();
  advance(game.fuseMs * 0.5 - 10);
  assert.ok(game.isCalm());
  advance(20);
  assert.ok(!game.isCalm());
  advance(game.fuseMs * 0.25);
  assert.ok(Math.abs(game.progress() - 0.5) < 0.01);
});

test('fel svar får tempot att hoppa framåt', () => {
  const { game, advance } = setup(trio, { rules: { frikortChance: 0 } });
  game.startRound();
  advance(game.fuseMs * 0.6);
  const before = game.progress();
  game.answer(wrongAnswer(game.current.puzzle));
  assert.ok(game.progress() > before);
});

test('paus påverkar inte tempot', () => {
  const { game, advance } = setup(trio);
  game.startRound();
  advance(game.fuseMs * 0.7);
  const before = game.progress();
  game.pause();
  advance(60000);
  game.resume();
  assert.ok(Math.abs(game.progress() - before) < 1e-9);
});

test('en pågående runda kan sparas och fortsätta pausad', () => {
  let time = 0;
  const clock = () => time;
  const game = new Game({ players: trio, world, rng: seeded(11), clock, categories: ['gator', 'udda'] });
  game.startRound();
  answerCorrectly(game);
  game.ready();
  time += 40000;
  game.tick();
  const holder = game.holder;
  const remaining = game.remainingMs();
  const progress = game.progress();
  game.players[2].lives = 1;
  const saved = JSON.parse(JSON.stringify(game.snapshot()));

  time += 3600000; // appen var stängd en timme
  const back = Game.restore(saved, { world, rng: seeded(12), clock });
  assert.ok(back);
  assert.equal(back.phase, 'handover');
  assert.ok(back.paused, 'fortsätter pausad');
  assert.equal(back.holder, holder);
  assert.equal(back.remainingMs(), remaining, 'ingen tid försvann');
  assert.ok(Math.abs(back.progress() - progress) < 1e-9);
  assert.deepEqual(back.players.map((p) => p.lives), [3, 3, 1]);
  assert.deepEqual(back.categories, ['gator', 'udda']);
  back.resume();
  back.ready();
  assert.equal(back.phase, 'question');
  assert.equal(back.round, 1);
});

test('smällen och vinnaren kan sparas och visas igen', () => {
  let time = 0;
  const game = new Game({ players: trio, world, rng: seeded(13), clock: () => time });
  game.startRound();
  time += RULES.fuseMaxMs;
  game.tick();
  const back = Game.restore(JSON.parse(JSON.stringify(game.snapshot())), { world, clock: () => time });
  assert.equal(back.phase, 'exploded');
  assert.equal(back.explosion.loser, game.explosion.loser);
  assert.deepEqual(back.explosion.question, game.explosion.question);
  assert.equal(back.chooser, game.chooser);
  back.nextRound();
  assert.equal(back.phase, 'intro');
  assert.equal(back.holder, game.chooser);
});

test('trasiga eller gamla sparningar ignoreras', () => {
  assert.equal(Game.restore(null, { world }), null);
  assert.equal(Game.restore({ v: 0 }, { world }), null);
  assert.equal(Game.restore({ v: 1, players: [{ alias: 'A', level: 'normal', lives: 3 }] }, { world }), null);
  const game = new Game({ players: trio, world, rng: seeded(14) });
  const snap = game.snapshot();
  assert.equal(Game.restore({ ...snap, holder: 7 }, { world }), null);
  assert.equal(Game.restore({ ...snap, phase: 'question', timer: null }, { world }), null);
});
