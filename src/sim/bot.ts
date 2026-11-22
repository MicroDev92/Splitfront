// A deliberately simple bot: weighted random choices with a few counter rules.
// Good enough to test the loop alone, not meant to be smart.
import { CARDS, CARD_ORDER, upgradeCost, type CardId } from '../config/cards';
import type { Bot, Match } from './match';
import { makeRng } from './rng';

// Which towers answer which creatures (by card id of the creature).
const COUNTERS: Record<CardId, CardId[]> = {
  hive: ['ironhide'], // swarm -> cannon
  ironhide: ['hive'], // brute -> sniper
  skyward: ['grove', 'fracture'], // flyer -> flak, bolt
  grove: ['ironhide', 'hive'], // mender -> burst, splash
  fracture: ['ironhide'], // splitter -> cannon
  bastion: ['fracture', 'grove'], // bulwark -> rapid fire
};

const TANKS: CardId[] = ['ironhide', 'bastion'];

export class SimpleBot implements Bot {
  private rng: () => number;
  constructor(seed = 7) { this.rng = makeRng(seed); }

  private pick<T>(items: T[], weight: (t: T) => number): T | null {
    const ws = items.map(weight);
    const sum = ws.reduce((a, b) => a + b, 0);
    if (sum <= 0) return null;
    let r = this.rng() * sum;
    for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }

  planDefense(m: Match) {
    const seen = new Set(m.lastPacks);
    const hasAir = () => m.towers.some((t) => t && CARDS[t.cardId].tower.hitsAir);
    const tryBuild = (): boolean => {
      const empty = m.towers.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0);
      if (empty.length === 0) return false;
      const spot = empty[Math.floor(this.rng() * empty.length)];
      const card = this.pick(CARD_ORDER, (id) => {
        if (!m.canBuild(spot, id)) return 0;
        let w = 1;
        for (const s of seen) if (COUNTERS[s].includes(id)) w += 3;
        if (!hasAir() && CARDS[id].tower.hitsAir) w += 2;
        if (id === 'bastion' && m.towers.filter(Boolean).length < 3) w = 0.2;
        return w;
      });
      return card !== null && m.build(spot, card);
    };
    const tryUpgrade = (): boolean => {
      const ups = m.towers.map((t, i) => (t && m.canUpgrade(i) ? i : -1)).filter((i) => i >= 0);
      if (ups.length === 0) return false;
      const cost = (i: number) => upgradeCost(m.towers[i]!.cardId, m.towers[i]!.level)!;
      ups.sort((a, b) => cost(a) - cost(b));
      return m.upgrade(ups[0]);
    };
    for (let guard = 0; guard < 30; guard++) {
      const buildFirst = this.rng() < 0.7;
      const ok = buildFirst ? tryBuild() || tryUpgrade() : tryUpgrade() || tryBuild();
      if (!ok) break;
    }
  }

  planAttack(m: Match) {
    const visible = m.intel.filter((t): t is NonNullable<typeof t> => t !== null);
    const count = (id: CardId) => visible.filter((t) => t.cardId === id).length;
    const airTowers = visible.filter((t) => CARDS[t.cardId].tower.hitsAir).length;
    // Sometimes save a little for a bigger wave later.
    const reserve = m.wave < 6 && this.rng() < 0.25 ? Math.floor(m.atkGold * 0.3) : 0;

    for (let guard = 0; guard < 40; guard++) {
      const id = this.pick(CARD_ORDER, (c) => {
        if (m.atkGold - CARDS[c].creature.cost < reserve || !m.canAddPack(c)) return 0;
        let w = 1;
        if (c === 'skyward' && airTowers === 0) w += 4;
        if (c === 'hive' && count('hive') > 0) w += 2;
        if (c === 'ironhide' && count('fracture') + count('grove') > 0) w += 2;
        if (c === 'bastion' && count('hive') > 0) w += 2;
        if (c === 'fracture' && count('fracture') > 0) w += 1;
        if (c === 'hive' && count('ironhide') > 0) w *= 0.4;
        if (c === 'skyward') w *= airTowers > 1 ? 0.4 : 1;
        return w;
      });
      if (!id) break;
      m.addPack(id);
    }
    // Tanks in front, menders right behind them, the rest after.
    const rank = (id: CardId) => (TANKS.includes(id) ? 0 : id === 'grove' ? 1 : 2);
    m.queue.sort((a, b) => rank(a) - rank(b));
  }
}
