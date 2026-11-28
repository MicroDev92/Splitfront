// DOM side of the game: top bar, side panel and the full-stage overlays.
import { CARDS, CARD_ORDER, LEVEL_DMG, MAX_LEVEL, towerRange, upgradeCost, type CardId } from '../config/cards';
import { ATTACKER_INCOME, DEFENDER_INCOME, START_LIVES, WAVES_PER_HALF } from '../config/rules';
import type { Match, Player, Role } from '../sim/match';
import type { Session } from '../net/session';
import { normalizeCode } from '../net/net';
import { creatureGlyph, towerGlyph } from './glyphs';
import { ui } from './state';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

function speedLabel(s: number) {
  return s < 75 ? 'slow' : s < 100 ? 'medium' : 'fast';
}

function towerStats(id: CardId, level = 1): string {
  const t = CARDS[id].tower;
  if (t.aura) return `+${Math.round(t.aura.dmgBonus[level - 1] * 100)}% damage to towers within ${Math.round(towerRange(id, level))}`;
  const dmg = Math.round(t.damage * LEVEL_DMG[level - 1]);
  const tags = [t.hitsAir ? 'hits air' : 'ground only'];
  if (t.pierce) tags.push('ignores armor');
  if (t.splash) tags.push('splash');
  if (t.slow) tags.push('slows');
  if (t.airMult) tags.push(`x${t.airMult} vs air`);
  return `${dmg} dmg, ${t.rate}/s, range ${Math.round(towerRange(id, level))}. ${cap(tags.join(', '))}.`;
}

function creatureStats(id: CardId): string {
  const c = CARDS[id].creature;
  const tags: string[] = [];
  if (c.flying) tags.push('flying');
  if (c.armor) tags.push(`armor ${c.armor}`);
  if (c.heal) tags.push('heals others');
  if (c.split) tags.push(`splits into ${c.split.count}`);
  if (c.shieldHits) tags.push(`shield ${c.shieldHits} hits`);
  tags.push(`${c.lives} ${c.lives === 1 ? 'life' : 'lives'} each`);
  return `${c.count} x ${c.hp} hp, ${speedLabel(c.speed)}. ${cap(tags.join(', '))}.`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));

export class Hud {
  private seen = -1;
  private autoTimer = 0;
  private lastPhase = '';

  constructor(private m: Match, private session: Session) {
    document.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('click', (e) => this.onClick(e));
    document.addEventListener('submit', (e) => this.onSubmit(e as SubmitEvent));
    document.addEventListener('mouseover', (e) => this.onHover(e, true));
    document.addEventListener('mouseout', (e) => this.onHover(e, false));
  }

  /** Called every animation frame by the scene. */
  frame() {
    const m = this.m;
    this.session.frame();
    if (m.version !== this.seen) {
      this.seen = m.version;
      this.render();
    }
    const timer = document.getElementById('timer');
    if (timer && m.phase === 'plan') {
      const s = Math.ceil(m.planTimer);
      timer.textContent = `0:${String(s).padStart(2, '0')}`;
      timer.classList.toggle('urgent', s <= 5);
    }
    const left = document.getElementById('left');
    if (left && m.world) {
      const w = m.world;
      left.textContent = `${w.creatures.length + (w.schedule.length - w.nextSpawn)}`;
      document.getElementById('kills')!.textContent = `${w.kills}`;
      document.getElementById('leaked')!.textContent = `${w.leakedUnits}`;
      const healed = document.getElementById('healed');
      if (healed) healed.textContent = `${Math.round(w.healed)}`;
    }
    // Bot-vs-bot watches itself.
    if (m.mode === 'botbot' && (m.phase === 'waveSummary' || m.phase === 'halfSummary')) {
      this.autoTimer += 1 / 60;
      if (this.autoTimer > 2) { this.autoTimer = 0; m.voteContinue(0); }
    }
  }

  /** Name as seen from this screen. Online, the two sides are You and Opponent. */
  private nm(p: Player): string {
    if (this.m.mode === 'online') return p.index === this.m.viewerIndex ? 'You' : 'Opponent';
    return p.name;
  }

  /** The role this screen can plan for right now, if any. */
  private planningRole(): Role | null {
    const m = this.m;
    const role = m.viewerRole();
    return m.phase === 'plan' && role && m.viewerIsHuman() && m.canAct(role) ? role : null;
  }

  private votedHere(): boolean {
    const m = this.m;
    return m.mode === 'online' && m.viewerIndex !== null && m.votes[m.viewerIndex];
  }

