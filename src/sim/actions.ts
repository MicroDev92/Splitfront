// Every game-changing player action goes through here, with the acting player checked.
// Used for local play and for actions arriving from the online guest.
import { CARD_ORDER, type CardId } from '../config/cards';
import { SPOTS } from '../config/map';
import type { Match, Player } from './match';

export type Action =
  | { a: 'build'; spot: number; card: CardId }
  | { a: 'upgrade'; spot: number }
  | { a: 'sell'; spot: number }
  | { a: 'add'; card: CardId }
  | { a: 'remove'; index: number }
  | { a: 'move'; index: number; dir: -1 | 1 }
  | { a: 'ready' }
  | { a: 'handoff' }
  | { a: 'continue' }
  | { a: 'speed'; speed: number };

const validSpot = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < SPOTS.length;
const validCard = (c: unknown): c is CardId => CARD_ORDER.includes(c as CardId);

export function applyAction(m: Match, player: Player, act: Action) {
  const role = m.roleOf(player);
  switch (act.a) {
    case 'build': if (role === 'defender' && validSpot(act.spot) && validCard(act.card)) m.build(act.spot, act.card); break;
    case 'upgrade': if (role === 'defender' && validSpot(act.spot)) m.upgrade(act.spot); break;
    case 'sell': if (role === 'defender' && validSpot(act.spot)) m.sell(act.spot); break;
    case 'add': if (role === 'attacker' && validCard(act.card)) m.addPack(act.card); break;
    case 'remove': if (role === 'attacker' && Number.isInteger(act.index)) m.removePack(act.index); break;
    case 'move': if (role === 'attacker' && Number.isInteger(act.index) && (act.dir === 1 || act.dir === -1)) m.movePack(act.index, act.dir); break;
    case 'ready': m.setReady(role); break;
    case 'handoff': m.confirmHandoff(); break;
    case 'continue': m.voteContinue(player.index); break;
    case 'speed': m.setSpeed(Number(act.speed)); break;
  }
}
