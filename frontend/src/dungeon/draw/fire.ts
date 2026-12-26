import { Buffer, BufferImageSource, BufferUsage, Container, GlProgram, Mesh, MeshGeometry, Shader, Sprite, UniformGroup } from 'pixi.js';
import type { Fire } from '../data/rooms.ts';
import { clamp, dice, type Rect, type Vec } from '../rules/geometry.ts';
import { SQUARE } from '../tuning.ts';
import { once } from './actors.ts';
import * as ground from './ground.ts';

/** How much ground one point of the heat map stands for. */
const GRAIN = 10;
/** The heat map goes this far past the room on every side. */
const MARGIN = 60;
/** The ground is drawn in pieces of this size, and only where something burns. */
const PIECE = 60;
/** How far up flames reach, and how far soot does to the sides. */
const [REACH, SOOT] = [100, 34];

const vertex = `
in vec2 aPosition;
in vec2 aUV;
in vec4 aOwn;
out vec2 vAt;
out vec2 vLook;
out vec4 vOwn;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vAt = aPosition;
  vLook = aUV;
  vOwn = aOwn;
}`;

/**
 * `uNoise` holds clouds in red and green, the gaps between coals in blue, and one number for each coal in alpha.
 * `uHeat` says where it burns: red is 0.5 exactly where it starts to hurt, alpha fades around the same line, green is alpha times how strong it burns, and blue is what only smoulders.
 */
const common = `
precision highp float;
in vec2 vAt;
in vec2 vLook;
in vec4 vOwn;
out vec4 finalColor;
uniform sampler2D uNoise;
uniform sampler2D uHeat;
uniform vec2 uSize;
uniform float uTime;
uniform float uMolten;

vec4 heat(vec2 p) { return texture(uHeat, (p + ${MARGIN.toFixed(1)}) / uSize); }

/** From the last red of a flame to its hottest. */
vec3 fire(float t) {
  vec3 c = mix(vec3(0.20, 0.03, 0.015), vec3(0.62, 0.13, 0.035), smoothstep(0.0, 0.3, t));
  c = mix(c, vec3(0.93, 0.36, 0.08), smoothstep(0.25, 0.55, t));
  c = mix(c, vec3(1.0, 0.64, 0.24), smoothstep(0.55, 0.8, t));
  return mix(c, vec3(1.0, 0.84, 0.55), smoothstep(0.8, 1.0, t));
}
`;

/** What lies on the ground. The floor itself stays, but it is burned black, with embers in it. In the caves it has cracked open. */
const bed = `${common}
void main() {
  vec4 h = heat(vAt);
  float strong = h.g / max(h.a, 0.01);
  float cloud = texture(uNoise, vAt / 230.0).r;
  float fine = texture(uNoise, vAt / 85.0).g;
  // The edge wanders by a few steps of a sword's width, but never away from where it hurts.
  float deep = h.r - 0.5 + (cloud - 0.5) * 0.42 + (fine - 0.5) * 0.2;
  float inside = smoothstep(-0.03, 0.05, deep) * smoothstep(0.0, 0.35, strong);
  float early = smoothstep(0.2, 0.7, h.b + (cloud - 0.5) * 0.4);

  float soot = 0.5 * smoothstep(0.0, 0.5, max(h.a * min(1.0, strong * 2.0), h.b * 0.8) + (fine - 0.5) * 0.3);
  float black = max(soot, max(inside, early) * (0.50 + 0.3 * cloud));

  // Heat wanders through what lies there.
  float breath = texture(uNoise, vAt / 300.0 + vec2(uTime * 0.012, -uTime * 0.02)).g;
  vec4 coal = texture(uNoise, vAt / mix(125.0, 430.0, uMolten) + (fine - 0.5) * mix(0.05, 0.035, uMolten));
  float hot = smoothstep(0.32, 0.72, breath) * smoothstep(0.35, 1.0, h.a + h.b);
  float ember = smoothstep(0.66, 0.95, coal.a) * smoothstep(0.08, 0.45, coal.b) * (0.25 + 0.75 * hot);
  float haze = (0.10 + 0.32 * hot) * smoothstep(0.5, 1.0, h.a) * (0.35 + fine);
  float power = max(inside * strong, early * h.b * 0.8);

  // Molten rock is brightest in the middle, and a crust floats on it.
  float flow = texture(uNoise, vAt / 260.0 + vec2(uTime * 0.008, uTime * 0.014)).r;
  float core = smoothstep(0.42, 0.85, h.a + (flow - 0.5) * 0.5);
  float crust = smoothstep(0.03, 0.17 + 0.1 * flow, coal.b + (0.5 - core) * 0.14);
  float molten = mix(0.40 + 0.40 * core, 0.03 + 0.13 * core * (0.5 + fine), crust);

  float glow = mix(max(ember * 0.62, haze), molten, uMolten);
  float shows = mix(clamp(max(ember, haze * 2.0), 0.0, 1.0), 0.96, uMolten) * clamp(power, 0.0, 1.0);

  // Before it burns, the ground there has to say so.
  float warns = early * smoothstep(0.1, 0.75, h.b);
  glow = max(glow, warns * (0.22 + 0.34 * smoothstep(0.35, 0.75, fine)));
  shows = max(shows, warns * (0.45 + 0.4 * fine));

  // This line says where it starts.
  float rim = smoothstep(-0.05, 0.0, deep) * smoothstep(0.16, 0.02, deep) * smoothstep(0.0, 0.5, strong) * (0.55 + 0.45 * smoothstep(0.3, 0.7, breath));
  glow = max(glow, rim * (0.42 + 0.2 * fine));
  shows = max(shows, rim * 0.9);
  finalColor = vec4(mix(vec3(0.030, 0.022, 0.020) * black, fire(glow), shows), max(black, shows));
}`;

