// Spelmotorn för Passa kartan. Ren logik utan DOM, så att den går att testa
// i Node. Tiden kommer från clock() i millisekunder, så att testerna kan
// styra den.
import { makePuzzle, isRight, twistFor, TYPE_IDS } from './klur-puzzles.js';
import { TurnOrder } from './order.js';
import { pick, randInt, shuffle } from './random.js';

// Ändras om snapshot() får ett nytt format, så att gamla sparningar ignoreras.
const SNAPSHOT_VERSION = 1;

// Spelarens nivå styr hur kluriga uppgifterna är. Kluringarna har nivå 1–5,
// och varje spelare rör sig mellan from och to under matchen. Barn får
// dessutom ett svarsalternativ mindre.
export const LEVELS = {
  barn: { label: 'Barn', options: 3, from: 1, to: 2 },
  normal: { label: 'Normal', options: 4, from: 1, to: 4 },
  nord: { label: 'Nörd', options: 4, from: 2, to: 5 },
};

// Trappan har minst så här många steg, så att den inte blir för brant med få spelare.
export const MIN_STEPS = 10;

export function levelForAge(age) {
  if (!Number.isFinite(age) || age <= 0) return 'normal';
  if (age < 9) return 'barn';
  if (age < 15) return 'normal';
  return 'nord';
}

// Det största antalet rundor en match kan ha: alla utom vinnaren förlorar alla
// liv, och vinnaren förlorar alla utom ett. Det är antalet steg i trappan.
export function maxRounds(players, lives) {
  return lives * players - 1;
}

export function difficultyForRound(round, totalRounds) {
  if (totalRounds <= 1) return 1;
  return Math.min(1, Math.max(0, (round - 1) / (totalRounds - 1)));
}

// Kluringens nivå (1–5) för en spelare när svårigheten är d (0–1).
export function puzzleLevel(level, d) {
  const { from, to } = LEVELS[level] ?? LEVELS.normal;
  return Math.round(from + (to - from) * Math.min(1, Math.max(0, d)));
}

// Tar bort felaktiga alternativ tills n är kvar. Ordningen behålls, eftersom
// en del alternativ står i storleksordning.
export function trimOptions(puzzle, n, rng) {
  const a = puzzle.answer;
  if ((a.kind !== 'choice' && a.kind !== 'shapes') || a.options.length <= n) return puzzle;
  const right = a.options[a.correct];
  const drop = new Set(
    shuffle(
      rng,
      a.options.map((_, i) => i).filter((i) => i !== a.correct),
    ).slice(0, a.options.length - n),
  );
  const options = a.options.filter((_, i) => !drop.has(i));
  return { ...puzzle, answer: { ...a, options, correct: options.indexOf(right) } };
}

export const RULES = {
  lives: 3,
  // Första rundans timer slumpas mellan min och max. Varje följande runda
  // blir kortare (fuseDecay), men aldrig under fuseFloorMs. En kluring tar
  // längre tid än en flagga, så det ska alltid hinna gå några turer.
  fuseMinMs: 150000,
  fuseMaxMs: 240000,
  fuseDecay: 0.9,
  fuseFloorMs: 75000,
  // I början tickar bomben lugnt i några varv innan tempot börjar öka: två
  // varv, eller ett när man är många. Det lugna läget slutar senast när halva
  // tiden har gått, så att det alltid hinner accelerera före smällen.
  calmLaps: 2,
  calmLapsMany: 1,
  manyPlayers: 5,
  calmMaxShare: 0.5,
  // Den som sprängs väljer sorter för nästa runda, högst så här många.
  maxRoundCategories: 2,
  // Fel svar: facit visas medan spärren ligger på. Spärren är så lång att det
  // inte lönar sig att chansa sig igenom alternativen.
  wrongPenaltyMs: 5000,
  lockMs: 3000,
  frikortChance: 0.1,
  // Från nivå 3 kan uppgiften vändas upp och ner eller börja skaka.
  twistLevel: 3,
  twistChance: 0.35,
};

