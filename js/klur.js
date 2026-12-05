// Kluriga kartan: menyn och Resan norrut. Spelet ritar sig självt i #app och
// sköter sina egna tryck. Passa kartan och Sverigepusslet har egna filer.
// main.js står för ljudet, blinkningarna, konfettin och bakåtknappen.
import { HURRA, AJDA } from './klur-data.js';
import { buildGeo, mapSvg } from './klur-map.js';
import { buildWorld, makePuzzle, makeRoute, isRight, twistFor, TYPE_IDS } from './klur-puzzles.js';
import { stageHtml, answerHtml, verdictHtml, startZoom, newInput, paintInput, answerClick } from './klur-view.js';
import { createPussel } from './klur-pussel.js';
import { createPassa } from './passa.js';
import { createTyck, hubButton as tyckButton } from './tyck.js';
import { esc } from './html.js';
import { pick, shuffle } from './random.js';
import { vibrate } from './audio.js';
import * as icon from './icons.js';

const STORE = 'kluriga-kartan';
// Spelet låg tidigare i Passa flaggan. Rekordet därifrån tas med.
const OLD_STORE = 'passa-flaggan:klur';
const STOPS = 15; // landskap på Resan norrut
const LIVES = 3;
const TIME_MS = { choice: 40000, shapes: 40000, tiles: 75000, map: 50000, mapset: 60000 };
const GUARD_MS = 450; // spärr så att ett dubbeltryck inte hoppar över facit
const ROUTE_FILL = '#ffe27a';

const PIECE =
  '<svg class="icon" width="76" height="76" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h4a2.3 2.3 0 1 1 4 0h4v4a2.3 2.3 0 1 1 0 4v4H4z" fill="var(--paper)" stroke="var(--ink)" stroke-width="1.6" stroke-linejoin="round"/></svg>';

// tid: om klockan går. Den är avstängd tills man väljer Med tid. Förr var den
// påslagen från början och sparades som timer, även om man aldrig valt. Det
// fältet läses därför inte, så att alla börjar utan tid.
function loadSave() {
  try {
    const saved = localStorage.getItem(STORE) ?? localStorage.getItem(OLD_STORE);
    const { timer, ...rest } = JSON.parse(saved) ?? {};
    return { tid: false, ...rest };
  } catch {
    return { tid: false };
  }
}

