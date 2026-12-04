// Det som alla spelen ritar kluringar med: uppgiften, svarsdelen och facit,
// och trycken som bygger ett svar. Vem som svarar och vad som händer sedan
// sköter spelen själva.
import { TYPES } from './klur-data.js';
import { mapSvg, shapeSvg, hitTest } from './klur-map.js';
import { esc } from './html.js';
import { vibrate } from './audio.js';

const SNAP_PX = { landskap: 14, lake: 30, river: 30 };

const TWIST_TEXT = {
  flip: 'Upp och ner!',
  mirror: 'Spegelvänt!',
  wobble: 'Jordbävning!',
};

export const typeMeta = (id) => TYPES.find((t) => t.id === id);

const dots = (level) =>
  `<span class="klur-level" role="img" aria-label="Nivå ${level} av 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= level ? 'on' : ''}"></i>`).join('')}</span>`;

function wordSize(text) {
  const n = Math.max(...text.split(' ').map((s) => s.length), Math.ceil(text.length / 2));
  return text.length <= 8 ? 2.7 : text.length <= 12 ? 2.1 : n <= 12 ? 1.8 : 1.5;
}

const mapShape = (geo, map) => {
  const c = map.crop ?? geo.view;
  const ratio = (map.rot ?? 0) % 180 ? c[2] / c[3] : c[3] / c[2];
  return ratio > 1.7 ? 'tallmap' : ratio > 1.25 ? 'highmap' : '';
};

// Det man tittar på: ordet, meningen, skuggan … I facit byts en del ut.
function showHtml(geo, p, revealed, twist) {
  const s = (revealed && p.reveal?.shown) || p.show;
  const tw = twist && !revealed ? ` twist-${twist}` : '';
  if (revealed && p.reveal?.sentence) {
    const [i0, i1] = p.reveal.mark;
    const t = p.reveal.sentence;
    return `<p class="klur-text">${esc(t.slice(0, i0))}<mark>${esc(t.slice(i0, i1))}</mark>${esc(t.slice(i1))}</p>`;
  }
  if (revealed && p.reveal?.shape) {
    return `<div class="silhouette-sticker klur-shape">${shapeSvg(geo.byId.get(p.reveal.shape).rings, { fill: 'var(--mint)', cls: 'outlined' })}</div>`;
  }
  if (revealed && p.reveal?.zoom) return `<div class="klur-mapbox square zoomout">${mapSvg(geo, p.reveal.map)}</div>`;
  if (!s) return '';
  if (s.kind === 'word') {
    return `<div class="klur-word${tw}" style="font-size:${wordSize(s.text)}rem">${esc(s.text)}</div>`;
  }
  if (s.kind === 'text') return `<p class="klur-text">${esc(s.text)}</p>`;
  if (s.kind === 'parts') {
    return `<div class="klur-parts">${s.parts
      .map((x) => (x.clue ? `<span class="klur-part clue">${esc(x.clue)}</span>` : `<span class="klur-part lit">${esc(x.text)}</span>`))
      .join('<span class="plus">+</span>')}</div>`;
  }
  if (s.kind === 'seq') {
    return `<div class="klur-seq${tw}">${s.items.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}<span class="chip q">?</span></div>`;
  }
  if (s.kind === 'words') return `<div class="klur-words${tw}">${s.words.map((x) => `<span>${esc(x)}</span>`).join('')}</div>`;
  if (s.kind === 'clues') return `<ul class="klur-clues">${s.clues.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  if (s.kind === 'shape') {
    // Ett landskap eller en sjö, eller flera landskap som tillsammans blir en landsdel.
    const rings = s.ids ? s.ids.map((id) => geo.byId.get(id).rings) : geo.byId.get(s.id).rings;
    return `<div class="silhouette-sticker klur-shape">${shapeSvg(rings, { rot: s.rot, flip: s.flip })}</div>`;
  }
  if (s.kind === 'map') return `<div class="klur-mapbox square">${mapSvg(geo, s.map)}</div>`;
  return '';
}

