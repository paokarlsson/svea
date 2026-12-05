// Tyck till: ett formulär för den som provspelar. Spelet har ingen server, så
// svaren skickas som text med mobilens dela-meny (sms, mejl eller chatt). Går
// det inte kopieras texten i stället. Svaren sparas medan man fyller i, så att
// inget försvinner om appen stängs.
import { TYPES } from './klur-data.js';
import { esc } from './html.js';
import * as icon from './icons.js';

const STORE = 'kluriga-kartan:tyck';

export const GAMES = [
  { id: 'passa', title: 'Passa kartan' },
  { id: 'resa', title: 'Resan norrut' },
  { id: 'pussel', title: 'Sverigepusslet' },
];

export const FACES = [
  { v: 1, face: '😖', text: 'Tråkigt' },
  { v: 2, face: '🙁', text: 'Lite tråkigt' },
  { v: 3, face: '😐', text: 'Okej' },
  { v: 4, face: '🙂', text: 'Kul' },
  { v: 5, face: '🤩', text: 'Jättekul' },
];

const SORTS = TYPES.map((t) => ({ v: t.id, text: t.title, color: t.color }));

// kind: faces = en rad ansikten per spel, one = ett svar, many = flera svar,
// text = skriv fritt.
export const QUESTIONS = [
  { id: 'kul', kind: 'faces', title: 'Hur kul var spelen?', hint: 'Hoppa över det du inte har spelat.' },
  {
    id: 'svart',
    kind: 'one',
    title: 'Hur svåra var kluringarna?',
    options: [
      { v: 'latt', text: 'För lätta' },
      { v: 'lagom', text: 'Lagom' },
      { v: 'svart', text: 'För svåra' },
    ],
  },
  { id: 'bast', kind: 'many', title: 'Vilka sorter var bäst?', hint: 'Välj så många du vill.', options: SORTS },
  { id: 'trakig', kind: 'many', title: 'Vilka var tråkiga eller krångliga?', hint: 'Välj så många du vill.', options: SORTS },
  {
    id: 'bomb',
    kind: 'one',
    title: 'Bomben i Passa kartan smällde …',
    options: [
      { v: 'fort', text: 'För fort' },
      { v: 'lagom', text: 'Lagom' },
      { v: 'sent', text: 'För sent' },
    ],
  },
  {
    id: 'dra',
    kind: 'one',
    title: 'Gick det lätt att dra pusselbitarna?',
    options: [
      { v: 'ja', text: 'Ja, lätt' },
      { v: 'pilligt', text: 'Lite pilligt' },
      { v: 'nej', text: 'Nej, det krånglade' },
    ],
  },
  {
    id: 'ljud',
    kind: 'one',
    title: 'Ljudet och musiken var …',
    options: [
      { v: 'bra', text: 'Bra' },
      { v: 'okej', text: 'Okej' },
      { v: 'jobbigt', text: 'Jobbiga' },
    ],
  },
  {
    id: 'bugg',
    kind: 'text',
    title: 'Hände något konstigt?',
    hint: 'Hängde spelet sig, blev något fel eller såg något knasigt ut? Skriv vad du gjorde och vad som hände.',
  },
  { id: 'onska', kind: 'text', title: 'Om du fick bestämma: vad ska vi lägga till?', hint: 'Nya sorter, nya spel, roligare ljud …' },
  {
    id: 'igen',
    kind: 'one',
    title: 'Vill du spela igen?',
    options: [
      { v: 'ja', text: 'Ja!' },
      { v: 'kanske', text: 'Kanske' },
      { v: 'nej', text: 'Nej' },
    ],
  },
  { id: 'mer', kind: 'text', title: 'Något mer du vill säga?' },
];

const byId = new Map(QUESTIONS.map((q) => [q.id, q]));

export const emptyAnswers = () => ({ namn: '', kul: {}, bast: [], trakig: [] });