  private continueButton(label: string): string {
    if (this.votedHere()) return `<button class="btn-primary" disabled>Waiting for your opponent</button>`;
    return `<button class="btn-primary" data-action="continue">${label} <kbd>Enter</kbd></button>`;
  }

  private render() {
    if (this.m.phase !== this.lastPhase) {
      if (this.lastPhase === 'plan') { ui.selectedSpot = null; ui.previewCard = null; }
      this.lastPhase = this.m.phase;
    }
    this.renderTopbar();
    this.renderPanel();
    this.renderOverlay();
  }

  // ---- top bar ----------------------------------------------------------

  private renderTopbar() {
    const m = this.m;
    const bar = $('#topbar');
    if (m.phase === 'menu') { bar.innerHTML = '<span class="brand">Splitfront</span>'; return; }
    const def = m.owner('defender'), atk = m.owner('attacker');
    const timer = m.phase === 'plan' ? '<span class="chip timer" id="timer"></span>' : '';
    const online = m.mode === 'online' ? '<span class="chip">Online</span>' : '';
    bar.innerHTML = `
      <span class="brand">Splitfront</span>
      <span class="chip">Half ${m.half + 1} of 2</span>
      <span class="chip">Wave ${m.wave} of ${WAVES_PER_HALF}</span>
      <span class="chip">Defending: <b>${esc(this.nm(def))}</b></span>
      <span class="chip">Attacking: <b>${esc(this.nm(atk))}</b></span>
      ${online}
      <span class="chip ${m.lives <= 5 ? 'warn' : ''}">Lives <b>${m.lives}</b> of ${START_LIVES}</span>
      <span class="spacer"></span>
      ${timer}`;
  }

  // ---- side panel -------------------------------------------------------

  private renderPanel() {
    const m = this.m;
    const p = $('#panel');
    const planning = this.planningRole();
    const role = m.viewerRole();
    if (planning) {
      p.innerHTML = planning === 'defender' ? this.defenderPanel() : this.attackerPanel();
    } else if (m.phase === 'plan' && role && m.viewerIsHuman()) {
      p.innerHTML = this.waitingPanel(role);
    } else if (m.phase === 'wave' || m.phase === 'waveSummary') {
      p.innerHTML = this.wavePanel();
    } else if (m.phase === 'menu') {
      p.innerHTML = this.cardsReference();
    } else {
      p.innerHTML = '';
    }
  }

  private cardHtml(id: CardId, side: 'tower' | 'creature' | 'both', action: string, enabled: boolean, key: number): string {
    const c = CARDS[id];
    const t = c.tower, cr = c.creature;
    const towerHalf = `
      <div class="half ${side !== 'creature' ? 'active' : 'other'}">
        ${towerGlyph(id)}
        <div class="half-body">
          <div class="half-head"><span class="half-name">${t.name}</span><span class="cost">${t.cost}g</span></div>
          ${side !== 'creature' ? `<div class="stats">${towerStats(id)}</div><div class="blurb">${t.blurb}</div>` : '<div class="stats">Tower side</div>'}
        </div>
      </div>`;
    const creatureHalf = `
      <div class="half ${side !== 'tower' ? 'active' : 'other'}">
        ${creatureGlyph(id)}
        <div class="half-body">
          <div class="half-head"><span class="half-name">${cr.name}</span><span class="cost">${cr.cost}g</span></div>
          ${side !== 'tower' ? `<div class="stats">${creatureStats(id)}</div><div class="blurb">${cr.blurb}</div>` : '<div class="stats">Creature side</div>'}
        </div>
      </div>`;
    return `
      <button class="card" data-action="${action}" data-card="${id}" ${enabled ? '' : 'disabled'}
        aria-label="${side === 'creature' ? cr.name : t.name}, ${side === 'creature' ? cr.cost : t.cost} gold">
        <span class="card-top"><span class="card-name">${c.name}</span><kbd>${key}</kbd></span>
        ${side === 'creature' ? creatureHalf + towerHalf : towerHalf + creatureHalf}
      </button>`;
  }