// Uppgiften: sorten, frågan och det man tittar på. chip: visa vilken sort det är.
export function stageHtml(geo, p, { revealed = false, twist = null, chip = true } = {}) {
  const t = typeMeta(p.type);
  return `
    ${chip ? `<span class="cat-chip klur-chip" style="--cat:${t.color}">${esc(t.title)} ${dots(p.level)}</span>` : ''}
    ${twist && !revealed ? `<span class="klur-twist">${TWIST_TEXT[twist]}</span>` : ''}
    <p class="klur-ask${p.ask.length > 70 ? ' long' : ''}">${esc(p.ask)}</p>
    ${showHtml(geo, p, revealed, twist)}`;
}

// Svarsdelen: alternativ, skuggor, bokstavsbrickor eller en karta att trycka på.
export function answerHtml(geo, p) {
  const a = p.answer;
  if (a.kind === 'choice') {
    const wordy = a.options.some((o) => o.length > 16);
    return `<div class="answers names n${a.options.length}${wordy ? ' wordy' : ''}">${a.options
      .map((o, i) => `<button type="button" class="answer" data-i="${i}">${esc(o)}</button>`)
      .join('')}</div>`;
  }
  if (a.kind === 'shapes') {
    return `<div class="answers names klur-shapes n${a.options.length}">${a.options
      .map((o, i) => `<button type="button" class="answer" data-i="${i}" aria-label="Skugga ${i + 1}">${shapeSvg(geo.byId.get(o.id).rings, o)}</button>`)
      .join('')}</div>`;
  }
  if (a.kind === 'tiles') {
    let n = 0;
    const slots = [...a.word].map((c) => (c === ' ' ? '<span class="gap"></span>' : `<button type="button" class="slot" data-slot="${n++}" aria-label="Ruta ${n}"></button>`)).join('');
    return `
      <div class="klur-slots${n > 8 ? ' many' : ''}">${slots}</div>
      <div class="klur-tiles">${a.letters.map((c, i) => `<button type="button" class="ltile" data-tile="${i}">${c}</button>`).join('')}</div>
      <div class="klur-row">
        <button type="button" class="btn" data-act="clear">Sudda</button>
        <button type="button" class="btn big lock" data-act="lock" disabled>Lås svar</button>
      </div>`;
  }
  return `
    <div class="klur-mapbox klur-pick ${mapShape(geo, a.map)}">${mapSvg(geo, a.map)}</div>
    <button type="button" class="btn big lock" data-act="lock" disabled></button>`;
}

// Facit: omdömet, rätt svar och förklaringen. given är det som svarades.
export function verdictHtml(geo, p, { right, verdict, given = null }) {
  const a = p.answer;
  let extra = '';
  if (a.kind === 'map' || a.kind === 'mapset') {
    const classes = { ...p.reveal.map.classes };
    for (const id of [].concat(given ?? [])) classes[id] ??= 'wrong';
    const map = { ...p.reveal.map, classes };
    extra = `<div class="klur-mapbox ${mapShape(geo, map)}">${mapSvg(geo, map)}</div>`;
  }
  return `
    <div class="klur-reveal ${right ? 'right' : 'wrong'}">
      <p class="klur-verdict">${esc(verdict)}</p>
      ${a.kind === 'mapset' ? '' : `<p class="klur-solution">${esc(p.solution)}</p>`}
      <p class="klur-explain">${esc(p.explain)}</p>
      ${extra}
    </div>`;
}

// Zoomar ut från utsnittet till översikten, när facit har en sådan karta.
export function startZoom(root, p) {
  const svg = p.reveal?.zoom && root.querySelector('.zoomout svg');
  if (!svg) return;
  const { from } = p.reveal;
  const to = p.reveal.map.crop;
  const t0 = performance.now();
  const step = (now) => {
    if (!svg.isConnected) return;
    const k = Math.min(1, (now - t0) / 900);
    const e = 1 - (1 - k) ** 3;
    svg.setAttribute('viewBox', from.map((v, i) => (v + (to[i] - v) * e).toFixed(1)).join(' '));
    if (k < 1) requestAnimationFrame(step);
  };
  svg.setAttribute('viewBox', from.join(' '));
  requestAnimationFrame(step);
}

