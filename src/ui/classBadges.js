/**
 * Lightweight UI definitions for Post-Game Review move classification badges.
 * Kept separate from src/engine/review.js so board.js never pulls the analysis
 * engine into the initial bundle. Colors & symbols mirror CLASS_META exactly
 * (verified by scripts/test-review.mjs).
 */

export const BADGE_META = Object.freeze({
  book: Object.freeze({ color: '#a88865', symbol: 'book' }),
  brilliant: Object.freeze({ color: '#1baca6', symbol: '!!' }),
  great: Object.freeze({ color: '#5c8bb0', symbol: '!' }),
  best: Object.freeze({ color: '#96bc4b', symbol: 'star' }),
  excellent: Object.freeze({ color: '#96bc4b', symbol: 'check' }),
  good: Object.freeze({ color: '#81b64c', symbol: 'check' }),
  inaccuracy: Object.freeze({ color: '#f7c631', symbol: '?!' }),
  mistake: Object.freeze({ color: '#e58f2a', symbol: '?' }),
  miss: Object.freeze({ color: '#ff7769', symbol: 'cross' }),
  blunder: Object.freeze({ color: '#ca3431', symbol: '??' }),
});

/**
 * Return crisp white inline SVG artwork (24x24 viewBox) for a classification symbol.
 * No emoji characters are ever used.
 * @param {string} type One of the 10 classification keys
 * @returns {string}
 */
export function getClassSymbolSvg(type) {
  switch (type) {
    case 'book':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H12v16H5.5A2.5 2.5 0 0 1 3 17.5z"/><path d="M21 6.5A2.5 2.5 0 0 0 18.5 4H12v16h6.5A2.5 2.5 0 0 0 21 17.5z"/></svg>`;
    case 'brilliant':
      return `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><rect x="6.2" y="3.8" width="3.2" height="10.4" rx="1.6"/><circle cx="7.8" cy="18.3" r="1.85"/><rect x="14.6" y="3.8" width="3.2" height="10.4" rx="1.6"/><circle cx="16.2" cy="18.3" r="1.85"/></svg>`;
    case 'great':
      return `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><rect x="10.2" y="3.5" width="3.6" height="11" rx="1.8"/><circle cx="12" cy="18.5" r="2"/></svg>`;
    case 'best':
      return `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2.8l2.75 5.57 6.15.9-4.45 4.33 1.05 6.12L12 16.82l-5.5 2.9 1.05-6.12-4.45-4.33 6.15-.9z"/></svg>`;
    case 'excellent':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5 12.8 9.8 17.6 19 7.2"/></svg>`;
    case 'good':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="5.5 12.6 10 17 18.5 7.6"/></svg>`;
    case 'inaccuracy':
      return `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M4.2 8.2C4.2 5.6 6.2 4 8.7 4c2.4 0 4.3 1.4 4.3 3.7 0 1.6-.9 2.7-2.2 3.4-.8.45-1.1.85-1.1 1.6v.4H6.9v-.7c0-1.5.7-2.5 1.85-3.15.85-.45 1.25-.9 1.25-1.55 0-.75-.6-1.25-1.4-1.25-.85 0-1.4.55-1.45 1.45H4.2zm2.7 7.6a1.65 1.65 0 1 1 3.3 0 1.65 1.65 0 0 1-3.3 0z"/><rect x="15.8" y="4.2" width="3" height="9.4" rx="1.5"/><circle cx="17.3" cy="17.6" r="1.75"/></svg>`;
    case 'mistake':
      return `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7.2 8.3C7.2 5.3 9.4 3.5 12.3 3.5c2.9 0 5.1 1.7 5.1 4.4 0 1.9-1.1 3.2-2.6 4-.95.5-1.3.95-1.3 1.85v.45h-3.3v-.8c0-1.7.8-2.9 2.2-3.65.95-.5 1.45-1.05 1.45-1.8 0-.9-.7-1.5-1.65-1.5-.95 0-1.6.65-1.65 1.7H7.2zm3.2 8.9a1.9 1.9 0 1 1 3.8 0 1.9 1.9 0 0 1-3.8 0z"/></svg>`;
    case 'miss':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><line x1="6.5" y1="6.5" x2="17.5" y2="17.5"/><line x1="17.5" y1="6.5" x2="6.5" y2="17.5"/></svg>`;
    case 'blunder':
      return `<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M2.2 8.6C2.2 6.1 4.1 4.4 6.6 4.4c2.4 0 4.2 1.4 4.2 3.7 0 1.55-.85 2.6-2.05 3.25-.75.4-1.05.8-1.05 1.5v.35H5v-.65c0-1.45.65-2.45 1.75-3.05.75-.4 1.15-.85 1.15-1.45 0-.7-.5-1.2-1.25-1.2-.75 0-1.3.5-1.35 1.35H2.2zm2.6 8.3a1.55 1.55 0 1 1 3.1 0 1.55 1.55 0 0 1-3.1 0z"/><path d="M13 8.6c0-2.5 1.9-4.2 4.4-4.2 2.4 0 4.2 1.4 4.2 3.7 0 1.55-.85 2.6-2.05 3.25-.75.4-1.05.8-1.05 1.5v.35h-2.7v-.65c0-1.45.65-2.45 1.75-3.05.75-.4 1.15-.85 1.15-1.45 0-.7-.5-1.2-1.25-1.2-.75 0-1.3.5-1.35 1.35H13zm2.6 8.3a1.55 1.55 0 1 1 3.1 0 1.55 1.55 0 0 1-3.1 0z"/></svg>`;
    default:
      return '';
  }
}

/**
 * Render a circular colored classification badge HTML string.
 * @param {string} type
 * @param {string} [extraClass='']
 * @returns {string}
 */
export function renderClassBadgeHtml(type, extraClass = '') {
  const meta = BADGE_META[type];
  if (!meta) return '';
  const cls = extraClass ? `class-badge ${extraClass}` : 'class-badge';
  return `<span class="${cls}" style="--badge-color:${meta.color};" aria-hidden="true">${getClassSymbolSvg(type)}</span>`;
}
