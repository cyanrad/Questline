import type { EnemyKind } from './enemies.ts';
import type { Made } from './made.ts';
import type { Low } from './rooms.ts';

/**
 * The rooms of the Burning Village and what lies below it. One letter is one square of 60 units.
 *
 *   .  floor          #  what surrounds the room: houses in the streets, trees in the fields, bricks or rock below
 *   N E S W           where a door is if the route leads that way, three squares wide. Otherwise it is wall.
 *   H  a house        A  a house on fire, which lights up half of the room      M  masonry
 *   ^  a torch on the wall, on the side that faces the floor                    *  a fire basket      K  a crystal
 *   F  fire           =  a beam that falls when somebody comes close
 *   C crates   B barrel   G grave   T table   R boulder   U stump               low: they block the way but not the view
 *   @  where a run begins     D  the grate
 *   a-h  somebody in `who`    1-4  where they walk to and back
 */
export type Floor = 'cobbles' | 'soil' | 'planks' | 'slabs' | 'rock' | 'hall' | 'rug';
export type District = 'village' | 'cellars' | 'caves' | 'depths';
/** The built-in ones have numbers. */
export type PlanId = number | Made;
export type Way = 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw';
export interface Guard { kind: EnemyKind; looks: Way; walks?: string }
export interface Plan {
  name: string;
  district: District;
  /** Where a boss waits. It has one door, in the west. */
  hall?: boolean;
  /** Where he may be this time, in squares. If nothing is said, across from the door. */
  seats?: [number, number][];
  floor: Floor;
  rows: string[];
  who: Record<string, Guard>;
  /** Another floor in some part of it: x, y, width and height in squares. */
  patches?: [Floor, number, number, number, number][];
}
export const THINGS: Record<string, Low> = { C: 'crates', B: 'barrel', G: 'grave', T: 'table', R: 'boulder', U: 'stump', '*': 'basket' };
export const WAYS: Record<Way, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: -135, n: -90, ne: -45 };

const knife = (looks: Way, walks?: string): Guard => ({ kind: 'goblet', looks, walks });
const guard = (looks: Way, walks?: string): Guard => ({ kind: 'goblin', looks, walks });
const ogre = (looks: Way, walks?: string): Guard => ({ kind: 'ogre', looks, walks });
const one = (kind: EnemyKind, looks: Way, walks?: string): Guard => ({ kind, looks, walks });
const plan = (name: string, floor: Floor, who: Plan['who'], drawing: string, patches?: Plan['patches'], seats?: Plan['seats']): Omit<Plan, 'district'> =>
  ({ name, floor, who, patches, seats, rows: drawing.trim().split('\n').map((row) => row.trim()) });

/** What the last room of a run is called in the route. Which of the halls it is differs. */
export const HALL = 29;
export const HALLS = [29, 30, 31];
export const SHORTCUT = [0, 9];
/** One of these comes right after the gate. */
export const GENTLE = [1, 2, 4, 6];

