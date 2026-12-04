// Passa kartan: sällskapsspelet. Mobilen är en bomb med dold timer som går
// runt i sällskapet. Här finns startskärmen och matchens skärmar. Reglerna
// ligger i game.js och kluringarna ritas med klur-view.js.
import { Game, RULES, LEVELS, levelForAge } from './game.js';
import { TYPE_IDS } from './klur-puzzles.js';
import { stageHtml, answerHtml, verdictHtml, startZoom, newInput, paintInput, answerClick, typeMeta } from './klur-view.js';
import { vibrate } from './audio.js';
import { esc } from './html.js';
import * as icon from './icons.js';

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 8;
const PLAYERS_KEY = 'kluriga-kartan:spelare';
const CATEGORY_KEY = 'kluriga-kartan:sorter';
const MATCH_KEY = 'kluriga-kartan:match';
const SAVE_INTERVAL_MS = 1000;
// Spärr mot att någon i farten råkar trycka på nästa skärms knapp.
const HANDOVER_GUARD_MS = 500;
const EXPLOSION_GUARD_MS = 1500;

const RULES_HTML = `
  <li>Alla börjar med ${RULES.lives} liv. Bomben har en dold timer. Första rundan är den ${RULES.fuseMinMs / 60000}–${RULES.fuseMaxMs / 60000} minuter, och varje runda blir lite kortare.</li>
  <li>De första varven tickar bomben lugnt. Sedan går det allt fortare.</li>
  <li>Lös kluringen så blinkar skärmen grönt. Skicka mobilen till den vars namn visas.</li>
  <li>Fel svar visar facit i ${RULES.lockMs / 1000} sekunder och drar ${RULES.wrongPenaltyMs / 1000} sekunder från bomben. Sedan kommer en ny kluring.</li>
  <li>Ibland får man ett frikort och kan skicka vidare direkt.</li>
  <li>Den som håller mobilen när det smäller förlorar ett liv. Sist kvar vinner!</li>
  <li>Första rundan är lätt, och kluringarna blir svårare för varje runda.</li>
  <li>Kryssa i en eller flera sorters kluringar. Den som sprängs väljer en eller två av dem till nästa runda, eller låter alla blandas.</li>
  <li>Nivån styr hur kluriga uppgifterna är: Barn nivå ${LEVELS.barn.from}–${LEVELS.barn.to}, Normal ${LEVELS.normal.from}–${LEVELS.normal.to} och Nörd ${LEVELS.nord.from}–${LEVELS.nord.to} av 5. Barn får dessutom tre svarsalternativ i stället för fyra.</li>
  <li>Slå på ljudet (och stäng av ljudlöst läge på iPhone) för full effekt.</li>`;

const newPlayer = () => ({ alias: '', age: '', level: 'normal', manual: false });

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null; // ingen lagring eller trasig sparning
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Inte viktigt om det inte går att spara.
  }
}

function loadPlayers() {
  const saved = read(PLAYERS_KEY);
  if (Array.isArray(saved) && saved.length >= MIN_PLAYERS) {
    return saved.slice(0, MAX_PLAYERS).map((p) => ({ ...newPlayer(), ...p, level: p?.level in LEVELS ? p.level : 'normal' }));
  }
  return [newPlayer(), newPlayer()];
}

// Från början är alla sorter ikryssade. Valet sparas som { on, known }, så att
// sorter som har kommit till sedan dess också är ikryssade. Förr sparades
// bara listan, och då fanns inte sorterna i ADDED.
const ADDED = ['vatten', 'landsdelar', 'stader'];

function loadCategories() {
  const saved = read(CATEGORY_KEY);
  const on = Array.isArray(saved) ? saved : saved?.on;
  if (!Array.isArray(on)) return [...TYPE_IDS];
  const known = Array.isArray(saved) ? TYPE_IDS.filter((id) => !ADDED.includes(id)) : (saved.known ?? []);
  const valid = TYPE_IDS.filter((id) => on.includes(id) || !known.includes(id));
  return valid.length ? valid : [...TYPE_IDS];
}

