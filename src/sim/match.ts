// Match state machine: halves, waves, plan phases, gold, lives. Pure TS.
import { CARDS, MAX_LEVEL, SELL_REFUND, upgradeCost, type CardId } from '../config/cards';
import { SPOTS } from '../config/map';
import {
  ATTACKER_INCOME, DEFENDER_INCOME, DEFENDER_START_GOLD, PLAN_SECONDS, START_LIVES, WAVES_PER_HALF,
} from '../config/rules';
import { createWorld, step, type TowerState, type World } from './world';

export type Role = 'defender' | 'attacker';
/** hotseat: one screen, turns. bot: you vs bot. online: two browsers. botbot: watch bots. */
export type Mode = 'hotseat' | 'bot' | 'online' | 'botbot';
export type Phase = 'menu' | 'handoff' | 'plan' | 'wave' | 'waveSummary' | 'halfSummary' | 'matchOver';

export interface Player {
  index: 0 | 1;
  name: string;
  isBot: boolean;
  livesLost: number;
  wavesSurvived: number;
}

/** What the attacker is allowed to see of a spot: the tower as it stood when the round began. */
export interface SpotIntel { cardId: CardId; level: number }

export interface WaveSummary {
  wave: number;
  livesLost: number;
  leakedUnits: number;
  kills: number;
  totalUnits: number;
  bounty: number;
  leakGold: number;
  healed: number;
  packs: CardId[];
}

export interface Bot {
  planDefense(m: Match): void;
  planAttack(m: Match): void;
}

export class Match {
  mode: Mode = 'hotseat';
  phase: Phase = 'menu';
  players: [Player, Player] = [makePlayer(0, false), makePlayer(1, false)];
  half: 0 | 1 = 0;
  wave = 0;
  lives = START_LIVES;
  defGold = 0;
  atkGold = 0;
  towers: (TowerState | null)[] = SPOTS.map(() => null);
  intel: (SpotIntel | null)[] = SPOTS.map(() => null);
  queue: CardId[] = [];
  lastPacks: CardId[] = [];
  /** Hotseat only: whose turn it is to plan. */
  planRole: Role = 'defender';
  planTimer = 0;
  /** Simultaneous modes: who has locked in their plan. */
  ready: Record<Role, boolean> = { defender: false, attacker: false };
  /** Online: who has clicked to continue from a summary. */
  votes: [boolean, boolean] = [false, false];
  world: World | null = null;
  waveSeed = 1;
  summary: WaveSummary | null = null;
  speed = 1;
  /** Which player sits at this screen. null = hotseat (whoever's turn it is). */
  viewerIndex: 0 | 1 | null = null;
  /** True on an online guest: the host decides, this copy only displays. */
  mirror = false;
  /** Bumped on every state change so the UI knows when to redraw. */
  version = 0;
  /** Called after every state change (the online host uses it to push updates). */
  onChange: (() => void) | null = null;
  private acc = 0;
  private seed = 1;

  constructor(private bot: Bot | null = null) {}

  start(mode: Mode, seed = Date.now() % 100000, viewerIndex: 0 | 1 | null = mode === 'hotseat' ? null : 0) {
    this.mode = mode;
    this.seed = seed;
    this.viewerIndex = viewerIndex;
    this.mirror = false;
    this.speed = 1;
    this.players = [
      makePlayer(0, mode === 'botbot'),
      makePlayer(1, mode === 'bot' || mode === 'botbot'),
    ];
    if (mode === 'bot') { this.players[0].name = 'You'; this.players[1].name = 'Bot'; }
    if (mode === 'botbot') { this.players[0].name = 'Bot 1'; this.players[1].name = 'Bot 2'; }
    if (mode === 'online') { this.players[0].name = 'Host'; this.players[1].name = 'Guest'; }
    this.startHalf(0);
  }

  // ---- who is who -------------------------------------------------------

  get simultaneous(): boolean {
    return this.mode !== 'hotseat';
  }

  owner(role: Role): Player {
    const defIdx = this.half === 0 ? 0 : 1;
    return this.players[role === 'defender' ? defIdx : 1 - defIdx];
  }

  roleOf(p: Player): Role {
    return this.owner('defender') === p ? 'defender' : 'attacker';
  }

  /** The role of whoever is looking at this screen right now, if any. */
  viewerRole(): Role | null {
    if (this.viewerIndex === null) return this.phase === 'plan' || this.phase === 'handoff' ? this.planRole : null;
    return this.roleOf(this.players[this.viewerIndex]);
  }

  /** Is a person (not a bot) looking at this screen? */
  viewerIsHuman(): boolean {
    if (this.viewerIndex === null) return true;
    return !this.players[this.viewerIndex].isBot;
  }

