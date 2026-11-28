# Splitfront (working title)

PvP tower defense on fixed roads. One player defends with towers, the other designs the
waves. Every card has two halves: a tower and a creature. A match is two halves with a
role swap, so both players attack and defend.

All numbers live in `src/config/cards.ts` and `src/config/rules.ts`. Change them there.

## Core loop (one wave)

1. **Defender plans (30 s, hidden).** Build, upgrade or sell towers on the 8 fixed spots.
2. **Attacker plans (30 s, hidden, at the same time online).** Buy creature packs and put them in order.
   The attacker sees the towers as they stood when the round began. A spot built on this
   round shows `?`. Upgrades made this round are not shown.
3. **Wave runs.** Nobody acts. Packs spawn in the queued order.
4. **Payout.** Defender gets a bounty per kill. Attacker gets gold per creature that
   reaches the gate. Both get income at the start of the next round.

Unspent gold carries over, so saving for a big wave (or a big upgrade) is a real choice.

Wave order matters: packs walk at their own speed, so fast packs pull ahead. A Mender
only helps the pack queued right before it.

## Match

- 6 waves per half, 20 lives for the defender.
- Half 1: Player 1 defends, Player 2 attacks. Half 2: swapped.
- Winner: whoever lost fewer lives while defending. Tie-break: more waves survived.
- If a defender hits 0 lives, that half ends early.

## Modes in the prototype

- **Online:** two browsers. Both sides plan in the same 30 seconds. Continuing from a
  summary needs both players.
- **Hotseat:** two people, one screen. Defender plans, then the attacker, with a "pass the
  device" screen in between.
- **Versus bot:** you are Player 1, the bot is Player 2. The bot locks in at the start of
  each round and you get the full 30 seconds.
- `?mode=botbot` in the URL watches two bots play (for tuning).

## The 6 cards

Design rule: a card's tower is never the best answer to its own creature.

| Card | Tower half | Creature half |
|---|---|---|
| Hive | **Sniper**: big hits, ignores armor, hits air, targets the strongest | **Swarm**: pack of 6 fast, fragile units |
| Ironhide | **Cannon**: splash damage, ground only | **Brute**: one slow unit with heavy armor |
| Skyward | **Frost**: slows its target, ground only | **Flyer**: pack of 3, only air-capable towers can hit |
| Grove | **Flak**: rapid fire, triple damage to air | **Mender**: pack of 2, keeps pace with the creatures just ahead of it in the wave and heals them (not other Menders) |
| Fracture | **Bolt**: very rapid single-target fire, hits air | **Splitter**: pack of 2, each breaks into 3 minis |
| Bastion | **Beacon**: no attack, boosts damage of nearby towers | **Bulwark**: a shield blocks its first 14 hits, whatever their size |

Counters this is meant to create (not hard rules):

- Swarm is beaten by Cannon, wasted on by Sniper.
- Brute is beaten by Sniper (armor piercing), shrugs off Bolt.
- Flyer ignores Cannon and Frost, falls to Flak.
- Mender is beaten by burst and splash, outlasts slow chip damage.
- Splitter punishes single-target towers, Cannon cleans up the minis.
- Bulwark's shield eats Sniper shots, Bolt strips it fast.

Armor subtracts from every hit, but a hit always does at least 25 % of its damage.

## Towers

- Levels 1 to 3. Each level multiplies damage (1.0, 1.6, 2.3) and range (1.0, 1.08, 1.16).
- Upgrade cost: level 2 = 0.8 x build cost, level 3 = 1.3 x build cost.
- Selling refunds 60 % of what was spent. Only during the defender's plan.

## Tuning

Towers stay on the map from round to round but each wave is spent once, so the attacker's
income has to grow much faster than the defender's. Numbers were tuned with bots that
try their options in quick simulations (the attacker only sees intel, the defender only
sees past waves). With those bots, a defender loses about 8 of 20 lives per half, and
pressure rises toward the last waves.

## Out of scope for this prototype

Terrain affinities, more maps, deckbuilding or drafting, online play, mixed mode where
each card is a choice between building and sending. The card data is already split so
mixed mode can be added later.
