// Peer-to-peer link between two browsers using PeerJS. The public PeerJS server only
// introduces the two peers; game traffic then flows directly between them.
import Peer, { type DataConnection } from 'peerjs';
import type { Action } from '../sim/actions';
import type { Snapshot } from './snapshot';

export type NetMessage =
  | { t: 'hello'; v: number }
  | { t: 'act'; act: Action }
  | { t: 'state'; s: Snapshot }
  | { t: 'full' }
  | { t: 'ping' }
  | { t: 'bye' };

export const PROTOCOL = 1;
const PREFIX = 'splitfront-v1-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function makeCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

export interface NetEvents {
  onOpen(code: string): void; // host: room is ready to share
  onConnected(): void;
  onMessage(msg: NetMessage): void;
  onClosed(reason: string): void;
}

export class Net {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  role: 'host' | 'guest' | null = null;
  code = '';
  private lastSeen = 0;
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  constructor(private ev: NetEvents) {
    // Tell the other side right away when this tab closes, instead of waiting for a timeout.
    addEventListener('pagehide', () => { this.send({ t: 'bye' }); });
  }

  host(attempt = 0) {
    this.close();
    this.role = 'host';
    this.code = makeCode();
    const peer = new Peer(PREFIX + this.code);
    this.peer = peer;
    peer.on('open', () => this.ev.onOpen(this.code));
    peer.on('connection', (c) => {
      if (this.conn) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 200); }); return; }
      this.attach(c);
    });
    peer.on('error', (e: Error & { type?: string }) => {
      if (e.type === 'unavailable-id' && attempt < 3) { this.host(attempt + 1); return; }
      this.ev.onClosed(describe(e));
    });
  }

  join(code: string) {
    this.close();
    this.role = 'guest';
    this.code = normalizeCode(code);
    const peer = new Peer();
    this.peer = peer;
    peer.on('open', () => this.attach(peer.connect(PREFIX + this.code, { reliable: true })));
    peer.on('error', (e: Error & { type?: string }) => this.ev.onClosed(describe(e)));
  }

  private attach(c: DataConnection) {
    this.conn = c;
    c.on('open', () => {
      if (this.role === 'guest') c.send({ t: 'hello', v: PROTOCOL } satisfies NetMessage);
      this.lastSeen = Date.now();
      // Ping every 2 s. Eight seconds of silence means the other side is gone.
      this.heartbeat = setInterval(() => {
        this.send({ t: 'ping' });
        if (Date.now() - this.lastSeen > 8000) this.drop(c, 'Lost the connection to your opponent.');
      }, 2000);
      this.ev.onConnected();
    });
    c.on('data', (d) => {
      this.lastSeen = Date.now();
      const msg = d as NetMessage;
      if (msg.t === 'ping') return;
      if (msg.t === 'bye') { this.drop(c, 'Your opponent left the game.'); return; }
      this.ev.onMessage(msg);
    });
    c.on('close', () => this.drop(c, 'Your opponent left the game.'));
    c.on('error', () => this.ev.onClosed('The connection to your opponent dropped.'));
  }

  private drop(c: DataConnection, reason: string) {
    if (this.conn !== c) return;
    this.conn = null;
    this.stopHeartbeat();
    this.ev.onClosed(reason);
  }

  private stopHeartbeat() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  send(msg: NetMessage) {
    if (this.conn?.open) this.conn.send(msg);
  }

  get connected() { return !!this.conn?.open; }

  close() {
    this.stopHeartbeat();
    const c = this.conn;
    this.conn = null;
    c?.close();
    this.peer?.destroy();
    this.peer = null;
    this.role = null;
  }
}

function describe(e: Error & { type?: string }): string {
  switch (e.type) {
    case 'peer-unavailable': return 'No open game with that code. Check the code, or ask your friend for a new link.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed': return 'Could not reach the matchmaking server. Check your connection and try again.';
    case 'browser-incompatible': return 'This browser does not support peer-to-peer connections.';
    default: return `Connection problem: ${e.type ?? e.message}`;
  }
}