export function createKlur({ app, audio, flash, startConfetti, soundToggle, toggleSound, keepAwake, changed }) {
  const rng = Math.random;
  const save = loadSave();
  const seen = new Set(); // handskrivna kluringar som redan visats
  let geo = null;
  let world = null;
  let loading = false;
  let failed = false;
  let screen = 'hub'; // 'hub' | 'intro' | 'play' | 'done' | 'pussel' | 'passa' | 'tyck'
  let run = null;
  let raf = 0;
  let last = 0;

  const persist = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(save));
    } catch {
      /* fullt eller avstängt: spela vidare utan att spara */
    }
  };

  function setScreen(name, music) {
    document.body.dataset.screen = name;
    audio.setMusic(music);
  }

  const pussel = createPussel({
    app,
    getGeo: () => geo,
    audio,
    startConfetti,
    save,
    persist,
    setScreen,
    toHub: () => {
      screen = 'hub';
      render();
    },
  });

  const passa = createPassa({
    app,
    getGeo: () => geo,
    getWorld: () => world,
    audio,
    flash,
    startConfetti,
    soundToggle,
    toggleSound,
    keepAwake,
    setScreen,
    toHub: () => {
      screen = 'hub';
      render();
      window.scrollTo(0, 0);
    },
  });

  const tyck = createTyck({
    app,
    startConfetti,
    setScreen,
    toHub: () => {
      screen = 'hub';
      render();
      window.scrollTo(0, 0);
    },
  });

  async function loadData() {
    if (loading) return;
    loading = true;
    try {
      geo = buildGeo(await (await fetch('data/sverige.json')).json());
      world = buildWorld(geo);
    } catch {
      failed = true;
    }
    loading = false;
    // En match som pågick när appen stängdes fortsätter där den var.
    if (world && passa.restore()) screen = 'passa';
    render();
    changed?.();
  }

  // ---------- Skärmar ----------

  function render() {
    if (!geo) {
      app.innerHTML = failed
        ? `<section class="screen center"><p class="lead">Kunde inte ladda kartan.</p>
           <button type="button" class="btn big" data-act="retry">Försök igen</button></section>`
        : '<p class="loading">Laddar kartan …</p>';
      setScreen('klur-hub', 'meny');
      if (!failed) loadData();
      return;
    }
    if (screen === 'pussel') return pussel.render();
    if (screen === 'passa') return passa.render();
    if (screen === 'tyck') return tyck.render();
    if (screen === 'hub') renderHub();
    else if (screen === 'intro') renderIntro();
    else if (screen === 'play') renderPlay();
    else renderDone();
  }

  function renderHub() {
    const best = save.resa ?? 0;
    app.innerHTML = `
      <section class="screen klur-hub">
        <header class="logo">
          <span class="logo-icon">${icon.map(84)}</span>
          <h1>Kluriga kartan</h1>
          <p class="tagline">En mobil, ett helt sällskap och en karta som har fått fnatt.</p>
        </header>
        <button type="button" class="game-card klur-card passa" data-act="passa">
          <span class="game-icon">${icon.bomb(76)}</span>
          <span class="game-text">
            <span class="game-title">Passa kartan</span>
            <span class="game-desc">Lös kluringen och skicka bomben vidare innan den smäller.</span>
            <span class="game-tag">Sällskapsspel för 2–8</span>
          </span>
        </button>
        <h2 class="section-title klur-h">Spela själv</h2>
        <button type="button" class="game-card klur-card resa" data-act="resa">
          <span class="game-icon klur-mini"><svg viewBox="-40 -40 840 1695" aria-hidden="true">
            <path d="${geo.sweden}" fill="var(--paper)" stroke="var(--ink)" stroke-width="34" stroke-linejoin="round"/>
            <path d="M330 1380V420M330 420l-150 190M330 420l150 190" fill="none" stroke="var(--coral)" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <span class="game-text">
            <span class="game-title">Resan norrut</span>
            <span class="game-desc">${STOPS} kluringar från Skåne till Lappland. Svårare för varje stopp, och du har ${LIVES} liv.</span>
            <span class="game-tag">${best >= STOPS ? 'Du har nått Lappland!' : best ? `Rekord: stopp ${best} av ${STOPS}` : 'Hur långt kommer du?'}</span>
          </span>
        </button>
        <button type="button" class="game-card klur-card pussel" data-act="pussel">
          <span class="game-icon">${PIECE}</span>
          <span class="game-text">
            <span class="game-title">Sverigepusslet</span>
            <span class="game-desc">Dra landskapen på plats. Prova galet läge om du vågar.</span>
            <span class="game-tag">Lugnt och pilligt</span>
          </span>
        </button>
        ${soundToggle()}
        ${tyckButton()}
        <details class="credits">
          <summary>Källor och licenser</summary>
          <p>${esc(geo.attribution)}. Landskapens gränser, älvarna och sjöarna är förenklade.
          Musik skapad med Suno. Typsnitt: Lilita One och Nunito (SIL Open Font License).</p>
        </details>
      </section>`;
    setScreen('klur-hub', 'meny');
  }

  function routeMap(done, extra = {}) {
    const fills = {};
    run.route.forEach((id, i) => (fills[id] = i < done ? 'var(--mint)' : ROUTE_FILL));
    return mapSvg(geo, {
      plain: true,
      fills,
      rivers: false,
      lakes: false,
      trail: { points: run.route.map((id) => geo.byId.get(id).center), done },
      ...extra,
    });
  }

  function renderIntro() {
    app.innerHTML = `
      <section class="screen klur-intro">
        <button type="button" class="back" data-act="hub">‹ Tillbaka</button>
        <p class="klur-big">Resan norrut</p>
        <div class="klur-duo">
          <div class="klur-mapbox tallmap">${routeMap(0)}</div>
          <div class="klur-side">
            <p class="lead">Från <strong>Skåne</strong> till <strong>Lappland</strong> genom ${STOPS} landskap.</p>
            <ul class="klur-rules">
              <li>En kluring per landskap.</li>
              <li>Svårare för varje stopp.</li>
              <li>${LIVES} liv. Fel svar kostar ett.</li>
              <li>${save.tid ? 'Klockan tickar. Hinner du inte, så smäller det.' : 'Ingen klocka. Tänk i lugn och ro.'}</li>
            </ul>
            <div class="klur-toggle" role="group" aria-label="Tid">
              <button type="button" class="count ${save.tid ? 'on' : ''}" data-act="timer" data-v="1">Med tid</button>
              <button type="button" class="count ${save.tid ? '' : 'on'}" data-act="timer" data-v="0">Utan tid</button>
            </div>
            <button type="button" class="btn ghost" data-act="reroute">Slumpa ny väg</button>
          </div>
        </div>
        <button type="button" class="btn big" data-act="go">Kör!</button>
      </section>`;
    setScreen('klur-hub', 'meny');
  }

  const hearts = (n) =>
    `<span class="hearts" role="img" aria-label="${n} liv kvar">${Array.from({ length: LIVES }, (_, i) => icon.heart(i < n, 22)).join('')}</span>`;
  function progressHtml() {
    const here = run.route[run.idx];
    let text;
    if (run.right) text = run.cleared >= STOPS ? 'Du är framme i Lappland!' : `${here} är avklarat. Nästa stopp: ${run.route[run.idx + 1]}.`;
    else text = run.lives > 0 ? `${here} släpper inte förbi dig än. ${run.lives} liv kvar.` : `Liven tog slut i ${here}.`;
    return `
      <div class="klur-strip" aria-hidden="true">${run.route.map((_, i) => `<i class="${i < run.cleared ? 'done' : i === run.cleared ? 'here' : ''}"></i>`).join('')}</div>
      <p class="klur-where">${esc(text)}</p>`;
  }

  function renderPlay() {
    const p = run.puzzle;
    const revealed = run.phase === 'reveal';
    const final = run.right ? run.cleared >= STOPS : run.lives <= 0;
    app.innerHTML = `
      <section class="screen klur-play is-${run.phase}" data-type="${p.type}">
        <header class="topbar">
          <span class="holder"><strong>Stopp ${run.idx + 1}</strong> av ${STOPS} · ${esc(run.route[run.idx])}</span>
          ${hearts(run.lives)}
          <button type="button" class="pause" data-act="quit" aria-label="Avsluta">${icon.close()}</button>
        </header>
        ${run.timed ? `<div class="klur-timer"><i style="transform:scaleX(${Math.max(0, run.left / run.total)})"></i></div>` : ''}
        <div class="klur-stage">${stageHtml(geo, p, { revealed, twist: run.twist })}</div>
        <div class="klur-answer">${
          revealed
            ? `${verdictHtml(geo, p, { right: run.right, verdict: run.verdict, given: run.given })}
               ${progressHtml()}
               <button type="button" class="btn big" data-act="next">${final ? 'Se hur det gick' : 'Vidare'}</button>`
            : answerHtml(geo, p)
        }</div>
      </section>`;
    setScreen(revealed ? (run.right ? 'klur-right' : 'klur-wrong') : 'klur-play', null);
    if (revealed) startZoom(app, p);
    else paintInput(geo, app, p, run.input);
  }

  function renderDone() {
    const r = run;
    const win = r.cleared >= STOPS;
    const where = r.route[Math.min(r.cleared, STOPS - 1)];
    app.innerHTML = `
      <section class="screen center klur-done">
        ${win ? '<canvas class="confetti"></canvas>' : ''}
        ${win ? icon.trophy(110) : ''}
        <p class="klur-big">${win ? 'Framme i Lappland!' : `Resan tog slut i ${esc(where)}`}</p>
        <div class="klur-duo">
          <div class="klur-mapbox tallmap">${routeMap(r.cleared)}</div>
          <div class="klur-side">
            <p class="lead">${win ? `Alla ${STOPS} stopp, med <strong>${r.lives} liv</strong> kvar.` : `Du klarade <strong>${r.cleared} av ${STOPS}</strong> stopp.`}</p>
            <p class="hint">${r.record ? 'Nytt rekord!' : save.resa ? `Rekord: stopp ${save.resa} av ${STOPS}.` : 'Nästa gång kommer du längre!'}</p>
            <button type="button" class="btn big" data-act="resa">Ny resa</button>
            <button type="button" class="btn ghost" data-act="hub">Till menyn</button>
          </div>
        </div>
      </section>`;
    if (win) startConfetti(app.querySelector('.confetti'));
    setScreen(win ? 'klur-win' : 'klur-hub', win ? 'vinnare' : 'meny');
  }

  // ---------- Omgången ----------

  function prepareResa() {
    run = { route: makeRoute(world, rng, STOPS) };
    screen = 'intro';
    render();
  }

  function startRun() {
    audio.unlock();
    keepAwake();
    run = { idx: 0, bag: [], last: null, guard: 0, route: run.route, lives: LIVES, cleared: 0, timed: save.tid };
    if (run.timed) audio.keepAlive();
    screen = 'play';
    newPuzzle();
    render();
    window.scrollTo(0, 0);
    if (run.timed) startLoop();
  }

  // Alla sorter kommer en gång innan någon kommer igen.
  function nextType() {
    if (!run.bag.length) run.bag = shuffle(rng, TYPE_IDS.filter((id) => id !== run.last));
    return (run.last = run.bag.pop());
  }

  function newPuzzle() {
    const level = Math.ceil((run.idx + 1) / 3);
    let puzzle = null;
    for (let tries = 0; tries < 5 && !puzzle; tries++) {
      try {
        puzzle = makePuzzle(world, tries < 4 ? nextType() : 'gator', level, rng, seen);
      } catch {
        puzzle = null; // en generator hittade ingen uppgift: ta en annan sort
      }
    }
    run.puzzle = puzzle;
    run.phase = 'ask';
    run.given = null;
    run.input = newInput(puzzle);
    run.frozen = false;
    run.twist = level >= 2 ? twistFor(puzzle, rng) : null;
    if (run.timed) run.total = run.left = TIME_MS[puzzle.answer.kind];
  }

  function answer(given) {
    if (!run || run.phase !== 'ask' || run.frozen) return;
    run.given = given;
    settle(isRight(run.puzzle, given));
  }

  function settle(right, timedOut = false) {
    audio.setPulse(false);
    run.phase = 'reveal';
    run.right = right;
    run.guard = performance.now() + GUARD_MS;
    run.verdict = right ? pick(rng, HURRA) : timedOut ? 'Tiden tog slut!' : pick(rng, AJDA);
    if (right) {
      audio.correct();
      flash('right', 'RÄTT!');
    } else {
      if (timedOut) flash('boom', 'PANG!');
      else {
        audio.wrong();
        flash('wrong', 'FEL!');
      }
      vibrate([60, 40, 120]);
    }
    if (right) run.cleared = run.idx + 1;
    else run.lives--;
    renderPlay();
    app.querySelector('.klur-answer')?.scrollIntoView({ block: 'nearest' });
  }

  // Tiden är ute: allt fryser en stund, sedan smäller det.
  function timeUp() {
    run.frozen = true;
    const r = run;
    const delay = audio.explode();
    document.body.classList.add('frozen');
    setTimeout(() => {
      document.body.classList.remove('frozen');
      if (run !== r || screen !== 'play' || r.phase !== 'ask') return;
      r.frozen = false;
      settle(false, true);
    }, delay);
  }

  function next() {
    if (!run || run.phase !== 'reveal' || performance.now() < run.guard) return;
    if (run.right) {
      if (run.cleared >= STOPS) return finish();
      run.idx++;
    } else if (run.lives <= 0) return finish();
    newPuzzle();
    renderPlay();
    window.scrollTo(0, 0);
  }

  function finish() {
    audio.endMatch();
    run.record = run.cleared > (save.resa ?? 0);
    if (run.record) save.resa = run.cleared;
    persist();
    screen = 'done';
    render();
    window.scrollTo(0, 0);
  }

  function stopRun() {
    audio.endMatch();
    document.body.classList.remove('frozen');
    run = null;
  }

  // ---------- Klockan ----------

  function loop(now) {
    raf = 0;
    if (screen !== 'play' || !run?.timed) return;
    const dt = Math.min(250, now - last);
    last = now;
    if (run.phase === 'ask' && !run.frozen) {
      run.left -= dt;
      const share = Math.max(0, run.left / run.total);
      const bar = app.querySelector('.klur-timer i');
      if (bar) {
        bar.style.transform = `scaleX(${share})`;
        bar.classList.toggle('low', share < 0.25);
      }
      audio.setProgress(1 - share);
      audio.setPulse(true);
      if (run.left <= 0) timeUp();
    }
    raf = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  const actions = {
    retry() {
      failed = false;
      render();
    },
    hub() {
      stopRun();
      screen = 'hub';
      render();
      window.scrollTo(0, 0);
    },
    resa: prepareResa,
    tyck() {
      screen = 'tyck';
      tyck.open();
    },
    reroute() {
      run.route = makeRoute(world, rng, STOPS);
      render();
    },
    timer(t) {
      save.tid = t.dataset.v === '1';
      persist();
      render();
    },
    go: startRun,
    passa() {
      screen = 'passa';
      passa.open();
      window.scrollTo(0, 0);
    },
    pussel() {
      screen = 'pussel';
      pussel.open();
      window.scrollTo(0, 0);
    },
    // Krysset frågar en gång till, så att ett feltryck inte avslutar resan.
    quit(t) {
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
      actions.hub();
    },
    next,
  };

  app.addEventListener('click', (ev) => {
    if (!ev.target.isConnected) return;
    if (screen === 'passa') return passa.click(ev);
    if (screen === 'tyck') return tyck.click(ev);
    if (screen === 'play' && run?.phase === 'ask' && !run.frozen) {
      const hit = answerClick(geo, app, run.puzzle, run.input, ev);
      if (hit) return hit === true ? undefined : answer(hit.given);
    }
    const t = ev.target.closest('button');
    if (!t || t.disabled) return;
    if (t.classList.contains('sound')) return toggleSound();
    const act = t.dataset.act;
    if (!act) return;
    if (act.startsWith('pz-')) return pussel.click(act, t);
    actions[act]?.(t);
  });

  return {
    render,
    // Bakåt i webbläsaren. true = hanterat här, false = redan i menyn.
    back() {
      if (screen === 'pussel' && pussel.back()) return true;
      if (screen === 'passa' && passa.back()) return true;
      if (screen === 'hub' || !geo) return false;
      if (screen === 'pussel') pussel.stop();
      if (screen === 'tyck') tyck.stop();
      stopRun();
      screen = 'hub';
      render();
      return true;
    },
    // Mitt i en omgång? Då ska sidan inte laddas om för en uppdatering.
    busy: () => screen === 'play' || (screen === 'pussel' && pussel.busy()) || (screen === 'passa' && passa.busy()),
    // I menyn? Då går bakåt ut ur appen.
    home: () => screen === 'hub' || !geo,
    // Appen göms eller stängs: en pågående match pausas och sparas.
    sleep: () => passa.sleep(),
  };
}
