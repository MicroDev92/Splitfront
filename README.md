# Splitfront

Prototype of a PvP tower defense with split tower/creature cards. Design notes are in
[GAME_DESIGN.md](GAME_DESIGN.md).

## Run

```bash
npm install
npm run dev
```

Then open the URL Vite prints. `?mode=botbot` watches two bots play.

## Controls

- Defender: click a spot, then a card (or press 1 to 6). `U` upgrades, `Esc` deselects.
- Attacker: click a card (or 1 to 6) to add a pack, reorder with the arrows.
- `Enter` ends your plan early or continues.

## Code map

- `src/config/` all balance numbers, the map and the rules.
- `src/sim/` pure game logic: `world.ts` runs one wave, `match.ts` runs the match, `bot.ts`.
- `src/render/GameScene.ts` Phaser drawing of the map, towers, creatures and effects.
- `src/ui/` DOM side panel, top bar and overlays.

## Tests and tuning

```bash
npm test
```

```bash
BALANCE=1 npx vitest run tests/balance.test.ts
```

The second runs bot-vs-bot matches (`BALANCE_N`, default 30) and prints average lives lost
per wave. `PROBE=1 npx vitest run tests/probe.test.ts` runs a few waves against every
3-tower build.
