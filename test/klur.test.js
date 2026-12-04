import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGeo, parsePath, hitTest, inRings, distToRings, insideCrop, mapSvg, shapeSvg, areaOf } from '../js/klur-map.js';
import { buildWorld, makePuzzle, makeRoute, isRight, lettersOf, hiddenSpan, twistFor, TYPE_IDS, TWISTS } from '../js/klur-puzzles.js';
import { GATOR, ORDMATTE, GOMDA, MONSTER, INLAND, TYPES, CITIES } from '../js/klur-data.js';

const data = JSON.parse(readFileSync(new URL('../data/sverige.json', import.meta.url)));
const geo = buildGeo(data);
const world = buildWorld(geo);
const names = world.names;

// Deterministisk slump (mulberry32) så att testerna går att upprepa.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Många uppgifter av en sort, jämnt över nivåerna.
function* many(type, n = 400, seed = 7) {
  const rng = seeded(seed);
  const seen = new Set();
  for (let i = 0; i < n; i++) yield makePuzzle(world, type, 1 + (i % 5), rng, seen);
}

const sorted = (s) => [...s].sort().join('');

// ---------- Kartan ----------

test('banor tolkas som absolut start och relativa steg', () => {
  const rings = parsePath('M10 20l5 0 0-5.5-.5 .5zM1 1l2 2');
  assert.deepEqual([...rings[0]], [[10, 20], [15, 20], [15, 14.5], [14.5, 15]]);
  assert.equal(rings[0].closed, true);
  assert.deepEqual([...rings[1]], [[1, 1], [3, 3]]);
  assert.equal(rings[1].closed, false);
});

test('kartan har 25 landskap, 14 älvar och 9 sjöar', () => {
  assert.equal(geo.landskap.length, 25);
  assert.equal(geo.rivers.length, 14);
  assert.equal(geo.lakes.length, 9);
  assert.equal(new Set(names).size, 48);
});

test('ett tryck mitt i ett landskap träffar just det landskapet', () => {
  for (const l of geo.landskap) assert.equal(hitTest(geo, l.center, 'landskap', 5)?.id, l.id, l.id);
});

test('ett tryck på en sjö eller älv snäpper till den närmaste', () => {
  for (const s of geo.lakes) assert.equal(hitTest(geo, s.anchor, 'lake', 10)?.id, s.id, s.id);
  for (const r of geo.rivers) {
    const mid = r.rings[0][Math.floor(r.rings[0].length / 2)];
    assert.equal(hitTest(geo, mid, 'river', 10)?.id, r.id, r.id);
  }
  assert.equal(hitTest(geo, [5, 5], 'lake', 10), null);
});

test('grannar i datan är ömsesidiga och landskapen utan kust finns', () => {
  for (const l of geo.landskap) {
    for (const n of l.neighbors) assert.ok(geo.byId.get(n).neighbors.includes(l.id), `${l.id} – ${n}`);
  }
  for (const id of INLAND) assert.equal(geo.byId.get(id)?.kind, 'landskap', id);
});

