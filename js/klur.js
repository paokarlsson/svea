// Kluriga kartan: menyn. Passa kartan, Pluggkorten och Tyck till har egna
// filer och ritar sig själva i #app. main.js står för ljudet, blinkningarna,
// konfettin och bakåtknappen.
import { buildGeo } from './klur-map.js';
import { buildWorld } from './klur-puzzles.js';
import { createKort, stackIcon } from './kort-spel.js';
import { createPassa } from './passa.js';
import { createTyck, hubButton as tyckButton } from './tyck.js';
import { esc } from './html.js';
import * as icon from './icons.js';

export function createKlur({ app, audio, flash, startConfetti, soundToggle, toggleSound, keepAwake, changed }) {
  let geo = null;
  let world = null;
  let loading = false;
  let failed = false;
  let screen = 'hub'; // 'hub' | 'kort' | 'passa' | 'tyck'

  function setScreen(name, music) {
    document.body.dataset.screen = name;
    audio.setMusic(music);
  }

  const toHub = () => {
    screen = 'hub';
    render();
    window.scrollTo(0, 0);
  };

  const kort = createKort({
    app,
    getGeo: () => geo,
    getWorld: () => world,
    audio,
    flash,
    startConfetti,
    setScreen,
    toHub,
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
    toHub,
  });

  const tyck = createTyck({ app, startConfetti, setScreen, toHub });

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

  // ---------- Menyn ----------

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
    if (screen === 'kort') return kort.render();
    if (screen === 'passa') return passa.render();
    if (screen === 'tyck') return tyck.render();
    renderHub();
  }

  function kortTag() {
    const s = kort.status();
    if (!s.started) return `${s.total} kort att lära`;
    if (s.known >= s.total && !s.due) return `Du kan alla ${s.total} kort!`;
    return `Du kan ${s.known} av ${s.total}${s.due ? ` · ${s.due} på tur` : ''}`;
  }

  function renderHub() {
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
        <h2 class="section-title klur-h">Plugga själv</h2>
        <button type="button" class="game-card klur-card kort" data-act="kort">
          <span class="game-icon">${stackIcon(76)}</span>
          <span class="game-text">
            <span class="game-title">Pluggkort</span>
            <span class="game-desc">Landskap, landsdelar, sjöar och älvar. Kort du missar kommer snart igen.</span>
            <span class="game-tag">${esc(kortTag())}</span>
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

  const actions = {
    retry() {
      failed = false;
      render();
    },
    kort() {
      screen = 'kort';
      kort.open();
      window.scrollTo(0, 0);
    },
    passa() {
      screen = 'passa';
      passa.open();
      window.scrollTo(0, 0);
    },
    tyck() {
      screen = 'tyck';
      tyck.open();
    },
  };

  app.addEventListener('click', (ev) => {
    if (!ev.target.isConnected) return;
    if (screen === 'passa') return passa.click(ev);
    if (screen === 'tyck') return tyck.click(ev);
    if (screen === 'kort') return kort.click(ev);
    const t = ev.target.closest('button');
    if (!t || t.disabled) return;
    if (t.classList.contains('sound')) return toggleSound();
    actions[t.dataset.act]?.(t);
  });

  return {
    render,
    // Bakåt i webbläsaren. true = hanterat här, false = redan i menyn.
    back() {
      if (screen === 'passa' && passa.back()) return true;
      if (screen === 'kort' && kort.back()) return true;
      if (screen === 'hub' || !geo) return false;
      if (screen === 'kort') kort.stop();
      if (screen === 'tyck') tyck.stop();
      screen = 'hub';
      render();
      return true;
    },
    // Mitt i en omgång? Då ska sidan inte laddas om för en uppdatering.
    busy: () => (screen === 'kort' && kort.busy()) || (screen === 'passa' && passa.busy()),
    // I menyn? Då går bakåt ut ur appen.
    home: () => screen === 'hub' || !geo,
    // Appen göms eller stängs: en pågående match pausas och sparas.
    sleep: () => passa.sleep(),
  };
}
