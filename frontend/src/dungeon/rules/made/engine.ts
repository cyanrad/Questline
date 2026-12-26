import type { AbilitySlot } from '../../data/abilities.ts';
import type { Condition, Effect, RuleData } from '../../data/made/schema.ts';
import { STAMINA, STEP, STUN } from '../../tuning.ts';
import { landing, vault } from '../abilities.ts';
import { around, gather, heal, heavy, marked, recharge, strike, stun, type Hit, type Source } from '../combat.ts';
import type { Enemy } from '../enemies.ts';
import { angleTo, clear, distance, inSlice, rad, type Vec } from '../geometry.ts';
import { push } from '../player.ts';
import { finish, type Hooks, type Swing } from '../traits.ts';
import type { World } from '../world.ts';
import { release } from './bolts.ts';

/** What a rule knows about the moment in which it counts. */
export interface Moment { enemy?: Enemy | null; hit?: Hit | null; swing?: Swing; slot?: AbilitySlot }
/** Something that waits for its time. `still` tells whether it may happen at all by then. */
export interface Later { left: number; run: () => void; still?: () => boolean }

/** A burning patch is made of squares of this size. */
const PATCH = 38;
/** Without an end of its own, a mark or flag stays about as long as a fight. */
const LONG = 60;
const SLASHES: Source[] = ['slash', 'ray'];
const ABLE: Source[] = ['ability', 'plunge', 'reckoning', 'hook', 'rift', 'doom', 'dash'];

/** Things that belong together share their names, and nothing else ever hears of them. */
export const named = (owner: string, name: string): string => `${owner.split('-').slice(0, 2).join('-')} ${name}`;

function holds(w: World, owner: string, { what, amount, name }: Condition, m: Moment): boolean {
  const p = w.player;
  const e = m.enemy;
  const { hit } = m;
  switch (what) {
    case 'finisher': return !!(hit?.finisher ?? m.swing?.slash.finisher);
    case 'behind': return !!hit?.behind;
    case 'stunned': return hit ? hit.stunned : !!e && e.stunned > 0;
    case 'unaware': return hit ? hit.unaware : !!e && !e.noticed;
    case 'small': return !!e && !heavy(e);
    case 'heavy': return !!e && heavy(e);
    case 'burning': return !!e && (e.burns > 0 || w.burning(e));
    case 'marked': return !!e && marked(e, named(owner, name));
    case 'flag': return w.on(named(owner, name));
    case 'no-flag': return !w.on(named(owner, name));
    case 'count': return (w.kept[named(owner, name)] ?? 0) >= amount;
    case 'health-below': return p.health < p.most * amount;
    case 'health-above': return p.health > p.most * amount;
    case 'stamina-below': return p.stamina < STAMINA.most * amount;
    case 'alone': return w.awake.filter((o) => o.mood === 'hunting').length <= 1;
    case 'surrounded': return around(w, p, 170).length >= amount;
    case 'sneaking': return p.sneaking;
    case 'after-dash': return w.on('dashed');
    case 'after-ability': return w.on('ability');
    case 'after-deflect': return w.on('riposte');
    case 'untouched': return w.time - w.lastHurt >= amount;
    case 'by-slash': return !!hit && SLASHES.includes(hit.source);
    case 'by-ability': return !!hit && ABLE.includes(hit.source);
    case 'by-fire': return hit === null;
    case 'slot': return m.slot === name;
  }
}

/** Hits everybody around some point. */
export function slam(w: World, at: Vec, wide: number, times: number, source: Source, finisher = false): void {
  w.tell({ type: 'burst', x: at.x, y: at.y, reach: wide });
  for (const e of around(w, at, wide)) strike(w, e, { source, times, finisher, push: finisher ? 70 : 40, behind: false });
}

/** Everybody on a line from the player, as far as the next wall. */
function lance(w: World, reach: number, wide: number, times: number, source: Source): void {
  const p = w.player;
  w.tell({ type: 'lane', x: p.x, y: p.y, angle: p.angle, reach });
  for (const e of around(w, p, reach)) {
    const [d, turn] = [distance(e, p), angleTo(p, e) - p.angle];
    if (Math.cos(turn) > 0 && Math.abs(Math.sin(turn)) * d < wide + e.radius) strike(w, e, { source, times, push: 40 });
  }
}

/** Lets everything within a circle burn, or only its edge. The one who did it isn't hurt. */
function burn(w: World, at: Vec, wide: number, seconds: number, hollow: boolean): void {
  const put = (x: number, y: number): void => void w.fires.push({ x: x - PATCH / 2, y: y - PATCH / 2, w: PATCH, h: PATCH, left: seconds, mine: true });
  if (hollow) {
    const pieces = Math.max(6, Math.round((wide * Math.PI * 2) / (PATCH * 1.25)));
    for (let i = 0; i < pieces; i++) put(at.x + Math.cos((i / pieces) * Math.PI * 2) * wide, at.y + Math.sin((i / pieces) * Math.PI * 2) * wide);
    return;
  }
  const steps = Math.max(0, Math.floor(wide / PATCH));
  for (let x = -steps; x <= steps; x++) for (let y = -steps; y <= steps; y++) if (Math.hypot(x, y) * PATCH <= wide) put(at.x + x * PATCH, at.y + y * PATCH);
}

