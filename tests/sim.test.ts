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
    m.setReady('defender');
    expect(m.planRole).toBe('attacker');
    expect(m.intel[0]).toBeNull();
  });

  it('refunds a removed pack', () => {
    const m = new Match(null);
    m.start('hotseat', 1);
    m.confirmHandoff();
    m.setReady('defender');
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

describe('simultaneous and online', () => {
  it('bot mode lets the human plan while the bot is already locked in', () => {
    const m = new Match(new SmartBot(1));
    m.start('bot', 2);
    expect(m.phase).toBe('plan');
    expect(m.ready.attacker).toBe(true);
    expect(m.canAct('defender')).toBe(true);
    m.setReady('defender');
    expect(m.phase).toBe('wave');
  });

  it('host and guest stay in step through snapshots, with hidden info stripped', async () => {
    const { snapshotFor, applySnapshot } = await import('../src/net/snapshot');
    const { applyAction } = await import('../src/sim/actions');
    const host = new Match(null);
    host.start('online', 9, 0);
    const guest = new Match(null);
    guest.mode = 'online'; guest.viewerIndex = 1; guest.mirror = true;
    const sync = () => applySnapshot(guest, JSON.parse(JSON.stringify(snapshotFor(host, 1))));

    // Half 1: host defends, guest attacks. Both plan at once.
    applyAction(host, host.players[0], { a: 'build', spot: 2, card: 'ironhide' });
    applyAction(host, host.players[1], { a: 'add', card: 'hive' });
    sync();
    expect(guest.towers[2]?.level).toBe(0); // guest only knows something was built
    expect(guest.towers[2]?.cardId).not.toBe('ironhide');
    expect(guest.defGold).not.toBe(host.defGold);
    // The guest cannot act for the defender.
    applyAction(host, host.players[1], { a: 'build', spot: 3, card: 'hive' });
    expect(host.towers[3]).toBeNull();

    applyAction(host, host.players[0], { a: 'ready' });
    applyAction(host, host.players[1], { a: 'ready' });
    expect(host.phase).toBe('wave');
    sync();
    expect(guest.phase).toBe('wave');
    expect(guest.towers[2]?.cardId).toBe('ironhide');
    host.fastForwardWave();
    guest.fastForwardWave();
    expect(guest.phase).toBe('wave'); // guest waits for the host's result
    sync();
    expect(guest.phase).toBe('waveSummary');
    expect(guest.lives).toBe(host.lives);
    expect(guest.world?.kills).toBe(host.world?.kills);

    // Both must vote to continue.
    applyAction(host, host.players[0], { a: 'continue' });
    expect(host.phase).toBe('waveSummary');
    applyAction(host, host.players[1], { a: 'continue' });
    expect(host.phase).toBe('plan');
    expect(host.wave).toBe(2);
  });
});
