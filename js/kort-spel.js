// Pluggkorten: startskärmen med ämnena, frågorna och pauserna. Vilka kort som
// kommer när bestäms i kort.js. Frågorna ritas och rättas med samma delar som
// kluringarna.
import { HURRA, AJDA } from './klur-data.js';
import { mapSvg } from './klur-map.js';
import { isRight } from './klur-puzzles.js';
import { answerHtml, verdictHtml, newInput, paintInput, answerClick } from './klur-view.js';
import { TOPICS, buildDeck, makeQuestion, grade, nextCard, newSession, present, topicStats, warmup } from './kort.js';
import { esc } from './html.js';
import { pick } from './random.js';
import { vibrate } from './audio.js';
import * as icon from './icons.js';

const STORE = 'kluriga-kartan:kort';
const ROUND = 20; // kort mellan pauserna
const GUARD_MS = 450; // spärr så att ett dubbeltryck inte hoppar över facit

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE)) ?? {};
    const topics = (s.topics ?? []).filter((t) => TOPICS.some((x) => x.id === t));
    // turn: antal besvarade kort hittills. day: dagen man senast pluggade.
    return { cards: s.cards ?? {}, topics: topics.length ? topics : TOPICS.map((t) => t.id), turn: s.turn ?? 0, day: s.day ?? null };
  } catch {
    return { cards: {}, topics: TOPICS.map((t) => t.id), turn: 0, day: null };
  }
}