/** Where the pointer is, but no further away than this, and not behind a wall. */
function aimed(w: World, reach: number): Vec {
  const p = w.player;
  const far = Math.min(reach, distance(p, w.aim));
  const angle = angleTo(p, w.aim);
  for (let d = far; d > 0; d -= 10) {
    const at = { x: p.x + Math.cos(angle) * d, y: p.y + Math.sin(angle) * d };
    if (clear(p, at, w.tall)) return at;
  }
  return { x: p.x, y: p.y };
}

/** Lets one effect happen. `owner` is what it belongs to, and `source` how its blows count. */
export function happen(w: World, owner: string, f: Effect, m: Moment, source: Source = 'other'): void {
  const p = w.player;
  const { hit, swing } = m;
  const e = m.enemy && w.enemies.includes(m.enemy) ? m.enemy : null;
  const name = named(owner, f.name);
  if (f.after) {
    w.later.push({ left: f.after, run: () => happen(w, owner, { ...f, after: 0 }, { enemy: m.enemy }, source) });
    return;
  }
  switch (f.what) {
    case 'times': if (hit) hit.times *= f.times; break;
    case 'extra': if (hit) hit.extra += f.count; break;
    case 'finish':
      if (swing) finish(w, swing);
      else if (hit) hit.finisher = true;
      break;
    case 'as-behind': if (hit) hit.behind = true; break;
    case 'best':
      if (swing) swing.best = true;
      else if (hit) hit.best = true;
      break;
    case 'free': if (swing) swing.free = true; break;
    case 'push':
      if (hit && !hit.damage) hit.push += f.reach;
      else if (e && !heavy(e)) push(e, angleTo(p, e), f.reach);
      break;
    case 'stun': {
      const all = f.reach ? around(w, p, f.reach) : e ? [e] : [];
      if (hit && !hit.damage && !f.reach) hit.stuns = Math.max(hit.stuns, f.seconds || STUN.light);
      else for (const o of all) stun(w, o, (f.seconds || STUN.light) * (heavy(o) ? STUN.heavy / STUN.light : 1));
      break;
    }
    case 'mark': if (e) e.marks[name] = f.seconds || LONG; break;
    case 'unmark': if (e) e.marks[name] = 0; break;
    case 'flag': w.start(name, f.seconds || LONG); break;
    case 'end-flag': w.end(name); break;
    case 'count': w.kept[name] = (w.kept[name] ?? 0) + Math.max(1, f.count); break;
    case 'reset': w.kept[name] = 0; break;
    case 'heal': heal(w, f.count); break;
    case 'stamina': p.stamina = Math.min(STAMINA.most, p.stamina + f.count); break;
    case 'resolve': gather(w, f.count); break;
    case 'ready-move':
      p.rest = 0;
      w.tell({ type: 'ready', x: p.x, y: p.y });
      break;
    case 'ready-ranged': recharge(w); break;
    case 'burst': slam(w, e && !f.reach ? e : p, f.wide || f.reach, f.times, source); break;
    case 'slam': slam(w, aimed(w, f.reach), f.wide, f.times, source); break;
    case 'cut':
      w.tell({ type: 'sweep', x: p.x, y: p.y, angle: p.angle, reach: f.reach, arc: f.wide });
      for (const o of [...w.awake]) if (w.enemies.includes(o) && inSlice(p, p.angle, -rad(f.wide) / 2, rad(f.wide) / 2, f.reach, o) && clear(p, o, w.walls)) strike(w, o, { source, times: f.times, push: 50 });
      break;
    case 'lance': lance(w, f.reach, f.wide, f.times, source); break;
    case 'shots': release(w, p.angle, { count: Math.max(1, Math.round(f.count)), spread: f.wide, far: f.reach, pierces: false, times: f.times, finisher: false, best: false, push: 20, source, burns: f.seconds }); break;
    case 'ring': burn(w, p, f.wide, f.seconds, true); break;
    case 'fire': burn(w, e && !f.reach ? e : aimed(w, f.reach), f.wide, f.seconds, false); break;
    case 'ignite': for (const o of f.reach ? around(w, p, f.reach) : e ? [e] : []) o.burns = Math.max(o.burns, f.seconds); break;
    case 'decoy': w.decoy = { x: p.x, y: p.y, radius: p.radius, left: f.seconds }; break;
    case 'pull': for (const o of around(w, p, f.reach)) if (!heavy(o)) push(o, angleTo(o, p), Math.max(0, distance(o, p) - o.radius - p.radius - 14)); break;
    case 'slow': for (const o of f.reach ? around(w, p, f.reach) : e ? [e] : []) o.marks.slowed = f.seconds; break;
    case 'leap': vault(w, w.aim, { wide: false, plunge: false, strikes: { times: f.times, wide: f.wide } }, f.reach); break;
    case 'teleport': {
      const from = { x: p.x, y: p.y };
      const to = landing(w, p, w.aim, f.reach);
      [p.x, p.y] = [p.px, p.py] = [to.x, to.y];
      p.mercy = Math.max(p.mercy, 0.12);
      w.tell({ type: 'blink', x: from.x, y: from.y, to });
      break;
    }
    case 'slide':
      push(p, p.angle, f.reach);
      if (f.seconds) p.mercy = Math.max(p.mercy, Math.min(0.4, f.seconds));
      break;
    case 'guard': p.guards = Math.max(p.guards, f.seconds); break;
    case 'mercy': p.mercy = Math.max(p.mercy, Math.min(0.4, f.seconds)); break;
  }
}