  private defenderPanel(): string {
    const m = this.m;
    const spot = ui.selectedSpot;
    const tower = spot !== null ? m.towers[spot] : null;
    let body = '';
    if (spot === null) {
      body = `<p class="hint">Click a spot on the map, then pick a tower for it.</p>`
        + CARD_ORDER.map((id, i) => this.cardHtml(id, 'tower', 'build', false, i + 1)).join('');
    } else if (!tower) {
      body = `<p class="hint">Spot ${spot + 1} selected. Pick a tower. Hover a card to preview its range.</p>`
        + CARD_ORDER.map((id, i) => this.cardHtml(id, 'tower', 'build', m.canBuild(spot, id), i + 1)).join('');
    } else {
      const c = CARDS[tower.cardId];
      const up = upgradeCost(tower.cardId, tower.level);
      body = `
        <div class="tower-box">
          <div class="half active">${towerGlyph(tower.cardId)}
            <div class="half-body">
              <div class="half-head"><span class="half-name">${c.tower.name}</span><span class="dim">Level ${tower.level} of ${MAX_LEVEL}</span></div>
              <div class="stats">${towerStats(tower.cardId, tower.level)}</div>
              ${tower.level < MAX_LEVEL ? `<div class="stats dim">Next level: ${towerStats(tower.cardId, tower.level + 1)}</div>` : ''}
            </div>
          </div>
          <div class="row">
            <button class="btn-primary" data-action="upgrade" ${m.canUpgrade(spot) ? '' : 'disabled'}>
              ${up === null ? 'Max level' : `Upgrade for ${up}g`} <kbd>U</kbd></button>
            <button class="btn-plain" data-action="sell">Sell for ${m.sellValue(spot)}g</button>
          </div>
        </div>
        <p class="hint">Press Esc or click empty ground to pick another spot.</p>`;
    }
    return `
      <div class="panel-head">
        <h2>${esc(this.nm(m.owner('defender')))}, build your defense</h2>
        <div class="gold">Gold <b>${m.defGold}</b></div>
      </div>
      ${body}
      <button class="btn-primary wide" data-action="done">${m.simultaneous ? 'Lock in' : 'Done'} <kbd>Enter</kbd></button>`;
  }

  private waitingPanel(role: Role): string {
    const m = this.m;
    const mine = m.queue.length
      ? `<ol class="queue readonly">${m.queue.map((id) => `<li>${creatureGlyph(id)}<span class="q-name">${CARDS[id].creature.name}</span></li>`).join('')}</ol>`
      : '<p class="empty">You are sending nothing this wave.</p>';
    return `
      <div class="panel-head"><h2>Locked in</h2></div>
      <p class="hint">Waiting for ${m.mode === 'online' ? 'your opponent' : 'the other side'}. The wave starts when both of you are ready or the timer runs out.</p>
      ${role === 'attacker' ? `<h3>Your wave</h3>${mine}` : ''}`;
  }

  private attackerPanel(): string {
    const m = this.m;
    const queue = m.queue.length === 0
      ? `<p class="empty">No packs yet. Click a creature card to add it to the wave.</p>`
      : `<ol class="queue">${m.queue.map((id, i) => `
          <li>${creatureGlyph(id)}<span class="q-name">${CARDS[id].creature.name}</span>
            <span class="q-actions">
              <button class="icon" data-action="up" data-index="${i}" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>&#9650;</button>
              <button class="icon" data-action="down" data-index="${i}" aria-label="Move down" ${i === m.queue.length - 1 ? 'disabled' : ''}>&#9660;</button>
              <button class="icon" data-action="remove" data-index="${i}" aria-label="Remove">&#10005;</button>
            </span></li>`).join('')}</ol>`;
    return `
      <div class="panel-head">
        <h2>${esc(this.nm(m.owner('attacker')))}, plan your wave</h2>
        <div class="gold">Gold <b>${m.atkGold}</b></div>
      </div>
      <h3>Wave order <span class="dim">(first in the list spawns first)</span></h3>
      ${queue}
      <p class="hint">The map shows towers as they stood when this round began. <b>?</b> means something was built there this round.</p>
      ${CARD_ORDER.map((id, i) => this.cardHtml(id, 'creature', 'add', m.canAddPack(id), i + 1)).join('')}
      <button class="btn-primary wide" data-action="done">${m.simultaneous ? 'Lock in wave' : 'Send wave'} <kbd>Enter</kbd></button>`;
  }

