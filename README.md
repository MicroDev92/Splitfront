# Splitfront

Play it at https://splitfront-tau.vercel.app (every push to `main` deploys there).

Prototype of a PvP tower defense with split tower/creature cards. Design notes are in
[GAME_DESIGN.md](GAME_DESIGN.md).

## Run

```bash
npm install
npm run dev
```

Then open the URL Vite prints. `?mode=botbot` watches two bots play.

## Online play

"Create a game" gives a 5-letter code and an invite link (`?join=CODE`). The game is
peer-to-peer over WebRTC through [PeerJS](https://peerjs.com): the free public PeerJS server
only introduces the two browsers, then game traffic goes directly between them. The host's
browser runs the real match and the guest sends its actions. Waves are deterministic, so
the guest simulates them locally for smooth visuals and the host's result is final.
Hidden information (new towers, the attacker's queue) is stripped before it is sent.

No backend is needed, so the site deploys as static files. Some strict networks (some
corporate or mobile carrier networks) can block direct connections; PeerJS falls back to
its public relay servers, which may be slow or unavailable.

## Controls

- Defender: click a spot, then a card (or press 1 to 6). `U` upgrades, `Esc` deselects.
- Attacker: click a card (or 1 to 6) to add a pack, reorder with the arrows.
- `Enter` ends your plan early or continues.

## Code map

- `src/config/` all balance numbers, the map and the rules.
- `src/sim/` pure game logic: `world.ts` runs one wave, `match.ts` runs the match, `bot.ts`.
- `src/net/` online play: `net.ts` (PeerJS link), `snapshot.ts` (what the host sends), `session.ts`.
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
