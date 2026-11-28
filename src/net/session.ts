// Glue between the UI, the match and the network. The UI sends every game action here.
import { applyAction, type Action } from '../sim/actions';
import type { Match, Player } from '../sim/match';
import { Net, PROTOCOL, type NetMessage } from './net';
import { applySnapshot, snapshotFor } from './snapshot';

export type Lobby =
  | { kind: 'none' }
  | { kind: 'hosting'; code: string | null }
  | { kind: 'joining'; code: string }
  | { kind: 'error'; message: string }
  | { kind: 'left'; message: string };

export class Session {
  lobby: Lobby = { kind: 'none' };
  private net: Net;
  private sentVersion = -1;
  private sendQueued = false;

  constructor(private m: Match) {
    // Push state as soon as it changes, batched per tick. Does not depend on the render loop.
    m.onChange = () => {
      if (this.sendQueued || this.net.role !== 'host') return;
      this.sendQueued = true;
      queueMicrotask(() => { this.sendQueued = false; this.frame(); });
    };
    this.net = new Net({
      onOpen: (code) => { this.lobby = { kind: 'hosting', code }; this.m.touch(); },
      onConnected: () => this.m.touch(),
      onMessage: (msg) => this.onMessage(msg),
      onClosed: (message) => {
        const inGame = this.m.mode === 'online' && this.m.phase !== 'menu';
        this.lobby = inGame ? { kind: 'left', message } : { kind: 'error', message };
        this.net.close();
        this.m.touch();
      },
    });
  }

  /** The player sitting at this screen, for actions taken here. */
  private actor(): Player {
    const m = this.m;
    if (m.viewerIndex !== null) return m.players[m.viewerIndex];
    return m.phase === 'plan' || m.phase === 'handoff' ? m.owner(m.planRole) : m.players[0];
  }

  do(act: Action) {
    if (this.m.mirror) this.net.send({ t: 'act', act });
    else applyAction(this.m, this.actor(), act);
  }

  hostOnline() {
    this.lobby = { kind: 'hosting', code: null };
    this.net.host();
    this.m.touch();
  }

  joinOnline(code: string) {
    this.lobby = { kind: 'joining', code };
    this.net.join(code);
    this.m.touch();
  }

  leave() {
    this.net.close();
    this.lobby = { kind: 'none' };
    this.m.backToMenu();
  }

  /** The host pushes state to the guest whenever it changed. */
  frame() {
    const m = this.m;
    if (this.net.role === 'host' && this.net.connected && m.mode === 'online' && m.phase !== 'menu' && m.version !== this.sentVersion) {
      this.sentVersion = m.version;
      this.net.send({ t: 'state', s: snapshotFor(m, 1) });
    }
  }

  private onMessage(msg: NetMessage) {
    const m = this.m;
    if (this.net.role === 'host') {
      if (msg.t === 'hello') {
        if (msg.v !== PROTOCOL) { this.lobby = { kind: 'error', message: 'Your friend is on a different version. Both of you reload the page.' }; m.touch(); return; }
        this.lobby = { kind: 'none' };
        m.start('online', Date.now() % 100000, 0);
        this.sentVersion = -1;
      } else if (msg.t === 'act' && m.mode === 'online') {
        applyAction(m, m.players[1], msg.act);
      }
    } else if (this.net.role === 'guest') {
      if (msg.t === 'state') {
        if (!m.mirror) {
          m.mode = 'online';
          m.viewerIndex = 1;
          m.mirror = true;
          this.lobby = { kind: 'none' };
        }
        applySnapshot(m, msg.s);
      } else if (msg.t === 'full') {
        this.lobby = { kind: 'error', message: 'That game already has two players.' };
        this.net.close();
        m.touch();
      }
    }
  }
}
