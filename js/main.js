// Start: skapar spelet och sköter det runtomkring, ljudet, blinkningarna,
// konfettin, skärmlåset, bakåtknappen och uppdateringar.
import { AudioEngine, vibrate } from './audio.js';
import { createKlur } from './klur.js';
import * as icon from './icons.js';

const app = document.getElementById('app');
const flashEl = document.getElementById('flash');

let wakeLock = null;

const audio = new AudioEngine();
// Mobilen vibrerar i takt med pulsen, starkare mot slutet.
audio.onBeat = (p) => {
  if (p > 0.3) vibrate(Math.round(10 + 50 * p));
};

function flash(kind, text = '') {
  flashEl.className = '';
  void flashEl.offsetWidth; // starta om animationen
  flashEl.className = `show ${kind}`;
  flashEl.textContent = text;
}

async function keepAwake() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => (wakeLock = null));
    }
  } catch {
    wakeLock = null;
  }
}

function soundToggle() {
  return `<button type="button" class="btn ghost sound" aria-pressed="${audio.enabled}">
    ${icon.speaker(audio.enabled)} ${audio.enabled ? 'Ljud på' : 'Ljud av'}</button>`;
}

function toggleSound() {
  audio.unlock();
  audio.setEnabled(!audio.enabled);
  app.querySelectorAll('.sound').forEach((b) => (b.outerHTML = soundToggle()));
}

// ---------- Konfetti ----------

function startConfetti(canvas) {
  const c = canvas.getContext('2d');
  const colors = ['#ffd23f', '#3bceac', '#ee4266', '#5a8dee', '#ffffff'];
  const resize = () => {
    canvas.width = canvas.clientWidth * devicePixelRatio;
    canvas.height = canvas.clientHeight * devicePixelRatio;
  };
  resize();
  const bits = Array.from({ length: 140 }, () => ({
    x: Math.random() * canvas.width,
    y: -Math.random() * canvas.height,
    vy: (2 + Math.random() * 3) * devicePixelRatio,
    vx: (Math.random() - 0.5) * 2 * devicePixelRatio,
    r: Math.random() * Math.PI,
    s: (6 + Math.random() * 6) * devicePixelRatio,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));
  const draw = () => {
    if (!canvas.isConnected) return;
    c.clearRect(0, 0, canvas.width, canvas.height);
    for (const b of bits) {
      b.y += b.vy;
      b.x += b.vx;
      b.r += 0.1;
      if (b.y > canvas.height) b.y = -b.s;
      c.save();
      c.translate(b.x, b.y);
      c.rotate(b.r);
      c.fillStyle = b.color;
      c.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2);
      c.restore();
    }
    requestAnimationFrame(draw);
  };
  draw();
}

const klur = createKlur({
  app,
  audio,
  flash,
  startConfetti,
  soundToggle,
  toggleSound,
  keepAwake,
  // En sparad match har tagits fram igen: lägg bakåtsteget på plats.
  changed: () => syncHistory(),
});

// ---------- Bakåt ----------

// Utanför menyn ligger ett extra steg i historiken, så att bakåt-knappen eller
// svepet tar en tillbaka i spelet i stället för att stänga det. Mitt i en
// match i Passa kartan pausar bakåt bara. I menyn tas steget bort igen, och
// då lämnar bakåt appen som vanligt.
let guarded = false;
let skipPop = false;

function syncHistory() {
  if (!guarded && !klur.home()) {
    history.pushState({ klur: true }, '');
    guarded = true;
  } else if (guarded && klur.home()) {
    guarded = false;
    skipPop = true;
    history.back();
  }
}

window.addEventListener('popstate', () => {
  if (skipPop) {
    skipPop = false;
    return;
  }
  guarded = false;
  klur.back();
  syncHistory();
});

// Spelet har redan hanterat trycket när det här körs (det lyssnade först).
app.addEventListener('click', () => {
  syncHistory();
  reloadIfIdle();
});

// Webbläsaren tillåter ljud först efter ett tryck. Lås upp vid första
// bästa tryck, så att menymusiken kan börja direkt.
for (const type of ['touchend', 'click', 'keydown']) {
  document.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    klur.sleep(); // pausar och sparar en pågående match
    audio.sleep();
  } else {
    audio.wake();
    keepAwake();
  }
});

// Sista chansen att spara när sidan stängs.
window.addEventListener('pagehide', () => klur.sleep());

// ---------- Uppdateringar ----------

// En ny version installeras i bakgrunden av service workern. När den tar över
// laddas sidan om, men bara i menyerna: en pågående omgång eller match avbryts aldrig.
let updateReady = false;

function watchForUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      // En app på hemskärmen startas sällan om, bara tas fram igen. Leta efter
      // ny version varje gång den syns.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // första installationen, sidan är redan aktuell
    updateReady = true;
    reloadIfIdle();
  });
}

function reloadIfIdle() {
  if (updateReady && !klur.busy()) location.reload();
}

watchForUpdates();
klur.render();