  /** Can this role still change its plan? */
  canAct(role: Role): boolean {
    if (this.phase !== 'plan') return false;
    return this.simultaneous ? !this.ready[role] : this.planRole === role;
  }

  // ---- flow -------------------------------------------------------------

  private startHalf(h: 0 | 1) {
    this.half = h;
    this.wave = 0;
    this.lives = START_LIVES;
    this.defGold = DEFENDER_START_GOLD;
    this.atkGold = 0;
    this.towers = SPOTS.map(() => null);
    this.intel = SPOTS.map(() => null);
    this.lastPacks = [];
    this.nextWave();
  }

  private nextWave() {
    this.wave++;
    this.defGold += DEFENDER_INCOME[this.wave - 1] ?? 0;
    this.atkGold += ATTACKER_INCOME[this.wave - 1] ?? 0;
    this.intel = this.towers.map((t) => (t ? { cardId: t.cardId, level: t.level } : null));
    this.queue = [];
    this.world = null;
    this.summary = null;
    this.votes = [false, false];
    if (this.simultaneous) this.beginSimultaneousPlan();
    else this.beginTurn('defender');
  }

  /** Both sides plan in the same 30 seconds. Bots lock in straight away. */
  private beginSimultaneousPlan() {
    this.phase = 'plan';
    this.planTimer = PLAN_SECONDS;
    this.ready = { defender: false, attacker: false };
    for (const role of ['defender', 'attacker'] as Role[]) {
      if (this.owner(role).isBot && this.bot) {
        if (role === 'defender') this.bot.planDefense(this); else this.bot.planAttack(this);
        this.ready[role] = true;
      }
    }
    this.touch();
    if (this.ready.defender && this.ready.attacker) this.startWave();
  }

  /** Hotseat: defender plans, then the device goes to the attacker. */
  private beginTurn(role: Role) {
    this.planRole = role;
    this.phase = 'handoff';
    this.planTimer = PLAN_SECONDS;
    this.touch();
  }

  confirmHandoff() {
    if (this.phase !== 'handoff') return;
    this.phase = 'plan';
    this.planTimer = PLAN_SECONDS;
    this.touch();
  }

  /** The given role is done planning. */
  setReady(role: Role) {
    if (this.phase !== 'plan' || this.mirror) return;
    if (!this.simultaneous) {
      if (this.planRole !== role) return;
      if (role === 'defender') this.beginTurn('attacker'); else this.startWave();
      return;
    }
    this.ready[role] = true;
    this.touch();
    if (this.ready.defender && this.ready.attacker) this.startWave();
  }

  private startWave() {
    const towers = this.towers.filter((t): t is TowerState => t !== null);
    this.lastPacks = [...this.queue];
    this.waveSeed = this.seed * 31 + this.half * 7 + this.wave;
    this.world = createWorld(towers, this.queue, this.waveSeed);
    this.acc = 0;
    this.phase = 'wave';
    this.touch();
  }

  private finishWave() {
    const w = this.world!;
    const bounty = Math.floor(w.bountyGold);
    const leakGold = Math.floor(w.leakGold);
    this.defGold += bounty;
    this.atkGold += leakGold;
    this.summary = {
      wave: this.wave,
      livesLost: Math.min(w.leakedLives, START_LIVES),
      leakedUnits: w.leakedUnits,
      kills: w.kills,
      totalUnits: w.totalUnits,
      bounty,
      leakGold,
      healed: Math.round(w.healed),
      packs: this.lastPacks,
    };
    if (this.lives > 0) this.owner('defender').wavesSurvived++;
    this.votes = [false, false];
    this.phase = 'waveSummary';
    this.touch();
  }

  /** A player clicked continue. Online, both have to. */
  voteContinue(index: 0 | 1) {
    if (this.mirror) return;
    if (this.mode === 'online') {
      this.votes[index] = true;
      this.touch();
      if (!(this.votes[0] && this.votes[1])) return;
    }
    this.votes = [false, false];
    if (this.phase === 'matchOver') this.start(this.mode, Date.now() % 100000, this.viewerIndex);
    else this.continueFromSummary();
  }

  continueFromSummary() {
    if (this.phase === 'waveSummary') {
      if (this.lives <= 0 || this.wave >= WAVES_PER_HALF) this.endHalf();
      else this.nextWave();
    } else if (this.phase === 'halfSummary') {
      if (this.half === 0) this.startHalf(1);
      else { this.phase = 'matchOver'; this.touch(); }
    }
  }

  private endHalf() {
    this.owner('defender').livesLost = START_LIVES - Math.max(0, this.lives);
    this.votes = [false, false];
    this.phase = 'halfSummary';
    this.touch();
  }

