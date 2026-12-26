import { BLOWS, EFFECTS, FLASK, RESOLVE, STEP, VAULT, type Slash } from '../tuning.ts';
import type { Hook } from './abilities.ts';
import { around, gather, heal, heavy, marked, strike, stun, type Hit } from './combat.ts';
import { provoke, type Enemy } from './enemies.ts';
import { angleTo, distance, type Vec } from './geometry.ts';
import { become, push } from './player.ts';
import { WIZARD, type Ray } from './wizard-traits.ts';
import type { World } from './world.ts';
import type { AbilitySlot } from '../data/abilities.ts';
import type { Made } from '../data/made.ts';

/** A slash that is about to begin. Traits can turn it into another one. */
export interface Swing {
  slash: Slash;
  /** Its place in the combo, and whether it goes on with one. */
  index: number;
  goesOn: boolean;
  /** How far the click was from the first moment at which this could start. */
  off: number;
  free: boolean;
  best: boolean;
  /** Where it has to go, whatever the pointer does. */
  at: Enemy | null;
}

/** The moments at which items and nodes can do something. */
export interface Hooks {
  /** A slash begins, and the blade starts to move. */
  swings?: (w: World, s: Swing) => void;
  cuts?: (w: World, s: Slash) => void;
  /** Before a hit lands, and after. */
  deals?: (w: World, hit: Hit) => void;
  hits?: (w: World, hit: Hit) => void;
  /** Somebody died, from a hit or without one. */
  kills?: (w: World, e: Enemy, hit: Hit | null) => void;
  deflects?: (w: World, by: Enemy | null, damage: number) => void;
  /** A Deflect that nothing came to. */
  misses?: (w: World) => void;
  dodges?: (w: World, by: Enemy | null) => void;
  /** Hit by somebody, and any loss of health at all. */
  hurt?: (w: World, lost: number, by: Enemy | null) => void;
  loses?: (w: World, lost: number) => void;
  over?: (w: World, e: Enemy) => void;
  plunges?: (w: World) => void;
  pulling?: (w: World, e: Enemy, h: Hook) => void;
  drinks?: (w: World) => void;
  drank?: (w: World) => void;
  dashes?: (w: World) => void;
  /** The wizard: a ray leaves, comes out of a prism and hits so many, a rift catches so many, and somebody is sent away. */
  fires?: (w: World, ray: Ray) => void;
  refracts?: (w: World, count: number) => void;
  collapses?: (w: World, count: number) => void;
  banishes?: (w: World, e: Enemy, from: Vec) => void;
  /** Any ability was started, but not the slash. */
  uses?: (w: World, slot: AbilitySlot) => void;
  step?: (w: World) => void;
}

const hooks = <T extends Record<string, Hooks>>(all: T): T => all;
const byAbility = (hit: Hit): boolean => hit.source === 'plunge' || hit.source === 'reckoning' || hit.source === 'hook';

/** From now on it is the finisher of the sword. */
export function finish(w: World, s: Swing): void {
  const { combo } = w.kit;
  if (s.slash.finisher) return;
  [s.slash, s.index] = [combo.at(-1)!, combo.length - 1];
}

function winBack(w: World, hit: Hit): void {
  const { kept, player } = w;
  if (!w.on('strike back') || !kept.back) return;
  const won = Math.min(kept.back, hit.damage * EFFECTS.strikeBack.perDamage, player.most - player.health);
  heal(w, won);
  kept.back -= won;
  if (kept.back > 0.01 && player.health < player.most) return;
  kept.back = 0;
  if (w.has('get even')) player.stamina = w.kit.stamina;
}

/**
 * Everything that items and nodes can do, each by itself. What it says to the player is in data/items.ts and
 * data/nodes.ts. Whoever adds one only needs an entry here and one there.
 */