// ---------- Svara med brickor och karta ----------

// Det som är valt men inte låst: brickorna i rutorna eller ytorna på kartan.
export function newInput(p) {
  const a = p.answer;
  return {
    sel: [],
    slots: a.kind === 'tiles' ? Array(a.word.replace(/ /g, '').length).fill(-1) : null,
  };
}

// Ritar det valda i svarsdelen. Körs efter varje tryck och när frågan ritats om.
export function paintInput(geo, root, p, input) {
  const a = p.answer;
  const lock = root.querySelector('.lock');
  if (a.kind === 'tiles') {
    root.querySelectorAll('.slot').forEach((el, j) => {
      const t = input.slots[j];
      el.textContent = t < 0 ? '' : a.letters[t];
      el.classList.toggle('full', t >= 0);
    });
    root.querySelectorAll('.ltile').forEach((el, i) => (el.disabled = input.slots.includes(i)));
    if (lock) lock.disabled = input.slots.includes(-1);
  } else if (a.kind === 'map' || a.kind === 'mapset') {
    const svg = root.querySelector('.klur-pick svg');
    if (!svg || !lock) return;
    const need = a.kind === 'map' ? 1 : a.targets.length;
    svg.querySelectorAll('.sel').forEach((el) => el.classList.remove('sel'));
    for (const id of input.sel) svg.querySelector(`[data-k="${geo.byId.get(id).key}"]`)?.classList.add('sel');
    lock.disabled = input.sel.length !== need;
    const what = { landskap: 'landskap', lake: 'sjöar', river: 'älvar' }[a.pick];
    if (!lock.disabled) lock.textContent = 'Lås svar';
    else if (need === 1) lock.textContent = 'Tryck på kartan';
    else lock.textContent = input.sel.length ? `${input.sel.length} av ${need} valda` : `Välj ${need} ${what}`;
  }
}

function mapTap(geo, root, p, input, ev, svg) {
  const a = p.answer;
  const m = svg.querySelector('.kmap-g').getScreenCTM().inverse();
  const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
  const hit = hitTest(geo, [pt.x, pt.y], a.pick, SNAP_PX[a.pick] * Math.hypot(m.a, m.b), a.only ? new Set(a.only) : null);
  if (!hit) return;
  const need = a.kind === 'map' ? 1 : a.targets.length;
  if (input.sel.includes(hit.id)) input.sel = input.sel.filter((x) => x !== hit.id);
  else input.sel = [...input.sel, hit.id].slice(-need);
  vibrate(8);
  paintInput(geo, root, p, input);
}

// Tar hand om ett tryck medan frågan väntar på svar. Ger { given } när ett
// svar är låst, true när trycket bara ändrade det valda och false när det
// inte gällde svarsdelen.
export function answerClick(geo, root, p, input, ev) {
  const a = p.answer;
  const svg = ev.target.closest('.klur-pick svg');
  if (svg) {
    mapTap(geo, root, p, input, ev, svg);
    return true;
  }
  const t = ev.target.closest('button');
  if (!t || t.disabled) return false;
  if (t.classList.contains('answer')) return { given: Number(t.dataset.i) };
  if (t.dataset.tile !== undefined || t.dataset.slot !== undefined) {
    if (t.dataset.tile !== undefined) {
      const free = input.slots.indexOf(-1);
      if (free >= 0) input.slots[free] = Number(t.dataset.tile);
    } else input.slots[Number(t.dataset.slot)] = -1;
    vibrate(6);
    paintInput(geo, root, p, input);
    return true;
  }
  if (t.dataset.act === 'clear') {
    input.slots.fill(-1);
    paintInput(geo, root, p, input);
    return true;
  }
  if (t.dataset.act === 'lock') {
    if (a.kind === 'tiles') return { given: input.slots.map((i) => a.letters[i]).join('') };
    return { given: a.kind === 'map' ? input.sel[0] : [...input.sel] };
  }
  return false;
}