  /** Index of the winner, or null for a draw. */
  winner(): 0 | 1 | null {
    const [a, b] = this.players;
    if (a.livesLost !== b.livesLost) return a.livesLost < b.livesLost ? 0 : 1;
    if (a.wavesSurvived !== b.wavesSurvived) return a.wavesSurvived > b.wavesSurvived ? 0 : 1;
    return null;
  }

  /** Advance timers and the wave. dt in seconds. */
  tick(dt: number) {
    if (this.phase === 'plan') {
      const someoneHuman = this.simultaneous
        ? (['defender', 'attacker'] as Role[]).some((r) => !this.ready[r] && !this.owner(r).isBot)
        : !this.owner(this.planRole).isBot;
      if (!someoneHuman) return;
      this.planTimer = Math.max(0, this.planTimer - dt);
      if (this.planTimer <= 0 && !this.mirror) {
        if (this.simultaneous) this.startWave();
        else this.setReady(this.planRole);
      }
    } else if (this.phase === 'wave' && this.world) {
      const STEP = 1 / 60;
      this.acc += Math.min(dt, 2) * this.speed; // up to 2 s of catch-up when the tab was in the background
      while (this.acc >= STEP && this.phase === 'wave' && !this.world.done) {
        this.acc -= STEP;
        this.stepWorld(STEP);
      }
    }
  }

  /** Run the current wave to completion instantly (tests, bot-vs-bot tuning). */
  fastForwardWave() {
    while (this.phase === 'wave' && this.world && !this.world.done) this.stepWorld(1 / 60);
  }

  private stepWorld(dt: number) {
    const w = this.world!;
    const before = w.leakedLives;
    step(w, dt);
    const lost = w.leakedLives - before;
    // An online guest only draws the wave: lives and the result come from the host.
    if (this.mirror) return;
    if (lost > 0) { this.lives = Math.max(0, this.lives - lost); this.touch(); }
    if (this.lives <= 0) { w.done = true; this.finishWave(); return; }
    if (w.done) this.finishWave();
  }

  // ---- defender actions -------------------------------------------------

  canBuild(spot: number, id: CardId): boolean {
    return this.canAct('defender') && !this.towers[spot] && this.defGold >= CARDS[id].tower.cost;
  }

  build(spot: number, id: CardId): boolean {
    if (!this.canBuild(spot, id)) return false;
    const cost = CARDS[id].tower.cost;
    this.defGold -= cost;
    this.towers[spot] = { spot, cardId: id, level: 1, spent: cost };
    this.touch();
    return true;
  }

  canUpgrade(spot: number): boolean {
    const t = this.towers[spot];
    if (!t || !this.canAct('defender') || t.level >= MAX_LEVEL) return false;
    const cost = upgradeCost(t.cardId, t.level);
    return cost !== null && this.defGold >= cost;
  }

  upgrade(spot: number): boolean {
    if (!this.canUpgrade(spot)) return false;
    const t = this.towers[spot]!;
    const cost = upgradeCost(t.cardId, t.level)!;
    this.defGold -= cost;
    t.level++;
    t.spent += cost;
    this.touch();
    return true;
  }

  sellValue(spot: number): number {
    const t = this.towers[spot];
    return t ? Math.floor(t.spent * SELL_REFUND) : 0;
  }

  sell(spot: number): boolean {
    if (!this.canAct('defender') || !this.towers[spot]) return false;
    this.defGold += this.sellValue(spot);
    this.towers[spot] = null;
    this.touch();
    return true;
  }

  // ---- attacker actions -------------------------------------------------

  canAddPack(id: CardId): boolean {
    return this.canAct('attacker') && this.atkGold >= CARDS[id].creature.cost;
  }

  addPack(id: CardId): boolean {
    if (!this.canAddPack(id)) return false;
    this.atkGold -= CARDS[id].creature.cost;
    this.queue.push(id);
    this.touch();
    return true;
  }

  removePack(index: number) {
    if (!this.canAct('attacker')) return;
    const [id] = this.queue.splice(index, 1);
    if (id) { this.atkGold += CARDS[id].creature.cost; this.touch(); }
  }

  movePack(index: number, dir: -1 | 1) {
    if (!this.canAct('attacker')) return;
    const j = index + dir;
    if (j < 0 || j >= this.queue.length) return;
    [this.queue[index], this.queue[j]] = [this.queue[j], this.queue[index]];
    this.touch();
  }

  setSpeed(s: number) {
    if (![1, 2, 3].includes(s)) return;
    this.speed = s;
    this.touch();
  }

  backToMenu() { this.phase = 'menu'; this.world = null; this.mirror = false; this.touch(); }

  touch() { this.version++; this.onChange?.(); }
}

function makePlayer(index: 0 | 1, isBot: boolean): Player {
  return { index, name: `Player ${index + 1}`, isBot, livesLost: 0, wavesSurvived: 0 };
}
