import { CARDS, type CardId } from '../config/cards';

/** Inline SVG matching how each half is drawn on the map. */
export function towerGlyph(id: CardId): string {
  const c = CARDS[id];
  return `<svg class="glyph" viewBox="0 0 40 40" aria-hidden="true">
    <rect x="3" y="3" width="34" height="34" rx="6" fill="${c.css}" stroke="#101216" stroke-opacity=".6" stroke-width="2"/>
    <text x="20" y="25" text-anchor="middle" font-size="15" font-weight="700" fill="#101216">${c.tower.abbr}</text>
  </svg>`;
}

export function creatureGlyph(id: CardId): string {
  const col = CARDS[id].css;
  const st = 'stroke="#101216" stroke-opacity=".8" stroke-width="2"';
  let shape = '';
  switch (id) {
    case 'hive':
      shape = [[12, 14], [24, 12], [18, 24], [28, 26], [10, 28]]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="${col}" ${st}/>`).join('');
      break;
    case 'ironhide':
      shape = `<rect x="8" y="8" width="24" height="24" fill="${col}" ${st}/>`;
      break;
    case 'skyward':
      shape = `<ellipse cx="20" cy="34" rx="8" ry="3" fill="#000" fill-opacity=".35"/><polygon points="20,6 31,24 9,24" fill="${col}" ${st}/>`;
      break;
    case 'grove':
      shape = `<circle cx="20" cy="20" r="11" fill="${col}" ${st}/><rect x="14" y="18.5" width="12" height="3" fill="#101216"/><rect x="18.5" y="14" width="3" height="12" fill="#101216"/>`;
      break;
    case 'fracture': {
      const hex = (cx: number, cy: number, r: number) =>
        Array.from({ length: 6 }, (_, k) => `${(cx + Math.cos(k * Math.PI / 3) * r).toFixed(1)},${(cy + Math.sin(k * Math.PI / 3) * r).toFixed(1)}`).join(' ');
      shape = `<polygon points="${hex(17, 18, 11)}" fill="${col}" ${st}/><polygon points="${hex(31, 31, 5)}" fill="${col}" ${st}/>`;
      break;
    }
    case 'bastion':
      shape = `<circle cx="20" cy="20" r="10" fill="${col}" ${st}/><path d="M20 5 A15 15 0 1 1 6.5 26" fill="none" stroke="#e8eef7" stroke-width="3"/>`;
      break;
  }
  return `<svg class="glyph" viewBox="0 0 40 40" aria-hidden="true">${shape}</svg>`;
}