  private wavePanel(): string {
    const m = this.m;
    const w = m.world;
    const speeds = [1, 2, 3].map((s) =>
      `<button class="seg ${m.speed === s ? 'on' : ''}" data-action="speed" data-speed="${s}" aria-pressed="${m.speed === s}">${s}x</button>`).join('');
    const packs = m.lastPacks.length === 0
      ? '<p class="empty">The attacker sent nothing this wave.</p>'
      : `<ol class="queue readonly">${m.lastPacks.map((id) => `<li>${creatureGlyph(id)}<span class="q-name">${CARDS[id].creature.name}</span><span class="dim">${CARDS[id].creature.count}x</span></li>`).join('')}</ol>`;
    return `
      <div class="panel-head"><h2>Wave ${m.wave} ${m.phase === 'wave' ? 'running' : 'done'}</h2></div>
      <div class="statgrid">
        <div><span class="dim">Creatures left</span><b id="left">0</b></div>
        <div><span class="dim">Kills</span><b id="kills">${w?.kills ?? 0}</b></div>
        <div><span class="dim">Reached the gate</span><b id="leaked">${w?.leakedUnits ?? 0}</b></div>
        <div><span class="dim">Lives</span><b>${m.lives}</b></div>
      </div>
      ${m.lastPacks.includes('grove') ? `<p class="hint">Healed so far: <b id="healed">0</b> hp</p>` : ''}
      <h3>Speed</h3><div class="segs" role="group" aria-label="Wave speed">${speeds}</div>
      <h3>What the attacker sent</h3>${packs}`;
  }

  private cardsReference(): string {
    return `<div class="panel-head"><h2>The six cards</h2></div>
      <p class="hint">Each card has a tower half and a creature half. Defenders use the tower, attackers use the creature.</p>
      ${CARD_ORDER.map((id, i) => this.cardHtml(id, 'both', 'none', true, i + 1).replace('<button', '<div').replace('</button>', '</div>').replace(/<kbd>\d<\/kbd>/, '')).join('')}`;
  }

  // ---- overlays ---------------------------------------------------------

  private renderOverlay() {
    const m = this.m;
    const o = $('#overlay');
    let html = '';
    let solid = false;
    const lobby = this.session.lobby;
    if (lobby.kind === 'left') { html = this.leftHtml(lobby.message); solid = true; }
    else switch (m.phase) {
      case 'menu': html = lobby.kind === 'none' ? this.menuHtml() : this.lobbyHtml(); solid = true; break;
      case 'handoff': html = this.handoffHtml(); solid = true; break;
      case 'waveSummary': html = this.waveSummaryHtml(); break;
      case 'halfSummary': html = this.halfSummaryHtml(); solid = true; break;
      case 'matchOver': html = this.matchOverHtml(); solid = true; break;
    }
    o.hidden = html === '';
    o.classList.toggle('solid', solid);
    o.innerHTML = html ? `<div class="dialog" role="dialog" aria-modal="true">${html}</div>` : '';
    const focus = o.querySelector<HTMLElement>('.btn-primary:not(:disabled)');
    if (focus) focus.focus();
  }

  private menuHtml(): string {
    return `
      <h1>Splitfront</h1>
      <p class="lede">Tower defense where a person designs the waves you have to survive.</p>
      <ul class="rules">
        <li>Each round, the defender builds and upgrades towers on fixed spots while the attacker buys creature packs and puts them in order. Both get 30 seconds.</li>
        <li>The attacker sees towers as they stood when the round began, not what is being built right now.</li>
        <li>The wave runs. Kills pay the defender, creatures reaching the gate pay the attacker.</li>
        <li>After ${WAVES_PER_HALF} waves you swap roles. Whoever lost fewer lives while defending wins.</li>
      </ul>
      <h3>Play online with a friend</h3>
      <div class="row">
        <button class="btn-primary" data-action="host-online">Create a game</button>
        <form class="join" data-form="join">
          <label class="sr-only" for="join-code">Game code</label>
          <input id="join-code" name="code" placeholder="Game code" maxlength="5" autocomplete="off" spellcheck="false" />
          <button class="btn-plain" type="submit">Join</button>
        </form>
      </div>
      <h3>On this computer</h3>
      <div class="row">
        <button class="btn-plain" data-action="start-bot">Play against a bot</button>
        <button class="btn-plain" data-action="start-hotseat">Two players, one screen</button>
      </div>`;
  }

