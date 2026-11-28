import Phaser from 'phaser';
import { CARDS, towerRange, type CardId } from '../config/cards';
import { HEIGHT, PATH, ROAD_WIDTH, SPOTS, SPOT_RADIUS, WIDTH } from '../config/map';
import type { Match } from '../sim/match';
import { posAt } from '../sim/path';
import type { Creature, Fx } from '../sim/world';
import type { Hud } from '../ui/hud';
import { ui } from '../ui/state';

const COL = {
  ground: 0x22262d,
  groundDot: 0x2a2f37,
  roadEdge: 0x4a505b,
  road: 0x3a3f48,
  spot: 0x7d8695,
  spotHover: 0xc8d0dc,
  select: 0x4fd1c5,
  hp: 0x5fd38a,
  hpBack: 0x14161a,
  shield: 0xe8eef7,
  danger: 0xf06a5a,
  text: '#e6e9ee',
  textDim: '#9aa3b2',
};

interface LiveFx { fx: Fx; age: number }

export class GameScene extends Phaser.Scene {
  private dyn!: Phaser.GameObjects.Graphics;
  private fxG!: Phaser.GameObjects.Graphics;
  private spotLabels: Phaser.GameObjects.Text[] = [];
  private livesText!: Phaser.GameObjects.Text;
  private fxList: LiveFx[] = [];
  private leakFlash = 0;

  constructor(private match: Match, private hud: Hud, private advance: () => void) {
    super('game');
  }