// Faser:
//   intro     väntar på att den som startar rundan trycker "Starta"
//   question  någon håller mobilen och svarar (eller har fått ett frikort)
//   handover  rätt svar, mobilen är på väg till nästa spelare
//   exploded  bomben har smällt
//   over      en spelare är kvar
export class Game {
  constructor({ players, world, categories = TYPE_IDS, rng = Math.random, clock = () => Date.now(), rules = RULES }) {
    this.rng = rng;
    this.clock = clock;
    this.rules = rules;
    this.world = world;
    this.seen = new Set(); // handskrivna kluringar som redan visats
    // Sorterna som kryssades i för matchen. Rundans sorter väljs bland dem.
    this.categories = [...new Set(categories)].filter((c) => TYPE_IDS.includes(c));
    if (this.categories.length === 0) this.categories = [...TYPE_IDS];
    this.order = new TurnOrder(rng);
    this.players = players.map((p, i) => ({
      id: i,
      alias: p.alias,
      level: p.level in LEVELS ? p.level : 'normal',
      lives: rules.lives,
    }));
    this.questionCount = 0;
    this.newMatch();
  }

  newMatch() {
    for (const p of this.players) p.lives = this.rules.lives;
    this.phase = 'intro';
    this.holder = pick(this.rng, this.alive()).id;
    this.round = 0;
    this.roundCategories = [...this.categories];
    this.bag = [];
    this.lastCategory = null;
    this.chooser = null;
    this.explosion = null;
    this.winner = null;
    this.current = null;
    this.paused = null;
    this.wrongPending = false;
  }

  alive() {
    return this.players.filter((p) => p.lives > 0);
  }

  player(id = this.holder) {
    return this.players[id];
  }

  now() {
    return this.paused ? this.paused.at : this.clock();
  }

  startRound() {
    if (this.phase !== 'intro') return;
    this.round++;
    this.fuseMs = this.fuseFor(this.round);
    this.startedAt = this.clock();
    this.deadline = this.startedAt + this.fuseMs;
    this.calmEndedAt = null;
    this.order.reset(this.alive().map((p) => p.id), this.holder);
    this.lockedUntil = 0;
    this.serve();
  }

  // Rundans timer: slumpad, och kortare för varje runda.
  fuseFor(round) {
    const base = randInt(this.rng, this.rules.fuseMinMs, this.rules.fuseMaxMs);
    return Math.max(this.rules.fuseFloorMs, Math.round(base * this.rules.fuseDecay ** (round - 1)));
  }

  calmLaps() {
    return this.players.length >= this.rules.manyPlayers ? this.rules.calmLapsMany : this.rules.calmLaps;
  }

  serve() {
    this.phase = 'question';
    const wasCard = this.current?.type === 'frikort';
    if (!wasCard && this.questionCount > 0 && this.rng() < this.rules.frikortChance) {
      this.current = { type: 'frikort' };
      return;
    }
    this.questionCount++;
    const level = this.player().level;
    const puzzle = this.makePuzzle(level);
    const twist = puzzle.level >= this.rules.twistLevel ? twistFor(puzzle, this.rng, this.rules.twistChance) : null;
    this.current = { type: 'fraga', level, puzzle, twist, given: null };
  }

  // Rundans sorter i blandad ordning. Alla kommer en gång innan någon kommer
  // igen, och samma sort kommer inte två gånger i rad om det finns fler.
  nextCategory() {
    if (this.bag.length === 0) {
      this.bag = shuffle(this.rng, this.roundCategories);
      const end = this.bag.length - 1;
      if (end > 0 && this.bag[end] === this.lastCategory) [this.bag[0], this.bag[end]] = [this.bag[end], this.bag[0]];
    }
    return (this.lastCategory = this.bag.pop());
  }

  makePuzzle(level) {
    const lv = puzzleLevel(level, this.difficulty());
    for (let tries = 0; tries < 6; tries++) {
      try {
        const puzzle = makePuzzle(this.world, this.nextCategory(), lv, this.rng, this.seen);
        return trimOptions(puzzle, LEVELS[level].options, this.rng);
      } catch {
        // En generator hittade ingen uppgift: ta nästa sort.
      }
    }
    return trimOptions(makePuzzle(this.world, 'gator', lv, this.rng, this.seen), LEVELS[level].options, this.rng);
  }

  // Svårighetstrappan: första rundan är lättast, och sista möjliga rundan svårast.
  // Minst MIN_STEPS steg, så att trappan inte blir för brant med få spelare.
  difficulty() {
    return difficultyForRound(this.round, Math.max(MIN_STEPS, maxRounds(this.players.length, this.rules.lives)));
  }

