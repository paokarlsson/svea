import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, GAMES, emptyAnswers, choose, answeredCount, summary } from '../js/tyck.js';

test('ett andra tryck på samma svar tar bort det', () => {
  let a = emptyAnswers();
  a = choose(a, 'svart', 'lagom');
  assert.equal(a.svart, 'lagom');
  a = choose(a, 'svart', 'svart');
  assert.equal(a.svart, 'svart');
  a = choose(a, 'svart', 'svart');
  assert.equal(a.svart, undefined);
});

test('flera svar och ansikten per spel', () => {
  let a = emptyAnswers();
  a = choose(a, 'bast', 'gator');
  a = choose(a, 'bast', 'orter');
  a = choose(a, 'bast', 'gator');
  assert.deepEqual(a.bast, ['orter']);
  a = choose(a, 'kul', 5, 'passa');
  a = choose(a, 'kul', 3, 'pussel');
  a = choose(a, 'kul', 3, 'pussel');
  assert.deepEqual(a.kul, { passa: 5 });
});

test('räknar besvarade frågor', () => {
  let a = emptyAnswers();
  assert.equal(answeredCount(a), 0);
  a = choose(a, 'kul', 4, 'resa');
  a = choose(a, 'trakig', 'zoomen');
  a = { ...a, bugg: '   ' };
  assert.equal(answeredCount(a), 2);
  a = { ...a, bugg: 'Pusslet hängde sig' };
  assert.equal(answeredCount(a), 3);
});

test('texten tar med alla frågor och svar', () => {
  let a = { ...emptyAnswers(), namn: ' Alex ', bugg: 'Skåne försvann' };
  a = choose(a, 'kul', 5, 'passa');
  a = choose(a, 'bast', 'detektiven');
  a = choose(a, 'bomb', 'fort');
  const text = summary(a, { date: '2026-12-05 10:00', screen: '390×844', installed: true, agent: 'Test' });
  assert.match(text, /^Tyck till om Kluriga kartan\nFrån: Alex\nDatum: 2026-12-05 10:00/);
  for (const q of QUESTIONS) assert.ok(text.includes(q.title), q.title);
  for (const g of GAMES) assert.ok(text.includes(`- ${g.title}:`), g.title);
  assert.match(text, /Passa kartan: 🤩 Jättekul \(5 av 5\)/);
  assert.match(text, /Resan norrut: inte spelat/);
  assert.match(text, /Detektiven/);
  assert.match(text, /För fort/);
  assert.match(text, /Skåne försvann/);
  assert.match(text, /Hemskärmsapp: ja\nWebbläsare: Test$/);
});

test('tomt namn blir Testaren', () => {
  assert.match(summary({ ...emptyAnswers(), namn: '' }), /Från: Testaren/);
});