  private lobbyHtml(): string {
    const lobby = this.session.lobby;
    if (lobby.kind === 'hosting') {
      if (!lobby.code) return `<h2>Creating a game</h2><p class="dim">Connecting to the matchmaking server.</p>
        <button class="btn-plain" data-action="cancel-online">Cancel</button>`;
      const link = `${location.origin}${location.pathname}?join=${lobby.code}`;
      return `
        <p class="eyebrow">Waiting for your opponent</p>
        <h1 class="code">${lobby.code}</h1>
        <p class="lede">Send this link to your friend. The game starts as soon as they open it.</p>
        <div class="linkbox"><input readonly value="${esc(link)}" aria-label="Invite link" /><button class="btn-primary" data-action="copy-link" data-link="${esc(link)}">Copy link</button></div>
        <p class="dim small">Or they can enter the code on the start screen. Keep this tab open.</p>
        <button class="btn-plain" data-action="cancel-online">Cancel</button>`;
    }
    if (lobby.kind === 'joining') {
      return `<h2>Joining game ${esc(lobby.code)}</h2><p class="dim">Connecting to your friend.</p>
        <button class="btn-plain" data-action="cancel-online">Cancel</button>`;
    }
    if (lobby.kind === 'error') {
      return `<h2>Could not connect</h2><p class="lede">${esc(lobby.message)}</p>
        <button class="btn-primary" data-action="cancel-online">Back</button>`;
    }
    return '';
  }

  private leftHtml(message: string): string {
    return `<h2>Game over</h2><p class="lede">${esc(message)}</p>
      <button class="btn-primary" data-action="cancel-online">Main menu</button>`;
  }

  private handoffHtml(): string {
    const m = this.m;
    const role = m.planRole;
    const p = this.nm(m.owner(role)), other = this.nm(m.owner(role === 'defender' ? 'attacker' : 'defender'));
    return `
      <p class="eyebrow">Wave ${m.wave} of ${WAVES_PER_HALF}, half ${m.half + 1}</p>
      <h1>Pass to ${esc(p)}</h1>
      <p class="lede">${esc(p)} ${role === 'defender' ? 'builds the defense' : 'plans the wave'} this round. ${esc(other)}, look away.</p>
      <button class="btn-primary" data-action="handoff">I'm ${esc(p)}, start my 30 seconds <kbd>Enter</kbd></button>`;
  }

  private waveSummaryHtml(): string {
    const m = this.m;
    const s = m.summary!;
    const last = m.lives <= 0 || m.wave >= WAVES_PER_HALF;
    const nextDef = DEFENDER_INCOME[m.wave] ?? 0, nextAtk = ATTACKER_INCOME[m.wave] ?? 0;
    return `
      <h2>Wave ${s.wave} done</h2>
      <div class="statgrid">
        <div><span class="dim">Lives lost</span><b class="${s.livesLost ? 'bad' : ''}">${s.livesLost}</b></div>
        <div><span class="dim">Killed</span><b>${s.kills} of ${s.totalUnits}</b></div>
        <div><span class="dim">${esc(this.nm(m.owner('defender')))} earned</span><b>${s.bounty}g</b></div>
        <div><span class="dim">${esc(this.nm(m.owner('attacker')))} earned</span><b>${s.leakGold}g</b></div>
      </div>
      ${s.healed > 0 ? `<p class="dim small">Menders healed ${s.healed} hp.</p>` : ''}
      ${m.lives <= 0 ? `<p class="lede bad">The defense fell. This half is over.</p>` : ''}
      ${!last ? `<p class="dim small">Next round income: defender +${nextDef}g, attacker +${nextAtk}g.</p>` : ''}
      ${this.continueButton(last ? 'Finish the half' : 'Next round')}`;
  }

  private halfSummaryHtml(): string {
    const m = this.m;
    const def = m.owner('defender');
    const d = this.nm(def), a = this.nm(m.owner('attacker'));
    const swap = m.half === 0
      ? `<p class="lede">Now swap. ${esc(d)} ${d === 'You' ? 'attack' : 'attacks'} and ${esc(a)} ${a === 'You' ? 'defend' : 'defends'}.</p>`
      : '';
    return `
      <p class="eyebrow">Half ${m.half + 1} of 2</p>
      <h1>${esc(d)} lost ${def.livesLost} ${def.livesLost === 1 ? 'life' : 'lives'}</h1>
      <p class="dim">Survived ${def.wavesSurvived} of ${WAVES_PER_HALF} waves.</p>
      ${swap}
      ${this.continueButton(m.half === 0 ? 'Start half 2' : 'See the result')}`;
  }

