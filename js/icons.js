// Ikoner som inline-SVG i klistermärkesstil: svart kontur och platt färg.
// Dekorativa ikoner är aria-hidden. Där en ikon bär betydelse sätter anroparen en etikett.

const svg = (size, body, extra = '') =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${body}</svg>`;

const HEART = 'M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z';

export const heart = (full, size = 24) =>
  svg(
    size,
    `<path d="${HEART}" fill="${full ? 'var(--coral)' : '#ffffff'}" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>`,
  );

export const trophy = (size = 140) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true">
    <path d="M38 20h44v24a22 22 0 0 1-44 0z" fill="var(--sun)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/>
    <path d="M38 28H24a14 14 0 0 0 16 20M82 28h14a14 14 0 0 1-16 20" fill="none" stroke="var(--ink)" stroke-width="4"/>
    <path d="M54 66h12v18H54z" fill="var(--sun)" stroke="var(--ink)" stroke-width="4"/>
    <rect x="36" y="84" width="48" height="16" rx="4" fill="var(--mint)" stroke="var(--ink)" stroke-width="4"/>
  </svg>`;

export const speaker = (on) =>
  svg(
    22,
    `<path d="M4 9h4l5-4v14l-5-4H4z" fill="var(--ink)"/>` +
      (on
        ? '<path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/>'
        : '<path d="M16 9l5 6M21 9l-5 6" stroke="var(--ink)" stroke-width="2" stroke-linecap="round"/>'),
  );

export const close = () =>
  svg(18, '<path d="M6 6l12 12M18 6L6 18" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>');

// En hopvikt karta med ett frågetecken: spelets logga.
export const map = (size = 96) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 96 96" aria-hidden="true">
    <path d="M10 24l25-9 26 9 25-9v57l-25 9-26-9-25 9z" fill="var(--paper)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/>
    <path d="M35 15v57M61 24v57" fill="none" stroke="var(--ink)" stroke-width="3" stroke-dasharray="5 6"/>
    <path d="M38 40a10 10 0 1 1 15 8.6c-3 1.8-5 3.6-5 7.4" fill="none" stroke="var(--ink)" stroke-width="11" stroke-linecap="round"/>
    <path d="M38 40a10 10 0 1 1 15 8.6c-3 1.8-5 3.6-5 7.4" fill="none" stroke="var(--coral)" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="48" cy="69" r="5.5" fill="var(--coral)" stroke="var(--ink)" stroke-width="3"/>
  </svg>`;