  isLocked() {
    return this.now() < this.lockedUntil;
  }

  // given är det som isRight() tar: ett index, ett ord, ett namn eller en
  // lista med namn. Returnerar 'correct', 'wrong' eller null om svaret inte räknas.
  answer(given) {
    if (this.paused || this.phase !== 'question') return null;
    if (this.tick()) return null;
    if (this.current.type !== 'fraga' || this.isLocked()) return null;
    if (isRight(this.current.puzzle, given)) {
      this.passOn();
      return 'correct';
    }
    this.current.given = given;
    this.deadline -= this.rules.wrongPenaltyMs;
    this.lockedUntil = this.now() + this.rules.lockMs;
    this.wrongPending = true;
    this.tick();
    return 'wrong';
  }

  useFrikort() {
    if (this.paused || this.phase !== 'question' || this.current.type !== 'frikort') return false;
    if (this.tick()) return false;
    this.passOn();
    return true;
  }

  passOn() {
    // Turen flyttas direkt: smäller det under överlämningen är det mottagaren som förlorar.
    this.holder = this.order.next(this.alive().map((p) => p.id), this.holder);
    this.updateCalm();
    this.phase = 'handover';
    this.current = null;
  }

  ready() {
    if (this.paused || this.phase !== 'handover') return;
    if (this.tick()) return;
    this.serve();
  }

  remainingMs() {
    return this.deadline - this.now();
  }

  isCalm() {
    return this.calmEndedAt === null;
  }

  updateCalm() {
    if (!this.isCalm()) return;
    const latest = this.startedAt + this.fuseMs * this.rules.calmMaxShare;
    if (this.order.laps >= this.calmLaps() || this.now() >= latest) {
      this.calmEndedAt = Math.min(this.now(), latest);
    }
  }

  // Hur långt det har gått mot smällen efter det lugna läget, 0–1. Styr
  // pulsens tempo: 0 hela det lugna läget, sedan jämnt upp till 1 vid smällen.
  // Ett fel svar flyttar smällen närmare, så värdet hoppar framåt.
  progress() {
    if (this.phase !== 'question' && this.phase !== 'handover') return 0;
    if (this.isCalm()) return 0;
    const span = this.deadline - this.calmEndedAt;
    if (span <= 0) return 1;
    return Math.min(1, Math.max(0, (this.now() - this.calmEndedAt) / span));
  }

  // Anropas ofta av gränssnittet. Returnerar true om bomben smällde nu.
  tick() {
    if (this.paused) return false;
    if (this.phase !== 'question' && this.phase !== 'handover') return false;
    if (this.remainingMs() <= 0) {
      this.explode();
      return true;
    }
    this.updateCalm();
    if (this.wrongPending && !this.isLocked()) {
      this.wrongPending = false;
      this.serve();
    }
    return false;
  }

  explode() {
    const loser = this.player();
    loser.lives--;
    const puzzle = this.current?.type === 'fraga' ? this.current.puzzle : null;
    this.explosion = {
      loser: loser.id,
      out: loser.lives === 0,
      duringHandover: this.phase === 'handover',
      // Facit till kluringen som låg framme, som text så att det går att spara.
      question: puzzle && { type: puzzle.type, solution: puzzle.solution, explain: puzzle.explain },
    };
    this.wrongPending = false;
    this.current = null;
    this.phase = 'exploded';
    const alive = this.alive();
    if (alive.length === 1) this.winner = alive[0].id;
    // Den som förlorade livet startar nästa runda och väljer sorter.
    // Är den ute lottas någon annan.
    this.chooser = loser.lives > 0 ? loser.id : pick(this.rng, alive).id;
  }

  // categories: det den som sprängdes valde för nästa runda (valfritt).
  nextRound(categories = null) {
    if (this.phase !== 'exploded') return;
    if (this.winner !== null) {
      this.phase = 'over';
      return;
    }
    if (categories) this.chooseCategories(categories);
    this.holder = this.chooser;
    this.explosion = null;
    this.phase = 'intro';
  }

