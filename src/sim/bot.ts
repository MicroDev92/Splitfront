// Bot that tries its options in quick, coarse simulations before committing.
// It plays by the same information rules as a person: the attacker only sees intel,
// the defender only sees past waves.
import { CARDS, CARD_ORDER, towerRange, upgradeCost, type CardId } from '../config/cards';
import { SPOTS } from '../config/map';
import { ATTACKER_INCOME } from '../config/rules';
import type { Bot, Match } from './match';
import { PATH_LEN, posAt } from './path';
import { makeRng } from './rng';
import { createWorld, step, type TowerState } from './world';

const EVAL_DT = 1 / 20;

/** Higher = better for the attacker. Leaked lives dominate, depth reached breaks ties. */
export function waveScore(towers: TowerState[], packs: CardId[], seed = 1): { score: number; lives: number } {
  const w = createWorld(towers, packs, seed);
  let guard = 0;
  while (!w.done && guard++ < 20 * 600) step(w, EVAL_DT);
  return { score: w.leakedLives * 100 + w.progress * 10, lives: w.leakedLives };
}

// How much road each spot covers at a given range (precomputed, cached per range).
const coverageCache = new Map<number, number[]>();
function coverage(range: number): number[] {
  const key = Math.round(range);
  let c = coverageCache.get(key);
  if (!c) {
    c = SPOTS.map((s) => {
      let n = 0;
      for (let d = 0; d < PATH_LEN; d += 10) {
        const p = posAt(d);
        if (Math.hypot(p.x - s.x, p.y - s.y) <= range) n++;
      }
      return n;
    });
    coverageCache.set(key, c);
  }
  return c;
}

function fillBudget(pattern: CardId[], budget: number): CardId[] {
  const out: CardId[] = [];
  let left = budget;
  for (let i = 0, misses = 0; misses < pattern.length; i++) {
    const id = pattern[i % pattern.length];
    if (CARDS[id].creature.cost <= left) { out.push(id); left -= CARDS[id].creature.cost; misses = 0; } else misses++;
  }
  return out;
}

export class SmartBot implements Bot {
  private rng: () => number;
  constructor(seed = 7) { this.rng = makeRng(seed); }

  private noise() { return 1 + (this.rng() - 0.5) * 0.1; }

  planDefense(m: Match) {
    // Guess what is coming: the last wave scaled up, plus a generic mixed wave.
    const budget = Math.round((ATTACKER_INCOME[m.wave - 1] ?? 100) * 1.25);
    const threats: CardId[][] = [
      fillBudget(['ironhide', 'grove', 'hive', 'skyward', 'fracture', 'bastion'], budget),
    ];
    if (m.lastPacks.length) threats.push(fillBudget(m.lastPacks, budget));
    else threats.push(fillBudget(['hive', 'skyward'], budget));

    const current = () => m.towers.filter((t): t is TowerState => t !== null);
    const danger = (towers: TowerState[]) => threats.reduce((a, th, i) => a + waveScore(towers, th, i + 1).score, 0);

    for (let guard = 0; guard < 16; guard++) {
      const base = current();
      const baseDanger = danger(base);
      if (baseDanger <= 0) break;
      let best: { apply: () => boolean; value: number } | null = null;
      const consider = (towers: TowerState[], cost: number, apply: () => boolean) => {
        const value = ((baseDanger - danger(towers)) / cost) * this.noise();
        if (value > 0.02 && (!best || value > best.value)) best = { apply, value };
      };

      const empty = m.towers.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
      for (const id of CARD_ORDER) {
        const cost = CARDS[id].tower.cost;
        if (cost > m.defGold || empty.length === 0) continue;
        let spots: number[];
        if (CARDS[id].tower.aura) {
          if (base.length < 2) continue;
          spots = empty;
        } else {
          const cov = coverage(towerRange(id, 1));
          spots = [...empty].sort((a, b) => cov[b] - cov[a]).slice(0, 2);
        }
        for (const spot of spots) {
          consider([...base, { spot, cardId: id, level: 1, spent: cost }], cost, () => m.build(spot, id));
        }
      }
      for (const t of base) {
        const cost = upgradeCost(t.cardId, t.level);
        if (cost === null || cost > m.defGold) continue;
        consider(base.map((o) => (o === t ? { ...o, level: o.level + 1 } : o)), cost, () => m.upgrade(t.spot));
      }
      const chosen = best as { apply: () => boolean } | null;
      if (!chosen || !chosen.apply()) break;
    }
  }

  planAttack(m: Match) {
    // Only what the attacker is allowed to see.
    const known: TowerState[] = m.intel
      .map((t, spot) => (t ? { spot, cardId: t.cardId, level: t.level, spent: 0 } : null))
      .filter((t): t is TowerState => t !== null);

    let queue: CardId[] = [];
    let baseScore = waveScore(known, queue).score;
    for (let guard = 0; guard < 20; guard++) {
      let best: { q: CardId[]; score: number; value: number } | null = null;
      for (const id of CARD_ORDER) {
        const cost = CARDS[id].creature.cost;
        if (cost > m.atkGold - queue.reduce((a, c) => a + CARDS[c].creature.cost, 0)) continue;
        for (let pos = 0; pos <= queue.length; pos++) {
          const q = [...queue.slice(0, pos), id, ...queue.slice(pos)];
          const score = waveScore(known, q).score;
          const value = ((score - baseScore) / cost) * this.noise();
          if (!best || value > best.value) best = { q, score, value };
        }
      }
      if (!best) break;
      queue = best.q;
      baseScore = best.score;
    }
    for (const id of queue) m.addPack(id);
  }
}
