import { it } from 'vitest';
import { CARD_ORDER, CARDS, type CardId } from '../src/config/cards';
import { createWorld, step, type TowerState } from '../src/sim/world';

export function probe(wave: CardId[], nTowers = 3) {
  const cards = CARD_ORDER.filter((c) => c !== 'bastion');
  const results: { lives: number; healed: number }[] = [];
  const spotsets: number[][] = [];
  const rec = (start: number, acc: number[]) => { if (acc.length === nTowers) { spotsets.push(acc); return; } for (let i = start; i < 8; i++) rec(i + 1, [...acc, i]); };
  rec(0, []);
  for (const ss of spotsets) {
    const combos = cards.length ** nTowers;
    for (let k = 0; k < combos; k++) {
      let x = k;
      const towers: TowerState[] = ss.map((spot) => { const c = cards[x % cards.length]; x = Math.floor(x / cards.length); return { spot, cardId: c, level: 1, spent: 0 }; });
      const w = createWorld(towers, wave, k);
      while (!w.done) step(w, 1 / 60);
      results.push({ lives: w.leakedLives, healed: w.healed });
    }
  }
  const n = results.length;
  const held = results.filter((r) => r.lives === 0).length;
  const lives = results.map((r) => r.lives).sort((a, b) => a - b);
  const cost = wave.reduce((a, c) => a + CARDS[c].creature.cost, 0);
  console.log(`${wave.join(',')} (${cost}g) vs every ${nTowers}-tower L1 build: perfect holds ${(100 * held / n).toFixed(1)}%, median lives ${lives[Math.floor(n / 2)]}, best-10% ${lives[Math.floor(n * 0.1)]}, healed ${(results.reduce((a, r) => a + r.healed, 0) / n).toFixed(0)}`);
}

it.runIf(process.env.PROBE)('probe', () => {
  probe(['hive', 'hive', 'fracture', 'grove']);
  probe(['grove', 'hive', 'hive', 'fracture']);
  probe(['ironhide', 'grove', 'hive', 'hive']);
});
