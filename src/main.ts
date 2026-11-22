import Phaser from 'phaser';
import './style.css';
import { HEIGHT, WIDTH } from './config/map';
import { GameScene } from './render/GameScene';
import { SimpleBot } from './sim/bot';
import { Match } from './sim/match';
import { Hud } from './ui/hud';

const match = new Match(new SimpleBot(Date.now() % 10000));
const hud = new Hud(match);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#22262d',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: new GameScene(match, hud),
});

if (new URLSearchParams(location.search).get('mode') === 'botbot') match.start('botbot');

// Handy for poking at state from the console while tuning.
(window as unknown as { match: Match }).match = match;
