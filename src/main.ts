import Phaser from 'phaser';
import './style.css';
import { HEIGHT, WIDTH } from './config/map';
import { GameScene } from './render/GameScene';
import { SmartBot } from './sim/bot';
import { Match } from './sim/match';
import { Hud } from './ui/hud';
import { Session } from './net/session';
import { normalizeCode } from './net/net';

const match = new Match(new SmartBot(Date.now() % 10000));
const session = new Session(match);
const hud = new Hud(match, session);

// One clock for the game. Frames drive it normally; when the tab is in the background and
// frames stop, a timer keeps the plan timer and the wave going (important for the online host).
let lastTick = performance.now();
const advance = () => {
  const now = performance.now();
  match.tick((now - lastTick) / 1000);
  lastTick = now;
};
setInterval(() => { if (performance.now() - lastTick > 200) advance(); }, 250);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#22262d',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: new GameScene(match, hud, advance),
});

// Refit the canvas whenever its container changes size (window resize, panel stacking).
new ResizeObserver(() => game.scale.refresh()).observe(document.getElementById('game')!);

const params = new URLSearchParams(location.search);
if (params.get('mode') === 'botbot') match.start('botbot');
const join = normalizeCode(params.get('join') ?? '');
if (join.length === 5) {
  // Drop the code from the address bar so a reload does not try to rejoin a finished game.
  history.replaceState(null, '', location.pathname);
  session.joinOnline(join);
}

// Handy for poking at state from the console while tuning.
Object.assign(window as object, { match, session });
