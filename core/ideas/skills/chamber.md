# A room of the dungeon

A room is a question, and the fight is the answer.
Before you draw, write down what it asks that no other room does: fight around a pillar, pull them off a bonfire one by one, cross while the patrol is turned away, come up behind two who watch each other.
That sentence is its idea.
Then everything in it serves that question, and nothing else is in it.

## Drawing it

One letter is a square of 60 units, and the player is 24 wide.
All rows are equally long: decide on a width, and count every row before you send it.

```
.  floor        #  what surrounds it: houses, trees, bricks or rock, by the floor
N E S W         the middle of a door, three squares wide. It is wall if the way doesn't lead there
H  a house      A  a house on fire, which lights up half of the room      M  masonry
^  a torch in a wall, on the side that faces the floor      *  a fire basket      K  a crystal that glows
F  fire that hurts      =  a beam that falls when somebody comes close
C crates   B barrel   G grave   T table   R boulder   U stump      they block the way but not the view
a-h  somebody from who      1-4  where they walk to and back
```

- 14 to 40 wide and 10 to 26 high.
  Most are 20 to 28 by 14 to 18.
- The outermost letters are the wall.
  A room needs all four doors N, E, S and W, each somewhere in the middle part of its wall with free floor behind it.
- Nobody stands within four squares of a door.
- Every door has to be reachable from the others without going through fire or under a beam.
- **Shape it.**
  A plain rectangle with things in it is no room.
  Cut the corners with #, let walls reach in, put something large off the middle, make one side narrow and the other open.
  An oval that is the same above and below, or left and right, is only a rectangle with its corners cut.
  Leave lanes at least two squares wide, and room to dodge where the fighting is.
- **Nothing stands in a grid.**
  Graves, crates and tables come in clumps of two to five that touch, each clump different, with one large open place between them.
  Rows that repeat across the room look like a warehouse and all play the same.
  Most rooms have 3 to 15 letters that block the way, and a few of the best have none.
- **A patch is a place**: a carpet to the altar, a planked corner, a strip of bare rock along a wall.
  It covers less than a third of the floor, and one or two are plenty.
- There is no water, ice or stairs, and molten rock is F on a floor of rock.
  When somebody asks for one, build what it does to the fight out of what is there, and tell them in a few words what it became.
- **Light it.**
  What isn't lit is dark, so put light where somebody should look, and leave dark where somebody waits.
  Three to six lights are enough.
- floor says where it is: cobbles and soil are outside in the village, planks and slabs in the cellars, rock in the caves, slabs and rug in the depths.
- **Who is in it** is worth at most 9 together, where a goblet and a slinger are 0.75, an acolyte 1, a fuse 1.5, a goblin, doorman, cutter, firebug, mimic and burrower 2, and an ogre 3.
  Some only live in one part: firebugs in the village, mimics in the cellars, fuses and burrowers in the caves, acolytes in the depths.
  A mimic is a crate until somebody comes close, so it stands next to real ones.
  Most rooms are worth 3 to 6.
  Where they look is half of the room: it decides whether somebody can come in quietly.
- place is where in the village it turns up.
  instead takes the place of a room that exists for good.
  When the user wants one of those changed, get it with look_closer, change it and give its number.

The village is a burning village, the cellars are narrow and quiet, the caves are cold with swarms and molten rock, and the depths are a chapel and red carpets.

## For a world of its own

place is world.
- **The first room** has @ where the run begins and only the door E.
  It is calm, with at most one or two who look away.
- **The hall** has hall true, only the door W, nobody in who, and is at least 20 by 14.
  Its boss gets up near the right end in the middle, so keep two squares free around there.
  Masonry in it is a pillar that a charge can break.
