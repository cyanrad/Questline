# Dungeon game: design

Status: phases 1 to 4 are done, and phase 5 is ready for review.
Every number here is a starting point for tuning.
The general ones live in `tuning.ts`, those of items and nodes in `data/`.

## 0. Decided

1. **Items are earned by feats**, which are written on their empty slots, such as "Kill an ogre".
   There is no luck in it, and each feat teaches the playstyle of the item that it gives.
2. **The Burning Village gives uncommon and rare orbs**, and rarely an epic one from the king.
   Legendary orbs wait for later worlds, so until then legendary upgrades only show with the developer toggle.
3. **The map leads down**, from the streets through cellars and caves to the king, and is laid out anew in every run (section 6).
   It began as idea B there.

---

## 1. Rules that everything follows

These exist so that abilities, items and nodes can refer to the same few words.

| Word | Meaning |
|---|---|
| **Finisher** | The third slash of a combo. It always rolls the weapon's highest damage, times 1.25. |
| **Stun** | The enemy can't act for a moment. It lasts 0.8 s for ogres and the king, and 1.2 s for everybody else. |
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

The game box shows 1000 units from top to bottom, whatever its size, and a low and wide one at most 2400 from left to right.
A larger window shows the same height, only sharper, so nobody sees further on a bigger screen.

| Thing                    | Value                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Player | radius 12, a fortieth of the screen across, health from the armor (100 with common chainmail) |
| Walk, run, sneak | 215, 325 and 105 units per second |
| To full speed, to a stop | 0.08 s, 0.06 s                                                                                                 |
| Dash | 165 units in 0.20 s, **invincible from its first to its last moment**, then 0.08 s of recovery |
| Stamina | 90 to 150 by the armor (section 4), refills 45 per second after 0.5 s without use. Walking and sneaking never slow that down. |
| Costs | run 14 per second, dash 22, slashes 12, 12 and 18 |
| Slash 1 and 2 | 0.09 s wind-up, 0.08 s active, 0.24 s recovery, 110 degree arc, reach 62 |
| Finisher | 0.18 s wind-up, 0.10 s active, 0.36 s recovery, 150 degree arc, reach 72 |
| Breaking off | A dash can cancel the **first half of the wind-up** and the whole recovery of a slash, but nothing in between |
| Input buffer             | 0.13 s                                                                                                         |
| Hit-stop                 | 0.04 s, 0.09 s for a finisher, 0.12 s for a kill on something large                                            |
| Flask                    | 3 per run, each heals 35 over 0.9 s, at 40% speed, and a hit interrupts it. What was not drunk yet is lost.                    |

An action can start with any stamina above zero, so the last swing always comes out.
Running dry has no extra punishment: it refills like at any other time.

### Noise and sight

| Player | Heard from |
|---|---|
| Sneaking | 45 units |
| Walking | 150 units |
| Running | 300 units |
| Landing a slash | 230 units |

Walls halve every distance.
Enemies see 340 units ahead in a cone of 120 degrees.
An enemy that only suspects something turns and looks first, which is the moment to back off.
It loses track after 6 seconds without seeing or hearing you, searches the last place it knew, and walks back.

### Fair groups

Attacks share a budget of 3 at any moment: a goblet or slinger costs 0.75, an acolyte 1, a fuse 1.5, an ogre 3 and everybody else 2.
Two attacks never start within 0.25 s of each other.
Enemies without a turn keep moving, circle, and take up the free sides.
An enemy outside the screen never starts an attack.

---

## 3. The warrior's abilities

### Defensive, level 2: Deflect

Raise the sword for a moment.
An attack from the front that lands within **0.18 s** of the click does no damage, gives back 25 stamina and stuns the attacker.
Thrown things fly back.
After the window comes 0.30 s in which you are open, and a miss costs 15 stamina.
Holding the button does nothing more than pressing it.