/** The way through them changes in every run, and how each of them lies. But what is in a room never does, so each can be learned. */
export const VILLAGE: Plan[] = ([
  // THE VILLAGE

  // 0. Both look away from the road. Whoever walks up quietly gets a free first hit.
  plan('Cart gate', 'cobbles', { a: knife('ne'), b: knife('se') }, `
    ######################
    #....HHHH.......AAAAA#
    #....HHHH.......AAAAA#
    #..D.HHHH.......AAAAA#
    #................a...#
    #.........CC.........#
    #.@.......C.....*....E
    #....................#
    #....................#
    #....CC........b.....#
    #*...C....HHHHH......#
    #.........HHHHH....FF#
    #.........HHHHH....FF#
    ######################`),

  // 1. One guard holds the fork in the light. The side alleys lead around him: a knife waits in one, and fire in the other.
  plan('Three streets', 'cobbles', { a: guard('w'), b: one('firebug', 's'), c: knife('n') }, `
    ############N############
    #.......................#
    #....................b..#
    #....HHHHHH....AAAAA....#
    #....HHHHHH....AAAAA....#
    #....HHHHHH....AAAAA....#
    #.......................#
    W............*..a.......E
    #.......................#
    #.....AAAAAA...HHHHH....#
    #.....AAAAAA...HHHHH....#
    #.....AAAAAA...HHHHH....#
    #.......C............c..#
    #......CC...............#
    ############S############`),

  // 2. A crypt stands in the middle of the graves. The two behind it only come if they hear the first one die.
  plan('Six graves', 'soil', { a: guard('w'), b: knife('e'), c: knife('n') }, `
    ##########N##########
    ###...............###
    ##....G...G...G....##
    #..................##
    #...................#
    #.....G..MMMM.b.....#
    #........MMMM.......#
    W....a...M^MM.......E
    #...................#
    #.....G.......c.G...#
    ##.........*.......##
    ##..............G..##
    ###...............###
    ##########S##########`),

  // 3. A file marches up and down a long road, behind a door. Let it pass and cut its tail, or meet it between the fires.
  plan('Watch road', 'cobbles', { a: one('doorman', 'e', '1'), b: knife('e', '2'), c: knife('e', '3'), d: knife('e', '4') }, `
    #################N##################
    #HHHHHH.......................AAAAA#
    #HHHHHH.....HHH...*....HHHHH..AAAAA#
    #HHHHHH.....HHH........HHHHH..AAAAA#
    #.......c.....................3....#
    W......d.a...................4.1...E
    #.......b.....................2....#
    #..................................#
    #.....FFF..AAAAA....*......C...FF..#
    #.....FFF..AAAAA..........CC...FF..#
    #..........AAAAA...................#
    #################S##################`),

  // 4. Two stand right under the loose beam. Bring it down on them, before the sling behind the long table finds you.
  plan('The rafters', 'planks', { a: guard('w'), b: knife('w'), c: one('slinger', 'w') }, `
    ########N###########
    ######......########
    ######......####^###
    #^####...........c.#
    #..................#
    #......=......TT...#
    #......=.a....TT...#
    W......=..b...TT...E
    #......=......TT...#
    #.............TT...#
    #...^M.............#
    #...MM............##
    #..*MM........BB..##
    #...MM.......BBB..##
    #########S##########`, [['rug', 13, 4, 4, 7]]),

  // 5. The forge burns between two pairs. Kick the near one into the coals before the far one is around it, for it brings more fire.
  plan('Smithy', 'cobbles', { a: guard('w'), b: knife('w'), c: one('firebug', 'sw'), d: knife('nw') }, `
    ###########N###########
    #HHHHH................#
    #HHHHH................#
    #HHHHH.....MMMM....CC.#
    #..........^MM^.....C.#
    #.........MFFFFM..c...#
    #........a.FFFF.......#
    W..........FFFF...*...E
    #........b.FFFF.......#
    #.........MFFFFM......#
    #.................d...#
    #..BB...........AAAAA.#
    #..B............AAAAA.#
    #...............AAAAA.#
    ###########S###########`, [['slabs', 8, 4, 10, 7]]),

  // 6. Nobody else is here. A duel in a clearing, with stumps to get a breath behind.
  plan('Woodcutter', 'soil', { a: guard('n') }, `
    #######N#######
    ####.......####
    ###.........###
    ##....U......##
    #.............#
    #..........U..#
    W.............E
    #...U...a.....#
    #.............#
    ##...........##
    ###...*....C###
    ####......C####
    #######S#######`),

  // 7. The short way through is a trap: seven of them around a bonfire. The stalls split them into two waves.
  plan('Bonfire market', 'cobbles',
    { a: guard('e'), b: one('doorman', 'w'), c: knife('s'), d: knife('n'), e: one('firebug', 'sw'), f: one('slinger', 'nw'), g: knife('n') }, `
    #############N#############
    ##HHHH...............HHHH##
    ##HHHH...............HHHH##
    ##HHHH...............HHHH##
    #.........................#
    #.....CCC...c.....CCC.....#
    #..................e......#
    #............FFF..........#
    W........a...FFF...b......E
    #............FFF..........#
    #..................f......#
    #.....CCC...d..g..CCC.....#
    #.........................#
    ##AAAA...............HHHH##
    ##AAAA...*.......*...HHHH##
    ##AAAA...............HHHH##
    #############S#############`),

  // 8. An ogre early on, for whoever dares. Bait his swing under the timber.
  plan('Lumber yard', 'soil', { a: ogre('n') }, `
    ##########N###########
    ####.............#####
    ##......U.........####
    #..CCC...............#
    #..CCC......====.....#
    #....................#
    W...........U........E
    #.....===............#
    #............a.......#
    #................CC..#
    ##..U............CC.##
    ##......*......U...###
    ####.............#####
    ##########S###########`),

  // THE CELLARS

  // 9. The lift is in a cell behind the guard. The two beside it come around both ends of the wall. And count the crates.
  plan('Coal lift', 'slabs', { a: guard('w'), b: knife('w'), c: knife('w'), d: one('mimic', 'w') }, `
    ##########N##########
    ####............#####
    ####............^####
    #...................#
    #..BB.........b.....#
    #..B.........MMM....#
    #............M......#
    W.....*..a...M..D...E
    #............M......#
    #............MMM....#
    #.............c.....#
    #..............CC...#
    ###^...........Cd.###
    ###..CC...........###
    ##########S##########`),

  // 10. Everybody sees over barrels, and nobody gets through them. The guard walks the outer lane.
  plan('Wine racks', 'slabs', { a: guard('e', '1'), b: knife('s'), c: one('slinger', 'n'), d: knife('s') }, `
    ##^#######N#######^##
    #...a..........1....#
    #...................#
    #...BB..BBB..BBB....#
    #...................#
    #......b............#
    #...BBBB..BB..BBB...#
    W...................E
    #...BBB..BBBB.BB....#
    #............c......#
    #...................#
    #...BBB..BB..BBBB...#
    #.................d.#
    #...................#
    ##^#######S#######^##`),

  // 11. A crooked passage with three gates, and one guard in each. None of them sees the next, and the last has brought a gate.
  plan('Portcullis', 'slabs', { a: guard('w'), b: guard('s'), c: one('doorman', 'w') }, `
    #############N#############
    #######..............######
    #######....#^#.......######
    #.....#....###.......^###.#
    #.....^....###........###.#
    #..........###............#
    #........a.###.....c......#
    W..........###............E
    #..........^##............#
    #.....#...........###.....#
    #.....#...b.......###.....#
    #######...........^##.....#
    #######...........#########
    #############S#############`),

  // 12. A windmill of walls. Somebody stands behind every corner, but only ever one.
  plan('Blind corners', 'slabs', { a: knife('w'), b: guard('s'), c: knife('e'), d: one('cutter', 'n') }, `
    #########N#########
    #.................#
    #.................#
    #...MMMMMM...M....#
    #............M.b..#
    #............M....#
    #....a.......M....#
    #......MM....^....#
    #......MM.........#
    W.................E
    #...^........MM...#
    #...M........MM...#
    #...M......c......#
    #...M.............#
    #.d.M...MMMMMM....#
    #.................#
    #.................#
    #########S#########`),

  // 13. Two long tables with a sling behind each. Vault them, or be met at both ends under their stones.
  plan('Mess hall', 'planks', { a: guard('e'), b: guard('w'), c: one('slinger', 's'), d: one('slinger', 'n') }, `
    ####^#######N#######^####
    #.......................#
    #.......................#
    #......c................#
    #....TTTTTTTTTTTTT......#
    #.......................#
    #.......................#
    W........a.........b....E
    #.......................#
    #.......................#
    #....TTTTTTTTTTTTT......#
    #................d......#
    #..................BB...#
    #*................BBB...#
    ####^#######S#######^####`, [['rug', 4, 6, 16, 3]]),

  // 14. Two rotten beams over a pack of knives. Run between them and let the roof do the work. One crate in the corner is hungry.
  plan('Rotten supports', 'planks', { a: knife('n'), b: knife('n'), c: knife('n'), d: knife('w'), e: knife('w'), f: one('mimic', 'ne') }, `
    #########N#########
    ###..........######
    #^#..........^#####
    #.................#
    #....=====........#
    #.............d...#
    #.....a.b....=....#
    W............=....E
    #.......c....=....#
    #............=....#
    #^#............e..#
    ###CC........##^###
    ###Cf.......FF#####
    ###.........FF#####
    #########S#########`),

  // 15. A round furnace with the fire in the middle. Walk him around it, and strike while he turns.
  plan('Kiln', 'slabs', { a: ogre('w') }, `
    #########N#########
    #####.........#####
    ###^...........^###
    ##...............##
    ##...............##
    #......FFFFF......#
    #......FFFFF......#
    W......FFFFF.a....E
    #......FFFFF......#
    #......FFFFF......#
    ##...............##
    ##...............##
    ###^...........^###
    #####.........#####
    #########S#########`),

  // 16. Two watches cross in the middle. Slip into a corner and wait until they are apart, but not into every corner.
  plan('Shift change', 'slabs', { a: guard('e', '1'), b: knife('e', '2'), c: guard('n', '3'), d: knife('n', '4'), e: one('mimic', 'sw') }, `
    ###########N############
    ########.......#########
    ########..3....#########
    ####^###...4...###^#####
    #......................#
    #......................#
    #...BB..........CC.....#
    #...B...........eC.....#
    #......a..........1....#
    W.....b..........2.....E
    #......................#
    #..CC............B.....#
    #...C.....cd....BB.....#
    #......................#
    ####^###.......###^#####
    ########.......#########
    ########.......#########
    ###########S############`),

  // THE CAVES

  // 17. A wedge of rock parts the cave. Each side can be fought alone, as long as the other hears nothing. Below, the ground itself is one of them.
  plan('Blue fault', 'rock', { a: guard('sw'), b: knife('w'), c: one('burrower', 'nw'), d: knife('w') }, `
    ############N############
    #####...............#####
    ###..........K........###
    ##.......a...........####
    ##...............b....###
    #.......####...........##
    #......#########........#
    W....K.############.....E
    #......##########....K..#
    #.......#####..........##
    ##...............d.....##
    ##.......c............###
    ###...R............######
    #####...........K########
    ############S############`),

  // 18. He walks behind a ledge and shows his back at every turn. The two in front are the alarm.
  plan('The shelf', 'rock', { a: ogre('e', '1'), b: knife('e'), c: one('slinger', 'e') }, `
    ############N############
    ####................#####
    ##....................###
    #.....a..........1.....##
    #..K....................#
    #.......................#
    #.....############......#
    W....##############.....E
    #......##########.......#
    #...b..................##
    #...c...R............####
    ##.........K......#######
    #####..........##########
    ############S############`),

  // 19. Hot seams split the floor. Whoever chases has to come over the bridges, one after another. Stones don't.
  plan('Fissures', 'rock',
    { a: knife('w'), b: knife('w'), c: one('slinger', 's'), d: knife('w'), e: knife('n'), f: one('slinger', 'w'), g: guard('w') }, `
    #############N#############
    ###......F........F.....###
    ##.......F........F......##
    #........F........FF......#
    #...K....FF........F..g...#
    #.........F...c....F......#
    #.............FF.......K..#
    W..............F...d......E
    #.........F....F..........#
    #......a..F...eFF..F..f...#
    #........FF.....F..F......#
    ##.....b.F......F..F.....##
    ###..K...F......F..FF...###
    #####....F.........F..#####
    #############S#############`),

  // 20. One tooth of rock, and everybody around it. Keep it between you and the ogre. It is no help against what comes from below.
  plan('Split tooth', 'rock', { a: ogre('s'), b: one('burrower', 'sw'), c: knife('ne'), d: knife('sw') }, `
    ##########N##########
    #####...........#####
    ###..............####
    ##...b........d...###
    #..................##
    #..K....###.........#
    #......#####........#
    W......######..a....E
    #......#####........#
    #.......###......K..#
    ##..................#
    ##..c..............##
    ###......K.......####
    #####..........######
    ##########S##########`),

  // 21. Boulders all over. They stop feet but no hook, no ray and no eyes.
  plan('Scree', 'rock',
    { a: one('burrower', 'n'), b: guard('s'), c: knife('e'), d: knife('w'), e: knife('w'), f: one('slinger', 'w') }, `
    ############N############
    ######..........#########
    ###.................#####
    ##.....R......K.......###
    #........RR.......R....##
    #....R.......a......e...#
    #...............R.......#
    W......c....R......d....E
    #.........R.............#
    #...K.........b...R.f...#
    ##.....RR.............###
    ##..........R......K..###
    ###.................#####
    #######........##########
    ############S############`),

  // 22. A nest around one light. Eight of them, and a crescent of stones to fight from. Two carry what is enough for all.
  plan('Hatchery', 'rock',
    { a: knife('nw'), b: knife('n'), c: one('fuse', 'n'), d: knife('e'), e: knife('s'), f: knife('se'), g: one('fuse', 'w'), h: knife('e') }, `
    #########N#########
    #####.........#####
    ###.............###
    ##...............##
    ##...............##
    #......a.b.c......#
    #...R.............#
    W...R....K..d.....E
    #...R.............#
    #....R...e.f......#
    ##...RRR.......g.##
    ##...............##
    ###..h..........###
    #####.........#####
    #########S#########`),

  // 23. A long tunnel with a weak ceiling, and the two who carry the powder. Run, and let it all come down behind you.
  plan('Powder drift', 'rock', { a: guard('w'), b: guard('w'), c: one('fuse', 'w'), d: one('fuse', 'w'), e: knife('w') }, `
    #################N#################
    ########.............########.#####
    ###..............R..............###
    ##....K....=.............=.......##
    #..........=d............=........#
    #........c.=.............=...e....#
    W..........=..a....R.....=..b.....E
    #..........=.............=....K...#
    #...............R.................#
    ##....R............K............###
    #####...............R....R...######
    #################S#################`),

  // 24. Two ogres in two chambers, and a neck between them. Wake one, not both.
  plan('Twins', 'rock', { a: ogre('w'), b: ogre('e') }, `
    ##############N###############
    #####......#.....#......######
    ###.........................##
    ##..................K........#
    #..K.........................#
    #............####............#
    #...........######...........#
    W......a....######....b......E
    #...........######...........#
    #............####............#
    #............................#
    ##.........................K.#
    ###...K.....................##
    #####......#.....#......######
    ##############S###############`),

  // THE DEPTHS

  // 25. He sees whoever comes from the west. The four beside the nave see whoever runs from him, and one of them prays for him.
  plan('Vigil', 'slabs', { a: ogre('w'), b: knife('s'), c: knife('n'), d: one('acolyte', 'sw'), e: knife('nw') }, `
    ###########N###########
    ######...........######
    ######^.........^######
    #.....................#
    #...G...b..G......d...#
    #...G......G..........#
    #.....................#
    W.........*...a...*...E
    #.....................#
    #...G......G..........#
    #...G...c..G......e...#
    #.....................#
    ######^.........^######
    ######...........######
    ###########S###########`, [['rug', 1, 6, 21, 3]]),

  // 26. A breath before the throne. Two who pray, and never look back.
  plan('Votive chapel', 'slabs', { a: one('acolyte', 'n'), b: one('acolyte', 'n') }, `
    #######N#######
    ###^.......^###
    ###.........###
    #.............#
    #....a...b....#
    #..TT.....TT..#
    W.............E
    #..TT.....TT..#
    #.............#
    ###.........###
    ###^.......^###
    #######S#######`, [['rug', 6, 1, 3, 10]]),

  // 27. A closed line between two fires, with a door at each end of it. It opens for whoever comes from the side.
  plan('Honour guard', 'slabs', { a: one('doorman', 's'), b: guard('s'), c: one('doorman', 's'), d: knife('s'), e: one('acolyte', 's') }, `
    ##########N##########
    ####.............####
    ####^...........^####
    #...................#
    #.......d...e.......#
    #...................#
    #......a..b..c......#
    W...................E
    #...FF.........FF...#
    #...FF.........FF...#
    #...................#
    ####.............####
    ####^...........^####
    ####.............####
    ##########S##########`, [['rug', 9, 1, 3, 13]]),

  // 28. His court, in two ranks: blades in front, and a prayer behind. The braziers are the only thing between them.
  plan('Red court', 'hall',
    { a: one('cutter', 'w'), b: one('cutter', 'w'), c: knife('s'), d: knife('n'), e: ogre('w'), f: one('acolyte', 'w'), g: knife('w') }, `
    ###############N###############
    ####.......................####
    ####^.....................^####
    #.............................#
    #....c...M..........FF........#
    #........M..........FF........#
    #........^...............f....#
    #...........a.................#
    W........................e....E
    #...........b.................#
    #........^...............g....#
    #........M..........FF........#
    #....d...M..........FF........#
    #.............................#
    ####^.....................^####
    ####.......................####
    ###############S###############`, [['rug', 1, 7, 29, 3]]),

  // 29. Four pillars stop his charge, twice each. The middle is his.
  plan('Throne', 'hall', {}, `
    ####^########^########^####
    #.........................#
    #.........................#
    #.........................#
    #.........................#
    #.........................#
    #.........................#
    #.......M.........M.......#
    #.........................#
    #.........................#
    #.........................#
    W.........................#
    #.........................#
    #.........................#
    #.........................#
    #.......M.........M.......#
    #.........................#
    #.........................#
    #.........................#
    #.........................#
    #.........................#
    #.........................#
    ####^########^########^####`, undefined, [[21.5, 11.5], [21.5, 4.5], [21.5, 18.5], [14.5, 11.5]]),

  // 30. Long and low, and he runs all of it. Every pillar stands where the last one didn't.
  plan('Broken nave', 'hall', {}, `
    ####^######^######^######^####
    #............................#
    #............................#
    #............................#
    #............................#
    #......M.............M.......#
    #............................#
    #............................#
    #............................#
    W.............M..............#
    #............................#
    #............................#
    #............................#
    #........M..............M....#
    #............................#
    #............................#
    #............................#
    #............................#
    ####^######^######^######^####`, undefined, [[24.5, 9.5], [23.5, 3.5], [20.5, 14.5]]),

  // 31. Three stumps of what held the roof, close together. They are worth a lot, and soon gone.
  plan('Old feast hall', 'hall', {}, `
    ####^######^######^####
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    #.........MM..........#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    W.....................#
    #.....................#
    #......M..............#
    #......M.......M......#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    #.....................#
    ####^######^######^####`, undefined, [[17.5, 11.5], [17.5, 4.5], [17.5, 19.5], [11.5, 18.5]]),
] as Omit<Plan, 'district'>[]).map((p, id) => ({ ...p, hall: HALLS.includes(id), district: id < 9 ? 'village' : id < 17 ? 'cellars' : id < 25 ? 'caves' : 'depths' }));

/** Every room there is, by what it is called. */
export const PLANS: Record<PlanId, Plan> = { ...VILLAGE };
/** Which rooms a made one sometimes takes the place of. */
export const LOOSE: Record<District, number[]> = { village: [], cellars: [], caves: [], depths: [] };
for (const [id, { district, hall }] of VILLAGE.entries()) if (!hall && !SHORTCUT.includes(id)) LOOSE[district].push(id);