export function stepLater(w: World): void {
  if (!w.later.length) return;
  const due = w.later.filter((l) => (l.left -= STEP) <= 0);
  w.later = w.later.filter((l) => l.left > 0);
  if (w.player.act !== 'dead') for (const l of due) if (l.still?.() ?? true) l.run();
}

type Run = (w: World, m: Moment) => void;

/** At which moment of the game each of theirs is. What a rule itself does to somebody never sets off another one. */
function listen(when: RuleData['when'], run: Run): Hooks {
  const own = (hit: Hit | null): boolean => hit?.source === 'other';
  switch (when) {
    case 'slash': return { swings: (w, swing) => run(w, { swing }) };
    case 'before-hit': return { deals: (w, hit) => own(hit) || run(w, { hit, enemy: hit.enemy }) };
    case 'hit': return { hits: (w, hit) => own(hit) || run(w, { hit, enemy: hit.enemy }) };
    case 'kill': return { kills: (w, enemy, hit) => own(hit) || run(w, { enemy, hit }) };
    case 'deflect': return { deflects: (w, enemy) => run(w, { enemy }) };
    case 'missed-deflect': return { misses: (w) => run(w, {}) };
    case 'perfect-dodge': return { dodges: (w, enemy) => run(w, { enemy }) };
    case 'hurt': return { hurt: (w, _lost, enemy) => run(w, { enemy }) };
    case 'leap-over': return { over: (w, enemy) => run(w, { enemy }) };
    case 'plunge': return { plunges: (w) => run(w, {}) };
    case 'drank': return { drank: (w) => run(w, {}) };
    case 'dash': return { dashes: (w) => run(w, {}) };
    case 'ability': return { uses: (w, slot) => run(w, { slot }) };
    case 'full-ray': return { fires: (w, ray) => void (ray.full && !ray.again && run(w, {})) };
  }
}

/** Several listeners as one. */
export function together(all: Hooks[]): Hooks {
  const hooks: Record<string, (...what: unknown[]) => void> = {};
  for (const name of new Set(all.flatMap((h) => Object.keys(h)))) {
    const heard = all.map((h) => (h as Record<string, ((...what: unknown[]) => void) | undefined>)[name]).filter((f) => !!f);
    hooks[name] = (...what) => heard.forEach((f) => f(...what));
  }
  return hooks as Hooks;
}

/** Turns the rules of something into what the game listens to. */
export const compile = (owner: string, rules: RuleData[]): Hooks => together(rules.map((r, i) => listen(r.when, (w, m) => {
  if (!r.if.every((c) => holds(w, owner, c, m))) return;
  const own = `${owner} ${i}`;
  if (r.rest && w.on(`${own} rests`)) return;
  if (r.every > 1 && (w.kept[own] = (w.kept[own] ?? 0) + 1) < r.every) return;
  w.kept[own] = 0;
  if (r.rest) w.start(`${own} rests`, r.rest);
  for (const effect of r.do) happen(w, owner, effect, m);
})));

/** Counts a deed, and says when it was done often enough. */
export function watch(owner: string, deed: { when: RuleData['when']; if: Condition[]; count: number; unhurt: boolean }, done: (w: World) => void): Hooks {
  const name = `deed ${owner}`;
  const counts = listen(deed.when, (w, m) => {
    if (!deed.if.every((c) => holds(w, owner, c, m))) return;
    if ((w.count[name] = (w.count[name] ?? 0) + 1) >= deed.count) done(w);
  });
  return together([counts, ...(deed.unhurt ? [{ hurt: (w: World) => void (w.count[name] = 0) }] : [])]);
}