const all = hooks({
  ...WIZARD,

  // Swords
  unbroken: {},
  fluent: {
    swings(w, s) {
      if (!w.on('ability')) return;
      w.end('ability');
      finish(w, s);
    },
  },
  heavy: {},
  drop: {
    deals(w, hit) {
      if (hit.source === 'slash' && w.player.glint) hit.times *= EFFECTS.drop.times;
    },
  },
  committed: {
    kills(w, _e, hit) {
      if (hit?.source === 'slash' && w.player.glint) w.player.stamina = w.kit.stamina;
    },
  },
  point: {
    deals(_w, hit) {
      if (hit.behind) hit.back = EFFECTS.point.behind;
      else if (hit.source === 'slash') hit.times *= EFFECTS.point.front;
    },
  },
  threaded: {
    over: (_w, e) => void (e.marks.threaded = EFFECTS.threaded),
    hits(w, { enemy, behind, source }) {
      if (source !== 'slash' || !behind || !marked(enemy, 'threaded')) return;
      enemy.marks.threaded = 0;
      w.player.rest = 0;
      w.tell({ type: 'ready', x: w.player.x, y: w.player.y });
    },
  },
  ledger: {
    deflects(w, _by, damage) {
      const stored = w.on('ledger') ? w.kept.ledger : 0;
      if (stored && w.has('paid')) {
        w.kept.ledger = 0;
        w.burst(EFFECTS.ledger.reach);
        for (const e of around(w, w.player, EFFECTS.ledger.reach)) strike(w, e, { source: 'other', exactly: stored, push: 60, stuns: heavy(e) ? 0.8 : 1.2 });
        return;
      }
      w.kept.ledger = Math.min(EFFECTS.ledger.most, damage);
      w.start('ledger', EFFECTS.ledger.lasts);
    },
    deals(w, hit) {
      if (!hit.finisher || hit.source !== 'slash' || !w.on('ledger') || !w.kept.ledger) return;
      hit.extra += w.kept.ledger;
      w.kept.ledger = 0;
    },
  },
  paid: {},
  leash: {
    deals(_w, hit) {
      if (hit.source === 'slash') hit.times *= marked(hit.enemy, 'pulled') ? EFFECTS.leash.more : EFFECTS.leash.others;
    },
  },

  // Armor
  'strike back': {
    hurt(w, lost) {
      w.kept.back = lost * EFFECTS.strikeBack.part;
      w.start('strike back', EFFECTS.strikeBack.lasts);
    },
    hits: (w, hit) => void (byAbility(hit) || winBack(w, hit)),
  },
  'get even': { hits: (w, hit) => void (byAbility(hit) && winBack(w, hit)) },
  'full guard': {},
  iron: {
    deflects(w) {
      const { iron } = EFFECTS;
      w.lately.deflects = [...(w.lately.deflects ?? []).filter((t) => w.time - t < iron.within), w.time];
      if (w.lately.deflects.length <= iron.deflects) return;
      w.lately.deflects = [];
      w.burst(iron.reach);
      for (const e of around(w, w.player, iron.reach)) stun(w, e);
    },
  },
  'left behind': {
    dodges(w) {
      w.decoy = { x: w.player.x, y: w.player.y, radius: w.player.radius, left: EFFECTS.afterimage };
    },
  },
  'second wind': { dodges: (w) => w.start('second wind', EFFECTS.secondWind) },
  wounds: {
    loses: (w, lost) => void w.wounds.push({ at: w.time, lost }),
    deals(w, hit) {
      const open = Math.round(w.openWounds());
      if (!hit.finisher || hit.source !== 'slash' || !open || w.on('bursting')) return;
      hit.extra += open;
      w.wounds = [];
      if (!w.has('bloodburst') || open < EFFECTS.wounds.bursts) return;
      w.start('bursting', STEP);
      w.burst(EFFECTS.wounds.reach);
      hit.stuns = heavy(hit.enemy) ? 0.8 : 1.2;
      for (const e of around(w, w.player, EFFECTS.wounds.reach)) {
        if (e !== hit.enemy) strike(w, e, { source: 'other', finisher: true, extra: open, push: 60, stuns: heavy(e) ? 0.8 : 1.2 });
      }
    },
  },
  bloodburst: {},
  fireproof: {},
  quench: {
    step(w) {
      if (w.player.act !== 'dead' && w.burning(w.player, true)) w.start('alight', EFFECTS.quench.lasts);
    },
    hits(w, { finisher, enemy }) {
      if (finisher && w.on('alight')) enemy.burns = Math.max(enemy.burns, EFFECTS.quench.burns);
    },
  },
  forge: {
    plunges(w) {
      const { lasts, reach, size, pieces } = EFFECTS.forge;
      const p = w.player;
      for (let i = 0; i < pieces; i++) {
        const a = (i / pieces) * Math.PI * 2;
        w.fires.push({ x: p.x + Math.cos(a) * reach - size / 2, y: p.y + Math.sin(a) * reach - size / 2, w: size, h: size, left: lasts, mine: true });
      }
      w.start('alight', EFFECTS.quench.lasts);
    },
  },

  // Rings
  whetted: {
    swings(w, s) {
      if (w.on('dashed')) s.best = true;
      w.end('dashed');
    },
  },
  variety: {},
  bowling: {
    pulling(w, e, h) {
      for (const o of w.awake) {
        if (o === e || o.under || h.over.has(o.id) || distance(o, e) > o.radius + e.radius + 4) continue;
        h.over.add(o.id);
        stun(w, o);
        push(o, angleTo(e, o), 30);
      }
    },
  },
  'reel in': {},
  grudge: {
    hurt(w, _lost, by) {
      w.grudge = by;
      w.kept.settling = 0;
    },
    hits(w, { enemy, finisher }) {
      if (!w.grudge) return;
      if (enemy !== w.grudge) {
        // Anybody else, and it is forgotten.
        if (w.enemies.includes(w.grudge)) w.grudge = null;
        return;
      }
      if (!w.has('settled') || !heavy(enemy)) return;
      if (finisher) w.kept.settling = (w.kept.settling ?? 0) + 1;
      if (w.kept.settling >= EFFECTS.grudge.finishers) settle(w);
    },
    kills: (w, e) => void (e === w.grudge && settle(w)),
  },
  settled: {},
  beat: {
    swings(w, s) {
      const { kept } = w;
      const on = s.goesOn && s.index > 0 && Math.abs(s.off) <= EFFECTS.beat.slack;
      kept.beats = s.index === 0 ? 0 : on ? (kept.beats ?? 0) + 1 : -99;
      if (!on) return;
      s.free = true;
      w.tell({ type: 'beat', x: w.player.x, y: w.player.y });
    },
  },
  'three in time': {
    cuts(w, s) {
      const p = w.player;
      if (!s.finisher || w.kept.beats !== w.kit.combo.length - 1) return;
      const far = s.reach + EFFECTS.beat.cuts;
      w.tell({ type: 'lane', x: p.x, y: p.y, angle: p.angle, reach: far });
      for (const e of around(w, p, far)) {
        const d = distance(e, p);
        const off = Math.abs(Math.sin(angleTo(p, e) - p.angle)) * d;
        if (p.struck.has(e.id) || Math.cos(angleTo(p, e) - p.angle) < 0 || off > EFFECTS.beat.wide + e.radius) continue;
        p.struck.add(e.id);
        strike(w, e, { source: 'slash', finisher: true, push: s.push });
      }
    },
  },
  hollow: { hurt: (w) => gather(w, -RESOLVE.most) },

  // General nodes
  'first step': {},
  'read the swing': { dodges: (w) => void (w.player.stamina = Math.min(w.kit.stamina, w.player.stamina + w.player.paid)) },
  'into the wall': {
    deals(_w, hit) {
      if (!hit.finisher) return;
      hit.push *= EFFECTS.wall.push;
      hit.enemy.marks.thrown = EFFECTS.wall.lasts;
    },
  },
  'field drinker': {
    kills(w) {
      const p = w.player;
      if (p.act !== 'drink') return;
      heal(w, w.sip() * (1 - p.t / FLASK.time) * (FLASK.time / STEP), w.brim());
      become(p, 'free');
    },
  },
  'quiet work': {
    deals(_w, hit) {
      if (hit.unaware && hit.source !== 'hook') [hit.finisher, hit.behind, hit.quiet] = [true, true, true];
    },
  },

  // Paladin
  riposte: {
    swings(w, s) {
      if (!w.on('riposte')) return;
      w.end('riposte');
      s.slash = BLOWS.riposte;
      s.index = 0;
    },
  },
  'step in': {
    deflects(w, by) {
      const p = w.player;
      if (!by || p.velocity.x * (by.x - p.x) + p.velocity.y * (by.y - p.y) <= 0 || Math.hypot(p.velocity.x, p.velocity.y) < 20) return;
      p.thrust = { x: 0, y: 0 };
      push(p, angleTo(p, by), Math.max(0, distance(p, by) - p.radius - by.radius - 10));
      p.sinceSlash = 0;
    },
  },
  provoke: { misses: (w) => provoke(w, EFFECTS.provoke) },
  'stand fast': {},
  judged: {
    deflects: (_w, by) => void (by && (by.marks.judged = EFFECTS.judged.lasts)),
    hits(w, { enemy, source }) {
      const p = w.player;
      if (source !== 'slash' || !marked(enemy, 'judged') || !p.paid) return;
      p.stamina = Math.min(w.kit.stamina, p.stamina + p.paid);
      p.paid = 0;
    },
    kills(w, e) {
      if (!marked(e, 'judged')) return;
      const next = around(w, e, EFFECTS.judged.reach).filter((o) => o !== e).sort((a, b) => distance(a, e) - distance(b, e))[0];
      if (next) next.marks.judged = EFFECTS.judged.lasts;
    },
  },

  // Berserker
  overreach: {},
  'through the pain': {},
  rampage: {
    swings(w, s) {
      if (!w.on('rampage')) return;
      w.end('rampage');
      finish(w, s);
    },
    kills: (w) => w.start('rampage', EFFECTS.rampage),
  },
  'blood price': {},
  'last third': {
    deals(w, hit) {
      const p = w.player;
      if (hit.finisher && hit.stunned && !heavy(hit.enemy) && p.health < p.most * EFFECTS.lastThird.part) {
        hit.extra += 999;
        heal(w, EFFECTS.lastThird.heals);
      }
    },
  },

  // Duelist
  'behind you': {
    dodges: (_w, by) => void (by && (by.marks.exposed = EFFECTS.behindYou)),
    deals: (_w, hit) => void (hit.source === 'slash' && marked(hit.enemy, 'exposed') && (hit.behind = true)),
  },
  'double step': {},
  'heel turn': {
    over(w, e) {
      w.heel = e;
      w.start('heel turn', VAULT.time + EFFECTS.heelTurn);
    },
    swings(w, s) {
      if (w.on('heel turn') && w.heel && w.enemies.includes(w.heel)) s.at = w.heel;
      w.end('heel turn');
    },
    deals(w, hit) {
      if (hit.source !== 'slash' || hit.enemy !== w.heel) return;
      w.heel = null;
      if (hit.behind) hit.stuns = Math.max(hit.stuns, heavy(hit.enemy) ? 0.8 : 1.2);
    },
  },
  'meet halfway': {},
  untouched: {
    kills: (w) => void (w.kept.clean = (w.kept.clean ?? 0) + 1),
    hurt: (w) => void (w.kept.clean = 0),
    step(w) {
      const p = w.player;
      if (p.act !== 'dash' || (w.kept.clean ?? 0) < EFFECTS.untouched) return;
      for (const e of around(w, p, p.radius + 12)) {
        if (p.struck.has(e.id)) continue;
        p.struck.add(e.id);
        strike(w, e, { source: 'dash', push: 10 });
      }
    },
  },
});

function settle(w: World): void {
  w.grudge = null;
  w.kept.settling = 0;
  heal(w, EFFECTS.grudge.heals);
  if (w.has('settled')) gather(w, EFFECTS.grudge.resolve);
  w.tell({ type: 'ready', x: w.player.x, y: w.player.y });
}

export type Trait = keyof typeof all | Made;
export const TRAITS: Record<Trait, Hooks> = all;
