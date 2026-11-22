// Pure wave simulation: no Phaser, no DOM. One World = one wave.
import {
  ARMOR_MIN_DAMAGE, BOUNTY_RATE, CARDS, LEAK_RATE, LEVEL_DMG, MINI_BOUNTY, MINI_LEAK,
  towerRange, type CardId,
} from '../config/cards';
import { SPOTS } from '../config/map';
import { SPAWN_GAP_BETWEEN_PACKS, SPAWN_GAP_IN_PACK } from '../config/rules';
import { PATH_LEN, posAt } from './path';
import { makeRng } from './rng';

export interface TowerState {
  spot: number;
  cardId: CardId;
  level: number;
  spent: number;
}

export interface Creature {
  id: number;
  cardId: CardId;
  mini: boolean;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  armor: number;
  speed: number;
  flying: boolean;
  dist: number;
  lane: number; // sideways offset for drawing only
  slowUntil: number;
  slowMult: number;
  lives: number;
  bounty: number;
  leakGold: number;
  escort: number | null; // menders: id of the creature they are keeping pace with
  healedAt: number; // last time this creature received healing (for drawing)
}

export interface WorldTower {
  t: TowerState;
  x: number;
  y: number;
  cooldown: number;
  lastTarget: number | null;
}

export type Fx =
  | { kind: 'shot'; cardId: CardId; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'splash'; x: number; y: number; r: number }
  | { kind: 'block'; x: number; y: number }
  | { kind: 'death'; x: number; y: number; cardId: CardId }
  | { kind: 'leak'; lives: number };

export interface World {
  time: number;
  creatures: Creature[];
  towers: WorldTower[];
  schedule: { cardId: CardId; t: number }[];
  nextSpawn: number;
  fx: Fx[];
  leakedLives: number;
  leakedUnits: number;
  leakGold: number;
  bountyGold: number;
  kills: number;
  healed: number;
  progress: number; // sum of how far (0..1) each killed creature got, used by bots
  spawned: number;
  totalUnits: number;
  nextId: number;
  done: boolean;
  rng: () => number;
}

export function createWorld(towers: TowerState[], packs: CardId[], seed = 1): World {
  const schedule: { cardId: CardId; t: number }[] = [];
  let t = 0.5;
  let totalUnits = 0;
  for (const id of packs) {
    const c = CARDS[id].creature;
    for (let i = 0; i < c.count; i++) {
      schedule.push({ cardId: id, t });
      t += SPAWN_GAP_IN_PACK;
    }
    totalUnits += c.count * (c.split ? 1 + c.split.count : 1);
    t += SPAWN_GAP_BETWEEN_PACKS - SPAWN_GAP_IN_PACK;
  }
  return {
    time: 0,
    creatures: [],
    towers: towers.map((tw) => ({ t: { ...tw }, x: SPOTS[tw.spot].x, y: SPOTS[tw.spot].y, cooldown: 0, lastTarget: null })),
    schedule,
    nextSpawn: 0,
    fx: [],
    leakedLives: 0,
    leakedUnits: 0,
    leakGold: 0,
    bountyGold: 0,
    kills: 0,
    healed: 0,
    progress: 0,
    spawned: 0,
    totalUnits,
    nextId: 1,
    done: schedule.length === 0,
    rng: makeRng(seed),
  };
}

function spawn(w: World, cardId: CardId, dist: number, mini: boolean): Creature {
  const def = CARDS[cardId].creature;
  const perUnitCost = def.cost / def.count;
  const hp = mini && def.split ? def.split.hp : def.hp;
  const shield = mini ? 0 : def.shieldHits ?? 0;
  const c: Creature = {
    id: w.nextId++,
    cardId,
    mini,
    hp,
    maxHp: hp,
    shield,
    maxShield: shield,
    armor: mini ? 0 : def.armor,
    speed: mini && def.split ? def.split.speed : def.speed,
    flying: def.flying,
    dist,
    lane: (w.rng() * 2 - 1) * 9,
    slowUntil: 0,
    slowMult: 1,
    lives: mini && def.split ? def.split.lives : def.lives,
    bounty: mini ? MINI_BOUNTY : perUnitCost * BOUNTY_RATE,
    leakGold: mini ? MINI_LEAK : perUnitCost * LEAK_RATE,
    escort: null,
    healedAt: -1,
  };
  w.creatures.push(c);
  w.spawned++;
  return c;
}

export function creaturePos(c: Creature) {
  return posAt(c.dist);
}

function hit(w: World, c: Creature, dmg: number, pierce: boolean) {
  if (c.hp <= 0) return;
  if (c.shield > 0) {
    c.shield--;
    const p = posAt(c.dist);
    w.fx.push({ kind: 'block', x: p.x, y: p.y });
    return;
  }
  const eff = pierce ? dmg : Math.max(dmg * ARMOR_MIN_DAMAGE, dmg - c.armor);
  c.hp -= eff;
}

function auraBonus(w: World, wt: WorldTower): number {
  let best = 0;
  for (const o of w.towers) {
    const aura = CARDS[o.t.cardId].tower.aura;
    if (!aura || o === wt) continue;
    const r = towerRange(o.t.cardId, o.t.level);
    if (Math.hypot(o.x - wt.x, o.y - wt.y) <= r) best = Math.max(best, aura.dmgBonus[o.t.level - 1]);
  }
  return best;
}

export function towerDamage(w: World, wt: WorldTower): number {
  const def = CARDS[wt.t.cardId].tower;
  return def.damage * LEVEL_DMG[wt.t.level - 1] * (1 + auraBonus(w, wt));
}