// En bunt kort: ikonen i menyn.
export const stackIcon = (size = 76) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 96 96" aria-hidden="true">
    <rect x="22" y="14" width="52" height="68" rx="8" fill="var(--sun)" stroke="var(--ink)" stroke-width="4" transform="rotate(-12 48 48)"/>
    <rect x="22" y="14" width="52" height="68" rx="8" fill="var(--mint)" stroke="var(--ink)" stroke-width="4" transform="rotate(6 48 48)"/>
    <rect x="22" y="14" width="52" height="68" rx="8" fill="var(--paper)" stroke="var(--ink)" stroke-width="4"/>
    <path d="M40 40a8 8 0 1 1 12 6.9c-2.4 1.4-4 2.9-4 5.9" fill="none" stroke="var(--coral)" stroke-width="6" stroke-linecap="round"/>
    <circle cx="48" cy="63" r="4" fill="var(--coral)"/>
  </svg>`;

const today = () => new Date().toDateString();

const shapeOf = (crop) => (crop[3] / crop[2] > 1.7 ? 'tallmap' : crop[3] / crop[2] > 1.25 ? 'highmap' : '');

export function createKort({ app, getGeo, getWorld, audio, flash, startConfetti, setScreen, toHub }) {
  const rng = Math.random;
  const save = load();
  let deck = null;
  let view = 'start'; // 'start' | 'play' | 'paus'
  let session = null;
  let run = null; // kortet som visas: { card, q, phase, input, right, given, verdict, note, guard }

  const persist = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(save));
    } catch {
      /* fullt eller avstängt: plugga vidare utan att spara */
    }
  };

  const getDeck = () => (deck ??= buildDeck(getWorld()));
  const topics = () => new Set(save.topics);

  // ---------- Skärmar ----------

  function render() {
    if (view === 'play') return renderPlay();
    if (view === 'paus') return renderPaus();
    renderStart();
  }

  function renderStart() {
    const on = topics();
    let due = 0;
    let fresh = 0;
    const rows = TOPICS.map((t) => {
      const s = topicStats(getDeck(), save.cards, t.id, save.turn);
      if (on.has(t.id)) {
        due += s.due;
        fresh += s.fresh;
      }
      const parts = [`${s.known} av ${s.total} kan du`];
      if (s.due) parts.push(`${s.due} på tur`);
      return `<button type="button" class="kort-topic" data-act="k-topic" data-t="${t.id}" aria-pressed="${on.has(t.id)}" style="--cat:${t.color}">
          <span class="kort-check" aria-hidden="true">${on.has(t.id) ? '✓' : ''}</span>
          <span class="kort-tname">${esc(t.title)}</span>
          <span class="kort-bar" aria-hidden="true"><i style="width:${Math.round((100 * s.known) / s.total)}%"></i></span>
          <span class="kort-tinfo">${parts.join(' · ')}</span>
        </button>`;
    }).join('');
    const go = due ? `Plugga! ${due} kort på tur` : 'Plugga!';
    app.innerHTML = `
      <section class="screen kort-start">
        <button type="button" class="back" data-act="k-hub">‹ Tillbaka</button>
        <p class="klur-big">Pluggkort</p>
        <p class="kort-lead">Svarar du fel kommer kortet snart igen. Kan du det kommer det tillbaka allt mer sällan. Plugga hur länge du vill, korten tar aldrig slut.</p>
        <div class="kort-topics" role="group" aria-label="Vad vill du plugga?">${rows}</div>
        <button type="button" class="btn big" data-act="k-go">${go}</button>
      </section>`;
    setScreen('klur-hub', 'meny');
  }

  function stageMap(q, revealed) {
    const map = (revealed && q.shown) || q.show;
    if (!map) return '';
    const crop = map.crop ?? getGeo().view;
    return `<div class="klur-mapbox kort-show ${shapeOf(crop)}">${mapSvg(getGeo(), map)}</div>`;
  }

  function renderPlay() {
    const { card, q, phase } = run;
    const geo = getGeo();
    const t = TOPICS.find((x) => x.id === card.topic);
    const revealed = phase === 'reveal';
    let given = '';
    if (revealed && !run.right && q.answer.kind === 'choice') given = `<p class="kort-given">Du svarade: ${esc(q.answer.options[run.given])}</p>`;
    app.innerHTML = `
      <section class="screen klur-play kort-play is-${phase}" data-kind="${card.kind}">
        <header class="topbar">
          <span class="holder"><strong>Kort ${session.count + (revealed ? 0 : 1)}</strong> · ${session.right} rätt · ${session.wrong} fel</span>
          <button type="button" class="pause" data-act="k-quit" aria-label="Sluta plugga">${icon.close()}</button>
        </header>
        <div class="klur-stage">
          <span class="cat-chip klur-chip" style="--cat:${t.color}">${esc(t.title)}</span>
          <p class="klur-ask${q.ask.length > 70 ? ' long' : ''}">${esc(q.ask)}</p>
          ${stageMap(q, revealed)}
        </div>
        <div class="klur-answer">${
          revealed
            ? `${verdictHtml(geo, q, { right: run.right, verdict: run.verdict, given: run.given })}
               ${given}
               <p class="kort-note">${esc(run.note)}</p>
               <button type="button" class="btn big" data-act="k-next">Nästa</button>`
            : answerHtml(geo, q)
        }</div>
      </section>`;
    setScreen(revealed ? (run.right ? 'klur-right' : 'klur-wrong') : 'klur-play', null);
    if (!revealed) paintInput(geo, app, q, run.input);
  }

  // Hur många av korten i de valda ämnena man kan.
  function knownCount() {
    const on = topics();
    let known = 0;
    let total = 0;
    for (const t of TOPICS) {
      if (!on.has(t.id)) continue;
      const s = topicStats(getDeck(), save.cards, t.id, save.turn);
      known += s.known;
      total += s.total;
    }
    return { known, total };
  }

  // Pausen var 20:e kort. Kan man allt blir det fest.
  function renderPaus() {
    const { known, total } = knownCount();
    const all = known >= total;
    app.innerHTML = `
      <section class="screen center kort-paus">
        ${all ? '<canvas class="confetti"></canvas>' : ''}
        ${all ? icon.trophy(110) : stackIcon(110)}
        <p class="klur-big">${all ? 'Du kan alla korten!' : 'Bra kämpat!'}</p>
        <p class="lead">${session.right} rätt och ${session.wrong} fel.</p>
        <p class="hint">${all ? 'Fortsätt gärna, så att de sitter kvar till provet.' : `Du kan ${known} av ${total} kort.`}</p>
        <button type="button" class="btn big" data-act="k-more">Fortsätt</button>
        <button type="button" class="btn ghost" data-act="k-start">Klar för nu</button>
      </section>`;
    if (all) startConfetti(app.querySelector('.confetti'));
    setScreen(all ? 'klur-win' : 'klur-hub', all ? 'vinnare' : 'meny');
  }

  // ---------- Korten ----------

  // En ny omgång. Första gången en ny dag kommer de svagaste korten först.
  function startSession() {
    const on = topics();
    const warm = save.day && save.day !== today() ? warmup(getDeck(), save.cards, on) : [];
    session = newSession(save.topics, save.turn, warm);
  }

  function showNext() {
    const card = nextCard(getDeck(), save.cards, session, rng);
    if (!card) return toStart();
    present(session, card);
    const q = makeQuestion(getWorld(), card, rng);
    run = { card, q, phase: 'ask', input: newInput(q), guard: 0 };
    view = 'play';
    render();
    window.scrollTo(0, 0);
  }

  function answer(given) {
    if (!run || run.phase !== 'ask') return;
    const right = isRight(run.q, given);
    const what = grade(save.cards, run.card, right, session);
    const gap = (save.cards[run.card.id].at ?? 0) - session.turn;
    save.turn = session.turn;
    save.day = today();
    persist();
    run.phase = 'reveal';
    run.right = right;
    run.given = given;
    run.guard = performance.now() + GUARD_MS;
    run.verdict = right ? pick(rng, HURRA) : pick(rng, AJDA);
    run.note = {
      wrong: 'Kortet kommer snart igen.',
      pair: 'Om en stund kommer samma sak åt andra hållet.',
      again: 'Kortet kommer en gång till om en stund, så att det sitter.',
      both: `Nu kan du det åt båda hållen! Korten kommer tillbaka om ungefär ${gap} kort.`,
      known: `Kortet kommer tillbaka om ungefär ${gap} kort.`,
      kept: 'Bra repeterat!',
    }[what];
    if (right) {
      audio.correct();
      flash('right', 'RÄTT!');
    } else {
      audio.wrong();
      flash('wrong', 'FEL!');
      vibrate([60, 40, 120]);
    }
    renderPlay();
    app.querySelector('.klur-answer')?.scrollIntoView({ block: 'nearest' });
  }

  function next() {
    if (!run || run.phase !== 'reveal' || performance.now() < run.guard) return;
    if (session.count % ROUND === 0) {
      view = 'paus';
      render();
      window.scrollTo(0, 0);
      return;
    }
    showNext();
  }

  function toStart() {
    view = 'start';
    run = null;
    render();
    window.scrollTo(0, 0);
  }

  const actions = {
    'k-hub': () => toHub(),
    'k-start': toStart,
    'k-topic'(t) {
      const id = t.dataset.t;
      const on = topics();
      if (on.has(id)) {
        if (on.size === 1) return; // minst ett ämne
        on.delete(id);
      } else on.add(id);
      save.topics = TOPICS.map((x) => x.id).filter((x) => on.has(x));
      persist();
      vibrate(8);
      render();
    },
    'k-go'() {
      audio.unlock();
      startSession();
      showNext();
    },
    'k-more': showNext,
    'k-next': next,
    // Krysset frågar en gång till, så att ett feltryck inte avslutar.
    'k-quit'(t) {
      if (!t.classList.contains('sure')) {
        t.classList.add('sure');
        t.textContent = 'Sluta?';
        setTimeout(() => {
          if (!t.isConnected) return;
          t.classList.remove('sure');
          t.innerHTML = icon.close();
        }, 2500);
        return;
      }
      session.count ? ((view = 'paus'), render()) : toStart();
    },
  };

  return {
    open() {
      view = 'start';
      session = null;
      run = null;
      render();
    },
    render,
    click(ev) {
      if (view === 'play' && run?.phase === 'ask') {
        const hit = answerClick(getGeo(), app, run.q, run.input, ev);
        if (hit) return hit === true ? undefined : answer(hit.given);
      }
      const t = ev.target.closest('button');
      if (!t || t.disabled) return;
      actions[t.dataset.act]?.(t);
    },
    // Bakåt: från frågorna till startskärmen. false = redan där, gå till menyn.
    back() {
      if (view === 'start') return false;
      toStart();
      return true;
    },
    busy: () => view === 'play',
    // Hur det går, till kortet i menyn.
    status() {
      let due = 0;
      let known = 0;
      let total = 0;
      for (const t of TOPICS) {
        const s = topicStats(getDeck(), save.cards, t.id, save.turn);
        due += s.due;
        known += s.known;
        total += s.total;
      }
      const started = Object.keys(save.cards).length > 0;
      return { due, known, total, started };
    },
    stop() {
      run = null;
      session = null;
      view = 'start';
    },
  };
}
