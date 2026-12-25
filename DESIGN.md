# Dungeon game: design

Status: phase 1, waiting for review.
There is no game code yet.
Every number here is a starting point for tuning, and all of them will live in one file.

## 0. Three things to decide

Each has a default that I will build if you just say "go".

1. **Where do the other 12 items come from?**
   Monsters never drop items and completing a world gives nothing extra yet, so the spec leaves this open.
   Default: every item is earned by a **feat** that is written on its empty slot, such as "Kill an ogre without being hit".
   There is no luck in it, and each feat teaches the playstyle of the item that it gives.
2. **How far can items go in the first world?**
   Default: the Burning Village gives uncommon and rare orbs, and rarely an epic one from the king.
   Legendary orbs wait for later worlds, so until then you only see legendary effects with the developer toggle.
3. **Which map?**
   Default: idea B in section 6, streets above and cellars below.

---

## 1. Rules that everything follows

These exist so that abilities, items and nodes can refer to the same few words.

| Word | Meaning |
|---|---|
| **Finisher** | The third slash of a combo. It always rolls the weapon's highest damage, times 1.25. |
| **Reeling** | The enemy can't act for a moment. Goblets and goblins reel for 1.2 s, ogres and the king for 0.8 s. |
| **From behind** | A hit in the back 120 degrees of an enemy. It deals 50% more. |
| **Perfect dodge** | A dash that starts at most 0.15 s before an attack would have hit. |
| **Resolve** | The bar that pays for the special ability. Only good fighting fills it. |

**Against repetition.**
The same source of Resolve gives half as much if it repeats within 3 seconds.
Enemies in a group walk around a player who stands still, and those further away close in instead of waiting their turn in a line.
Nothing in this document works by waiting, and nothing recharges by standing around, except stamina.

**Levels don't raise stats.**
A level gives a skill point, and sometimes an ability or a flask.
Strength comes from gear, and options come from the tree.
Every node can therefore change how you play instead of adding a percentage.

---

## 2. Feel

### Starting numbers

One unit is one pixel when the game box is 900 units high.
A larger window shows the same area, only sharper, so nobody sees further on a bigger screen.

| Thing | Value |
|---|---|
| Player | radius 15, 100 health |
| Walk, run, sneak | 190, 285 and 95 units per second |
| To full speed, to a stop | 0.08 s, 0.06 s |
| Dash | 150 units in 0.20 s, invincible for the first 0.15 s, 0.08 s of recovery |
| Stamina | 100, refills 45 per second after 0.5 s without use |
| Costs | run 14 per second, dash 22, slashes 9, 9 and 14 |
| Empty stamina | "Winded": refilling starts after 1.1 s instead of 0.5 s, and you can't run until it does. Walking still works. |
| Slash 1 and 2 | 0.09 s wind-up, 0.08 s active, 0.16 s recovery, 110 degree arc, reach 62 |
| Finisher | 0.16 s wind-up, 0.10 s active, 0.28 s recovery, 150 degree arc, reach 72 |
| Breaking off | A dash can cancel the recovery of a slash, but never its wind-up or active part |
| Input buffer | 0.13 s |
| Hit-stop | 0.04 s, 0.09 s for a finisher, 0.12 s for a kill on something large |
| Flask | heals 35 over 0.9 s, at 40% speed, and a hit interrupts it. What was not drunk yet is lost. |

An action can start with any stamina above zero, so the last swing always comes out.
That makes running dry your own decision, and Winded its price.

### Noise and sight

| Player | Heard from |
|---|---|
| Sneaking | 45 units |
| Walking | 130 units |
| Running | 250 units |
| Landing a slash | 200 units |

Walls halve every distance.
Enemies see 280 units ahead in a cone of 120 degrees.
An enemy that only suspects something turns and looks first, which is the moment to back off.
It loses track after 6 seconds without seeing or hearing you, searches the last place it knew, and walks back.

### Fair groups