function pickTarget(w: World, wt: WorldTower, range: number): Creature | null {
  const def = CARDS[wt.t.cardId].tower;
  let best: Creature | null = null;
  for (const c of w.creatures) {
    if (c.hp <= 0) continue;
    if (c.flying && !def.hitsAir) continue;
    const p = posAt(c.dist);
    if (Math.hypot(p.x - wt.x, p.y - wt.y) > range) continue;
    if (!best) { best = c; continue; }
    if (def.targeting === 'strongest') {
      const score = c.hp + c.shield * 20;
      const bestScore = best.hp + best.shield * 20;
      if (score > bestScore || (score === bestScore && c.dist > best.dist)) best = c;
    } else if (c.dist > best.dist) {
      best = c;
    }
  }
  return best;
}

export function step(w: World, dt: number) {
  if (w.done) return;
  w.time += dt;

  while (w.nextSpawn < w.schedule.length && w.schedule[w.nextSpawn].t <= w.time) {
    spawn(w, w.schedule[w.nextSpawn].cardId, 0, false);
    w.nextSpawn++;
  }

  // Move, then leak anything past the gate.
  const curSpeed = (c: Creature) => c.speed * (w.time < c.slowUntil ? c.slowMult : 1);
  const moves = w.creatures.map((c) => {
    const heal = CARDS[c.cardId].creature.heal;
    if (!heal || c.mini) return curSpeed(c);
    // Menders escort: they keep pace with the nearest non-mender ahead of them.
    let lead: Creature | null = null;
    for (const o of w.creatures) {
      if (o === c || o.dist <= c.dist || o.dist - c.dist > heal.escortRange) continue;
      if (CARDS[o.cardId].creature.heal && !o.mini) continue;
      if (!lead || o.dist < lead.dist) lead = o;
    }
    c.escort = lead?.id ?? null;
    if (!lead) return curSpeed(c);
    const slow = w.time < c.slowUntil ? c.slowMult : 1;
    const leadSpeed = curSpeed(lead);
    const gap = lead.dist - c.dist;
    return gap > heal.radius * 0.4 ? Math.max(leadSpeed, c.speed * slow) + 25 : leadSpeed;
  });
  const alive: Creature[] = [];
  for (let i = 0; i < w.creatures.length; i++) {
    const c = w.creatures[i];
    c.dist += moves[i] * dt;
    if (c.dist >= PATH_LEN) {
      w.leakedLives += c.lives;
      w.leakedUnits++;
      w.leakGold += c.leakGold;
      w.fx.push({ kind: 'leak', lives: c.lives });
    } else {
      alive.push(c);
    }
  }
  w.creatures = alive;

  // Menders heal every non-mender around them.
  for (const h of w.creatures) {
    const heal = CARDS[h.cardId].creature.heal;
    if (!heal || h.mini || h.hp <= 0) continue;
    const hp = posAt(h.dist);
    for (const o of w.creatures) {
      if (o === h || o.hp <= 0 || o.hp >= o.maxHp) continue;
      if (CARDS[o.cardId].creature.heal && !o.mini) continue;
      const op = posAt(o.dist);
      if (Math.hypot(op.x - hp.x, op.y - hp.y) <= heal.radius) {
        const before = o.hp;
        o.hp = Math.min(o.maxHp, o.hp + heal.perSec * dt);
        w.healed += o.hp - before;
        o.healedAt = w.time;
      }
    }
  }

  // Towers fire.
  for (const wt of w.towers) {
    const def = CARDS[wt.t.cardId].tower;
    if (def.aura || def.rate <= 0) continue;
    wt.cooldown -= dt;
    if (wt.cooldown > 0) continue;
    const range = towerRange(wt.t.cardId, wt.t.level);
    const target = pickTarget(w, wt, range);
    if (!target) { wt.cooldown = 0; wt.lastTarget = null; continue; }
    wt.lastTarget = target.id;
    wt.cooldown += 1 / def.rate;

    let dmg = towerDamage(w, wt);
    const tp = posAt(target.dist);
    w.fx.push({ kind: 'shot', cardId: wt.t.cardId, x1: wt.x, y1: wt.y, x2: tp.x, y2: tp.y });

    if (def.splash) {
      w.fx.push({ kind: 'splash', x: tp.x, y: tp.y, r: def.splash });
      for (const c of w.creatures) {
        if (c.hp <= 0 || c.flying) continue;
        const p = posAt(c.dist);
        if (Math.hypot(p.x - tp.x, p.y - tp.y) <= def.splash) hit(w, c, dmg, !!def.pierce);
      }
    } else {
      if (target.flying && def.airMult) dmg *= def.airMult;
      hit(w, target, dmg, !!def.pierce);
      if (def.slow && target.hp > 0) {
        target.slowMult = def.slow.factor;
        target.slowUntil = w.time + def.slow.duration + 0.4 * (wt.t.level - 1);
      }
    }
  }

  // Deaths, bounties and splitting.
  const survivors: Creature[] = [];
  const spawnMinis: { cardId: CardId; dist: number }[] = [];
  for (const c of w.creatures) {
    if (c.hp > 0) { survivors.push(c); continue; }
    w.kills++;
    w.bountyGold += c.bounty;
    w.progress += c.dist / PATH_LEN;
    const p = posAt(c.dist);
    w.fx.push({ kind: 'death', x: p.x, y: p.y, cardId: c.cardId });
    const split = CARDS[c.cardId].creature.split;
    if (split && !c.mini) {
      for (let i = 0; i < split.count; i++) spawnMinis.push({ cardId: c.cardId, dist: c.dist + (i - 1) * 10 });
    }
  }
  w.creatures = survivors;
  for (const m of spawnMinis) spawn(w, m.cardId, Math.max(0, m.dist), true);

  if (w.nextSpawn >= w.schedule.length && w.creatures.length === 0) w.done = true;
}
