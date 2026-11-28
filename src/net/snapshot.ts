// What the host sends the guest. Hidden information is stripped before it leaves the host.
import type { CardId } from '../config/cards';
import type { Match, Phase, Player, Role, SpotIntel, WaveSummary } from '../sim/match';
import { createWorld, step, type TowerState } from '../sim/world';

export interface Snapshot {
  phase: Phase;
  players: [Player, Player];
  half: 0 | 1;
  wave: number;
  lives: number;
  defGold: number | null;
  atkGold: number | null;
  towers: (TowerState | null)[];
  intel: (SpotIntel | null)[];
  queue: CardId[];
  lastPacks: CardId[];
  planTimer: number;
  ready: Record<Role, boolean>;
  votes: [boolean, boolean];
  waveSeed: number;
  summary: WaveSummary | null;
  speed: number;
}

export function snapshotFor(m: Match, viewer: 0 | 1): Snapshot {
  const role = m.roleOf(m.players[viewer]);
  const planning = m.phase === 'plan';
  let towers = m.towers;
  let queue = m.queue;
  if (planning && role === 'attacker') {
    // The attacker only learns what stood at the start of the round. New builds become level 0 = unknown.
    // Level 0 with a placeholder card means "something was built here", nothing more.
    towers = m.towers.map((t, i) => {
      if (!t) return null;
      const seen = m.intel[i];
      return seen
        ? { spot: i, cardId: seen.cardId, level: seen.level, spent: 0 }
        : { spot: i, cardId: 'hive' as CardId, level: 0, spent: 0 };
    });
  }
  if (planning && role === 'defender') queue = [];
  return {
    phase: m.phase,
    players: structuredClone(m.players),
    half: m.half,
    wave: m.wave,
    lives: m.lives,
    defGold: role === 'defender' ? m.defGold : null,
    atkGold: role === 'attacker' ? m.atkGold : null,
    towers: structuredClone(towers),
    intel: structuredClone(m.intel),
    queue: [...queue],
    lastPacks: [...m.lastPacks],
    planTimer: m.planTimer,
    ready: { ...m.ready },
    votes: [...m.votes],
    waveSeed: m.waveSeed,
    summary: m.summary ? structuredClone(m.summary) : null,
    speed: m.speed,
  };
}

/** Guest side: copy the host's state in, and run the wave locally for smooth drawing. */
export function applySnapshot(m: Match, s: Snapshot) {
  const startsWave = s.phase === 'wave' && (m.phase !== 'wave' || m.wave !== s.wave || m.half !== s.half || !m.world);
  const endsWave = m.phase === 'wave' && s.phase !== 'wave';
  // Finish our local copy so the stats on screen match the host's result.
  if (endsWave && m.world && !m.world.done) {
    let guard = 0;
    while (!m.world.done && guard++ < 60 * 600) step(m.world, 1 / 60);
  }
  m.phase = s.phase;
  m.players = s.players;
  m.half = s.half;
  m.wave = s.wave;
  m.lives = s.lives;
  if (s.defGold !== null) m.defGold = s.defGold;
  if (s.atkGold !== null) m.atkGold = s.atkGold;
  m.towers = s.towers;
  m.intel = s.intel;
  m.queue = s.queue;
  m.lastPacks = s.lastPacks;
  m.planTimer = s.planTimer;
  m.ready = s.ready;
  m.votes = s.votes;
  m.waveSeed = s.waveSeed;
  m.summary = s.summary;
  m.speed = s.speed;
  if (startsWave) {
    m.world = createWorld(s.towers.filter((t): t is TowerState => t !== null), s.lastPacks, s.waveSeed);
  } else if (s.phase === 'plan' || s.phase === 'menu') {
    m.world = null;
  }
  m.touch();
}