The heaviest attacks (ogre slam, king's slam and charge) can be deflected too, but they push you back 90 units and only stun for half as long.

### Movement, level 5: Vault

Leap up to **230 units** to the pointer, over enemies, fire and low walls, in 0.45 s.
You are above ground attacks but not invincible: anything tall or thrown still hits you.
Clicking slash in the air turns the landing into a **Plunge**, which hits everything within 60 units like a finisher.
It costs 25 stamina and has a cooldown of 5 s, and a Plunge that hits something stunned resets it.

Why it isn't a second dash: the dash is short, instant and goes *through* an attack.
Vault is long and committed, and goes *over* things.
It crosses fire and crowds that a dash can't, and it is an attack, but it is the wrong answer to a swing that is already coming.

### Ranged, level 7: Chain hook

Throw a hook up to **260 units**.
It deals 1 damage, so it never kills anything that matters.

- **Everybody smaller than an ogre** is yanked to your feet and stunned for 0.7 s.
- **Ogres and the king** are too heavy.
  The hook stays in them for 4 s, and pressing `Q` again pulls.
  In the middle of a step, right after a missed attack, or while they are stunned, they stumble and are stunned anew.
  At any other time nothing happens and the hook is gone.

It holds **one charge**, and only 4 melee hits bring it back.
It never recharges with time.

### Special, level 10: Reckoning

A sweep all around you, 130 units wide, after a wind-up of 0.45 s in which you can still walk slowly.
It deals three finishers' worth of damage, and **double to anything stunned**.
It needs a full bar of 100 Resolve:

| Deed | Resolve |
|---|---|
| Deflect | 15 |
| Perfect dodge | 10 |
| Kill something stunned | 8 |
| Finisher that hits | 6 |
| Hit from behind | 5 |
| Being hit | -20 |

After 10 seconds outside a fight the bar slowly drains.
Being hit during the wind-up cancels it and costs half the bar.

### How they combine

| Ability | Combines with |
|---|---|
| **Slash** | **Deflect** and the **hook** stun enemies, which is time for a whole combo. Slash hits recharge the **hook**. Finishers fill **Reckoning**. |
| **Deflect** | Sets up **Vault**: a Plunge on the stunned attacker resets the cooldown. Sets up **Reckoning**: double damage. Sets up the **hook** on heavy enemies, since the pull always works on a stunned ogre. |
| **Vault** | Lands behind enemies for **slashes** from behind. Pressing **Reckoning** in the air makes the landing the sweep, without its wind-up. Reaches what the **hook** has stuck in. |
| **Hook** | Gathers a scattered pack for **Reckoning**. Brings a goblin next to you, stunned, for a **slash** combo or a **Plunge**. Pulls a straggler out of a group. |
| **Reckoning** | Cashes in everything that **Deflect** and the **hook** stunned. Every kill with it gives a **hook** charge back, which starts the next round. |

### Why none can be repeated safely

- Slash alone runs out of stamina after about ten swings.
- Deflect alone does no damage, and packs attack from sides it doesn't cover.
- Vault alone is a 5 s cooldown with an exposed landing.
- The hook alone is one throw.
- Reckoning alone never fills.

Simple bots that each repeat one thing fight every group and the king in the tests, and none of them may clear it all.
A bot that uses everything it has does.

One thing to know: enemies don't grow with your level, so good gear makes the village easier.
With rare gear from about level 14, somebody who does nothing but click still fails at some of the groups.
But whoever runs straight to the king with it can beat him by clicking.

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
| Epic | 6-13 | |
| Legendary | 8-15 | **Committed:** nobody smaller than an ogre can interrupt a charge, though they still hurt. A kill on the glint gives all stamina back. |

**3. Needle** (rare to legendary) - duelist, a long and narrow thrust

| Rarity | Damage | |
|---|---|---|
| Rare | 3-5 | **Point:** hits from behind deal double instead of 50% more, and hits from the front a quarter less. |
| Epic | 4-7 | |
| Legendary | 7-11 | **Threaded:** vaulting over an enemy marks its back for 3 s. Hitting the mark readies Vault again. |

**4. Warden's Edge** (uncommon to legendary) - paladin

| Rarity | Damage | |
|---|---|---|
| Uncommon | 2-5 | |
| Rare | 3-6 | **Ledger:** a deflect stores the damage of that attack. The next finisher within 4 s deals it on top, up to 25. |
| Epic | 4-8 | |
| Legendary | 5-10 | **Paid in full:** deflecting again while something is stored releases it at once, to everything around you, and stuns it. |

**5. Long Chain** (legendary only) - built for nothing but the hook

| Rarity | Damage | |
|---|---|---|
| Legendary | 5-11 | **Leash:** the hook holds 3 charges. For 2 s after being pulled, an enemy takes 75% more from slashes. Everything else takes 25% less. |

The hook still recharges only with melee hits, so it can't be used from afar.

### Armor

Armor decides how much health you have as well as how much a hit takes from it.
Health grows with rarity, so an upgrade is always felt.

It also decides how much stamina there is, because lighter armor leaves more breath.
From the first to the last rarity:

| Chainmail | Town Guard Plate | Runner's Leathers | Butcher's Straps | Smith's Apron | Citadel Robe | Mantle of Stone |
|---|---|---|---|---|---|---|
| 100-120 | 90-100 | 120-150 | 110-130 | 100-110 | 100-120 | 90-100 |

**1. Chainmail** (common to legendary) - the all-rounder, yours from the start

| Rarity | Health | Less damage | |
|---|---|---|---|
| Common | 100 | 10-12% | |
| Uncommon | 110 | 13-15% | |
| Rare | 120 | 16-18% | **Strike back:** for 2 s after being hit, your hits win back up to 40% of what you lost. |
| Epic | 135 | 21-23% | |
| Legendary | 150 | 25-27% | **Get even:** abilities win health back too, and winning back all of it refills your stamina. |

**2. Town Guard Plate** (uncommon to legendary) - paladin

| Rarity | Health | Less damage | |
|---|---|---|---|
| Uncommon | 120 | 17-19% | Dashes cost 5 more stamina. |
| Rare | 130 | 20-22% | **Full guard:** Deflect works in every direction, and stops every attack that lands in its window. |
| Epic | 145 | 26-28% | |
| Legendary | 160 | 30-32% | **Wall of iron:** after three deflects within 6 s, the next one stuns everything near you. |

**3. Runner's Leathers** (common to legendary) - duelist

| Rarity | Health | Less damage | |
|---|---|---|---|
| Common | 85 | 4-6% | Dashes cost 4 less stamina. |
| Uncommon | 90 | 6-8% | |
| Rare | 95 | 8-10% | **Left behind:** a perfect dodge leaves an afterimage that enemies attack for 1 s. |
| Epic | 105 | 11-13% | |
| Legendary | 115 | 13-15% | **Second wind:** a perfect dodge makes the next Vault within 3 s free and ready. |

**4. Butcher's Straps** (rare to legendary) - berserker

| Rarity | Health | Less damage | |
|---|---|---|---|
| Rare | 140 | none | **Open wounds:** health lost in the last 5 s becomes damage on your next finisher that hits, one for one. |
| Epic | 155 | 5-7% | |
| Legendary | 170 | 8-10% | **Bloodburst:** with 40 or more stored, that finisher hits all around you and stuns everything. |

**5. Smith's Apron** (uncommon to legendary) - for those who fight in the fire

| Rarity | Health | Less damage | |
|---|---|---|---|
| Uncommon | 105 | 9-11% | Fire hurts you half as much. |
| Rare | 115 | 12-14% | **Quench:** crossing fire sets your sword alight for 4 s. Its finishers set enemies on fire. |
| Epic | 130 | 16-18% | |
| Legendary | 135 | 18-20% | **Forge:** a Plunge leaves a burning ring for 2 s. It hurts everyone but you, and lights your sword. |

The legendary effect brings its own fire, so the apron also works in worlds without any.

### Rings

**1. Steel Ring** (common to legendary) - the all-rounder, yours from the start

| Rarity | Damage | |
|---|---|---|
| Common | +1 | |
| Uncommon | +2 | |
| Rare | +2 | **Whetted:** the first slash after a dash rolls its highest damage. |
| Epic | +3 | |
| Legendary | +3 | **Variety:** an ability costs half if the one before it was a different one. Reckoning then needs 75 Resolve. |

**2. Fisher’s Anchor** (uncommon to legendary) - hook

| Rarity | | |
|---|---|---|
| Uncommon | +1 damage, reach +15% | |
| Rare | | **Bowling:** whoever is being pulled knocks over those in the way, which stuns them. |
| Epic | +2 damage, reach +30%, recharges after 3 hits | |
| Legendary | +4 damage | **Reel in:** a pull that makes a heavy enemy stumble carries you to him, straight into a Plunge. |

**3. Seal of Grudges** (rare to legendary) - berserker

| Rarity | | |
|---|---|---|
| Rare | +1 damage | **Grudge:** whoever hit you last is marked. Kill it before hitting anyone else to win back 12 health. |
| Epic | +3 damage | |
| Legendary | +7 damage | **Settled:** a settled grudge also fills 40 Resolve. Ogres and the king are settled by three finishers in a row without being hit. |

**4. Metronome** (rare to legendary) - for good timing

| Rarity | | |
|---|---|---|
| Rare | +1 damage | **On the beat:** the sword glints as each slash ends. Pressing the next one within 0.08 s of it costs no stamina. |
| Epic | +3 damage | |
| Legendary | +5 damage | **Three in time:** a combo entirely on the beat ends in a finisher that cuts 100 units through everything ahead. |

**5. The Goblin Crown** (legendary only) - built for nothing but Reckoning

| Rarity | | |
|---|---|---|
| Legendary | +5 damage | **Hollow crown:** Reckoning needs only half a bar. Being hit empties the bar completely, and flasks heal half as much. |

### How they are found (default)

| Item | Feat |
|---|---|
| Common Sword, Chainmail, Steel Ring | From the start |
| Runner's Leathers | 5 perfect dodges in one run |
| Headsman | Kill an ogre |
| Warden's Edge | Deflect 10 attacks in one run |
| Town Guard Plate | Deflect an ogre's slam |
| Smith's Apron | Kill 5 enemies with fire |
| Fisher’s Anchor | Hook 3 enemies out of one group and kill them |
| Needle | Kill 5 enemies from behind that never noticed you, in one run |
| Metronome | Land 10 finishers without being hit |
| Seal of Grudges | Kill the king with less than 20 health |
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

Goblets and slingers are worth 1, goblins, doormen, cutters and burrowers 4, mimics 5 and ogres 15.
Firebugs are worth 3, acolytes 2.5 and fuses 1.5.
Dying keeps the orbs and the meters.

---

## 5. Skill tree

Each class has four starting nodes marked by split rings. Spend one point on a start or on a neighbor of any open node.
Removing a node refunds it and any nodes that can no longer reach an open start. Other paths keep their points.
Both the tree and the equipment can be changed freely between runs.

The Warrior starts at Read the Swing, Into the Wall, Field Drinker or Quiet Work. First Step bridges the upper pair.
The Wizard starts at First Light, Recoil, Afterglow or Lens. The paths form two wings around those four starts.
Hover or focus a node, an attack or a binding for a short training fight with the current keys.
These run in separate worlds without rewards. The exact connections and positions live in `data/nodes.ts`.

### General

| | Node | What it does |
|---|---|---|
| G1 | **First Step** | A slash pressed during a dash comes out as a dash cut: a wide backhand at the end of the dash. It counts as the second slash of a combo. |
| G2 | **Read the Swing** | A perfect dodge gives its stamina back. |
| G3 | **Into the Wall** | Finishers push twice as far. Whoever hits a wall or another enemy is stunned. |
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
| B4 | **Blood Price** | Without stamina, slashes and dashes cost 4 health each. It can't kill you. |
| B5 | **Last Third** | Below 35% health, a finisher kills anybody stunned who is smaller than an ogre outright and gives 6 health back. Flasks no longer lift you above 35%. |

### Duelist

| | Node | What it does |
|---|---|---|
| D1 | **Behind You** | For 1 s after a perfect dodge, your slashes on that attacker count as from behind. |
| D2 | **Double Step** | A second dash right as the first ends costs half and goes twice as far. Pressed too early, it costs double. |
| D3 | **Heel Turn** | You turn around as you vault over someone. The first slash after landing stuns it if it hits its back. |
| D4 | **Meet Halfway** | Vault toward someone the hook is pulling, and you meet in the air. The Plunge from there hits twice as wide. |
| D5 | **Untouched** | After 3 kills without being hit, your dash cuts whatever it passes. One hit ends it. |

**Division builds that should work:** Warden's Edge with P1 to P5, Butcher's Straps with B1 to B5, Needle with D1 to D5.
**Mixed builds that should work:** Provoke with Behind You (call the attack, dodge it, strike its back), and Rampage with Meet Halfway.

Points beyond 20 are kept and shown as "saved".

---

## 6. The map

These were the three ideas that it began with.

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

### How it is put together now

```
 0          CART GATE, where you begin
 1-8        THE VILLAGE    cobbled streets between burning houses, and clearings in the woods
 9-16       THE CELLARS    brick and planks in torchlight, narrow, with corners to be surprised at
 17-24      THE CAVES      cold crystal light, swarms, fissures of fire and ogres
 25-28      THE DEPTHS     a chapel and red carpets
 29-31      THE HALLS      three of them, and the king waits in one
```

- **Every room is drawn by hand** as a small text picture in `data/village.ts`, and 30 of them make a run.
  Every one asks something else of you, and says so in the comment above it: fight around a pillar, pull them off a bonfire one by one, cross while the patrol is turned away.
  They have different sizes, and the hard ones are meant to be hard.
- **Every run lays the way through them anew.**
  It grows room by room (`rules/route.ts`), leans in some direction and bends from one district to the next, so it can go anywhere and has no shape that anybody could know.
  There are loops and dead ends, and the way on can be in any room of a district but its first ones.
  Each room can be mirrored too, and what is in it never changes, so it can still be learned.
- **Nobody knows where the king is.**
  His hall is a dead end like others, somewhere deep in the caves or the depths, and the map doesn't tell it from any other door.
  Which hall it is, from which side it is entered and where in it he sits is different each time.
  A run takes 10 to 26 rooms to get to him, and mostly about 17.
- **Only the room you are in is alive.**
  The bars in its doors stay up until everybody in it is dead, and then they sink and light falls through the doorway.
  Whoever comes in stands at least 200 units from every enemy.
- **The surroundings are solid.**
  A street is a gap between roofs, a cellar is cut out of masonry, a cave out of rock, and a clearing out of trees.
  Nothing ends in a black void, and no wall is just a box.
- **The scale never changes.**
  Rooms that are larger than the screen scroll, and the camera never looks far beyond their walls.
- **Low things** such as barrels, graves and tables block the way but not the view, like fire baskets.
- **The shortcut** is a grate between the cart gate and the coal lift, which is somewhere in the cellars.
  It only opens from below, and then stays open **in later runs too**.
- **The map** in the corner shows the rooms you have seen and the doors that lead on from them, and grows along with what you know.
- **Reaching a new district gives one flask back.**
- A test goes through every room with all four of its doors, and checks that everything in it can be reached.
- What is behind a wall lies in shade: the place still shows a little, but nobody in it does.

**Fire** deals 6 per second and keeps burning for 2 s after you leave it.
Enemies walk around it, but burn just the same when they are pushed, thrown or lured in.
A thin glowing line on the ground shows where it starts to hurt, ragged by a few units but never by more than the player is wide.
Ground that is about to burn glows without flames.
Fire that hurts is always deep orange on burned ground, and in the caves it is molten rock.
Fire baskets and torches only give light, so theirs is pale and low and stays inside its iron.

### Enemies

| | Goblet | Goblin | Ogre |
|---|---|---|---|
| Looks | radius 7.5, lime, spotted, with ears and a bent knife | radius 11, green, with ears, a leather strap and a cleaver | radius 24, amber, with scrap plates and a tree trunk full of nails |
| Health | 4 | 22 | 86 |
| Starting gear kills it in | 1-2 slashes | 4-6 slashes | usually 15-19 slashes |
| Speed | 240 | 192 | 102 |
| Attack | 12, a quick stab after a hop back (0.35 s) | 15, a wide cleave (0.50 s), and a lunge from further away (0.60 s) | 52, a slam with both arms (1.0 s), and a push for 12 against hugging (0.45 s) |
| XP | 2 | 8 | 30 |
| Behavior | Circles, looks for your back, flees for a moment when alone | Walks straight at you and overshoots its lunge, which leaves it open for 0.7 s | Slow to turn, stands still for 1.2 s after a slam |

After chainmail, the ogre's slam takes about 46 of 100 health.
Hit counts were worked out with 40,000 simulated kills each, and the prototype will show whether they feel right.

Eight more came later, and each has one trick and one answer to it.
Three of them live wherever they fit, and the others belong to one part of the dungeon, so that it plays differently from the last one.

| | Lives in | Health | XP | Trick | Answer |
|---|---|---|---|---|---|
| **Slinger** | everywhere | 6 | 3 | Throws stones from far away (11), over tables and fences | It has nothing for up close. Or send the stone back |
| **Doorman** | everywhere | 30 | 8 | Holds a door in front. Slashes and rays bounce off, and the combo begins anew | Bait its bash (14), get behind it, leap, hook, or break through with a finisher |
| **Cutter** | everywhere | 24 | 8 | Three cuts (11, 10, 16), and the last one comes late | Don't dodge too early. Stopping one stops the rest |
| **Firebug** | the village | 14 | 6 | Throws a flask to where you stand, and the ground burns there for 3.4 s | Keep moving, and let its friends walk into it |
| **Mimic** | the cellars | 38 | 10 | Is a crate until you come within 92 units, and then bites (20) | Now and then a crate blinks. The first hit is yours then |
| **Fuse** | the caves | 8 | 3 | Runs up and blows up (30 to everybody within 92 units) | Kill it among its friends. Its keg goes off 0.8 s later, and sets off others |
| **Burrower** | the caves | 24 | 9 | Moves under the ground, where nothing reaches it, and breaks out below you (18) | The mound follows you until shortly before. After that it needs 1.4 s |
| **Acolyte** | the depths | 14 | 6 | Its prayer lets all others take one blow for free | Everything it blessed is bare again once it is dead |

The bars stay up while a mimic lives, and once nobody else is left it blinks much more often, so nobody has to search for long.

Their numbers are the same at every level.
The village doesn't grow with you, so getting stronger is felt, and harder fights are what later worlds are for.

### XP

A full clear has 53 goblets, 21 goblins, 8 ogres, 35 of the others and the king, which is 822 XP.
If that takes 40 minutes, it is about 21 per minute, which nobody has measured with these rooms yet.
In turn, the king gives an epic orb every 6 times instead of every 10.
That gives level 5 after 45 minutes and level 20 after 12 hours.

Later worlds follow `15 × 1.135^(level - 19)` XP per minute.
Level 99 to 100 then takes about 7 hours, which is 3 to 4 days at 2 hours a day.

---

## 7. The Ogre King

320 health, about 60 slashes with starting gear, and 3 to 4 minutes long.
Slash and dash are enough for everything he does.

**Entrance.**
The doors of the hall fall shut behind you.
A long burning carpet leads to where he should be, but he sits wherever he likes, with his back to you, eating.
He stops, puts on his crown, and stands up, and up.
His name and health bar burn in across the top.
From the second visit on it takes 2 seconds instead of 6.

### Phase 1: the hall is yours

Three to five stone pillars carry the roof, and they are the key to the phase.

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
The static island returns with a crown marking the completed world.

---

## 8. Screens

- **The box** uses the dark surface and the shadows of the app, and stays dark in light themes, as the shows of rewards do.
- **Opening it:** a sixth icon in the title bar, or `Ctrl+G`.
  It is there even without a server.
- **Island:** drawn in the cut-paper style of the home (`docs/art-style.md`), with moving fire, smoke and small goblins.
- **ENTER** uses the dot letters of `Title.svelte` in Steel: carved sockets whose lights come on when you hover over it or press Enter.
  The letters N and R are new and follow the same 5 by 7 grid.
- **Bars:** health, stamina and Resolve are rows of small lights at the top, in the middle, without a panel around them.
  Each light is worth 10, so a longer row really is more.
  Health is red, and the level is in a ring to the left that fills up with XP.
  Flasks are to the right.
- **Abilities** are painted pictures along the lower edge (`data/icons.ts`), in the order in which they are learned.
  One that has to come back lies in the dark and fills up with color from below.
  What the robot makes only has a sign, on a card like the others.
  Nothing covers the middle.
- **The look of the game itself** is dark and analog, and light does the drawing.
  Everybody is a softly glowing circle with a few bold details: chainmail and a helmet, ears, a strap, scrap plates.
  Nobody has arms or hands, and weapons float at their side.
  The ground is black until light falls on it, and then it shows stone slabs.
  Torches flicker on brick walls whose edges are rows of small lamps.
  Whoever falls leaves a stain, and fast movement leaves some light behind.
  Menus, the island and other screens have their own look.
- **Sneaking** shows what every enemy can see that hasn't noticed the player, as light that falls from their eyes onto the ground.
  It ends at walls and comes around corners, and the rest of the room gets darker.
  The more suspicious somebody is, the closer a warmer light creeps to the player, and when it arrives they know.
  A test compares it with what the rules say they see.
- **Choosing a class** opens their cells, side by side, with everybody in what they wear.
  They look at the pointer, and whoever is pointed at fights through all of their abilities.
  A class that isn't unlocked stands in the dark behind bars, which go up once it is paid for.
- **XP** is a thin line at the very bottom that is always there.
  It grows when you gain some, and does nothing else.
- **Previews:** whoever points at a skill, an ability or a key sees it played by the real game, with the same rules and the same drawing.
  It runs slower than the game, and slower still around the moment that counts.
  The keys light up when they are pressed, and one short line says what to do.
  Health, stamina, Resolve and damage only show where they are the point.
- **Inventory:** the item you look at is as large as there is room for, on an ink splat in the color of its playstyle.
  Paladin, berserker and duelist items have the colors and splats of the skill tree, and fire, the hook, timing and Reckoning have their own.
  Its rarities are sockets on a lit rail, like the nodes of the tree, and an orb is put into the next one.
  Everything of the same kind stands in a rack below, and what you haven't found is a dark shape with the feat that gives it.
- **Colors:** kinds of enemies differ by color and size.
  Bright red is only ever used for an attack that is about to land.
- **The warrior** is a white circle, and every sword and armor has its own look on him.
- **There is no audio.**
  Everything that a sound would tell is shown instead: every attack has its tell on the ground and in the body, and enemies that notice something get a mark over their head.
- **Options** hold the keys and the strength of the shake, which belong to the device and not to the save.
  A key that is already taken swaps with the other one, so nothing is ever without a key.
  Test builds also have the developer toggle there.
  The toggle plays on a **separate save**, so testing can't touch your real one.

---

## 8b. The Arcane Wizard

The Warrior starts unlocked. The Arcane Wizard costs five pearls once through the same ledger as the gallery.
Unlocking requires a connection. This device caches confirmed purchases for offline play.
Switch classes in the roster between runs. Each has its own XP, level, skill points and equipment.
Orbs, world clears and shortcuts are shared. Older saves carry their shared level to every previously played class.

| Level | Ability | What it does |
|---|---|---|
| 0 | Arcane Ray | Hold to light stars and release to fire. A full ray pierces every target in its path. |
| 2 | Prism | Place a crystal and shoot through it to split the beam toward three nearby enemies. |
| 3 | Crosscast | While charging, plant a mirror and move. Release for a second ray from the mirror at 55% power for 10 extra stamina. Without charging, time the same button to banish an attacker. |
| 5 | Blink | Teleport without dropping a charge. A rift draws enemies to your old position. Aim at a prism to swap places with it. |
| 8 | Death Ray | Turn the first target to dust. The king takes 60 damage. |

Looking Glass turns the mirror into a prism after firing a full ray. Supernova consumes a prism in a collapsing rift for double damage and a stun.

- **What keeps it fair:** he has less health, crawls while he channels, and a hit or a dash puts the stars out.
  A ray is at its strongest within 200 units and only half as strong at the end of its reach, so safety costs damage.
- **The tree:** Riftwalker is about Blink and Banish, Prismatist about prisms, and Annihilator about full rays and the Death Ray.
- **Balance:** a bot that never misses needs about a quarter less than a warrior of the same level, counting time and lost health.
  Nobody who plays by hand aims like that, so this is where it should be until somebody has played him for a while.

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
  rules/made/      what the robot makes: its checks, its effects, and how it gets into the game
  draw/            the scene and its effects
  screens/         selector, hints, what is shown during a run and at its end
  menu/            gear, tree, options
  world/           the island of each world
```

- Items and nodes are data that name an event ("on deflect"), a condition and an effect.
  A new one needs code only if its effect is of a kind that doesn't exist yet.
- The robot can make new ones too, see `docs/agent.md`.
  What it makes is the same kind of data, checked by `rules/made/check.ts` and put into the game by `rules/made/install.ts`.
- A class says which ability sits in which slot.
  Each class defines its own unlock levels for the shared controls.
- All XP goes through `gainXP(amount, source, id)`.
  The id makes sure that nothing counts twice, which matters once finished tasks give XP through the server.

### Keys

The app isn't a normal browser, and Ctrl+W doesn't close anything in it, so **Ctrl can stay as sneak**.
`F` interacts with things: the grate, doors, and whatever later worlds bring.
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
| No checkpoints within a run | A run is one sitting, and flasks lose their meaning if they all refill. A new district gives back just one. |
| Monsters don't come back within a run | Otherwise the best way to level would be to stay at one door. |
| Leaving counts like dying | You keep everything, so there is nothing to abuse. |
| The game isn't on the phone | It needs a mouse and a keyboard. The icon is hidden there. |

## 11. What you get to review next

**Phase 2** is one plain room with movement, stamina, dash, slash, and one goblet, goblin and ogre.
It has keys to place enemies, to slow time down, and to show the real hitboxes.
**Phase 3** is the whole dungeon: the map, enemy groups, fire, the king, death and victory.
**Phase 4** is everything that lasts: XP and levels, the four abilities, 15 items, orbs, 20 nodes, the menu and the save.
**Phase 5** is everything around a run: the island where you pick a world, the options, hints for a new player, and the two ways a run ends.
An update of the app never starts while a run is going on, even if it is paused.
