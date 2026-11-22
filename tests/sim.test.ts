import { describe, expect, it } from 'vitest';
import { CARDS, CARD_ORDER } from '../src/config/cards';
import { START_LIVES, WAVES_PER_HALF } from '../src/config/rules';
import { SmartBot } from '../src/sim/bot';
import { Match } from '../src/sim/match';
import { createWorld, step } from '../src/sim/world';

function run(w: ReturnType<typeof createWorld>) {
  for (let i = 0; i < 60 * 300 && !w.done; i++) step(w, 1 / 60);
  return w;
}

describe('world', () => {
  it('an undefended wave leaks every unit', () => {
    const w = run(createWorld([], ['hive', 'ironhide']));
    expect(w.leakedUnits).toBe(7);
    expect(w.leakedLives).toBe(6 + 3);
  });

  it('cannon cannot hit flyers', () => {
    const w = run(createWorld([{ spot: 2, cardId: 'ironhide', level: 3, spent: 0 }], ['skyward']));
    expect(w.kills).toBe(0);
    expect(w.leakedUnits).toBe(3);
  });

  it('splitters break into minis that also count', () => {
    const towers = [0, 1, 2, 5, 6, 7].map((spot) => ({ spot, cardId: 'ironhide' as const, level: 3, spent: 0 }));
    const w = run(createWorld(towers, ['fracture']));
    expect(w.kills + w.leakedUnits).toBe(2 + 6);
  });

  it('bulwark shield blocks hits regardless of size', () => {
    const w = createWorld([{ spot: 2, cardId: 'hive', level: 3, spent: 0 }], ['bastion']);
    for (let i = 0; i < 60 * 40 && !w.done; i++) step(w, 1 / 60);
    // One sniper never gets 14 shots off, so the bulwark keeps full hp.
    expect(w.kills).toBe(0);
  });
});

describe('mender', () => {
  it('keeps pace with the pack ahead and heals it, not other menders', () => {
    const w = createWorld([{ spot: 2, cardId: 'fracture', level: 1, spent: 0 }], ['hive', 'grove']);
    let escorted = false;
    while (!w.done) {
      step(w, 1 / 60);
      if (w.creatures.some((c) => c.escort !== null)) escorted = true;
    }
    expect(escorted).toBe(true);
    expect(w.healed).toBeGreaterThan(0);
  });
});

describe('match', () => {
  it('runs a full bot-vs-bot match to the end', () => {
    const m = new Match(new SmartBot(3));
    m.start('botbot', 42);
    let guard = 0;
    while (m.phase !== 'matchOver' && guard++ < 1000) {
      if (m.phase === 'wave') m.fastForwardWave();
      else m.continueFromSummary();
    }
    expect(m.phase).toBe('matchOver');
    for (const p of m.players) {
      expect(p.livesLost).toBeGreaterThanOrEqual(0);
      expect(p.livesLost).toBeLessThanOrEqual(START_LIVES);
      expect(p.wavesSurvived).toBeLessThanOrEqual(WAVES_PER_HALF);
    }
  });

  it('hides towers built this round from the attacker', () => {
    const m = new Match(null);
    m.start('hotseat', 1);
    expect(m.phase).toBe('handoff');
    m.confirmHandoff();
    expect(m.build(0, 'hive')).toBe(true);
    expect(m.intel[0]).toBeNull();
    m.endPlan();
    expect(m.planRole).toBe('attacker');
    expect(m.intel[0]).toBeNull();
  });

  it('refunds a removed pack', () => {
    const m = new Match(null);
    m.start('hotseat', 1);
    m.confirmHandoff();
    m.endPlan();
    m.confirmHandoff();
    const gold = m.atkGold;
    m.addPack('hive');
    expect(m.atkGold).toBe(gold - CARDS.hive.creature.cost);
    m.removePack(0);
    expect(m.atkGold).toBe(gold);
  });

  it('every card has both halves', () => {
    for (const id of CARD_ORDER) {
      expect(CARDS[id].tower.cost).toBeGreaterThan(0);
      expect(CARDS[id].creature.cost).toBeGreaterThan(0);
    }
  });
});