  // Sorterna för nästa runda, valda av den som startar den. Bara matchens
  // sorter räknas, och högst maxRoundCategories. Väljs ingen blandas alla
  // matchens sorter, som i första rundan.
  chooseCategories(categories) {
    if (this.phase !== 'intro' && this.phase !== 'exploded') return;
    const valid = [...new Set(categories)].filter((c) => this.categories.includes(c));
    this.roundCategories = valid.length ? valid.slice(0, this.rules.maxRoundCategories) : [...this.categories];
    this.bag = [];
  }

  // Ögonblicksbild som går att spara som JSON, så att matchen kan fortsätta om
  // appen stängs. Tiderna sparas relativt nu, så att ingen tid går förlorad
  // eller försvinner medan appen är stängd.
  snapshot() {
    const now = this.now();
    const live = this.phase === 'question' || this.phase === 'handover';
    return {
      v: SNAPSHOT_VERSION,
      players: this.players.map(({ alias, level, lives }) => ({ alias, level, lives })),
      categories: this.categories,
      roundCategories: this.roundCategories,
      round: this.round,
      phase: this.phase,
      holder: this.holder,
      chooser: this.chooser,
      winner: this.winner,
      questionCount: this.questionCount,
      explosion: this.explosion,
      order: { lap: this.order.lap, laps: this.order.laps },
      timer: live
        ? {
            fuseMs: this.fuseMs,
            remainingMs: this.deadline - now,
            elapsedMs: now - this.startedAt,
            calmElapsedMs: this.calmEndedAt === null ? null : now - this.calmEndedAt,
          }
        : null,
    };
  }

  // Återskapar en match från snapshot(). Pågick en runda fortsätter den pausad,
  // med mobilen på väg till den som hade bomben, som då får en ny kluring.
  // Returnerar null om ögonblicksbilden inte går att använda.
  static restore(snap, { world, rng = Math.random, clock = () => Date.now(), rules = RULES }) {
    if (!snap || snap.v !== SNAPSHOT_VERSION || !Array.isArray(snap.players) || snap.players.length < 2) return null;
    const game = new Game({ players: snap.players, world, categories: snap.categories ?? [], rng, clock, rules });
    const n = game.players.length;
    const isPlayer = (id) => Number.isInteger(id) && id >= 0 && id < n;
    if (!isPlayer(snap.holder) || !['intro', 'question', 'handover', 'exploded', 'over'].includes(snap.phase)) {
      return null;
    }
    snap.players.forEach((p, i) => (game.players[i].lives = Math.max(0, Math.min(rules.lives, p.lives))));
    game.roundCategories = (snap.roundCategories ?? []).filter((c) => game.categories.includes(c));
    if (game.roundCategories.length === 0) game.roundCategories = [...game.categories];
    game.round = snap.round;
    game.phase = snap.phase;
    game.holder = snap.holder;
    game.chooser = isPlayer(snap.chooser) ? snap.chooser : null;
    game.winner = isPlayer(snap.winner) ? snap.winner : null;
    game.questionCount = snap.questionCount ?? 0;
    game.explosion = snap.explosion ?? null;
    game.order.lap = (snap.order?.lap ?? []).filter(isPlayer);
    game.order.laps = snap.order?.laps ?? 0;
    if (snap.phase === 'question' || snap.phase === 'handover') {
      if (!snap.timer) return null;
      const now = clock();
      game.fuseMs = snap.timer.fuseMs;
      game.deadline = now + snap.timer.remainingMs;
      game.startedAt = now - snap.timer.elapsedMs;
      game.calmEndedAt = snap.timer.calmElapsedMs === null ? null : now - snap.timer.calmElapsedMs;
      game.lockedUntil = 0;
      game.phase = 'handover';
      game.current = null;
      game.paused = { at: now };
    }
    if ((game.phase === 'exploded' && !game.explosion) || (game.phase === 'over' && game.winner === null)) return null;
    return game;
  }

  pause() {
    if (this.paused || (this.phase !== 'question' && this.phase !== 'handover')) return;
    this.paused = { at: this.clock() };
  }

  resume() {
    if (!this.paused) return;
    const pausedFor = this.clock() - this.paused.at;
    this.deadline += pausedFor;
    this.lockedUntil += pausedFor;
    this.startedAt += pausedFor;
    if (this.calmEndedAt !== null) this.calmEndedAt += pausedFor;
    this.paused = null;
  }
}