  private matchOverHtml(): string {
    const m = this.m;
    const w = m.winner();
    const row = (p: Player) => `<tr><td>${esc(this.nm(p))}</td><td>${p.livesLost}</td><td>${p.wavesSurvived} of ${WAVES_PER_HALF}</td></tr>`;
    return `
      <h1>${w === null ? 'Draw' : `${esc(this.nm(m.players[w]))} ${this.nm(m.players[w]) === 'You' ? 'win' : 'wins'}`}</h1>
      <table class="results">
        <thead><tr><th>Defender</th><th>Lives lost</th><th>Waves survived</th></tr></thead>
        <tbody>${row(m.players[0])}${row(m.players[1])}</tbody>
      </table>
      <div class="row">
        ${this.votedHere() ? '<button class="btn-primary" disabled>Waiting for your opponent</button>' : '<button class="btn-primary" data-action="continue">Play again</button>'}
        <button class="btn-plain" data-action="menu">Main menu</button>
      </div>`;
  }

  // ---- input ------------------------------------------------------------

  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el || (el as HTMLButtonElement).disabled) return;
    this.act(el.dataset.action!, el.dataset);
  }

  private onHover(e: MouseEvent, enter: boolean) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action="build"]');
    if (!el) return;
    const next = enter ? (el.dataset.card as CardId) : null;
    if (ui.previewCard !== next) ui.previewCard = next;
  }

  private act(action: string, data: DOMStringMap) {
    const m = this.m;
    const ses = this.session;
    const idx = Number(data.index);
    const spot = ui.selectedSpot;
    switch (action) {
      case 'start-hotseat': ui.selectedSpot = null; ses.leave(); m.start('hotseat'); break;
      case 'start-bot': ui.selectedSpot = null; ses.leave(); m.start('bot'); break;
      case 'host-online': ses.hostOnline(); break;
      case 'cancel-online': case 'menu': ses.leave(); break;
      case 'copy-link': {
        navigator.clipboard?.writeText(data.link ?? '').then(() => {
          const b = document.querySelector<HTMLButtonElement>('[data-action="copy-link"]');
          if (b) b.textContent = 'Copied';
        }).catch(() => undefined);
        break;
      }
      case 'handoff': ses.do({ a: 'handoff' }); break;
      case 'continue': ses.do({ a: 'continue' }); break;
      case 'done': ui.selectedSpot = null; ui.previewCard = null; ses.do({ a: 'ready' }); break;
      case 'build': if (spot !== null) ses.do({ a: 'build', spot, card: data.card as CardId }); break;
      case 'upgrade': if (spot !== null) ses.do({ a: 'upgrade', spot }); break;
      case 'sell': if (spot !== null) ses.do({ a: 'sell', spot }); break;
      case 'add': ses.do({ a: 'add', card: data.card as CardId }); break;
      case 'remove': ses.do({ a: 'remove', index: idx }); break;
      case 'up': ses.do({ a: 'move', index: idx, dir: -1 }); break;
      case 'down': ses.do({ a: 'move', index: idx, dir: 1 }); break;
      case 'speed': ses.do({ a: 'speed', speed: Number(data.speed) }); break;
    }
  }

  private onSubmit(e: SubmitEvent) {
    const form = e.target as HTMLFormElement;
    if (form.dataset.form !== 'join') return;
    e.preventDefault();
    const code = normalizeCode(String(new FormData(form).get('code') ?? ''));
    if (code.length === 5) this.session.joinOnline(code);
    else form.querySelector('input')?.focus();
  }

  private onKey(e: KeyboardEvent) {
    const m = this.m;
    if (e.target instanceof HTMLInputElement) return;
    const role = this.planningRole();
    if (e.key === 'Enter') {
      // Let a focused button handle its own Enter.
      if (document.activeElement instanceof HTMLButtonElement && document.activeElement.closest('#panel, #overlay')) return;
      if (m.phase === 'handoff') this.act('handoff', {});
      else if (role) this.act('done', {});
      else if ((m.phase === 'waveSummary' || m.phase === 'halfSummary') && !this.votedHere()) this.act('continue', {});
      e.preventDefault();
      return;
    }
    if (!role) return;
    if (e.key === 'Escape') { ui.selectedSpot = null; m.touch(); return; }
    const n = Number(e.key);
    if (n >= 1 && n <= 6) {
      const id = CARD_ORDER[n - 1];
      if (role === 'attacker') this.act('add', { card: id });
      else if (ui.selectedSpot !== null) this.act('build', { card: id });
      return;
    }
    if ((e.key === 'u' || e.key === 'U') && role === 'defender') this.act('upgrade', {});
  }
}
