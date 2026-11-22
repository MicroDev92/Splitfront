// Every card has a tower half and a creature half. All balance numbers live here.

export type CardId = 'hive' | 'ironhide' | 'skyward' | 'grove' | 'fracture' | 'bastion';

export interface TowerHalf {
  name: string;
  abbr: string; // two letters drawn on the map
  cost: number;
  damage: number;
  rate: number; // shots per second
  range: number; // px
  hitsAir: boolean;
  targeting: 'first' | 'strongest';
  pierce?: boolean; // ignores armor
  splash?: number; // radius in px, ground only
  slow?: { factor: number; duration: number }; // factor = speed multiplier while slowed
  airMult?: number;
  aura?: { dmgBonus: number[] }; // per level; uses `range` as radius
  blurb: string;
}

export interface CreatureHalf {
  name: string;
  cost: number; // per pack
  count: number; // units per pack
  hp: number;
  speed: number; // px per second
  armor: number;
  flying: boolean;
  lives: number; // lives lost when one unit reaches the gate
  heal?: { perSec: number; radius: number; escortRange: number };
  split?: { count: number; hp: number; speed: number; lives: number };
  shieldHits?: number;
  blurb: string;
}

export interface Card {
  id: CardId;
  name: string;
  color: number;
  css: string;
  tower: TowerHalf;
  creature: CreatureHalf;
}

export const CARDS: Record<CardId, Card> = {
  hive: {
    id: 'hive',
    name: 'Hive',
    color: 0xe0b23c,
    css: '#e0b23c',
    tower: {
      name: 'Sniper', abbr: 'Sn', cost: 70, damage: 70, rate: 0.6, range: 230,
      hitsAir: true, targeting: 'strongest', pierce: true,
      blurb: 'Big slow hits. Ignores armor. Shoots the toughest creature in range.',
    },
    creature: {
      name: 'Swarm', cost: 30, count: 6, hp: 32, speed: 140, armor: 0, flying: false, lives: 1,
      blurb: 'Six fast, fragile units.',
    },
  },
  ironhide: {
    id: 'ironhide',
    name: 'Ironhide',
    color: 0xd9663f,
    css: '#d9663f',
    tower: {
      name: 'Cannon', abbr: 'Ca', cost: 60, damage: 24, rate: 0.8, range: 135,
      hitsAir: false, targeting: 'first', splash: 55,
      blurb: 'Splash damage to every ground creature near the impact.',
    },
    creature: {
      name: 'Brute', cost: 40, count: 1, hp: 480, speed: 65, armor: 8, flying: false, lives: 3,
      blurb: 'One slow unit with heavy armor. Small hits barely scratch it.',
    },
  },
  skyward: {
    id: 'skyward',
    name: 'Skyward',
    color: 0x52aee0,
    css: '#52aee0',
    tower: {
      name: 'Frost', abbr: 'Fr', cost: 50, damage: 8, rate: 1.2, range: 125,
      hitsAir: false, targeting: 'first', slow: { factor: 0.5, duration: 1.8 },
      blurb: 'Weak hits that halve the target\'s speed for a moment.',
    },
    creature: {
      name: 'Flyer', cost: 40, count: 3, hp: 75, speed: 110, armor: 0, flying: true, lives: 1,
      blurb: 'Three flying units. Only towers that hit air can touch them.',
    },
  },
  grove: {
    id: 'grove',
    name: 'Grove',
    color: 0x6cc072,
    css: '#6cc072',
    tower: {
      name: 'Flak', abbr: 'Fl', cost: 55, damage: 10, rate: 2, range: 165,
      hitsAir: true, targeting: 'first', airMult: 3,
      blurb: 'Rapid fire. Triple damage against flyers.',
    },
    creature: {
      name: 'Mender', cost: 50, count: 2, hp: 130, speed: 85, armor: 0, flying: false, lives: 1,
      heal: { perSec: 22, radius: 90, escortRange: 160 },
      blurb: 'Two healers. They keep pace with the creatures just ahead of them in the wave and heal them.',
    },
  },
  fracture: {
    id: 'fracture',
    name: 'Fracture',
    color: 0xb377d6,
    css: '#b377d6',
    tower: {
      name: 'Bolt', abbr: 'Bo', cost: 60, damage: 13, rate: 3, range: 145,
      hitsAir: true, targeting: 'first',
      blurb: 'Very fast single-target fire. Strips shields quickly.',
    },
    creature: {
      name: 'Splitter', cost: 55, count: 2, hp: 150, speed: 90, armor: 0, flying: false, lives: 2,
      split: { count: 3, hp: 35, speed: 110, lives: 1 },
      blurb: 'Two units. Each breaks into three fast minis when killed.',
    },
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    color: 0x9aa3b5,
    css: '#9aa3b5',
    tower: {
      name: 'Beacon', abbr: 'Be', cost: 80, damage: 0, rate: 0, range: 130,
      hitsAir: false, targeting: 'first', aura: { dmgBonus: [0.25, 0.4, 0.55] },
      blurb: 'Does not attack. Towers in its radius deal more damage.',
    },
    creature: {
      name: 'Bulwark', cost: 50, count: 1, hp: 220, speed: 75, armor: 0, flying: false, lives: 3,
      shieldHits: 14,
      blurb: 'A shield blocks its first 14 hits, however big they are.',
    },
  },
};

export const CARD_ORDER: CardId[] = ['hive', 'ironhide', 'skyward', 'grove', 'fracture', 'bastion'];

export const LEVEL_DMG = [1, 1.6, 2.3];
export const LEVEL_RANGE = [1, 1.08, 1.16];
export const UPGRADE_COST_MULT = [0.8, 1.3]; // to level 2, to level 3
export const MAX_LEVEL = 3;
export const SELL_REFUND = 0.6;
export const ARMOR_MIN_DAMAGE = 0.25;
export const BOUNTY_RATE = 0.3; // of per-unit cost, paid to the defender per kill
export const LEAK_RATE = 0.5; // of per-unit cost, paid to the attacker per leak
export const MINI_BOUNTY = 2;
export const MINI_LEAK = 2;

export function upgradeCost(id: CardId, currentLevel: number): number | null {
  if (currentLevel >= MAX_LEVEL) return null;
  const raw = CARDS[id].tower.cost * UPGRADE_COST_MULT[currentLevel - 1];
  return Math.round(raw / 5) * 5;
}

export function towerRange(id: CardId, level: number): number {
  return CARDS[id].tower.range * LEVEL_RANGE[level - 1];
}
