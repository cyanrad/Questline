import { ABILITIES, type AbilityId, type AbilitySlot, type ClassId } from '../data/abilities.ts';
import { ENEMY } from '../data/enemies.ts';
import { NODES, type NodeId } from '../data/nodes.ts';
import type { Command } from '../data/keys.ts';
import { PRACTICE } from '../data/rooms.ts';
import { STEP, type Attack } from '../tuning.ts';
import { makeKit } from './kit.ts';
import { isMade, type Made } from '../data/made.ts';
import { SCENES, isCounted, metersOf, prepare, slotOf } from './made/scenes.ts';
import { place } from './wizard.ts';
import { World, type Action, type Controls, type Happening } from './world.ts';

export const BASICS = {
  up: ['Up', 'Hold to walk north.'], down: ['Down', 'Hold to walk south.'],
  left: ['Left', 'Hold to walk west.'], right: ['Right', 'Hold to walk east.'],
  run: ['Run', 'Hold while moving to sprint. Watch your stamina.'],
  use: ['Belt', 'Uses what hangs at your belt. You brew it from what lies around in the dungeon.'],
  sneak: ['Sneak', 'Walk quietly, and see what the others can see. Stay out of their light, and come from behind.'],
  dash: ['Dash', 'Dash toward your pointer or in your movement direction to dodge a swing.'],
  heal: ['Drink', 'Use one flask while injured. Stay clear until the drink finishes.'],
  interact: ['Open a grate', 'Doors open by themselves once a room is clear. A grate only opens from below, and then stays open.'],
};
export type Lesson = NodeId | AbilityId | keyof typeof BASICS;
export function description(id: Lesson) {
  if (id in BASICS) {
    const [name, text] = BASICS[id as keyof typeof BASICS];
    return { name, text };
  }
  return id in NODES ? NODES[id as NodeId] : ABILITIES[id as AbilityId];
}

export type Meter = 'health' | 'stamina' | 'resolve';
export interface Cue {
  at: number;
  key?: Command;
  label: string;
  change?: () => void;
  /** Lets go of the key that was pressed before. */
  ends?: boolean;
  /** Everything depends on the moment, so it is shown slowly. */
  exact?: boolean;
}
/** What a lesson is about, for those that change more than what can be seen on the ground. */
const METERS: Partial<Record<Lesson, Meter[]>> = {
  run: ['stamina'], heal: ['health'], 'field drinker': ['health'], 'liquid light': ['health'], 'read the swing': ['stamina'], deflect: ['stamina'],
  'blood price': ['health', 'stamina'], 'last third': ['health'], 'borrowed time': ['stamina'], overreach: ['stamina'], 'double step': ['stamina'], judged: ['stamina'],
  reckoning: ['resolve'], 'death ray': ['resolve'], 'dust to dust': ['resolve'], 'white light': ['resolve'],
};
/** Those in which the numbers are the point. */
const COUNTS: Lesson[] = ['lens', 'staredown', 'through and through', 'behind you', 'quiet work', 'ray', 'supernova'];
const X = 520, Y = 400;
const point = (x: number, y = 0) => ({ x: X + x, y: Y + y });