Attacks share a budget of 3 at any moment: a goblet costs 1, a goblin 2 and an ogre 3.
Two attacks never start within 0.25 s of each other.
Enemies without a turn keep moving, circle, and take up the free sides.
An enemy outside the screen never starts an attack.

---

## 3. The warrior's abilities

### Defensive, level 2: Deflect

Raise the sword for a moment.
An attack from the front that lands within **0.18 s** of the click does no damage, gives back 25 stamina and leaves the attacker reeling.
Thrown things fly back.
After the window comes 0.30 s in which you are open, and a miss costs 15 stamina.
Holding the button does nothing more than pressing it.

The heaviest attacks (ogre slam, king's slam and charge) can be deflected too, but they push you back 90 units and only make him reel for half as long.

### Movement, level 5: Vault

Leap up to **230 units** to the pointer, over enemies, fire and low walls, in 0.45 s.
You are above ground attacks but not invincible: anything tall or thrown still hits you.
Clicking slash in the air turns the landing into a **Plunge**, which hits everything within 60 units like a finisher.
It costs 25 stamina and has a cooldown of 5 s, and a Plunge that hits something reeling resets it.

Why it isn't a second dash: the dash is short, instant and goes *through* an attack.
Vault is long and committed, and goes *over* things.
It crosses fire and crowds that a dash can't, and it is an attack, but it is the wrong answer to a swing that is already coming.

### Ranged, level 7: Chain hook

Throw a hook up to **260 units**.
It deals 1 damage, so it never kills anything that matters.

- **Goblets and goblins** are yanked to your feet and reel for 0.7 s.
- **Ogres and the king** are too heavy.
  The hook stays in them for 4 s, and pressing `Q` again pulls.
  In the middle of a step, right after a missed attack, or while they reel, they stumble and reel anew.
  At any other time nothing happens and the hook is gone.

It holds **one charge**, and only 4 melee hits bring it back.
It never recharges with time.

### Special, level 10: Reckoning

A sweep all around you, 130 units wide, after a wind-up of 0.45 s in which you can still walk slowly.
It deals three finishers' worth of damage, and **double to anything reeling**.
It needs a full bar of 100 Resolve:

| Deed | Resolve |
|---|---|
| Deflect | 15 |
| Perfect dodge | 10 |
| Kill something reeling | 8 |
| Finisher that hits | 6 |
| Hit from behind | 5 |
| Being hit | -20 |

After 10 seconds outside a fight the bar slowly drains.
Being hit during the wind-up cancels it and costs half the bar.

### How they combine

| Ability | Combines with |
|---|---|
| **Slash** | **Deflect** and the **hook** leave enemies reeling, which is time for a whole combo. Slash hits recharge the **hook**. Finishers fill **Reckoning**. |
| **Deflect** | Sets up **Vault**: a Plunge on the reeling attacker resets the cooldown. Sets up **Reckoning**: double damage. Sets up the **hook** on heavy enemies, since the pull always works on an ogre that reels. |
| **Vault** | Lands behind enemies for **slashes** from behind. Pressing **Reckoning** in the air makes the landing the sweep, without its wind-up. Reaches what the **hook** has stuck in. |
| **Hook** | Gathers a scattered pack for **Reckoning**. Brings a goblin next to you, reeling, for a **slash** combo or a **Plunge**. Pulls a straggler out of a group. |
| **Reckoning** | Cashes in everything that **Deflect** and the **hook** left reeling. Every kill with it gives a **hook** charge back, which starts the next round. |

### Why none can be repeated safely

- Slash alone runs out of stamina after about ten swings.
- Deflect alone does no damage, and packs attack from sides it doesn't cover.
- Vault alone is a 5 s cooldown with an exposed landing.
- The hook alone is one throw.
- Reckoning alone never fills.

This will be tested, not assumed: simple bots that each repeat one thing play the dungeon in the tests, and none of them may clear it.

---

## 4. Items

An orb raises an item by exactly one rarity, and never decides what the item becomes.
Uncommon and epic raise numbers, rare and legendary add something to do.
An item that starts higher already has the effects of its first rarity.

**Legendary items are equally strong.**
The measure is a fixed set of fights in a test arena, played with the playstyle that the item is made for.
Each has to end within 10% of the others.
A specialized item used in the wrong way is allowed to be worse, and that is its price.

### Swords

**1. Common Sword** (common to legendary) - the all-rounder, yours from the start

| Rarity | Damage | |
|---|---|---|
| Common | 1-5 | |
| Uncommon | 2-6 | |
| Rare | 3-7 | **Unbroken:** a dash no longer ends your combo. Slash, slash, dash, finisher. |
| Epic | 4-10 | |
| Legendary | 5-12 | **Fluent:** the first slash within 1.5 s of any ability is a finisher. |

**2. Headsman** (uncommon to legendary) - berserker, a slow two-handed blade with a combo of two

| Rarity | Damage | |
|---|---|---|
| Uncommon | 4-9 | Swings take 40% longer and reach 25% further. |
| Rare | 5-11 | **The drop:** hold the finisher to charge it. Release on the glint, 0.8 s in, for double damage. Too early or too late is a normal hit. |
| Epic | 7-15 | |
| Legendary | 9-18 | **Committed:** goblets and goblins can't interrupt a charge, though they still hurt. A kill on the glint gives all stamina back. |

**3. Needle** (rare to legendary) - duelist, a long and narrow thrust

| Rarity | Damage | |
|---|---|---|
| Rare | 3-5 | **Point:** hits from behind deal double instead of 50% more, and hits from the front a quarter less. |
| Epic | 4-7 | |
| Legendary | 5-9 | **Threaded:** vaulting over an enemy marks its back for 3 s. Hitting the mark readies Vault again. |

**4. Warden's Edge** (uncommon to legendary) - paladin

| Rarity | Damage | |
|---|---|---|
| Uncommon | 2-5 | |
| Rare | 3-6 | **Ledger:** a deflect stores the damage of that attack. The next finisher within 4 s deals it on top, up to 25. |
| Epic | 4-8 | |
| Legendary | 5-10 | **Paid in full:** deflecting again while something is stored releases it at once, to everything around you, and leaves it reeling. |

**5. Long Chain** (legendary only) - built for nothing but the hook

| Rarity | Damage | |
|---|---|---|
| Legendary | 4-9 | **Leash:** the hook holds 3 charges. For 2 s after being pulled, an enemy takes 75% more from slashes. Everything else takes 25% less. |

The hook still recharges only with melee hits, so it can't be used from afar.

### Armor

**1. Chainmail** (common to legendary) - the all-rounder, yours from the start

| Rarity | Less damage | |
|---|---|---|
| Common | 10-12% | |
| Uncommon | 13-15% | |
| Rare | 16-18% | **Strike back:** for 2 s after being hit, your hits win back up to 40% of what you lost. |
| Epic | 21-23% | |
| Legendary | 25-27% | **Get even:** abilities win health back too, and winning back all of it refills your stamina. |

**2. Town Guard Plate** (uncommon to legendary) - paladin

| Rarity | Less damage | |
|---|---|---|
| Uncommon | 17-19% | Dashes cost 5 more stamina. |
| Rare | 20-22% | **Full guard:** Deflect works in every direction, and stops every attack that lands in its window. |
| Epic | 26-28% | |
| Legendary | 30-32% | **Wall of iron:** after three deflects within 6 s, the next one leaves everything near you reeling. |

**3. Runner's Leathers** (common to legendary) - duelist

| Rarity | Less damage | |
|---|---|---|
| Common | 4-6% | Dashes cost 4 less stamina. |
| Uncommon | 6-8% | |
| Rare | 8-10% | **Left behind:** a perfect dodge leaves an afterimage that enemies attack for 1 s. |
| Epic | 11-13% | |
| Legendary | 13-15% | **Second wind:** a perfect dodge makes the next Vault within 3 s free and ready. |

**4. Butcher's Straps** (rare to legendary) - berserker

| Rarity | Less damage | |
|---|---|---|
| Rare | none | **Open wounds:** health lost in the last 5 s becomes damage on your next finisher that hits, one for one. |
| Epic | 5-7% | |
| Legendary | 8-10% | **Bloodburst:** with 40 or more stored, that finisher hits all around you and leaves everything reeling. |

**5. Smith's Apron** (uncommon to legendary) - for those who fight in the fire

| Rarity | Less damage | |
|---|---|---|
| Uncommon | 9-11% | Fire hurts you half as much. |
| Rare | 12-14% | **Quench:** crossing fire sets your sword alight for 4 s. Its finishers set enemies on fire. |
| Epic | 16-18% | |
| Legendary | 19-21% | **Forge:** a Plunge leaves a burning ring for 3 s. It hurts everyone but you, and lights your sword. |

The legendary effect brings its own fire, so the apron also works in worlds without any.

### Rings

**1. Steel Ring** (common to legendary) - the all-rounder, yours from the start

| Rarity | Damage | |
|---|---|---|
| Common | +1 | |
| Uncommon | +2 | |
| Rare | +2 | **Whetted:** the first slash after a dash rolls its highest damage. |
| Epic | +4 | |
| Legendary | +4 | **Variety:** an ability costs half if the one before it was a different one. Reckoning then needs 75 Resolve. |

**2. Fisher's Ring** (uncommon to legendary) - hook

| Rarity | | |
|---|---|---|
| Uncommon | Reach +15% | |
| Rare | | **Bowling:** whoever is being pulled knocks over those in the way, and they reel. |
| Epic | Reach +30%, recharges after 3 hits | |
| Legendary | | **Reel in:** a pull that makes a heavy enemy stumble carries you to him, straight into a Plunge. |

**3. Signet of Grudges** (rare to legendary) - berserker

| Rarity | | |
|---|---|---|
| Rare | +1 damage | **Grudge:** whoever hit you last is marked. Kill it before hitting anyone else to win back 12 health. |
| Epic | +3 damage | |
| Legendary | | **Settled:** a settled grudge also fills 40 Resolve. Ogres and the king are settled by three finishers in a row without being hit. |

**4. Metronome** (rare to legendary) - for good timing

| Rarity | | |
|---|---|---|
| Rare | | **On the beat:** the sword glints as each slash ends. Pressing the next one within 0.08 s of it costs no stamina. |
| Epic | +2 damage | |
| Legendary | | **Three in time:** a combo entirely on the beat ends in a finisher that cuts 100 units through everything ahead. |

**5. The Goblin Crown** (legendary only) - built for nothing but Reckoning

| Rarity | | |
|---|---|---|
| Legendary | +2 damage | **Hollow crown:** Reckoning needs only half a bar. Being hit empties the bar completely, and flasks heal half as much. |

### How they are found (default)

| Item | Feat |
|---|---|
| Common Sword, Chainmail, Steel Ring | From the start |
| Runner's Leathers | 5 perfect dodges in one run |
| Headsman | Kill an ogre |
| Warden's Edge | Deflect 10 attacks in one run |
| Town Guard Plate | Deflect an ogre's slam |
| Smith's Apron | Kill 5 enemies with fire |
| Fisher's Ring | Hook 3 goblets out of one group and kill them all |
| Needle | Kill 5 enemies from behind that never noticed you, in one run |
| Metronome | Land 10 finishers without being hit |
| Signet of Grudges | Kill the king with less than 20 health |
| Butcher's Straps | Kill the king without drinking a flask |
| Long Chain | Kill the king with 5 successful pulls in the fight, from level 20 |
| The Goblin Crown | Kill the king without being hit in his second phase, from level 20 |

The last two are legendary from the start, so they would outshine everything else in this world if they came early.
That is why they also need level 20, which is where the Burning Village ends.

### Orbs

Drops are not luck.
Every kill fills a meter that you can't see, and the enemy that fills it drops the orb.

| Orb | About one per |
|---|---|
| Uncommon | full run |
| Rare | 4 full runs |
| Epic | 10 kings |
| Legendary | not in this world |

Goblets are worth 1, goblins 4 and ogres 15.
Dying keeps the orbs and the meters.

---

## 5. Skill tree

A point opens a node next to one that is already open, beginning at **First Step**.
Points can be moved freely outside a run.
First Step sits in the middle of the other four general nodes, and the divisions grow outward from those.
They also touch at their far ends, so a warrior can cross from one to the next without going back.

```
      P5 ─────────────────────── D5
     /  \                       /  \
   P3    P4                   D2    D4
     \  / :                   :  \  /
      P2  :                   :   D3
      |   :                   :   |
      P1  :                   :   D1
        \ :                   : /
         G2 ─────────────── G3
          |  \           /  |
          |      G1         |
          |  /           \  |
         G4 ─────────────── G5
          |                 |
         B1                B3
          |                 |
         B2 ───── B5 ───── B4
```

The dotted lines are the two other crossings: P4 to B2, and D2 to B4.

### General

| | Node | What it does |
|---|---|---|
| G1 | **First Step** | A slash pressed during a dash comes out as a dash cut: a wide backhand at the end of the dash. It counts as the second slash of a combo. |
| G2 | **Read the Swing** | A perfect dodge gives its stamina back. |
| G3 | **Into the Wall** | Finishers push twice as far. Whoever hits a wall or another enemy reels. |
| G4 | **Field Drinker** | A dash can break off a drink and keeps what was already drunk. Killing something while you drink finishes it at once. |
| G5 | **Quiet Work** | Your first hit on someone who hasn't noticed you counts as a finisher from behind. If it kills, nobody hears it. |

### Paladin

| | Node | What it does |
|---|---|---|
| P1 | **Riposte** | The slash after a deflect becomes a thrust that carries you 90 units through the attacker and everyone behind it. |
| P2 | **Step In** | Deflecting while moving toward the attacker carries you to it, and keeps the combo going. Backing away while deflecting does neither. |
| P3 | **Provoke** | A Deflect that meets no attack makes the nearest enemy attack at once, with its usual tell. You decide when. |
| P4 | **Stand Fast** | Reckoning's wind-up deflects from the front. Each attack that it stops makes the sweep half a finisher stronger. |
| P5 | **Judged** | A deflected enemy glows for 3 s. Slashes on it cost no stamina, and killing it in that time passes the glow to the nearest one. |

### Berserker

| | Node | What it does |
|---|---|---|
| B1 | **Overreach** | A fourth slash after the finisher: huge, twice the stamina, and no dash gets you out of it. |
| B2 | **Through the Pain** | Being hit in a slash's wind-up no longer stops it, but that hit hurts 25% more. |
| B3 | **Rampage** | For 4 s after a kill, your next slash is a finisher. A kill with it starts the time again. |
| B4 | **Blood Price** | Without stamina, slashes and dashes cost 4 health each instead of leaving you winded. It can't kill you. |
| B5 | **Last Third** | Below 35% health, a finisher kills any reeling goblet or goblin outright and gives 6 health back. Flasks no longer lift you above 35%. |

### Duelist

| | Node | What it does |
|---|---|---|
| D1 | **Behind You** | For 1 s after a perfect dodge, your slashes on that attacker count as from behind. |
| D2 | **Double Step** | A second dash right as the first ends costs half and goes twice as far. Pressed too early, it costs double. |
| D3 | **Heel Turn** | You turn around as you vault over someone. The first slash after landing leaves it reeling if it hits its back. |
| D4 | **Meet Halfway** | Vault toward someone the hook is pulling, and you meet in the air. The Plunge from there hits twice as wide. |
| D5 | **Untouched** | After 3 kills without being hit, your dash cuts whatever it passes. One hit ends it. |

**Division builds that should work:** Warden's Edge with P1 to P5, Butcher's Straps with B1 to B5, Needle with D1 to D5.
**Mixed builds that should work:** Provoke with Behind You (call the attack, dodge it, strike its back), and Rampage with Meet Halfway.

Points beyond 20 are kept and shown as "saved".

---

## 6. The map: three ideas

All three put hand-made rooms together differently in each run.

**A. The square.**
One plan with a market square in the middle and three districts around it, each a loop back to the square.
The town hall opens after two of them.
It is easy to read, but every run has the same rhythm: out, back, out, back.

**B. Streets above, cellars below. My recommendation.**
Two layers share the same ground.
The streets are wide, bright and burning, with fire to push enemies into.
The cellars are narrow, dark and quiet, good for sneaking and bad for being surrounded.
Stairs join them, and so do floors that have burned through: you can drop down, but not climb up.
Almost every place can be reached both ways, so each run keeps asking the same question: fight in the open, or creep below.

**C. The fire spreads.**
Like A, but the fire moves on during the run and closes streets.
It is dramatic and forbids dawdling, but it also punishes sneaking and looking around, and it can close a way unfairly.
One piece of it is worth keeping: in B, a few fixed beams fall when you pass and change that room.

### How B is put together

```
 STREETS    Outskirts ── Lane ── Market ── Lane ── Hall yard ── TOWN HALL
                │          │        │  \      │        │
                │          └─ House ┘   Yard ─┘        │
                │              ▼ (hole)    │           │
 CELLARS        └╌╌ grate ╌╌ Vaults ── Tunnel ── Storeroom
```

- 16 rooms are made by hand: 2 outskirts, 5 lanes and yards, 3 houses, 4 cellars, 1 market and 1 hall.
  A run uses 10 or 11.
- The plan has fixed places, and the rooms for each are drawn anew every run.
  They can be mirrored, and enemy groups are drawn separately.
  A test builds 10,000 maps and walks through all of them.
- **The shortcut** is the grate between the outskirts and the vaults.
  It only opens from the inside, and then stays open **in later runs too**.
- The way from start to king takes about 5 minutes if you know it, and clearing everything about 20.
- Rooms that you haven't seen are dark, and what is behind a wall or a closed door isn't shown.

**Fire** deals 6 per second and keeps burning for 2 s after you leave it.
Enemies walk around it, but burn just the same when they are pushed, thrown or lured in.
Its edge on the ground is exactly where it starts to hurt.

### Enemies

| | Goblet | Goblin | Ogre |
|---|---|---|---|
| Looks | radius 9, light green, a bent knife | radius 14, dark green, leather texture, a cleaver | radius 34, grey-brown, scrap plates, a tree trunk |
| Health | 4 | 22 | 86 |
| Starting gear kills it in | 1-2 slashes | 4-6 slashes | usually 15-19 slashes |
| Speed | 215 | 165 | 90 |
| Attack | 7, a quick stab after a hop back (0.35 s) | 15, a wide cleave (0.50 s), and a lunge from further away (0.60 s) | 52, a slam with both arms (1.0 s), and a push for 12 against hugging (0.45 s) |
| XP | 2 | 8 | 30 |
| Behavior | Circles, looks for your back, flees for a moment when alone | Walks straight at you and overshoots its lunge, which leaves it open for 0.7 s | Slow to turn, stands still for 1.2 s after a slam |

After chainmail, the ogre's slam takes about 46 of 100 health.
Hit counts were worked out with 40,000 simulated kills each, and the prototype will show whether they feel right.

### XP

A full clear has about 36 goblets, 14 goblins, 2 ogres and the king, which is about 300 XP in 20 minutes, or 15 per minute.
That gives level 5 after 45 minutes and level 20 after 12 hours.

Later worlds follow `15 × 1.135^(level - 19)` XP per minute.
Level 99 to 100 then takes about 7 hours, which is 3 to 4 days at 2 hours a day.

---

## 7. The Ogre King

320 health, about 60 slashes with starting gear, and 3 to 4 minutes long.
Slash and dash are enough for everything he does.

**Entrance.**
The doors of the town hall fall shut behind you.
He sits at the end of a long burning carpet with his back to you, eating.
He stops, puts on his crown, and stands up, and up.
His name and health bar burn in across the top.
From the second visit on it takes 2 seconds instead of 6.

### Phase 1: the hall is yours

Four stone pillars carry the roof, and they are the key to the phase.

| Attack | Tell | Damage | The answer |
|---|---|---|---|
| **Sweep** | Drags the club behind him, 0.70 s | 28 | Dash through it, or step out |
| **Slam** | Both arms up, 0.90 s, the ground darkens | 40 | Step aside. The club is stuck for **1.4 s**. |
| **Bull charge** - punishes staying away | You were far for 2 s. He scrapes the floor, 0.80 s. | 35 | Let him run into a pillar: **3 s** open, and the pillar cracks |
| **Stomp** - punishes hugging | You stood against him for 1.5 s. One foot goes up, 0.50 s. | 15, and a long push | Step back, or dash through the ring |
| **Bench throw** | Tears a bench from the floor, 0.75 s | 20 | Sidestep it, put a pillar in between, or deflect it back |

### The turn, at 50%

He runs into the last pillar on purpose and the roof comes down.
The pillars are gone, and half the floor is burning.
He pulls a glowing beam out of the rubble and throws the club away.

### Phase 2: the hall is his

In phase 1 you want him away from you, running into things.
In phase 2 that is over: **the fire keeps creeping in, and only his own slams blow it out.**
Safe ground is wherever he just struck, so you have to stay close and bait his slams to where you need room.
Whoever runs away runs out of floor.

He keeps Sweep, Slam and Stomp, now with the beam, and gains two:

| Attack | Tell | Damage | The answer |
|---|---|---|---|
| **Three-beat** | Rolls his shoulders, then left, right and a slam that waits half a beat longer than you expect | 18, 18, 35 | Two dashes, then patience. **1.6 s** open afterwards. |
| **Ember rake** - replaces the charge against distance | Drives the beam into the ground, 0.70 s | 20 | A line of fire runs at you. Step aside and come closer, because the line keeps burning. |

That makes seven in total.
The fire never closes the last 25% of the floor, so a slow fight is hard but never lost by itself.

**Victory.**
The hit-stop is long, all fire in the hall goes out at once, and it is quiet.
The crown rolls over the floor to your feet.
Then the island returns with the world marked as complete, and its houses no longer burn.

---

## 8. Screens

- **The box** uses the dark surface and the shadows of the app, and stays dark in light themes, as the shows of rewards do.
- **Opening it:** a sixth icon in the title bar, or `Ctrl+G`.
  It is there even without a server.
- **Island:** drawn in the cut-paper style of the home (`docs/art-style.md`), with moving fire, smoke and small goblins.
- **ENTER** uses the dot letters of `Title.svelte` in Steel: carved sockets whose lights come on when you hover over it or press Enter.
  The letters N and R are new and follow the same 5 by 7 grid.
- **Bars:** health, stamina and Resolve sit at the lower left as rows of small lights, like those on the cards.
  Abilities and flasks are next to them.
  Nothing covers the middle.
- **Colors:** the ground is the grey of the app and the fire is its ember color.
  Bright red is only ever used for an attack that is about to land.
- **The warrior** is a white circle, and every sword and armor has its own look on him.
  The rarity shows in the color of its trim.
- **Sound** is made in code, so there are no files to load: a layer for the swing, one for the material and one for the weight.
  Options have a slider each for everything, effects and surroundings.
- **Options** also hold the keys, the strength of the shake, and the developer toggle.
  The toggle plays on a **separate save**, so testing can't touch your real one.

---

## 9. How it is built

### Offline first

```
 game (screen) ──▶ save file on this device ──▶ server, whenever it can be reached
   never waits         written right away          in the background
```

- Everything is worked out on the device.
  During a run nothing waits for the network, not even for an answer to be read.
- The Go part of the app keeps the save in a file next to its settings, written so that a crash leaves either the old or the new one.
  XP and orbs are saved a moment after each kill, and everything at the end of a run.
- The server only stores the save, along with its last 50 versions.
  It gets a new one after each run, and at most once a minute during one.
- The app starts and plays without a server.
  Today it shows only the address form in that case, so this needs a small change to its start.
- With a server in reach, the game takes over a newer save before you enter a world.

**If two devices played apart,** the server notices, because each save says which version it continues.
The game then freezes and shows both: level, time played, last played, and which device.
Both copies are kept, nothing is overwritten, and there is no button to resolve it until you decide how it should work.

**A run isn't saved.**
Closing the app ends it like dying does: what you earned stays, the way there doesn't.

### Drawing and time

- The rules run in fixed steps of 1/120 s, apart from the drawing, which blends between two steps.
  The same input gives the same fight on every screen.
- The rules know nothing about the screen, so tests can play thousands of fights in seconds.
  That is how the hit counts, the bots and the balance of items are checked.
- Drawing uses WebGL through PixiJS, because fire, glow and hundreds of particles have to stay at 60 FPS.
  It is only loaded when the game is opened, so the rest of the app doesn't get slower.

### Adding more

```
frontend/src/dungeon/
  tuning.ts        every number, in one file
  data/            worlds, rooms, enemies, items, abilities, nodes, classes
  rules/           movement, combat, enemy behavior, map building, progress
  draw/            the scene, effects, sound
  screens/         selector, menu, tree, options
```

- Items and nodes are data that name an event ("on deflect"), a condition and an effect.
  A new one needs code only if its effect is of a kind that doesn't exist yet.
- A class says which ability sits in which slot.
  The levels at which slots open (0, 2, 5, 7, 10) belong to the game, so they are the same for every class.
- All XP goes through `gainXP(amount, source, id)`.
  The id makes sure that nothing counts twice, which matters once finished tasks give XP through the server.

### Keys

The app isn't a normal browser, and Ctrl+W doesn't close anything in it, so **Ctrl can stay as sneak**.
Three things need care:

- The app's own shortcuts (`Ctrl+R` opens the rewards, and so on) are off during a run.
  Otherwise drinking while sneaking would leave the game.
- Keys count by their place on the keyboard, so WASD also works with an Arabic layout.
- Windows offers Sticky Keys when Shift is pressed five times in a row, and no app can stop that.
  You can turn it off in the Windows settings, or run with another key.

The game pauses when its window loses focus.
The app never installs an update while a run is going on.

---

## 10. What I chose where the spec was silent

| Choice | Why |
|---|---|
| Finishers always roll the highest damage | With 1-5 damage, luck would matter more than skill. This way finishing a combo is what counts. |
| Only the shortcut lasts between runs | It makes the second run shorter without making it easier. |
| Points and gear can be changed freely outside a run | With 20 different nodes, trying things out is the fun. |
| No checkpoints within a run | A run takes 20 minutes at most, and flasks lose their meaning if they refill. |
| Monsters don't come back within a run | Otherwise the best way to level would be to stay at one door. |
| Leaving counts like dying | You keep everything, so there is nothing to abuse. |
| The game isn't on the phone | It needs a mouse and a keyboard. The icon is hidden there. |

## 11. What you get to review next

**Phase 2** is one plain room with movement, stamina, dash, slash, and one goblet, goblin and ogre.
It runs in a test copy of the app, with keys to place enemies, to slow time down, and to show the real hitboxes.