/** Smoke is hardly there, but without it a fire looks cut out. */
const smoke = `${common}
void main() {
  float thick = 0.0;
  for (int i = 1; i <= 3; i++) {
    float up = float(i) * 26.0;
    thick += heat(vAt + vec2(sin(vAt.y / 40.0 + uTime * 0.6) * up * 0.12, up)).g * (1.0 - up / 110.0);
  }
  float curl = texture(uNoise, vec2(vAt.x / 240.0 + uTime * 0.01, (vAt.y + uTime * 34.0) / 330.0)).r;
  float a = 0.34 * smoothstep(0.42, 0.85, curl) * min(1.0, thick);
  finalColor = vec4(vec3(0.085, 0.07, 0.068) * a, a);
}`;

/** One flame. `vLook` is -1 to 1 across and 0 to 1 up, and `vOwn` is where it stands, what it is, and a number of its own. */
const blaze = `${common}
void main() {
  float turn = vOwn.w;
  bool ground = vOwn.z < 0.5;
  bool lamp = vOwn.z > 1.5;
  float strong = ground ? smoothstep(0.1, 1.0, heat(vOwn.xy).g / max(heat(vOwn.xy).a, 0.01)) : 1.0;
  if (strong <= 0.0) discard;
  // It rises and falls, each in its own time.
  float tall = strong * (lamp ? 0.93 + 0.07 * sin(uTime * 2.3 + turn * 40.0) : 0.80 + 0.20 * sin(uTime * (1.7 + turn * 1.4) + turn * 40.0));
  float u = vLook.y / tall;
  if (u >= 1.0) discard;
  float pace = lamp ? 0.24 : 0.40 + turn * 0.14;
  float sway = texture(uNoise, vec2(turn, u * 0.2 - uTime * pace * 0.7 + turn)).r - 0.5;
  float x = vLook.x / mix(0.35, 1.0, strong) + sway * u * (lamp ? 0.7 : 1.3);
  float lick = texture(uNoise, vec2(x * 0.15 + turn * 7.0, u * 0.24 - uTime * pace)).g;
  // Round at its foot, and narrow above.
  float wide = 0.64 * sqrt(clamp(u * 6.0, 0.0, 1.0)) * (1.0 - u * 0.82);
  float body = 1.0 - abs(x) / max(wide, 0.01);
  body = body * 0.62 + (lick - 0.5) * (0.9 + u * 1.9) * (lamp ? 0.6 : 1.0) + 0.10 - u * 0.34;
  float solid = smoothstep(0.0, lamp ? 0.26 : 0.36, body) * smoothstep(1.0, 0.8, u);
  float t = clamp(body * 1.2 + 0.14 - u * 0.24, 0.0, 1.0);
  vec3 color = lamp ? mix(vec3(0.62, 0.38, 0.16), vec3(1.0, 0.88, 0.62), smoothstep(0.1, 0.65, t)) : fire(t);
  // Its foot melts into what it stands on.
  solid *= mix(0.5, 1.0, smoothstep(0.08, 0.4, t)) * smoothstep(0.0, ground ? 0.16 : 0.06, u) * smoothstep(0.0, 0.5, strong);
  finalColor = vec4(color, 1.0) * solid;
}`;