/** A disposable training room. Its events never pass through the reward collector. */
export function lesson(id: Lesson, who: ClassId) {
  const kit = makeKit(20, undefined, {}, id in NODES ? [id as NodeId] : [], who);
  const w = new World({
    ...PRACTICE, start: point(0), enemies: [], fires: [], beams: [],
    walls: id === 'behind you' ? [{ ...point(93, -60), w: 28, h: 120, looks: 'bricks' }] : id === 'into the wall' ? [{ ...point(110, -50), w: 25, h: 100, looks: 'bricks' }] : [],
    links: id === 'interact' ? [{ kind: 'grate', a: point(178), b: point(26) }] : [],
    torches: [], edges: [], ambient: 0x8d8784,
  }, 71, kit);
  const p = w.player;
  const c: Controls = { aim: point(195), move: { x: 0, y: 0 }, run: false, sneak: false };
  const cues: Cue[] = [];
  let center = point(76), width = 318;
  const frame = (x: number, wide: number) => { center = point(x); width = wide; };
  const cue = (at: number, label: string, key?: Command, change?: () => void) => cues.push({ at, label, key, change });
  const ends = (at: number, label: string, key: Command, change: () => void) => cues.push({ at, label, key, change, ends: true });
  const exact = () => { cues.at(-1)!.exact = true; };
  const press = (at: number, key: Action, label: string, change?: () => void) =>
    cue(at, label, key, () => { change?.(); w.press(key); });
  const hold = (at: number, label = 'Hold to charge') => press(at, 'slash', label, () => c.hold = true);
  const release = (at: number, label = 'Release') => ends(at, label, 'slash', () => c.hold = false);
  const walk = (x: number, y = 0) => { c.move = { x, y }; };
  const target = (x: number, y = 0, health = 200) => Object.assign(w.add('goblin', X + x, Y + y, Math.PI),
    { act: 'flinch' as const, flinch: 10, health, noticed: true, mood: 'hunting' as const });
  const threat = (soon = 0.36, x = 45) => {
    const attack = ENEMY.goblin.attacks[0] as Attack;
    const e = target(x);
    Object.assign(e, { act: 'attack', attack, turn: true, t: attack.windup - soon });
    return e;
  };
  const finish = () => Object.assign(p, { combo: 1, slash: kit.combo[1], sinceSlash: 0.05 });
  const full = (t = 0.06) => { hold(t); release(t + 1.01); };
  const group = () => { target(185, -59); target(230); target(185, 59); };
  const prism = () => { c.aim = point(95); press(0.04, 'ranged', 'Place a prism'); };
  const dodge = () => { threat(); press(0.32, 'dash', 'Dodge just before impact'); exact(); };
  /** Acts out whatever somebody made, by the moment that it waits for. */
  const scene = (made: Made) => {
    const { rule, slot } = SCENES[made];
    const ray = kit.class.abilities.slash === 'ray';
    const asks = (what: string) => !!rule?.if.some((f) => f.what === what);
    const foe = (x: number, health = 200) => asks('heavy') ? Object.assign(w.add('ogre', X + x + 12, Y, Math.PI), { health, noticed: true, mood: 'hunting' as const, rest: 9 }) : target(x, 0, health);
    const swing = (t: number, label: string) => {
      if (ray) return full(t);
      const last = kit.combo.length - 2;
      press(t, 'slash', label, asks('finisher') ? () => Object.assign(p, { combo: last, slash: kit.combo[last], sinceSlash: 0.05 }) : undefined);
    };
    const show = (of: AbilitySlot, t: number) => press(t, of, ABILITIES[kit.class.abilities[of]].name);
    if (slot) {
      frame(80, 380);
      if (slot === 'slash') {
        if (ray) { target(150); full(); }
        else { target(48, 0, 400); kit.combo.reduce((t, s, i) => { press(t, 'slash', i === kit.combo.length - 1 ? 'Finisher' : 'Slash'); return t + s.windup + s.active + s.recovery * 0.9; }, 0); }
      } else if (slot === 'defend') { threat(0.4); show(slot, 0.33); exact(); }
      else if (slot === 'special') { target(70); target(20, -80); target(30, 78); target(170); c.aim = point(170); show(slot, 0.16); }
      else { target(110); target(150, -52); target(150, 52); c.aim = point(150); show(slot, 0.12); }
      return;
    }
    frame(70, 360);
    const own = slotOf(rule!);
    switch (rule!.when) {
      case 'deflect': prepare(w, made, rule!, threat(0.4)); show('defend', 0.33); exact(); break;
      case 'missed-deflect': prepare(w, made, rule!, target(90)); show('defend', 0.1); break;
      case 'perfect-dodge': dodge(); prepare(w, made, rule!, w.enemies[0]); break;
      case 'hurt': prepare(w, made, rule!, threat(0.3)); cue(0.2, 'Take the hit'); break;
      case 'leap-over': case 'plunge':
        prepare(w, made, rule!, foe(100)); c.aim = point(158); show('move', 0.08);
        if (rule!.when === 'plunge') press(0.31, 'slash', 'Plunge in midair');
        break;
      case 'drank': prepare(w, made, rule!, target(80)); p.health = Math.min(p.health, p.most * 0.4); press(0.05, 'heal', 'Drink'); break;
      case 'dash': prepare(w, made, rule!, target(150)); press(0.1, 'dash', 'Dash'); break;
      case 'full-ray': prepare(w, made, rule!, foe(140)); full(); break;
      case 'ability': prepare(w, made, rule!, target(90)); show(own ?? 'move', 0.12); break;
      default: {
        const e = foe(own || ray ? 105 : 45, rule!.when === 'kill' ? 1 : 200);
        if (asks('surrounded')) { target(0, 62); target(-10, -62); target(-60); }
        if (own) { p.resolve = 100; c.aim = point(105); show(own, 0.12); }
        else if (asks('by-fire')) { e.burns = 3; cue(0, 'Let it burn'); }
        else if (asks('after-dash')) { frame(110, 420); e.x += 150; press(0, 'dash', 'Dash'); swing(0.11, 'Strike out of it'); }
        else swing(0.14, asks('finisher') ? 'Finisher' : asks('behind') || asks('unaware') ? 'Strike from behind' : 'Slash');
        if (asks('sneaking')) c.sneak = true;
        prepare(w, made, rule!, e);
        // What only counts every so many hits is about the next one too.
        if (!own && !ray && rule!.when !== 'kill' && !asks('finisher') && !asks('after-dash') && !asks('by-fire')) press(0.62, 'slash', 'Again');
      }
    }
  };
  p.resolve = 100;
  // A full bar could not show what they give back.
  if (['deflect', 'read the swing', 'judged', 'borrowed time'].includes(id)) Object.assign(p, { stamina: 45, sinceStamina: 0 });
  switch (id) {
    case 'up': case 'down': case 'left': case 'right': case 'run': case 'sneak': {
      const x = id === 'left' ? -1 : id === 'up' || id === 'down' ? 0 : 1;
      const y = id === 'up' ? -1 : id === 'down' ? 1 : 0;
      frame(x * 82, 310);
      center.y += y * 33;
      // Somebody who looks the other way, and hasn't noticed anything.
      if (id === 'sneak') {
        frame(175, 520);
        Object.assign(w.add('goblin', X + 160, Y, -0.35), { rest: 9 });
      }
      cue(0, id === 'run' || id === 'sneak' ? 'Hold while moving' : 'Hold', id, () => {
        walk(x, y); c.run = id === 'run'; c.sneak = id === 'sneak';
      });
      ends(y ? 0.3 : id === 'run' ? 0.52 : id === 'sneak' ? 1.1 : 0.8, 'Release', id, () => walk(0));
      break;
    }
    case 'use': cue(0.1, 'Needs something at the belt', 'use'); break;
    case 'interact': press(0.3, 'interact', 'Open it from below'); press(0.95, 'interact', 'Climb up'); break;
    case 'heal': case 'field drinker': case 'liquid light':
      p.health = 28;
      press(0.05, 'heal', 'Drink');
      if (id === 'field drinker') press(0.45, 'dash', 'Cancel the drink');
      if (id === 'liquid light') { target(160); hold(1, 'Start fully charged'); release(1.4); }
      break;
    case 'slash':
      target(38); frame(72, 300); c.aim = point(120);
      press(0, 'slash', 'First slash'); press(0.42, 'slash', 'Second slash'); press(0.85, 'slash', 'Step into the finisher', () => walk(1)); cue(1.08, 'Finisher', undefined, () => walk(0));
      break;
    case 'first step': frame(110, 400); target(210); press(0, 'dash', 'Dash'); press(0.11, 'slash', 'Click mid-dash'); break;
    case 'dash': case 'read the swing': case 'behind you': case 'afterglow':
      dodge();
      if (id === 'behind you') press(0.63, 'slash', 'Turn and strike', () => c.aim = point(45));
      if (id === 'afterglow') { c.aim = point(45); hold(0.68, 'Start with two stars'); release(1.32); }
      break;
    case 'double step': frame(245, 620); c.aim = point(450); press(0, 'dash', 'Dash'); press(0.19, 'dash', 'Repeat as it ends'); break;
    case 'untouched': w.kept.clean = 3; target(52); target(120); press(0.24, 'dash', 'After 3 clean kills'); break;
    case 'blood price': p.stamina = p.sinceStamina = 0; target(45); press(0.15, 'slash', 'Trade 4 HP'); break;
    case 'quiet work': {
      const e = target(55, 0, 1); e.noticed = false; e.angle = 0;
      press(0.12, 'slash', 'Strike from behind'); break;
    }
    case 'into the wall': case 'last third': case 'through the pain': case 'overreach': {
      const e = id === 'through the pain' ? threat(0.12) : target(49);
      if (id === 'last third') { p.health = 30; e.stunned = 5; }
      press(0.02, 'slash', id === 'through the pain' ? 'Swing through the hit' : 'Third slash', finish);
      if (id === 'overreach') { target(92, 28); press(0.56, 'slash', 'Fourth slash'); }
      break;
    }
    case 'rampage':
      target(45, 0, 1); target(0, 53); center.y += 22;
      press(0, 'slash', 'Kill the first target'); press(0.67, 'slash', 'Aim at the next', () => c.aim = point(0, 53)); break;
    case 'provoke':
      frame(0, 300);
      Object.assign(w.add('goblin', X + 60, Y, Math.PI), { mood: 'hunting', rest: 9 });
      press(0, 'defend', 'Deflect early to bait'); break;
    case 'deflect': case 'riposte': case 'step in': case 'judged': case 'stand fast': {
      frame(45, 245);
      const e = threat(0.4, id === 'step in' ? 64 : 45);
      if (id === 'step in') cue(0.24, 'Move toward them', 'right', () => walk(1));
      if (id === 'stand fast') { press(0.16, 'special', 'Brace before impact'); exact(); }
      else { press(0.33, 'defend', 'Press as the swing lands'); exact(); }
      if (id === 'judged') { e.health = 1; target(115); }
      if (id === 'riposte') target(95);
      if (id !== 'deflect' && id !== 'stand fast') press(0.61, 'slash', 'Strike back', () => walk(0));
      break;
    }
    case 'hook': case 'meet halfway':
      frame(100, 330); target(215); press(0, 'ranged', 'Hook the target');
      if (id === 'meet halfway') { press(0.29, 'move', 'Vault during pull'); press(0.49, 'slash', 'Plunge'); }
      break;
    case 'vault': case 'heel turn':
      target(109); c.aim = point(160); press(0.08, 'move', 'Aim past the enemy');
      if (id === 'vault') press(0.31, 'slash', 'Plunge in midair');
      else press(0.71, 'slash', 'Strike their back', () => c.aim = point(109));
      break;
    case 'reckoning': frame(0, 440); target(-66); target(43, -49); target(45, 48); press(0.16, 'special', 'At full Resolve'); break;
    case 'ray': case 'through and through': case 'dust to dust': case 'death ray':
      frame(110, 365); target(62); target(125); target(190);
      if (id === 'ray' || id === 'through and through') full();
      else press(0.08, 'special', 'Aim down the line');
      break;
    case 'supernova':
      frame(44, 365); target(-68, -38); target(-53, 43);
      prism(); press(0.51, 'move', 'Blink onto the prism'); break;
    case 'looking glass': case 'banish':
      target(190); hold(0);
      press(0.32, 'defend', 'Plant mirror while holding');
      cue(0.45, 'Strafe while charging', 'down', () => walk(0, 1));
      release(1.21, 'Release both rays'); cue(1.25, id === 'looking glass' ? 'Mirror becomes a prism' : 'Crossfire', undefined, () => walk(0)); break;
    case 'blink': case 'undertow': case 'return ticket': case 'nowhere': case 'slipstream':
      frame(64, 420);
      if (id === 'nowhere') threat(0.45);
      else { target(-62, -44); target(-50, 54); }
      press(0.33, 'move', id === 'nowhere' ? 'Blink before impact' : 'Blink away');
      if (id === 'nowhere') exact();
      if (id === 'return ticket' || id === 'nowhere') press(1.14, 'move', 'Blink back', () => c.aim = point(0));
      if (id === 'slipstream') {
        cue(0.42, 'Aim at the rift', undefined, () => c.aim = point(-31));
        hold(0.45, 'Charge twice as fast'); release(1);
      }
      break;
    case 'first light':
      frame(150, 425); target(285); hold(0); press(0.48, 'dash', 'Dash while holding'); release(1.45); break;
    case 'recoil': case 'lens': case 'borrowed time': case 'staredown':
      frame(65, 395); target(141, 0, id === 'borrowed time' ? 1 : 300); full();
      if (id === 'staredown') full(1.56);
      break;
    case 'prism': case 'second facet': case 'shatter': case 'false idol': case 'white light':
      frame(114, 380);
      if (id === 'second facet') place(w, point(159, 65));
      prism();
      if (id === 'shatter') { target(118, 51); target(78, -50); press(0.46, 'dash', 'Dash through it'); }
      else if (id === 'false idol') Object.assign(w.add('goblin', X + 151, Y, Math.PI), { mood: 'hunting', noticed: true, rest: 0, turn: true });
      else {
        group();
        if (id === 'white light') press(0.52, 'special', 'Aim through the prism');
        else { hold(0.48, 'Aim through the prism'); release(1.51); }
      }
      break;
    default: if (isMade(id)) scene(id); else id satisfies never;
  }
  if (id === 'lens') cues.at(-1)!.exact = true;
  const events: { event: Happening; at: number }[] = [];
  const damage: { x: number; y: number; at: number; amount: number }[] = [];
  const health = new Map(w.enemies.map((e) => [e, e.health]));
  let index = 0, step = 0, part = 1;
  const duration = cues.at(-1)!.at + 1.12;
  function advance(until: number) {
    while (step * STEP < until) {
      while (index < cues.length && cues[index].at <= step * STEP + 1e-8) cues[index++].change?.();
      // Keep practice targets idle after the demonstration hit.
      if (id === 'false idol' && step === 10 && w.decoy) {
        const e = w.enemies[0];
        Object.assign(e, { act: 'attack', attack: ENEMY.goblin.attacks[0], angle: Math.PI, t: 0, turn: true });
      }
      if (id !== 'provoke' && id !== 'false idol') for (const e of w.enemies) e.rest = 9;
      const before = w.happenings.length;
      w.step(c);
      for (const [e, had] of health) {
        if (e.health === had) continue;
        if (e.health < had) damage.push({ x: e.x, y: e.y, at: step * STEP, amount: Math.round(had - e.health) });
        health.set(e, e.health);
      }
      // They stay in the world, for whoever draws it.
      for (const event of w.happenings.slice(before)) events.push({ event, at: step * STEP });
      step++;
    }
    part = 1 - (step * STEP - until) / STEP;
    return cues[Math.max(0, index - 1)];
  }
  return {
    w, c, cues, center, width, events, damage, duration, advance,
    meters: isMade(id) ? metersOf(id) : METERS[id] ?? [], counts: isMade(id) ? isCounted(id) : COUNTS.includes(id),
    /** Where nothing is aimed at, a pointer would only confuse. */
    points: !(id in BASICS) || id === 'dash',
    /** How far the time is between the last two steps. */
    get part() { return Math.min(1, Math.max(0, part)); },
  };
}