export function createPassa({ app, getGeo, getWorld, audio, flash, startConfetti, soundToggle, toggleSound, keepAwake, setScreen, toHub }) {
  let game = null; // pågående match, null = startskärmen
  let setupPlayers = loadPlayers();
  let setupCategories = loadCategories();
  let pendingCategories = []; // det den som sprängdes väljer för nästa runda
  let rendered = null; // vad som senast ritades, för att veta när skärmen behöver ritas om
  let input = null; // det valda men inte låsta svaret på kluringen som ligger framme
  let inputFor = null;
  let freezing = false; // pausen mellan att bomben smäller och att smällen visas
  let guardUntil = 0;
  let savedAt = 0;
  let raf = 0;

  // Matchen sparas så att den kan fortsätta om appen eller webbläsaren stängs.
  function saveMatch() {
    savedAt = performance.now();
    write(MATCH_KEY, game ? game.snapshot() : null);
  }

  // ---------- Byggstenar ----------

  // Hjärtan för liv kvar och tomma för förlorade. Den som är ute får en etikett i stället.
  const hearts = (lives) =>
    lives > 0
      ? `<span class="hearts" role="img" aria-label="${lives} liv kvar">${Array.from({ length: RULES.lives }, (_, i) => icon.heart(i < lives, 22)).join('')}</span>`
      : '<span class="out-tag">Ute</span>';

  const catButton = (id, on, extra = '') => {
    const t = typeMeta(id);
    return `<button type="button" class="cat ${extra} ${on ? 'on' : ''}" style="--cat:${t.color}"
      data-cat="${id}" aria-pressed="${on}">${esc(t.soft ?? t.title)}</button>`;
  };

  function topBar() {
    const p = game.player();
    return `
      <header class="topbar">
        <span class="holder"><strong>${esc(p.alias)}</strong> har bomben</span>
        ${hearts(p.lives)}
        <button type="button" class="pause" aria-label="Pausa">${icon.pause()}</button>
      </header>`;
  }

  function livesList(highlight = null) {
    return `
      <ul class="lives-list">
        ${game.players
          .map(
            (p) => `<li class="tile ${p.lives === 0 ? 'out' : ''} ${p.id === highlight ? 'hit' : ''}">
              <span class="tile-name">${esc(p.alias)}</span>${hearts(p.lives)}</li>`,
          )
          .join('')}
      </ul>`;
  }

  // Den som sprängdes väljer en eller två sorter till nästa runda, eller
  // ingen och får då alla matchens sorter blandade.
  function chooserHtml(chooser) {
    return `
      <section class="chooser">
        <p class="section-title">${esc(chooser.alias)} väljer kluringar <span>en eller två sorter</span></p>
        <div class="category-grid">
          ${game.categories.map((id) => catButton(id, pendingCategories.includes(id), 'pick')).join('')}
        </div>
        <p class="chooser-hint">${chooserHint()}</p>
      </section>`;
  }

  const chooserHint = () => (pendingCategories.length ? 'Tryck igen för att välja bort.' : 'Inget valt: alla sorter blandas.');

  // Förvalt är förra rundans sorter, så det räcker med ett tryck för att köra
  // vidare. Blandades alla är inget förvalt.
  const lastPick = () => (game.roundCategories.length <= RULES.maxRoundCategories ? [...game.roundCategories] : []);

  // ---------- Skärmar ----------

  function renderSetup() {
    const canStart = setupPlayers.every((p) => p.alias.trim().length > 0);
    const all = setupCategories.length === TYPE_IDS.length;
    app.innerHTML = `
      <section class="screen setup">
        <button type="button" class="back">‹ Kluriga kartan</button>
        <header class="logo">
          <div class="logo-bomb">${icon.bomb(88)}</div>
          <h1>Passa kartan</h1>
          <p class="tagline">Lös kluringen och skicka bomben vidare innan den smäller!</p>
        </header>
        <ol class="players">
          ${setupPlayers
            .map(
              (p, i) => `
            <li class="player-row" data-i="${i}">
              <input class="alias" type="text" placeholder="Spelare ${i + 1}" maxlength="14"
                value="${esc(p.alias)}" autocomplete="off" enterkeyhint="next" aria-label="Alias">
              <input class="age" type="number" inputmode="numeric" placeholder="Ålder" min="1" max="120"
                value="${esc(p.age)}" aria-label="Ålder">
              <div class="levels" role="radiogroup" aria-label="Nivå">
                ${Object.entries(LEVELS)
                  .map(
                    ([key, l]) =>
                      `<button type="button" class="level ${p.level === key ? 'on' : ''}" data-level="${key}"
                        role="radio" aria-checked="${p.level === key}">${l.label}</button>`,
                  )
                  .join('')}
              </div>
              ${setupPlayers.length > MIN_PLAYERS ? `<button type="button" class="remove" aria-label="Ta bort spelare">${icon.close()}</button>` : ''}
            </li>`,
            )
            .join('')}
        </ol>
        ${setupPlayers.length < MAX_PLAYERS ? '<button type="button" class="btn ghost add">+ Lägg till spelare</button>' : ''}
        <section class="categories">
          <div class="section-row">
            <p class="section-title">Kluringar <span>blandas fråga för fråga</span></p>
            <button type="button" class="mini all-cats">${all ? 'Rensa' : 'Alla'}</button>
          </div>
          <div class="category-grid">
            ${TYPE_IDS.map((id) => catButton(id, setupCategories.includes(id))).join('')}
          </div>
        </section>
        <button type="button" class="btn big start" ${canStart ? '' : 'disabled'}>Starta match</button>
        ${soundToggle()}
        <details class="rules">
          <summary>Så spelar man</summary>
          <ul>${RULES_HTML}</ul>
        </details>
      </section>`;
    rendered = { screen: 'setup' };
    setScreen('passa-setup', 'meny');
  }

  function questionHtml() {
    const g = game;
    const q = g.current;
    const p = q.puzzle;
    const geo = getGeo();
    // Efter ett fel svar ligger facit framme tills spärren släpper.
    const wrong = g.wrongPending;
    return `
      <section class="screen klur-play is-${wrong ? 'reveal' : 'ask'}" data-type="${p.type}">
        ${topBar()}
        <div class="klur-stage">${stageHtml(geo, p, { revealed: wrong, twist: q.twist, chip: g.categories.length > 1 })}</div>
        <div class="klur-answer">${
          wrong
            ? `${verdictHtml(geo, p, { right: false, verdict: 'Fel!', given: q.given })}
               <p class="hint passa-wait">Ny kluring kommer …</p>`
            : answerHtml(geo, p)
        }</div>
      </section>`;
  }

  function renderGame() {
    const g = game;
    const holder = g.player();
    let html;

    if (g.phase === 'intro') {
      html = `
        <section class="screen center intro">
          <p class="chip">Runda ${g.round + 1}</p>
          <div class="bomb-idle">${icon.bomb(150)}</div>
          <p class="sticker lead"><strong>${esc(holder.alias)}</strong> börjar</p>
          ${g.round > 0 && g.categories.length > 1 ? chooserHtml(holder) : '<p class="hint">Sätt er i en ring. Tryck när alla är redo.</p>'}
          <button type="button" class="btn big go">Tänd stubinen!</button>
          ${livesList()}
        </section>`;
    } else if (g.phase === 'handover') {
      html = `
        <section class="screen center handover">
          <p class="chip">Skicka till</p>
          <p class="sticker giant">${esc(holder.alias)}</p>
          <button type="button" class="btn big ready">Jag är ${esc(holder.alias)}, visa kluringen!</button>
        </section>`;
    } else if (g.phase === 'question' && g.current.type === 'frikort') {
      html = `
        <section class="screen center frikort">
          ${topBar()}
          <div class="card">
            <div class="card-icon">${icon.ticket(140)}</div>
            <p class="card-title">Frikort!</p>
            <p class="hint">Du slipper svara. Skicka bomben vidare direkt.</p>
          </div>
          <button type="button" class="btn big use-card">Skicka vidare!</button>
        </section>`;
    } else if (g.phase === 'question') {
      if (inputFor !== g.current) {
        inputFor = g.current;
        input = newInput(g.current.puzzle);
      }
      html = questionHtml();
    } else if (g.phase === 'exploded') {
      const e = g.explosion;
      const loser = g.player(e.loser);
      let reveal = '';
      if (e.duringHandover) {
        reveal = '<p class="sticker note">Bomben small medan mobilen skickades!</p>';
      } else if (e.question) {
        reveal = `
          <div class="reveal">
            <p class="reveal-label">Rätt svar</p>
            <p class="reveal-name">${esc(e.question.solution)}</p>
            <p class="reveal-text">${esc(e.question.explain)}</p>
          </div>`;
      }
      const chooser = g.player(g.chooser);
      html = `
        <section class="screen center exploded">
          <div class="boom">${icon.burst()}<span>PANG!</span></div>
          <div class="sticker loser">
            <p class="loser-name">${esc(loser.alias)}</p>
            <p>${e.out ? 'är ute!' : 'tappade ett hjärta'}</p>
          </div>
          ${reveal}
          ${livesList(e.loser)}
          <button type="button" class="btn big next">${g.winner !== null ? 'Se vinnaren!' : `${esc(chooser.alias)}, kör igen!`}</button>
        </section>`;
    } else {
      const w = g.player(g.winner);
      html = `
        <section class="screen center over">
          <canvas class="confetti"></canvas>
          <p class="chip">Vinnare</p>
          <div class="trophy">${icon.trophy(150)}</div>
          <p class="sticker giant">${esc(w.alias)}</p>
          <button type="button" class="btn big rematch">Revansch</button>
          <button type="button" class="btn ghost edit">Ändra spelare</button>
        </section>`;
    }

    if (g.paused) {
      html += `
        <div class="overlay">
          <div class="dialog">
            <p class="sticker lead">Pausat</p>
            <button type="button" class="btn big resume">Fortsätt</button>
            ${soundToggle()}
            <button type="button" class="btn ghost quit">Avsluta match</button>
          </div>
        </div>`;
    }

    const fresh = rendered?.current !== g.current;
    if (g.phase === 'question' && g.current.type === 'frikort' && fresh) audio.card();
    app.innerHTML = html;
    if (g.phase === 'question' && g.current.type === 'fraga') {
      const p = g.current.puzzle;
      if (g.wrongPending) {
        startZoom(app, p);
        app.querySelector('.klur-answer')?.scrollIntoView({ block: 'nearest' });
      } else paintInput(getGeo(), app, p, input);
    }
    if (fresh || rendered?.phase !== g.phase) window.scrollTo(0, 0);
    rendered = {
      screen: 'game',
      phase: g.phase,
      current: g.current,
      holder: g.holder,
      paused: !!g.paused,
      wrong: g.wrongPending,
    };
    if (g.phase === 'over') startConfetti(app.querySelector('.confetti'));
    // Bakgrundsfärgen följer skärmen (t.ex. korallröd vid smällen). Vinnarlåten
    // spelas när matchen är avgjord, annars är det tyst under matchen.
    setScreen(`passa-${g.phase}`, g.phase === 'over' ? 'vinnare' : null);
  }

  function render() {
    if (game) renderGame();
    else renderSetup();
    saveMatch();
  }

  // ---------- Händelser ----------

  app.addEventListener('input', (ev) => {
    const row = ev.target.closest('.player-row');
    if (!row || game) return;
    const p = setupPlayers[Number(row.dataset.i)];
    if (ev.target.classList.contains('alias')) p.alias = ev.target.value;
    if (ev.target.classList.contains('age')) {
      p.age = ev.target.value;
      if (!p.manual) {
        p.level = levelForAge(parseInt(p.age, 10));
        row.querySelectorAll('.level').forEach((b) => {
          b.classList.toggle('on', b.dataset.level === p.level);
          b.setAttribute('aria-checked', b.dataset.level === p.level);
        });
      }
    }
    write(PLAYERS_KEY, setupPlayers);
    const start = app.querySelector('.start');
    if (start) start.disabled = !setupPlayers.every((x) => x.alias.trim().length > 0);
  });

  function setupClick(t) {
    const row = t.closest('.player-row');
    if (t.classList.contains('back')) return toHub();
    if (t.classList.contains('sound')) return toggleSound();
    if (t.classList.contains('start')) return startMatch();
    if (t.classList.contains('cat')) {
      // Minst en sort måste vara ikryssad.
      const id = t.dataset.cat;
      if (!setupCategories.includes(id)) setupCategories = TYPE_IDS.filter((c) => c === id || setupCategories.includes(c));
      else if (setupCategories.length > 1) setupCategories = setupCategories.filter((c) => c !== id);
    } else if (t.classList.contains('all-cats')) {
      // Alla, eller bara den första så att det går fort att välja några få.
      setupCategories = setupCategories.length === TYPE_IDS.length ? [TYPE_IDS[0]] : [...TYPE_IDS];
    } else if (t.classList.contains('level')) {
      const p = setupPlayers[Number(row.dataset.i)];
      p.level = t.dataset.level;
      p.manual = true;
    } else if (t.classList.contains('remove')) {
      setupPlayers.splice(Number(row.dataset.i), 1);
    } else if (t.classList.contains('add')) {
      setupPlayers.push(newPlayer());
    } else {
      return;
    }
    write(PLAYERS_KEY, setupPlayers);
    write(CATEGORY_KEY, { on: setupCategories, known: TYPE_IDS });
    renderSetup();
    if (t.classList.contains('add')) app.querySelectorAll('.alias')[setupPlayers.length - 1].focus();
  }

  function click(ev) {
    const t = ev.target.closest('button');
    if (!game) {
      if (t && !t.disabled) setupClick(t);
      return;
    }
    audio.unlock();
    // En match som fortsätter efter att appen stängts har inte startat ljud och skärmlås än.
    audio.keepAlive();
    keepAwake();
    if (performance.now() < guardUntil) return;
    const g = game;

    // Trycken som bygger ett svar: alternativ, brickor och kartan.
    if (g.phase === 'question' && g.current.type === 'fraga' && !g.paused && !g.wrongPending) {
      const hit = answerClick(getGeo(), app, g.current.puzzle, input, ev);
      if (hit === true) return;
      if (hit) return answer(hit.given);
    }
    if (!t || t.disabled) return;

    if (t.classList.contains('sound')) {
      toggleSound();
      return;
    } else if (t.classList.contains('pick')) {
      pickCategory(t.dataset.cat);
      return;
    } else if (t.classList.contains('pause')) {
      g.pause();
    } else if (t.classList.contains('resume')) {
      g.resume();
    } else if (t.classList.contains('quit') || t.classList.contains('edit')) {
      endMatch();
      return;
    } else if (t.classList.contains('go')) {
      if (g.round > 0) g.chooseCategories(pendingCategories);
      g.startRound();
    } else if (t.classList.contains('ready')) {
      g.ready();
    } else if (t.classList.contains('use-card')) {
      if (g.useFrikort()) passed();
    } else if (t.classList.contains('next')) {
      g.nextRound();
      if (g.phase === 'over') vibrate([100, 50, 100, 50, 300]);
    } else if (t.classList.contains('rematch')) {
      g.newMatch();
    }
    update(true);
  }

  function answer(given) {
    const result = game.answer(given);
    if (result === 'correct') passed();
    else if (result === 'wrong') {
      audio.wrong();
      vibrate([80, 40, 80]);
      flash('wrong', 'FEL!');
    }
    // Facit ritas nu, och nästa kluring när spärren släpper.
    update();
  }

  function passed() {
    if (game.phase !== 'handover') return;
    audio.correct();
    vibrate(60);
    flash('right', 'SKICKA!');
    guardUntil = performance.now() + HANDOVER_GUARD_MS;
  }

  // Bomben har smällt. Vem som förlorade är redan avgjort, men först fryser allt:
  // ljudet tystnar och skärmen dimmas. Smällen visas när ljudet når högtalaren,
  // så att bild och ljud kommer samtidigt även med Bluetooth-fördröjning.
  function exploded() {
    const delay = audio.explode();
    pendingCategories = lastPick();
    freezing = true;
    document.body.classList.add('frozen');
    guardUntil = performance.now() + delay + EXPLOSION_GUARD_MS;
    setTimeout(() => {
      freezing = false;
      document.body.classList.remove('frozen');
      if (!game || game.phase !== 'exploded') return;
      vibrate([500, 100, 300, 100, 600]);
      flash('boom');
      document.body.classList.remove('shake');
      void document.body.offsetWidth;
      document.body.classList.add('shake');
      render();
      const btn = app.querySelector('.next');
      if (btn) {
        btn.disabled = true;
        setTimeout(() => (btn.disabled = false), EXPLOSION_GUARD_MS);
      }
    }, delay);
  }

  // Högst två: en tredje ersätter den som valdes först.
  function pickCategory(id) {
    if (pendingCategories.includes(id)) pendingCategories = pendingCategories.filter((c) => c !== id);
    else pendingCategories = [...pendingCategories, id].slice(-RULES.maxRoundCategories);
    app.querySelectorAll('.pick').forEach((b) => {
      const on = pendingCategories.includes(b.dataset.cat);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    app.querySelector('.chooser-hint').textContent = chooserHint();
  }

  function startMatch() {
    audio.unlock();
    audio.keepAlive();
    keepAwake();
    const players = setupPlayers.map((p) => ({ alias: p.alias.trim(), level: p.level }));
    game = new Game({ players, world: getWorld(), categories: setupCategories });
    pendingCategories = [];
    startLoop();
    render();
    window.scrollTo(0, 0);
  }

  // Tillbaka till startskärmen, med spelarna kvar.
  function endMatch() {
    audio.endMatch();
    game = null;
    input = inputFor = null;
    freezing = false;
    document.body.classList.remove('frozen');
    render();
    window.scrollTo(0, 0);
  }

  // ---------- Spelloopen ----------

  function loop() {
    raf = 0;
    if (!game) return;
    raf = requestAnimationFrame(loop);
    const g = game;
    g.tick();
    update();
    if (!game) return;

    // Pulsen går när någon håller bomben, och står still vid paus och mellan rundor.
    const live = (g.phase === 'question' || g.phase === 'handover') && !g.paused;
    if (live) audio.setProgress(g.progress());
    audio.setPulse(live);
    // Under rundan ändras timern hela tiden: spara den regelbundet.
    if (live && performance.now() - savedAt > SAVE_INTERVAL_MS) saveMatch();
  }

  function startLoop() {
    if (!raf) raf = requestAnimationFrame(loop);
  }

  // Ritar om när spelets läge har ändrats. Bomben kan smälla både i loopen och
  // mitt i ett tryck, så smällen hanteras här på ett ställe.
  function update(force = false) {
    if (!game) return;
    const g = game;
    if (freezing) return;
    if (g.phase === 'exploded' && rendered.phase !== 'exploded') {
      exploded();
      return;
    }
    if (
      force ||
      rendered.screen !== 'game' ||
      rendered.phase !== g.phase ||
      rendered.current !== g.current ||
      rendered.holder !== g.holder ||
      rendered.paused !== !!g.paused ||
      rendered.wrong !== g.wrongPending
    ) {
      render();
    }
  }

  return {
    render,
    click,
    // Från menyn: startskärmen, eller matchen om en pågår.
    open() {
      render();
    },
    // Fortsätter en match som pågick när appen stängdes. true om det fanns en.
    restore() {
      try {
        game = Game.restore(read(MATCH_KEY), { world: getWorld() });
      } catch {
        game = null;
      }
      if (!game) return false;
      pendingCategories = lastPick();
      startLoop();
      return true;
    },
    // Bakåt ska inte avsluta matchen av misstag: pausa i stället. Från
    // startskärmen går bakåt till menyn (false).
    back() {
      if (!game) return false;
      game.pause();
      render();
      return true;
    },
    // Appen göms eller stängs: pausa och spara.
    sleep() {
      if (!game) return;
      game.pause();
      if (rendered?.screen === 'game' && !freezing) render();
      else saveMatch();
    },
    busy: () => !!game,
  };
}
