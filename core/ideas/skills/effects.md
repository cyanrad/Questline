# The language of effects

Something that acts is a list of rules.
Each says **when** it listens, what has to be true (**if**, all of it), and what happens (**do**).
Everything that isn't needed is 0 or empty, but always there.

## when

| when | The moment | Who is there |
|---|---|---|
| slash | A slash of the combo begins | nobody |
| before-hit | A hit is about to deal its damage, which can still change | the one who is hit |
| hit | It landed | the one who was hit |
| kill | Somebody died of the player | the one who died |
| deflect | An attack was stopped | the attacker |
| missed-deflect | Defending met no attack | nobody |
| perfect-dodge | A dash avoided an attack at the last moment | the attacker |
| hurt | The player was hit | the attacker |
| leap-over | A leap went over somebody | the one below |
| plunge | A leap ended in a Plunge | nobody |
| drank | A flask was finished | nobody |
| dash | A dash began | nobody |
| ability | An ability was used, see slot | nobody |
| full-ray | Only the wizard: a ray with all stars | nobody |

slash, before-hit, hit, kill, dash, drank, ability and full-ray happen all the time.
A rule about them needs a condition that the player brings about, or every from 2, or rest from 3.
Otherwise it is a passive bonus, and is refused.

## if

- About the hit: finisher, behind, stunned, unaware (nobody noticed the player yet), by-slash, by-ability, by-fire (only with kill).
- About the enemy: small (everybody up to a mimic), heavy (ogres and bosses), burning, marked (by name).
- About the player: health-below, health-above and stamina-below with a part like 0.35, sneaking, after-dash, after-ability, after-deflect (shortly afterwards), untouched (not hit for amount seconds).
- About the fight: alone (only one hunts), surrounded (amount or more are close).
- Memory: flag and no-flag (a name that lasts for seconds), count (a name reached amount).
- slot, only with when ability: the name is defend, move, ranged or special.

A mark, flag or count that is asked for has to be set by the same thing, and one that is set has to be asked for.
A count also needs a reset.
Marks and flags belong to the thing alone: nothing else in the game knows them.

## do

| what | Needs | What it does |
|---|---|---|
| times, extra | times or count, only with before-hit | Multiplies this hit, or adds to it |
| finish, best | with slash or before-hit | Makes it a finisher, or rolls the highest damage |
| as-behind | with before-hit | Counts as from behind |
| free | with slash | It costs no stamina |
| push, stun | reach, or seconds | On whoever is there. With reach, stun is all around |
| mark, unmark | name, seconds | On whoever is there |
| flag, end-flag, count, reset | name, seconds for a flag | Memory |
| heal, stamina, resolve | count | At most 15, 50 and 25 |
| ready-move, ready-ranged | | That ability is ready again |
| burst | times, wide | All around whoever is there, or around the player if reach isn't 0 |
| slam | times, reach, wide | A round blow where the player aims |
| cut | times, reach, wide in degrees | In front |
| lance | times, reach, wide as half its width | Everybody on a line |
| shots | times, count, reach, wide in degrees | Lights that fly. seconds sets on fire |
| ring, fire | wide, seconds | Burning ground: a ring around the player, or a patch where they aim or where somebody is. Their own fire never hurts them |
| ignite, slow | seconds | On whoever is there, or all around with reach |
| decoy | seconds, up to 2.5 | An image that enemies attack instead |
| pull | reach | Drags everybody small to the player |
| slide, teleport | reach | Moves the player ahead, or to where they aim |
| mercy | seconds, up to 0.4 | Nothing can hit the player |
| leap | reach, wide, times | Only in abilities, and last: jumps to where they aim and strikes there |
| guard | seconds, up to 0.5 | Only in abilities: stops attacks from the front |

What a rule sets off counts as nothing else: it never triggers another rule.
times is a multiple of what the weapon rolls: 1 is a slash, 1.25 to 2 is strong, and only a special goes beyond.

## Good and bad

- Good: "After 3 kills without being hit, your dash cuts whatever it passes. One hit ends it."
  It changes how somebody plays, and can be lost.
- Good: "A deflect stores the damage of the attack. A finisher within 4 s deals it on top."
  Two things that the player does become one plan.
- Bad: "Slashes deal 10% more damage."
  Nobody plays differently.
- Bad: "Every hit heals 2."
  It happens by itself and makes flasks pointless.
- Bad: "10% chance to stun."
  Nobody can plan with luck.

The text says exactly what the rules do, with the same numbers.
What times stands for is written in words: "hits everybody around them", "for half as much again", never "for 1.5x".
Read both once more before you hand it in.