test('kartan och skuggorna blir giltig SVG-text', () => {
  const svg = mapSvg(geo, { rot: 90, flip: true, labels: [{ at: [10, 10], text: 'A & B' }], pin: [5, 5], pins: [{ at: [7, 7], text: 'C', cls: 'right' }] });
  assert.match(svg, /^<svg class="kmap/);
  assert.match(svg, /A &amp; B/);
  assert.match(svg, /<circle class="pin-dot right"[^>]*\/><text class="pin-lbl"[^>]*>C<\/text>/);
  assert.equal((svg.match(/class="ls /g) ?? []).length, 25);
  const shape = shapeSvg(geo.byId.get('Gotland').rings, { rot: 45, flip: true });
  const nums = shape.match(/-?\d+(\.\d+)?/g).map(Number);
  assert.ok(Math.max(...nums) <= 100 && Math.min(...nums) >= 0);
  // Flera former blir en gemensam silhuett med en bana per form.
  const group = shapeSvg(['Öland', 'Gotland', 'Småland'].map((id) => geo.byId.get(id).rings), { rot: 90 });
  assert.equal((group.match(/<path /g) ?? []).length, 3);
});

test('ytan räknas i kvadratkilometer, och öar i en sjö räknas bort', () => {
  assert.equal(areaOf(parsePath('M0 0l10 0 0 10-10 0z')), 100);
  assert.equal(areaOf(parsePath('M0 0l10 0 0 10-10 0zM2 2l2 0 0 2-2 0z')), 96);
  const km2 = Object.fromEntries(geo.lakes.map((s) => [s.id, areaOf(s.rings)]));
  // Ungefär de verkliga måtten: Vänern 5 650, Vättern 1 890, Mälaren 1 120 och Hjälmaren 480.
  assert.ok(km2.Vänern > 5000 && km2.Vänern < 6000, km2.Vänern);
  assert.ok(km2.Vättern > 1700 && km2.Vättern < 2100, km2.Vättern);
  assert.ok(km2.Mälaren > 1000 && km2.Mälaren < 1300, km2.Mälaren);
  assert.ok(km2.Hjälmaren > 420 && km2.Hjälmaren < 540, km2.Hjälmaren);
});

// ---------- Alla sorter ----------

test('varje sort ger uppgifter med exakt ett rätt svar på alla nivåer', () => {
  for (const type of TYPE_IDS) {
    for (const p of many(type)) {
      const where = `${type} nivå ${p.level}: ${p.ask}`;
      const a = p.answer;
      assert.ok(p.ask && p.explain && p.solution, where);
      if (a.kind === 'choice') {
        // Landsdelarna är bara tre, så där finns inget fjärde alternativ.
        const n = a.options.join() === 'Götaland,Svealand,Norrland' ? 3 : 4;
        assert.equal(a.options.length, n, where);
        assert.equal(new Set(a.options).size, n, `${where} ${a.options}`);
        assert.equal(a.options[a.correct], p.solution, where);
        assert.ok(isRight(p, a.correct) && !isRight(p, (a.correct + 1) % n), where);
      } else if (a.kind === 'tiles') {
        const need = lettersOf(p.solution);
        assert.equal(lettersOf(a.word), need, where);
        const pool = [...a.letters];
        for (const c of need) {
          assert.ok(pool.includes(c), `${where}: saknar ${c}`);
          pool.splice(pool.indexOf(c), 1);
        }
        assert.ok(need.length <= 10, `${where}: för långt ord för brickor`);
        assert.ok(isRight(p, need) && !isRight(p, need.slice(1)), where);
      } else if (a.kind === 'shapes') {
        assert.equal(new Set(a.options.map((o) => o.id)).size, 4, where);
        assert.equal(a.options[a.correct].id, p.solution, where);
      } else if (a.kind === 'map') {
        const target = geo.byId.get(a.target);
        assert.equal(target.kind, a.pick, where);
        if (a.map.crop) assert.ok(insideCrop(target, a.map.crop, 0.05), `${where}: utanför utsnittet`);
        assert.ok(isRight(p, a.target) && !isRight(p, 'Ingenstans'), where);
        assert.ok(p.reveal.map.classes[a.target], where);
      } else {
        assert.equal(a.kind, 'mapset', where);
        assert.equal(new Set(a.targets).size, a.targets.length, where);
        assert.ok(isRight(p, [...a.targets].reverse()) && !isRight(p, a.targets.slice(1)), where);
      }
    }
  }
});

test('varje sort har en titel och en färg till startskärmen', () => {
  assert.equal(new Set(TYPE_IDS).size, TYPES.length);
  for (const t of TYPES) {
    assert.ok(t.title && t.color, t.id);
    if (t.soft) assert.equal(t.soft.replaceAll('\u00AD', ''), t.title, t.id);
  }
});

test('galna frågor: bara ord och rader vänds, och siffror får bara skaka', () => {
  const rng = seeded(5);
  const seen = new Set();
  for (const type of TYPE_IDS) {
    for (const p of many(type, 100)) {
      const twist = twistFor(p, rng, 1);
      if (twist) seen.add(`${type}:${twist}`);
      if (twist) assert.ok(p.show && TWISTS.includes(twist), type);
      if (twist && twist !== 'wobble') assert.ok(['baklanges', 'vokaltjuven', 'soppa'].includes(type), type);
      assert.equal(twistFor(p, rng, 0), null);
    }
  }
  assert.ok(seen.has('baklanges:flip') && seen.has('flatan:wobble') && !seen.has('gator:wobble'), [...seen].join());
});

// ---------- Ordlekar ----------

test('baklänges: ordet läst bakifrån är svaret', () => {
  for (const p of many('baklanges')) {
    assert.equal([...lettersOf(p.show.text)].reverse().join(''), lettersOf(p.solution));
  }
});

test('vokaltjuven: bara ett enda namn passar konsonanterna', () => {
  const VOWELS = 'AEIOUYÅÄÖ';
  for (const p of many('vokaltjuven')) {
    const gap = p.show.text.includes('_') ? '_' : '';
    const skeleton = (s) => [...s.toLocaleUpperCase('sv')].map((c) => (VOWELS.includes(c) ? gap : c)).join('');
    assert.deepEqual(
      names.filter((n) => skeleton(n) === p.show.text),
      [p.solution],
    );
  }
});

test('bokstavssoppan innehåller precis svarets bokstäver', () => {
  for (const p of many('soppa')) {
    const given = p.show ? p.show.text : p.answer.letters.join('');
    if (p.show) assert.equal(sorted(given), sorted(lettersOf(p.solution)));
    assert.notEqual(given, lettersOf(p.solution));
  }
});

// Går texten att dela upp i a och b med bokstäverna i rätt ordning?
function interleaves(text, a, b) {
  const memo = new Map();
  const go = (i, j) => {
    if (i === a.length && j === b.length) return true;
    const key = i * 100 + j;
    if (memo.has(key)) return memo.get(key);
    const c = text[i + j];
    const ok = (i < a.length && a[i] === c && go(i + 1, j)) || (j < b.length && b[j] === c && go(i, j + 1));
    memo.set(key, ok);
    return ok;
  };
  return text.length === a.length + b.length && go(0, 0);
}

test('flätan: bara det rätta paret går att fläta till texten', () => {
  for (const p of many('flatan')) {
    const text = lettersOf(p.show.text);
    const fits = p.answer.options.filter((o) => {
      const [a, b] = o.split(' + ').map(lettersOf);
      return interleaves(text, a, b);
    });
    assert.deepEqual(fits, [p.solution], p.show.text);
  }
});

test('gömda namn: varje mening gömmer sitt namn och inget annat', () => {
  for (const g of GOMDA) {
    const flat = lettersOf(g.s);
    assert.deepEqual(
      names.filter((n) => flat.includes(lettersOf(n))),
      [g.a],
      g.s,
    );
    const [i0, i1] = hiddenSpan(g.s, g.a);
    assert.equal(lettersOf(g.s.slice(i0, i1)), lettersOf(g.a), g.s);
    // Namnet ska inte stå utskrivet som ett eget ord.
    assert.ok(!g.s.toLocaleLowerCase('sv').split(/[^a-zåäö]+/).includes(g.a.toLocaleLowerCase('sv')), g.s);
  }
});

test('ordmatte: delarna blir tillsammans svaret', () => {
  for (const e of ORDMATTE) {
    assert.ok(names.includes(e.a), e.a);
    assert.equal(e.p.map((x) => (Array.isArray(x) ? x[1] : x)).join(''), lettersOf(e.a), e.a);
    assert.ok(e.p.some(Array.isArray), `${e.a} saknar ledtråd`);
  }
});

test('gåtorna har ett rätt svar och tre olika fel svar', () => {
  for (const g of GATOR) {
    assert.equal(g.w.length, 3, g.q);
    assert.equal(new Set([g.a, ...g.w]).size, 4, g.q);
    assert.ok(g.l >= 1 && g.l <= 5 && g.e, g.q);
  }
  assert.equal(new Set(GATOR.map((g) => g.q)).size, GATOR.length);
  for (let l = 1; l <= 5; l++) assert.ok(GATOR.some((g) => g.l === l), `nivå ${l}`);
});

test('mönstren har ett svar som inte finns bland de felaktiga', () => {
  for (const m of MONSTER) assert.ok(!m.w.includes(m.a) && m.w.length === 3 && new Set(m.w).size === 3, m.items.join(' '));
  // Talföljder är borttagna: mönstren är bokstäver, ord och namn från kartan.
  for (const m of MONSTER) assert.ok(m.items.every((x) => !/\d/.test(x)), m.items.join(' '));
  for (let l = 1; l <= 5; l++) assert.ok(MONSTER.some((m) => m.l === l), `nivå ${l}`);
  for (const p of many('sen')) {
    assert.ok(p.show.items.length >= 3);
    assert.ok([...p.show.items, ...p.answer.options].every((x) => !/\d/.test(x)), p.show.items.join(' '));
    assert.equal(p.answer.options.filter((o) => o === p.solution).length, 1);
  }
});

test('bokstavsjakten räknar rätt', () => {
  for (const p of many('rakna')) {
    const m = p.ask.match(/^Hur många (.) hittar du\?$/);
    if (m) assert.equal(String([...p.show.words.join('')].filter((c) => c === m[1]).length), p.solution, p.show.words.join(' '));
    else if (p.show) {
      const s = lettersOf(p.show.words[0]);
      assert.equal(s[(s.length - 1) / 2], p.solution);
    }
  }
});

// ---------- Udda fågeln och Detektiven ----------

test('udda fågeln: svaret finns med och regeln stämmer med kartan', () => {
  const partOf = (id) => geo.byId.get(id).part;
  for (const p of many('udda', 600)) {
    const rest = p.answer.options.filter((o) => o !== p.solution);
    assert.equal(rest.length, 3);
    const border = p.ask.match(/gränsar till (.+)\. Vilket/);
    if (border) {
      const nb = geo.byId.get(border[1]).neighbors;
      assert.ok(rest.every((x) => nb.includes(x)) && !nb.includes(p.solution), p.ask);
    }
    if (/rinner ut i havet/.test(p.ask)) {
      const sea = (id) => /^(Botten|Kattegatt)/.test(geo.byId.get(id).mouth);
      assert.ok(rest.every(sea) && !sea(p.solution), p.solution);
    }
    if (/ligger i (Götaland|Svealand|Norrland)\. De andra/.test(p.explain)) {
      assert.equal(new Set(rest.map(partOf)).size, 1, p.explain);
      assert.notEqual(partOf(p.solution), partOf(rest[0]), p.explain);
    }
    if (/kust mot havet/.test(p.explain)) {
      const inland = INLAND.includes(p.solution);
      assert.ok(rest.every((x) => INLAND.includes(x) !== inland), p.explain);
    }
  }
});

// Tolkar en ledtråd på nytt, oberoende av generatorn, och säger vilka landskap den stämmer på.
function matches(clue) {
  const L = geo.landskap;
  const len = (l) => lettersOf(l.id).length;
  const rules = [
    [/^Jag ligger i (.+)\.$/, (m) => (l) => ({ Götaland: 'G', Svealand: 'S', Norrland: 'N' })[m[1]] === l.part],
    [/^Jag är en ö\.$/, () => (l) => l.neighbors.length === 0],
    [/^Jag gränsar till (.+)\.$/, (m) => (l) => l.neighbors.includes(m[1])],
    [/^Jag gränsar inte till (.+)\.$/, (m) => (l) => !l.neighbors.includes(m[1])],
    [/^Jag har (\d+) grannlandskap\.$/, (m) => (l) => l.neighbors.length === Number(m[1])],
    [/^Jag har ingen kust mot havet\.$/, () => (l) => INLAND.includes(l.id)],
    [/^Jag har kust mot havet\.$/, () => (l) => !INLAND.includes(l.id)],
    [/^Mitt namn slutar på -land\.$/, () => (l) => l.id.endsWith('land')],
    [/^Mitt namn slutar inte på -land\.$/, () => (l) => !l.id.endsWith('land')],
    [/^Mitt namn har (\d+) bokstäver\.$/, (m) => (l) => len(l) === Number(m[1])],
    [/^(.+) rinner genom mig\.$/, (m) => (l) => geo.byId.get(m[1]).through.includes(l.id)],
    [/^(?:En bit av sjön|Sjön) (.+) ligger hos mig\.$/, (m) => (l) => geo.byId.get(m[1]).in.includes(l.id)],
  ];
  for (const [re, make] of rules) {
    const m = clue.match(re);
    if (m) return L.filter(make(m)).map((l) => l.id);
  }
  throw new Error(`okänd ledtråd: ${clue}`);
}

test('detektiven: ledtrådarna pekar ut ett enda landskap, och alla behövs', () => {
  for (const p of many('detektiven', 600)) {
    const sets = p.show.clues.map(matches);
    const left = (list) => geo.landskap.map((l) => l.id).filter((id) => list.every((s) => s.includes(id)));
    assert.deepEqual(left(sets), [p.solution], p.show.clues.join(' '));
    assert.ok(sets.length >= 2 && sets.length <= 4);
    // Vattenledtrådar utesluter med flit lite försiktigare i spelet än här
    // (allt som nuddar landskapet räknas), så bara de andra kontrolleras.
    if (!p.show.clues.some((c) => /rinner genom|ligger hos/.test(c))) {
      sets.forEach((_, i) => assert.ok(left(sets.filter((__, k) => k !== i)).length > 1, `onödig ledtråd: ${p.show.clues[i]}`));
    }
  }
});

// ---------- Sjöar och älvar ----------

const riverOf = (id) => geo.byId.get(id);
const others = (p) => p.answer.options.filter((o) => o !== p.solution);

test('varje älv och sjö hör till ett utsnitt där den syns hel', () => {
  const water = [...world.rivers, ...world.lakes];
  assert.deepEqual(world.regions.flatMap((r) => r.ids).sort(), [...water].sort());
  for (const id of water) assert.ok(insideCrop(geo.byId.get(id), world.info.get(id).region.crop, 0.02), id);
});

test('sjöar och älvar: det som frågan påstår stämmer med kartdatan', () => {
  const kinds = new Set();
  let m;
  for (const p of many('vatten', 1500)) {
    const where = `nivå ${p.level}: ${p.ask} → ${p.solution}`;
    const rest = p.answer.kind === 'choice' ? others(p) : [];
    kinds.add(p.show?.kind ?? p.answer.kind);
    if (/är markerad på kartan/.test(p.ask)) {
      const { map } = p.show;
      assert.deepEqual(map.classes, { [p.solution]: 'mark' }, where);
      assert.ok(insideCrop(geo.byId.get(p.solution), map.crop, 0.02), where);
      assert.ok(rest.every((o) => geo.byId.get(o).kind === geo.byId.get(p.solution).kind), where);
      assert.deepEqual(p.reveal.shown.map.classes, { [p.solution]: 'right' }, where);
    } else if (/^Var (ligger|rinner) .+\? Tryck på/.test(p.ask)) {
      assert.equal(p.answer.kind, 'map', where);
      // Minst en till av samma sort ska synas, annars finns det inget att välja på.
      const visible = geo.items.filter((it) => it.kind === p.answer.pick && insideCrop(it, p.answer.map.crop, 0.02));
      assert.ok(visible.length >= 3, where);
    } else if ((m = p.ask.match(/^Vilken av sjöarna är (störst|minst)\?$/))) {
      const a = areaOf(geo.byId.get(p.solution).rings);
      for (const o of rest) {
        const b = areaOf(geo.byId.get(o).rings);
        assert.ok(m[1] === 'störst' ? a > b * 1.2 : a * 1.2 < b, where);
      }
    } else if ((m = p.ask.match(/^I vilket landskap ligger (.+)\?$/))) {
      assert.deepEqual(geo.byId.get(m[1]).in, [p.solution], where);
    } else if ((m = p.ask.match(/^Tre av landskapen når fram till (.+)\. Vilket gör det inte\?$/))) {
      const touching = geo.byId.get(m[1]).in;
      assert.ok(rest.every((o) => touching.includes(o)) && !touching.includes(p.solution), where);
      assert.ok(!world.water.get(p.solution).maybe.has(m[1]), where);
    } else if ((m = p.ask.match(/^Genom vilket landskap rinner (.+)\?$/))) {
      const through = riverOf(m[1]).through;
      assert.ok(through.includes(p.solution) && rest.every((o) => !world.water.get(o).maybe.has(m[1])), where);
    } else if ((m = p.ask.match(/^Vilken älv rinner genom (.+)\?$/))) {
      assert.ok(riverOf(p.solution).through.includes(m[1]) && rest.every((o) => !world.water.get(m[1]).maybe.has(o)), where);
    } else if ((m = p.ask.match(/^Tre av älvarna rinner genom (.+)\. Vilken gör det inte\?$/))) {
      assert.ok(rest.every((o) => riverOf(o).through.includes(m[1])) && !world.water.get(m[1]).maybe.has(p.solution), where);
    } else if ((m = p.ask.match(/^Vilken älv rinner ut vid (.+)\?$/))) {
      assert.ok(riverOf(p.solution).mouth.endsWith(` vid ${m[1]}`), where);
      assert.ok(rest.every((o) => !riverOf(o).mouth.endsWith(m[1])), where);
    } else if ((m = p.ask.match(/^Var rinner (.+) ut\?$/))) {
      assert.ok(riverOf(m[1]).mouth.startsWith(`${p.solution} `) && !p.answer.options.includes(m[1]), where);
    } else if ((m = p.ask.match(/^Vid vilken ort rinner (.+) ut\?$/))) {
      assert.ok(riverOf(m[1]).mouth.endsWith(` vid ${p.solution}`), where);
    } else if ((m = p.ask.match(/^Vilken av älvarna rinner ut längst (norrut|söderut)\?$/))) {
      const sign = m[1] === 'norrut' ? 1 : -1;
      for (const o of rest) assert.ok(sign * (riverOf(o).num - riverOf(p.solution).num) >= 2, where);
    } else {
      assert.equal(p.show?.kind, 'shape', where);
      assert.equal(geo.byId.get(p.show.id).kind, 'lake', where);
      assert.equal(p.show.id, p.solution, where);
    }
  }
  assert.deepEqual([...kinds].sort(), ['choice', 'map', 'shape']);
});

// ---------- Landsdelar ----------

test('landsdelar: det som frågan påstår stämmer med kartdatan', () => {
  const partOf = (id) => geo.byId.get(id).part;
  const inPart = (name) => geo.landskap.filter((l) => NAMES[l.part] === name).map((l) => l.id);
  const waterParts = (id) => [...new Set((geo.byId.get(id).through ?? geo.byId.get(id).in).map(partOf))].map((k) => NAMES[k]).sort();
  const touches = (id, name) => geo.byId.get(id).neighbors.some((n) => NAMES[partOf(n)] === name);
  const edges = { nordligaste: (b) => b[1], sydligaste: (b) => -b[3], västligaste: (b) => b[0], östligaste: (b) => -b[2] };
  const kinds = new Set();
  let m;
  for (const p of many('landsdelar', 1500)) {
    const where = `nivå ${p.level}: ${p.ask} → ${p.solution}`;
    const a = p.answer;
    const rest = a.kind === 'choice' ? others(p) : [];
    kinds.add(p.show?.kind ?? a.kind);
    if (a.kind === 'choice' && a.options.includes('Norrland')) assert.deepEqual(a.options, ['Götaland', 'Svealand', 'Norrland'], where);
    if (/^Vilken landsdel är färgad/.test(p.ask)) {
      assert.deepEqual(Object.keys(p.show.map.fills).sort(), inPart(p.solution).sort(), where);
      assert.ok(p.show.map.plain, where);
    } else if ((m = p.ask.match(/^Tryck på ett landskap i (.+)\.$/))) {
      assert.deepEqual([...a.accept].sort(), inPart(m[1]).sort(), where);
      for (const l of geo.landskap) assert.equal(isRight(p, l.id), NAMES[l.part] === m[1], `${where}: ${l.id}`);
      assert.deepEqual(Object.keys(p.reveal.map.classes).sort(), inPart(m[1]).sort(), where);
    } else if ((m = p.ask.match(/^I vilken landsdel (?:ligger|rinner) (.+)\?$/))) {
      const it = geo.byId.get(m[1]);
      if (it) assert.deepEqual(it.kind === 'landskap' ? [NAMES[it.part]] : waterParts(m[1]), [p.solution], where);
      else {
        const marked = Object.keys(p.show.map.classes);
        assert.equal(marked.length, 1, where);
        assert.equal(NAMES[partOf(marked[0])], p.solution, where);
      }
    } else if ((m = p.ask.match(/^Vilket landskap ligger (inte )?i (.+)\?$/))) {
      const home = inPart(m[2]);
      if (m[1]) assert.ok(!home.includes(p.solution) && rest.every((o) => home.includes(o)), where);
      else assert.ok(home.includes(p.solution) && rest.every((o) => !home.includes(o)), where);
    } else if ((m = p.ask.match(/^Hur många landskap har (.+)\?$/))) {
      assert.equal(p.solution, String(inPart(m[1]).length), where);
    } else if (p.show?.kind === 'shape') {
      assert.deepEqual([...p.show.ids].sort(), inPart(p.solution).sort(), where);
    } else if ((m = p.ask.match(/^Vilket är (.+)s (\S+) landskap\?$/))) {
      const at = (id) => edges[m[2]](geo.byId.get(id).box);
      assert.ok(rest.every((o) => inPart(m[1]).includes(o)), where);
      for (const o of inPart(m[1])) if (o !== p.solution) assert.ok(at(o) - at(p.solution) >= 10, `${where}: ${o}`);
    } else if ((m = p.ask.match(/^Vilket landskap i (.+) gränsar till (.+)\?$/))) {
      assert.ok(touches(p.solution, m[2]) && rest.every((o) => !touches(o, m[2])), where);
      assert.ok(p.answer.options.every((o) => inPart(m[1]).includes(o)), where);
    } else if ((m = p.ask.match(/^Tryck på de (två|tre) landskap i (.+) som gränsar till (.+)\.$/))) {
      const edge = inPart(m[2]).filter((id) => touches(id, m[3]));
      assert.deepEqual([...a.targets].sort(), edge.sort(), where);
      assert.equal(edge.length, { två: 2, tre: 3 }[m[1]], where);
      assert.deepEqual([...a.only].sort(), inPart(m[2]).sort(), where);
      for (const id of [...inPart(m[2]), ...inPart(m[3])]) assert.ok(insideCrop(geo.byId.get(id), a.map.crop, 0.02), `${where}: ${id}`);
    } else {
      m = p.ask.match(/^Vilken (?:sjö|älv) (?:ligger i|rinner genom) både (.+) och (.+)\?$/);
      assert.ok(m, where);
      assert.deepEqual(waterParts(p.solution), [m[1], m[2]].sort(), where);
      assert.ok(rest.every((o) => waterParts(o).length === 1), where);
    }
  }
  assert.deepEqual([...kinds].sort(), ['choice', 'map', 'mapset', 'shape']);
});

// ---------- Städer ----------

const NAMES = { G: 'Götaland', S: 'Svealand', N: 'Norrland' };
const cityOf = (id) => CITIES.find((c) => c.id === id);
const lakeKm = (c, lake) => (inRings(c.at, geo.byId.get(lake).rings) ? 0 : distToRings(c.at, geo.byId.get(lake).rings));

test('städerna ligger i sitt landskap på kartan och vid sin sjö', () => {
  assert.equal(new Set(CITIES.map((c) => c.id)).size, CITIES.length);
  for (const c of CITIES) {
    assert.ok(!names.includes(c.id) && [1, 2, 3].includes(c.l), c.id);
    // Kusten är förenklad, så en hamnstad kan hamna någon kilometer ut i vattnet.
    const hit = geo.landskap.filter((l) => inRings(c.at, l.rings)).map((l) => l.id);
    assert.ok(hit.length <= 1 && hit.every((id) => c.in.includes(id)), `${c.id} ligger i ${hit}`);
    for (const id of c.in) assert.ok(hit.includes(id) || distToRings(c.at, geo.byId.get(id).rings) < 3, `${c.id} – ${id}`);
    assert.equal(new Set(c.in.map((id) => geo.byId.get(id).part)).size, 1, c.id);
    if (c.lake) assert.ok(lakeKm(c, c.lake) < 5, `${c.id} – ${c.lake}: ${lakeKm(c, c.lake)}`);
    // En stad får inte ligga så nära en annan sjö att den lika gärna kunde höra dit.
    for (const s of geo.lakes) if (s.id !== c.lake) assert.ok(!c.lake || lakeKm(c, s.id) > 15, `${c.id} – ${s.id}`);
  }
  // Alla landskap har minst en stad, och var tredje stad är lätt.
  for (const l of geo.landskap) assert.ok(CITIES.some((c) => c.in.includes(l.id)), l.id);
  assert.ok(CITIES.filter((c) => c.l === 1).length >= 20);
});

test('städer: det som frågan påstår stämmer med kartan', () => {
  const kinds = new Set();
  let m;
  for (const p of many('stader', 1500)) {
    const where = `nivå ${p.level}: ${p.ask} → ${p.solution}`;
    const a = p.answer;
    const rest = a.kind === 'choice' ? others(p) : [];
    kinds.add(p.show?.kind ?? a.kind);
    if ((m = p.ask.match(/^I vilket landskap ligger (.+?)\?( Tryck på landskapet\.)?$/))) {
      assert.deepEqual(cityOf(m[1]).in, [p.solution], where);
      assert.equal(a.kind, m[2] ? 'map' : 'choice', where);
      if (m[2]) assert.deepEqual(p.reveal.map.pin, cityOf(m[1]).at, where);
    } else if ((m = p.ask.match(/^I vilken landsdel ligger (.+)\?$/))) {
      assert.deepEqual([...new Set(cityOf(m[1]).in.map((id) => NAMES[geo.byId.get(id).part]))], [p.solution], where);
    } else if ((m = p.ask.match(/^Vid vilken sjö ligger (.+)\?$/))) {
      assert.equal(cityOf(m[1]).lake, p.solution, where);
      for (const o of rest) assert.ok(lakeKm(cityOf(m[1]), o) > 25, `${where}: ${o}`);
    } else if ((m = p.ask.match(/^Vilken stad ligger vid (?!pricken)(.+)\?$/))) {
      assert.equal(cityOf(p.solution).lake, m[1], where);
      for (const o of rest) assert.ok(lakeKm(cityOf(o), m[1]) > 25, `${where}: ${o}`);
    } else if ((m = p.ask.match(/^Tre av städerna ligger vid (.+)\. Vilken gör det inte\?$/))) {
      assert.ok(rest.every((o) => cityOf(o).lake === m[1]) && lakeKm(cityOf(p.solution), m[1]) > 25, where);
    } else if ((m = p.ask.match(/^Vilken stad ligger (?:i|på) (.+)\?$/))) {
      assert.deepEqual(cityOf(p.solution).in, [m[1]], where);
      assert.ok(rest.every((o) => cityOf(o).in.length === 1 && cityOf(o).in[0] !== m[1]), where);
    } else if ((m = p.ask.match(/^Tre av städerna ligger (?:i|på) (.+)\. Vilken gör det inte\?$/))) {
      assert.ok(rest.every((o) => cityOf(o).in.join() === m[1]), where);
      assert.ok(cityOf(p.solution).in.length === 1 && cityOf(p.solution).in[0] !== m[1], where);
    } else if ((m = p.ask.match(/^Vilken av städerna ligger längst (norrut|söderut)\?$/))) {
      const sign = m[1] === 'norrut' ? 1 : -1;
      for (const o of rest) assert.ok(sign * (cityOf(o).at[1] - cityOf(p.solution).at[1]) >= 60, `${where}: ${o}`);
    } else if (/^Vilken stad ligger vid pricken\?$/.test(p.ask)) {
      const c = cityOf(p.solution);
      const [x, y, w, h] = p.show.map.crop;
      assert.deepEqual(p.show.map.pin, c.at, where);
      assert.ok(c.at[0] > x && c.at[0] < x + w && c.at[1] > y && c.at[1] < y + h, where);
      // De andra städerna ligger tydligt någon annanstans.
      for (const o of rest) assert.ok(Math.hypot(cityOf(o).at[0] - c.at[0], cityOf(o).at[1] - c.at[1]) >= 25, `${where}: ${o}`);
    } else {
      m = p.ask.match(/^Vilken prick är (.+)\?$/);
      assert.ok(m, where);
      const { pins, crop } = p.show.map;
      assert.deepEqual(a.options, ['A', 'B', 'C', 'D'], where);
      assert.deepEqual(pins.map((x) => x.text), a.options, where);
      assert.deepEqual(pins[a.correct].at, cityOf(m[1]).at, where);
      assert.ok(pins.every((x) => !x.cls), where);
      assert.equal(p.reveal.shown.map.pins[a.correct].cls, 'right', where);
      // Prickarna ligger i bild och täcker inte varandra.
      for (const [i, q] of pins.entries()) {
        assert.ok(q.at[0] > crop[0] && q.at[0] < crop[0] + crop[2] && q.at[1] > crop[1] && q.at[1] < crop[1] + crop[3], where);
        for (const r of pins.slice(i + 1)) assert.ok(Math.hypot(q.at[0] - r.at[0], q.at[1] - r.at[1]) > Math.max(crop[2], crop[3]) * 0.12, where);
      }
    }
  }
  assert.deepEqual([...kinds].sort(), ['choice', 'map']);
});

// ---------- Kartlekarna ----------

test('felkartan: precis de utpekade landskapen har fel namn', () => {
  for (const p of many('felkartan')) {
    const a = p.answer;
    const labels = a.map.labels;
    assert.deepEqual(labels.map((l) => l.text).sort(), [...a.only].sort());
    assert.deepEqual(labels.filter((l) => l.text !== l.id).map((l) => l.id).sort(), [...a.targets].sort());
    assert.equal(a.targets.length, p.level >= 4 ? 3 : 2);
    assert.ok(p.reveal.map.labels.every((l) => l.text === l.id));
  }
});

test('zoomen: pricken sitter i rätt landskap och en bit gräns syns alltid', () => {
  for (const p of many('zoomen')) {
    const it = geo.byId.get(p.solution);
    const { crop, pin } = p.show.map;
    assert.ok(inRings(pin, it.rings), p.solution);
    const edge = it.rings.flat().some(([x, y]) => x > crop[0] && x < crop[0] + crop[2] && y > crop[1] && y < crop[1] + crop[3]);
    assert.ok(edge, `${p.solution}: ingen gräns i bild`);
  }
});

test('skuggan: på högsta nivån väljer man bland fyra olika skuggor', () => {
  const kinds = new Set();
  for (const p of many('skuggan')) kinds.add(p.answer.kind);
  assert.deepEqual([...kinds].sort(), ['choice', 'shapes']);
});

// ---------- Resan norrut ----------

test('resan går genom grannlandskap från Skåne till Lappland', () => {
  const rng = seeded(3);
  const routes = new Set();
  for (let i = 0; i < 50; i++) {
    const route = makeRoute(world, rng, 15);
    assert.equal(route.length, 15);
    assert.equal(route[0], 'Skåne');
    assert.equal(route[14], 'Lappland');
    assert.equal(new Set(route).size, 15);
    for (let k = 1; k < route.length; k++) assert.ok(geo.byId.get(route[k]).neighbors.includes(route[k - 1]), route.join(' → '));
    routes.add(route.join());
  }
  assert.ok(routes.size > 10, 'vägen ska variera');
});