// Tryck på ett alternativ. Ett andra tryck på samma tar bort valet.
export function choose(answers, qid, value, row) {
  const q = byId.get(qid);
  if (q.kind === 'faces') {
    const kul = { ...answers.kul };
    if (kul[row] === value) delete kul[row];
    else kul[row] = value;
    return { ...answers, kul };
  }
  if (q.kind === 'many') {
    const list = answers[qid] ?? [];
    return { ...answers, [qid]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] };
  }
  return { ...answers, [qid]: answers[qid] === value ? undefined : value };
}

export const answeredCount = (answers) =>
  QUESTIONS.filter((q) => {
    const a = answers[q.id];
    if (q.kind === 'faces') return Object.keys(a ?? {}).length > 0;
    if (q.kind === 'many') return a?.length > 0;
    if (q.kind === 'text') return !!a?.trim();
    return a !== undefined;
  }).length;

const label = (q, v) => q.options.find((o) => o.v === v)?.text ?? v;

// Svaren som läsbar text, för sms eller mejl. meta är uppgifter om mobilen,
// som gör det lättare att leta fel.
export function summary(answers, meta = {}) {
  const name = answers.namn?.trim() || 'Testaren';
  const lines = [`Tyck till om Kluriga kartan`, `Från: ${name}`];
  if (meta.date) lines.push(`Datum: ${meta.date}`);
  for (const q of QUESTIONS) {
    lines.push('', q.title);
    const a = answers[q.id];
    if (q.kind === 'faces') {
      for (const g of GAMES) {
        const f = FACES.find((x) => x.v === a?.[g.id]);
        lines.push(`- ${g.title}: ${f ? `${f.face} ${f.text} (${f.v} av 5)` : 'inte spelat'}`);
      }
    } else if (q.kind === 'many') {
      lines.push(a?.length ? a.map((v) => label(q, v)).join(', ') : '–');
    } else if (q.kind === 'text') {
      lines.push(a?.trim() || '–');
    } else {
      lines.push(a === undefined ? '–' : label(q, a));
    }
  }
  const tech = [
    meta.version && `Version: ${meta.version}`,
    meta.screen && `Skärm: ${meta.screen}`,
    meta.installed !== undefined && `Hemskärmsapp: ${meta.installed ? 'ja' : 'nej'}`,
    meta.agent && `Webbläsare: ${meta.agent}`,
  ].filter(Boolean);
  if (tech.length) lines.push('', '---', ...tech);
  return lines.join('\n');
}

// ---------- Skärmen ----------

function optionHtml(qid, o, on, row = '') {
  const style = o.color ? ` style="--opt: ${o.color}"` : '';
  return `<button type="button" class="tyck-opt${o.color ? ' sort' : ''}" data-q="${qid}" data-v="${esc(o.v)}"${
    row ? ` data-row="${row}"` : ''
  } aria-pressed="${on}"${style}>${esc(o.text)}</button>`;
}

function questionHtml(q, answers, n) {
  const a = answers[q.id];
  let body;
  if (q.kind === 'faces') {
    body = GAMES.map(
      (g) => `<div class="tyck-row">
        <span class="tyck-game">${esc(g.title)}</span>
        <div class="tyck-faces" role="group" aria-label="${esc(g.title)}">
          ${FACES.map(
            (f) => `<button type="button" class="tyck-face" data-q="kul" data-v="${f.v}" data-row="${g.id}"
              aria-pressed="${a?.[g.id] === f.v}" aria-label="${f.text}" title="${f.text}">${f.face}</button>`,
          ).join('')}
        </div>
      </div>`,
    ).join('');
  } else if (q.kind === 'text') {
    body = `<textarea class="tyck-text" data-q="${q.id}" rows="3" aria-labelledby="tq-${q.id}">${esc(a ?? '')}</textarea>`;
  } else {
    const on = (v) => (q.kind === 'many' ? (a ?? []).includes(v) : a === v);
    body = `<div class="tyck-opts${q.kind === 'many' ? ' many' : ''}" role="group" aria-labelledby="tq-${q.id}">
      ${q.options.map((o) => optionHtml(q.id, o, on(o.v))).join('')}</div>`;
  }
  return `<section class="tyck-q">
    <h2 class="tyck-title" id="tq-${q.id}"><span class="tyck-n">${n}</span>${esc(q.title)}</h2>
    ${q.hint ? `<p class="hint">${esc(q.hint)}</p>` : ''}
    ${body}
  </section>`;
}

