import Phaser from 'phaser';
import './style.css';
import { HEIGHT, WIDTH } from './config/map';
import { GameScene } from './render/GameScene';
import { SmartBot } from './sim/bot';
import { Match } from './sim/match';
import { Hud } from './ui/hud';

const match = new Match(new SmartBot(Date.now() % 10000));
const hud = new Hud(match);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#22262d',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: new GameScene(match, hud),
});

// Refit the canvas whenever its container changes size (window resize, panel stacking).
new ResizeObserver(() => game.scale.refresh()).observe(document.getElementById('game')!);

if (new URLSearchParams(location.search).get('mode') === 'botbot') match.start('botbot');

// Handy for poking at state from the console while tuning.
(window as unknown as { match: Match }).match = match;