  create() {
    this.drawStatic();
    this.dyn = this.add.graphics();
    this.fxG = this.add.graphics();
    for (let i = 0; i < SPOTS.length; i++) {
      const t = this.add.text(SPOTS[i].x, SPOTS[i].y - 1, '', {
        fontFamily: 'Inter, system-ui, sans-serif', fontSize: '15px', fontStyle: '700', color: '#101216', resolution: 2,
      }).setOrigin(0.5);
      this.spotLabels.push(t);
    }
    this.livesText = this.add.text(WIDTH - 12, 540, '', {
      fontFamily: 'Inter, system-ui, sans-serif', fontSize: '14px', color: COL.text, resolution: 2,
    }).setOrigin(1, 0);

    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const s = this.spotAt(p.worldX, p.worldY);
      if (s !== ui.hoverSpot) { ui.hoverSpot = s; }
      this.input.setDefaultCursor(s !== null && this.canSelect() ? 'pointer' : 'default');
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.canSelect()) return;
      ui.selectedSpot = this.spotAt(p.worldX, p.worldY);
      this.match.touch();
    });
  }

  private canSelect() {
    const m = this.match;
    return m.phase === 'plan' && m.viewerIsHuman() && m.viewerRole() === 'defender' && m.canAct('defender');
  }

  private spotAt(x: number, y: number): number | null {
    for (let i = 0; i < SPOTS.length; i++) {
      if (Math.hypot(SPOTS[i].x - x, SPOTS[i].y - y) <= SPOT_RADIUS + 6) return i;
    }
    return null;
  }

  private drawStatic() {
    const g = this.add.graphics();
    g.fillStyle(COL.ground).fillRect(0, 0, WIDTH, HEIGHT);
    g.fillStyle(COL.groundDot);
    for (let x = 20; x < WIDTH; x += 40) for (let y = 20; y < HEIGHT; y += 40) g.fillRect(x, y, 2, 2);

    const road = (w: number, color: number) => {
      g.lineStyle(w, color);
      g.beginPath();
      g.moveTo(PATH[0].x, PATH[0].y);
      for (const p of PATH.slice(1)) g.lineTo(p.x, p.y);
      g.strokePath();
      for (const p of PATH) g.fillStyle(color).fillRect(p.x - w / 2, p.y - w / 2, w, w);
    };
    road(ROAD_WIDTH + 6, COL.roadEdge);
    road(ROAD_WIDTH, COL.road);

    // Direction chevrons along the road.
    g.lineStyle(2, COL.roadEdge, 1);
    for (let d = 60; d < 2600; d += 120) {
      const p = posAt(d);
      const nx = -p.dy, ny = p.dx;
      g.beginPath();
      g.moveTo(p.x - p.dx * 6 + nx * 7, p.y - p.dy * 6 + ny * 7);
      g.lineTo(p.x + p.dx * 4, p.y + p.dy * 4);
      g.lineTo(p.x - p.dx * 6 - nx * 7, p.y - p.dy * 6 - ny * 7);
      g.strokePath();
    }

    const label = (x: number, y: number, s: string, originX: number) =>
      this.add.text(x, y, s, { fontFamily: 'Inter, system-ui, sans-serif', fontSize: '13px', color: COL.textDim, resolution: 2 }).setOrigin(originX, 0.5);
    label(10, 60, 'Spawn', 0);
    label(WIDTH - 10, 455, 'Gate', 1);
    g.fillStyle(COL.danger, 0.25).fillRect(WIDTH - 14, 500 - ROAD_WIDTH / 2, 14, ROAD_WIDTH);
  }

  update(_time: number, delta: number) {
    const m = this.match;
    this.advance();
    if (m.world) {
      for (const fx of m.world.fx) {
        if (fx.kind === 'leak') this.leakFlash = 0.5;
        else this.fxList.push({ fx, age: 0 });
      }
      m.world.fx.length = 0;
    }
    this.hud.frame();
    this.draw(delta / 1000);
  }

  private draw(dt: number) {
    const m = this.match;
    const g = this.dyn;
    g.clear();
    const hidden = m.phase === 'menu' || m.phase === 'handoff';
    const attackerView = m.phase === 'plan' && m.viewerIsHuman() && m.viewerRole() === 'attacker';
    const defenderView = this.canSelect();

    this.livesText.setText(hidden ? '' : `Lives ${m.lives}`);

    // Spots and towers.
    for (let i = 0; i < SPOTS.length; i++) {
      const s = SPOTS[i];
      const label = this.spotLabels[i];
      label.setText('');
      if (hidden) continue;

      let shown: { cardId: CardId; level: number } | 'unknown' | null = null;
      if (attackerView) {
        shown = m.intel[i] ?? (m.towers[i] ? 'unknown' : null);
      } else {
        const t = m.towers[i];
        shown = t ? { cardId: t.cardId, level: t.level } : null;
      }

      const hover = defenderView && ui.hoverSpot === i;
      const selected = defenderView && ui.selectedSpot === i;

      if (shown === null) {
        g.lineStyle(2, hover ? COL.spotHover : COL.spot, hover ? 1 : 0.7);
        for (let a = 0; a < 12; a++) {
          const a0 = (a / 12) * Math.PI * 2;
          g.beginPath();
          g.arc(s.x, s.y, SPOT_RADIUS - 4, a0, a0 + Math.PI / 12);
          g.strokePath();
        }
      } else if (shown === 'unknown') {
        g.fillStyle(0x4a505b).fillRoundedRect(s.x - 18, s.y - 18, 36, 36, 6);
        label.setText('?').setColor(COL.text);
      } else {
        const card = CARDS[shown.cardId];
        const tower = card.tower;
        if (tower.aura && !hidden) {
          g.fillStyle(card.color, 0.06).fillCircle(s.x, s.y, towerRange(shown.cardId, shown.level));
          g.lineStyle(1, card.color, 0.25).strokeCircle(s.x, s.y, towerRange(shown.cardId, shown.level));
        }
        g.fillStyle(card.color, attackerView ? 0.75 : 1).fillRoundedRect(s.x - 18, s.y - 18, 36, 36, 6);
        g.lineStyle(2, 0x101216, 0.6).strokeRoundedRect(s.x - 18, s.y - 18, 36, 36, 6);
        if (!tower.hitsAir && !tower.aura) {
          // Small bar under ground-only towers.
          g.fillStyle(0x101216, 0.5).fillRect(s.x - 12, s.y + 10, 24, 3);
        }
        label.setText(tower.abbr).setColor('#101216');
        for (let l = 0; l < 3; l++) {
          const px = s.x - 10 + l * 10, py = s.y + 27;
          if (l < shown.level) g.fillStyle(0xe6e9ee).fillCircle(px, py, 3.5);
          else g.lineStyle(1.5, 0x7d8695).strokeCircle(px, py, 3.5);
        }
      }

      if (selected) {
        g.lineStyle(3, COL.select).strokeCircle(s.x, s.y, SPOT_RADIUS + 6);
        const t = m.towers[i];
        const rangeCard = t?.cardId ?? ui.previewCard;
        if (rangeCard) {
          const r = towerRange(rangeCard, t?.level ?? 1);
          g.fillStyle(COL.select, 0.07).fillCircle(s.x, s.y, r);
          g.lineStyle(1.5, COL.select, 0.6).strokeCircle(s.x, s.y, r);
        }
      } else if (hover) {
        g.lineStyle(2, COL.spotHover, 0.8).strokeCircle(s.x, s.y, SPOT_RADIUS + 6);
      }
    }

    // Creatures.
    if (m.phase === 'wave' && m.world) {
      const list = [...m.world.creatures].sort((a, b) => Number(a.flying) - Number(b.flying));
      // Mender tethers: a thin line to the creature it is escorting.
      const byId = new Map(list.map((c) => [c.id, c]));
      for (const c of list) {
        const lead = c.escort !== null ? byId.get(c.escort) : undefined;
        if (!lead) continue;
        const a = this.screenPos(c), b = this.screenPos(lead);
        g.lineStyle(1.5, CARDS.grove.color, 0.45).lineBetween(a.x, a.y, b.x, b.y);
      }
      for (const c of list) this.drawCreature(g, c);
    }

    this.drawFx(dt);
  }

  private screenPos(c: Creature) {
    const p = posAt(c.dist);
    return { x: p.x - p.dy * c.lane, y: p.y + p.dx * c.lane - (c.flying ? 14 : 0) };
  }

  private drawCreature(g: Phaser.GameObjects.Graphics, c: Creature) {
    const p = posAt(c.dist);
    const x = p.x - p.dy * c.lane;
    let y = p.y + p.dx * c.lane;
    const card = CARDS[c.cardId];
    const col = card.color;
    const slowed = this.match.world!.time < c.slowUntil;

    if (c.flying) {
      g.fillStyle(0x000000, 0.35).fillEllipse(x, y + 4, 16, 6);
      y -= 14;
    }

    let size = 8;
    g.fillStyle(col);
    g.lineStyle(2, 0x101216, 0.8);
    switch (c.cardId) {
      case 'hive':
        size = 5;
        g.fillCircle(x, y, size).strokeCircle(x, y, size);
        break;
      case 'ironhide':
        size = 12;
        g.fillRect(x - size, y - size, size * 2, size * 2).strokeRect(x - size, y - size, size * 2, size * 2);
        break;
      case 'skyward': {
        size = 10;
        const pts = [new Phaser.Math.Vector2(x, y - size), new Phaser.Math.Vector2(x + size, y + size * 0.8), new Phaser.Math.Vector2(x - size, y + size * 0.8)];
        g.fillPoints(pts, true).strokePoints(pts, true);
        break;
      }
      case 'grove':
        size = 9;
        g.fillStyle(col, 0.08).fillCircle(x, y, CARDS.grove.creature.heal!.radius);
        g.fillStyle(col).fillCircle(x, y, size).strokeCircle(x, y, size);
        g.fillStyle(0x101216).fillRect(x - 5, y - 1.5, 10, 3).fillRect(x - 1.5, y - 5, 3, 10);
        break;
      case 'fracture': {
        size = c.mini ? 6 : 11;
        const pts = Array.from({ length: 6 }, (_, k) => new Phaser.Math.Vector2(x + Math.cos(k * Math.PI / 3) * size, y + Math.sin(k * Math.PI / 3) * size));
        g.fillPoints(pts, true).strokePoints(pts, true);
        break;
      }
      case 'bastion':
        size = 11;
        g.fillCircle(x, y, size).strokeCircle(x, y, size);
        if (c.shield > 0) {
          g.lineStyle(3, COL.shield, 0.9);
          g.beginPath();
          g.arc(x, y, size + 5, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * c.shield) / c.maxShield);
          g.strokePath();
        }
        break;
    }
    if (slowed) g.lineStyle(2, 0xbfe8ff, 0.9).strokeCircle(x, y, size + 3);
    // Green plus while being healed.
    if (this.match.world!.time - c.healedAt < 0.15) {
      const hx = x + size + 4, hy = y - size - 2;
      g.fillStyle(CARDS.grove.color).fillRect(hx - 4, hy - 1.5, 8, 3).fillRect(hx - 1.5, hy - 4, 3, 8);
    }

    if (c.hp < c.maxHp) {
      const w = Math.max(14, size * 2);
      g.fillStyle(COL.hpBack).fillRect(x - w / 2, y - size - 8, w, 4);
      g.fillStyle(COL.hp).fillRect(x - w / 2, y - size - 8, (w * Math.max(0, c.hp)) / c.maxHp, 4);
    }
  }

  private drawFx(dt: number) {
    const g = this.fxG;
    g.clear();
    const keep: LiveFx[] = [];
    for (const f of this.fxList) {
      f.age += dt * Math.max(1, this.match.speed * 0.7);
      const fx = f.fx;
      let life = 0.12;
      if (fx.kind === 'shot') {
        const col = CARDS[fx.cardId].color;
        const thick = fx.cardId === 'hive' ? 3 : fx.cardId === 'fracture' ? 1.5 : 2;
        g.lineStyle(thick, col, 1 - f.age / life).lineBetween(fx.x1, fx.y1, fx.x2, fx.y2);
      } else if (fx.kind === 'splash') {
        life = 0.25;
        g.lineStyle(2, CARDS.ironhide.color, 1 - f.age / life).strokeCircle(fx.x, fx.y, fx.r * (0.4 + f.age / life * 0.6));
      } else if (fx.kind === 'block') {
        life = 0.15;
        g.lineStyle(2, COL.shield, 1 - f.age / life).strokeCircle(fx.x, fx.y, 18);
      } else if (fx.kind === 'death') {
        life = 0.3;
        g.lineStyle(2, CARDS[fx.cardId].color, 1 - f.age / life).strokeCircle(fx.x, fx.y, 6 + 16 * (f.age / life));
      }
      if (f.age < life) keep.push(f);
    }
    this.fxList = keep;

    if (this.leakFlash > 0) {
      this.leakFlash -= dt;
      g.fillStyle(COL.danger, Math.max(0, this.leakFlash) * 0.8).fillRect(WIDTH - 40, 500 - ROAD_WIDTH, 40, ROAD_WIDTH * 2);
      g.lineStyle(6, COL.danger, Math.max(0, this.leakFlash) * 0.6).strokeRect(3, 3, WIDTH - 6, HEIGHT - 6);
    }
  }
}