const speech = (size = 22) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 5h16v11H11l-5 4v-4H4z" fill="var(--sun)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="8.5" cy="10.5" r="1.2" fill="var(--ink)"/><circle cx="12" cy="10.5" r="1.2" fill="var(--ink)"/><circle cx="15.5" cy="10.5" r="1.2" fill="var(--ink)"/>
  </svg>`;

// Knappen i menyn.
export const hubButton = () =>
  `<button type="button" class="btn ghost tyck-open" data-act="tyck">${speech()} Tyck till om spelet</button>`;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved) return { ...emptyAnswers(), ...saved };
  } catch {
    /* trasigt eller avstängt: börja om */
  }
  return emptyAnswers();
}

export function createTyck({ app, startConfetti, setScreen, toHub }) {
  let answers = load();
  let view = 'form'; // 'form' | 'thanks'
  let how = 'share'; // hur svaren kom iväg: 'share' | 'copy' | 'manual'
  let version = '';

  const persist = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify(answers));
    } catch {
      /* fullt eller avstängt */
    }
  };

  // Versionen står i namnet på service workerns cache.
  async function findVersion() {
    try {
      const keys = await caches.keys();
      version = keys.find((k) => k.startsWith('kluriga-kartan-'))?.slice('kluriga-kartan-'.length) ?? '';
    } catch {
      version = '';
    }
  }

  const meta = () => ({
    date: new Date().toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }),
    version,
    screen: `${screen.width}×${screen.height}`,
    installed: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    agent: navigator.userAgent,
  });

  const greeting = () => `Hej ${esc(answers.namn?.trim() || 'testare')}!`;

  function progress() {
    const done = answeredCount(answers);
    return `${done} av ${QUESTIONS.length} frågor besvarade`;
  }

  function render() {
    if (view === 'thanks') return renderThanks();
    findVersion();
    app.innerHTML = `
      <section class="screen tyck">
        <button type="button" class="back" data-act="hub">‹ Tillbaka</button>
        <header class="tyck-head sticker">
          <p class="klur-big tyck-hello">${greeting()}</p>
          <p>Du är vår systemtestare. Berätta vad du tycker om spelet. Det finns inga fel svar, och allt du skriver hjälper oss att göra det bättre.</p>
          <label class="tyck-name">Vad heter du?
            <input type="text" class="tyck-text" data-q="namn" value="${esc(answers.namn ?? '')}" autocomplete="given-name" maxlength="40" placeholder="Skriv ditt namn">
          </label>
        </header>
        ${QUESTIONS.map((q, i) => questionHtml(q, answers, i + 1)).join('')}
        <p class="tyck-progress hint" aria-live="polite">${progress()}</p>
        <button type="button" class="btn big" data-act="send">Skicka svaren</button>
        <p class="hint tyck-small">Svaren skickas som ett meddelande. Välj vem som ska få det, till exempel mamma eller pappa.</p>
        <button type="button" class="btn ghost" data-act="clear">Töm formuläret</button>
      </section>`;
    setScreen('tyck', 'meny');
  }

  function renderThanks() {
    const name = esc(answers.namn?.trim() || '');
    const note = {
      share: 'Svaren är skickade.',
      copy: 'Svaren är kopierade. Klistra in dem i ett sms eller mejl till den som ska ha dem.',
      manual: 'Det gick inte att skicka härifrån. Markera texten nedanför, kopiera den och skicka den i ett sms eller mejl.',
    }[how];
    app.innerHTML = `
      <section class="screen center tyck-thanks">
        <canvas class="confetti"></canvas>
        ${how === 'manual' ? '' : icon.trophy(140)}
        <p class="klur-big">Tack${name ? ` ${name}` : ''}!</p>
        <p class="lead">${note}</p>
        ${how === 'manual' ? '' : '<p>Du är en riktig systemtestare.</p>'}
        <details class="credits tyck-copy"${how === 'manual' ? ' open' : ''}>
          <summary>Visa texten</summary>
          <textarea class="tyck-text" readonly rows="12">${esc(summary(answers, meta()))}</textarea>
        </details>
        <button type="button" class="btn big" data-act="hub">Till menyn</button>
        <button type="button" class="btn ghost" data-act="edit">Ändra svaren</button>
      </section>`;
    setScreen('tyck', 'meny');
    if (how !== 'manual') startConfetti(app.querySelector('.confetti'));
  }

  async function send() {
    const text = summary(answers, meta());
    const title = `Tyck till om Kluriga kartan från ${answers.namn?.trim() || 'testaren'}`;
    how = 'manual';
    if (navigator.share) {
      try {
        await navigator.share({ title, text });
        how = 'share';
      } catch (err) {
        if (err?.name === 'AbortError') return; // ångrade sig i dela-menyn
      }
    }
    if (how === 'manual') {
      try {
        await navigator.clipboard.writeText(text);
        how = 'copy';
      } catch {
        /* ingen urklippstavla: visa texten */
      }
    }
    view = 'thanks';
    render();
    window.scrollTo(0, 0);
  }

  // Uppdatera knapparna på plats i stället för att rita om, så att sidan inte
  // hoppar och tangentbordet inte stängs.
  function paint(qid) {
    const q = byId.get(qid);
    app.querySelectorAll(`[data-q="${qid}"]`).forEach((b) => {
      if (b.tagName !== 'BUTTON') return;
      const v = q.kind === 'faces' ? Number(b.dataset.v) : b.dataset.v;
      const on =
        q.kind === 'faces'
          ? answers.kul[b.dataset.row] === v
          : q.kind === 'many'
            ? (answers[qid] ?? []).includes(v)
            : answers[qid] === v;
      b.setAttribute('aria-pressed', on);
    });
    const p = app.querySelector('.tyck-progress');
    if (p) p.textContent = progress();
  }

  app.addEventListener('input', (ev) => {
    if (document.body.dataset.screen !== 'tyck') return;
    const el = ev.target.closest('[data-q]');
    if (!el || el.readOnly) return;
    answers = { ...answers, [el.dataset.q]: el.value };
    persist();
    if (el.dataset.q === 'namn') {
      const h = app.querySelector('.tyck-hello');
      if (h) h.innerHTML = greeting();
    } else {
      const p = app.querySelector('.tyck-progress');
      if (p) p.textContent = progress();
    }
  });

  function click(ev) {
    const t = ev.target.closest('button');
    if (!t || t.disabled) return;
    if (t.dataset.q) {
      const q = byId.get(t.dataset.q);
      const v = q.kind === 'faces' ? Number(t.dataset.v) : t.dataset.v;
      answers = choose(answers, t.dataset.q, v, t.dataset.row);
      persist();
      return paint(t.dataset.q);
    }
    const act = t.dataset.act;
    if (act === 'send') return send();
    if (act === 'edit') {
      view = 'form';
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (act === 'clear') {
      if (!confirm('Vill du tömma formuläret och börja om?')) return;
      answers = emptyAnswers();
      persist();
      render();
      window.scrollTo(0, 0);
      return;
    }
    if (act === 'hub') {
      view = 'form';
      toHub();
    }
  }

  return {
    render,
    click,
    open() {
      view = 'form';
      render();
      window.scrollTo(0, 0);
    },
    // Bakåt: från tacket tillbaka till menyn, som från formuläret.
    stop() {
      view = 'form';
    },
  };
}
