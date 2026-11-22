// Bot-vs-bot tuning report. Run with: BALANCE=1 npx vitest run tests/balance.test.ts
import { it } from 'vitest';
import { SmartBot } from '../src/sim/bot';
import { Match } from '../src/sim/match';

it.runIf(process.env.BALANCE)('bot vs bot balance report', () => {
  const N = Number(process.env.BALANCE_N ?? 30);
  const perWave = Array.from({ length: 6 }, () => ({ lost: 0, n: 0 }));
  const packUse: Record<string, number> = {};
  let totalLost = 0, wipeouts = 0;
  for (let s = 1; s <= N; s++) {
    const m = new Match(new SmartBot(s));
    m.start('botbot', s);
    let guard = 0;
    while (m.phase !== 'matchOver' && guard++ < 1000) {
      if (m.phase === 'wave') {
        for (const p of m.queue) packUse[p] = (packUse[p] ?? 0) + 1;
        m.fastForwardWave();
        const sm = m.summary!;
        perWave[sm.wave - 1].lost += sm.livesLost;
        perWave[sm.wave - 1].n++;
      } else m.continueFromSummary();
    }
    for (const p of m.players) { totalLost += p.livesLost; if (p.livesLost >= 20) wipeouts++; }
  }
  console.log('avg lives lost per half:', (totalLost / (2 * N)).toFixed(1), 'wipeouts:', wipeouts, '/', 2 * N);
  console.log('avg lives lost by wave:', perWave.map((w) => (w.lost / Math.max(1, w.n)).toFixed(2)).join('  '));
  console.log('packs sent:', packUse);
});