const SIDE = 256;
let clouds: BufferImageSource | undefined;

/** Everything that fire is made of. It repeats without a seam. */
function noise(): BufferImageSource {
  if (clouds && !clouds.destroyed) return clouds;
  const next = dice(11);
  const data = new Uint8Array(SIDE * SIDE * 4);
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  for (const channel of [0, 1]) {
    const sum = new Float32Array(SIDE * SIDE);
    let part = 1;
    for (const cells of [8, 16, 32, 64]) {
      const grid = Float32Array.from({ length: cells * cells }, next);
      const at = (x: number, y: number): number => grid[(y % cells) * cells + (x % cells)];
      for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
        const [gx, gy] = [(x / SIDE) * cells, (y / SIDE) * cells];
        const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
        const [fx, fy] = [smooth(gx - ix), smooth(gy - iy)];
        sum[y * SIDE + x] += part * ((at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy);
      }
      part /= 2;
    }
    const [low, high] = sum.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
    sum.forEach((v, i) => (data[i * 4 + channel] = ((v - low) / (high - low)) * 255));
  }
  const COALS = 12;
  const stones = Array.from({ length: COALS * COALS }, () => ({ x: next(), y: next(), own: next() }));
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const [gx, gy] = [(x / SIDE) * COALS, (y / SIDE) * COALS];
    let [first, second, own] = [9, 9, 0];
    for (let cy = Math.floor(gy) - 1; cy <= gy + 1; cy++) for (let cx = Math.floor(gx) - 1; cx <= gx + 1; cx++) {
      const s = stones[((cy + COALS) % COALS) * COALS + ((cx + COALS) % COALS)];
      const d = Math.hypot(cx + s.x - gx, cy + s.y - gy);
      if (d < first) [second, first, own] = [first, d, s.own];
      else if (d < second) second = d;
    }
    data[(y * SIDE + x) * 4 + 2] = clamp(second - first, 0, 1) * 255;
    data[(y * SIDE + x) * 4 + 3] = own * 255;
  }
  return (clouds = new BufferImageSource({ resource: data, width: SIDE, height: SIDE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', addressMode: 'repeat', scaleMode: 'linear' }));
}

const programs = new Map<string, GlProgram>();
const program = (name: string, fragment: string): GlProgram => {
  let p = programs.get(name);
  if (!p) programs.set(name, (p = GlProgram.from({ vertex, fragment, name })));
  return p;
};

/** What a flame is: on the ground it goes with the heat there, on a roof it always burns, and a lamp is pale and calm so that nobody takes it for something that hurts. */
const KINDS = { ground: 0, roof: 1, lamp: 2 };
export interface Flame { at: Vec; wide: number; high: number; kind: keyof typeof KINDS; own: number }

/** Two triangles for each square, with its corner at x and y. */
function squares(all: Rect[], own: (i: number) => number[] = () => [0, 0, 0, 0]): MeshGeometry {
  const geometry = new MeshGeometry({
    positions: new Float32Array(all.flatMap(({ x, y, w, h }) => [x, y, x + w, y, x + w, y + h, x, y + h])),
    uvs: new Float32Array(all.flatMap(() => [-1, 1, 1, 1, 1, 0, -1, 0])),
    indices: new Uint32Array(all.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((n) => i * 4 + n))),
  });
  geometry.addAttribute('aOwn', { buffer: new Buffer({ data: new Float32Array(all.flatMap((_, i) => [0, 1, 2, 3].flatMap(() => own(i)))), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST }), format: 'float32x4' });
  return geometry;
}

/** The ones further back are behind the others. */
function stand(all: Flame[]): MeshGeometry {
  const row = [...all].sort((a, b) => a.at.y - b.at.y);
  return squares(row.map(({ at, wide, high }) => ({ x: at.x - wide / 2, y: at.y - high, w: wide, h: high })), (i) => [row[i].at.x, row[i].at.y, KINDS[row[i].kind], row[i].own]);
}

/** Flames of all sizes. The large ones are in the middle, and they leave gaps. */
function kindle(f: Fire, molten: boolean): Flame[] {
  const next = dice(Math.round(f.x * 3 + f.y * 7) + 1);
  const all: Flame[] = [];
  const cell = f.w < SQUARE ? f.w : molten ? SQUARE / 2 : SQUARE * 0.62;
  const [across, down] = [Math.max(1, Math.round(f.w / cell)), Math.max(1, Math.round(f.h / cell))];
  for (let i = 0; i < across * down; i++) {
    const [dx, dy, roll, own] = [next(), next(), next(), next()];
    if (roll < (molten ? 0.78 : 0.12)) continue;
    const at = { x: clamp(f.x + ((i % across) + dx) * (f.w / across), f.x + 15, f.x + f.w - 15), y: clamp(f.y + (Math.floor(i / across) + dy) * (f.h / down), f.y + 18, f.y + f.h - 6) };
    const middle = clamp(Math.min(at.x - f.x, f.x + f.w - at.x, at.y - f.y, f.y + f.h - at.y) / 80, 0, 1);
    const high = molten ? 24 + 22 * roll : 36 + 24 * roll + 78 * middle * (0.45 + 0.55 * roll);
    all.push({ at, wide: high * (0.78 + 0.3 * own), high, kind: 'ground', own });
  }
  return all;
}

/** What is left of the wood that burns there. */
function logs(f: Fire): Sprite[] {
  if (f.left !== Infinity || f.starts || f.w * f.h < SQUARE ** 2 * 1.5) return [];
  const next = dice(Math.round(f.x + f.y * 5) + 3);
  const long = Math.max(f.w, f.h) / Math.min(f.w, f.h) >= 2;
  const many = long ? Math.round(Math.max(f.w, f.h) / 130) : Math.round((f.w * f.h) / SQUARE ** 2 * 0.7);
  return Array.from({ length: many }, (_, i) => {
    const turn = long ? (f.w > f.h ? 0 : Math.PI / 2) + (next() - 0.5) * 0.35 : (i / many) * Math.PI + (next() - 0.5) * 0.7;
    const size = Math.min(0.8 + next() * 0.35, ((long ? Math.max(f.w, f.h) : Math.min(f.w, f.h)) / 2 - 16) / 62);
    const [x, y] = [Math.abs(Math.cos(turn)) * 62 * size + 12, Math.abs(Math.sin(turn)) * 62 * size + 12];
    const along = (from: number, wide: number, half: number, part: number): number => from + wide / 2 + (part - 0.5) * Math.max(0, wide - 2 * half);
    return new Sprite({
      texture: once('charred', ground.charred), anchor: 0.5, rotation: turn, scale: size,
      position: { x: along(f.x, f.w, x, long && f.w > f.h ? (i + 0.5) / many : next()), y: along(f.y, f.h, y, long && f.h > f.w ? (i + 0.5) / many : next()) },
    });
  });
}

/** How much of it is left at `at` when an edge at `from` and one at `to` are both blurred over `wide`. Fires that touch add up to one without a seam. */
const between = (at: number, from: number, to: number, wide: number): number => clamp(0.5 + (at - from) / wide, 0, 1) - clamp(0.5 + (at - to) / wide, 0, 1);

/** How strong it burns, or how much it glows before it does. */
export const strength = (f: Fire): number => (f.starts ? 0.35 * (1 - clamp(f.starts / 1.1, 0, 1)) + 0.08 : Math.min(1, f.left * 1.5));

/** All the fire of a room. Whatever burns on the ground is one fire, however many squares it has. */
export class Fires {
  /** What is burned and what glows, which lies below the walls. */
  readonly bed = new Container();
  /** Flames go up in front of a wall behind them. */
  readonly flames = new Container();
  #size: Vec = { x: 1, y: 1 };
  #data = new Uint8Array(4);
  #heat: BufferImageSource | null = null;
  #fixed: Mesh<MeshGeometry, Shader>[] = [];
  #meshes: Mesh<MeshGeometry, Shader>[] = [];
  #look = new UniformGroup({ uTime: { value: Math.random() * 60, type: 'f32' }, uMolten: { value: 0, type: 'f32' }, uSize: { value: new Float32Array([1, 1]), type: 'vec2<f32>' } });
  /** What the heat map shows, so that it is only made anew when that changes. */
  #shown = '';
  #where = '';

  #mesh(name: string, fragment: string, geometry: MeshGeometry): Mesh<MeshGeometry, Shader> {
    return new Mesh({ geometry, shader: new Shader({ glProgram: program(name, fragment), resources: { look: this.#look, uNoise: noise(), uHeat: this.#heat } }) });
  }

  build(width: number, height: number): void {
    this.clear();
    this.#size = { x: Math.ceil((width + 2 * MARGIN) / GRAIN), y: Math.ceil((height + 2 * MARGIN) / GRAIN) };
    this.#data = new Uint8Array(this.#size.x * this.#size.y * 4);
    this.#heat = new BufferImageSource({ resource: this.#data, width: this.#size.x, height: this.#size.y, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha', scaleMode: 'linear' });
    this.#look.uniforms.uSize.set([this.#size.x * GRAIN, this.#size.y * GRAIN]);
  }

  /** Flames that stay where they are for as long as the room does. */
  blazes(all: Flame[]): Container {
    if (!all.length) return new Container();
    const mesh = this.#mesh('fire-blaze', blaze, stand(all));
    this.#fixed.push(mesh);
    return mesh;
  }

  draw(fires: Fire[], molten: boolean, dt: number): void {
    this.#look.uniforms.uTime += dt;
    this.#look.uniforms.uMolten = molten ? 1 : 0;
    const shown = fires.map((f) => `${f.x} ${f.y} ${f.w} ${f.h} ${f.starts ? 's' : ''}${strength(f).toFixed(2)}`).join();
    if (shown === this.#shown || !this.#heat) return;
    this.#shown = shown;
    this.#warm(fires);
    const where = fires.map((f) => `${f.x} ${f.y} ${f.w} ${f.h} ${!f.starts}`).join();
    if (where === this.#where) return;
    this.#where = where;
    this.#lay(fires, molten);
  }

  #lay(fires: Fire[], molten: boolean): void {
    this.#meshes = this.#drop(this.#meshes);
    for (const layer of [this.bed, this.flames]) layer.removeChildren().forEach((c) => c.destroy());
    if (!fires.length) return;
    const pieces = new Map<string, Rect>();
    for (const f of fires) {
      for (let y = Math.floor((f.y - REACH) / PIECE); y * PIECE < f.y + f.h + SOOT; y++) for (let x = Math.floor((f.x - SOOT) / PIECE); x * PIECE < f.x + f.w + SOOT; x++) pieces.set(`${x} ${y}`, { x: x * PIECE, y: y * PIECE, w: PIECE, h: PIECE });
    }
    const area = [...pieces.values()];
    // Flames only stand where it already hurts.
    const all = fires.flatMap((f) => (f.starts ? [] : kindle(f, molten)));
    this.#meshes = [this.#mesh('fire-bed', bed, squares(area)), this.#mesh('fire-smoke', smoke, squares(area)), ...(all.length ? [this.#mesh('fire-blaze', blaze, stand(all))] : [])];
    const [ground, air, ...burning] = this.#meshes;
    this.bed.addChild(ground, ...(molten ? [] : fires.flatMap(logs)));
    this.flames.addChild(...burning, air);
  }

  #warm(fires: Fire[]): void {
    const { x: across, y: down } = this.#size;
    const sum = new Float32Array(across * down * 4);
    for (const f of fires) {
      const strong = strength(f);
      const [x0, x1] = [f.x - SOOT, f.x + f.w + SOOT].map((v) => clamp(Math.floor((v + MARGIN) / GRAIN), 0, across));
      const [y0, y1] = [f.y - SOOT, f.y + f.h + SOOT].map((v) => clamp(Math.ceil((v + MARGIN) / GRAIN), 0, down));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const at = { x: (x + 0.5) * GRAIN - MARGIN, y: (y + 0.5) * GRAIN - MARGIN };
        const i = (y * across + x) * 4;
        const wide = between(at.x, f.x, f.x + f.w, 48) * between(at.y, f.y, f.y + f.h, 48);
        if (f.starts) {
          sum[i + 2] += wide * strong * 2;
          continue;
        }
        sum[i] += between(at.x, f.x, f.x + f.w, 36) * between(at.y, f.y, f.y + f.h, 36);
        sum[i + 1] += wide * strong;
        sum[i + 3] += wide;
      }
    }
    for (let i = 0; i < sum.length; i++) this.#data[i] = Math.min(1, sum[i]) * 255;
    this.#heat!.update();
  }

  #drop(meshes: Mesh<MeshGeometry, Shader>[]): [] {
    for (const mesh of meshes) {
      const { shader, geometry } = mesh;
      if (!mesh.destroyed) mesh.destroy();
      shader?.destroy();
      geometry?.destroy(true);
    }
    return [];
  }

  clear(): void {
    this.#fixed = this.#drop(this.#fixed);
    this.#meshes = this.#drop(this.#meshes);
    for (const layer of [this.bed, this.flames]) layer.removeChildren().forEach((c) => c.destroy());
    this.#heat?.destroy();
    [this.#heat, this.#shown, this.#where] = [null, '', ''];
  }
}
