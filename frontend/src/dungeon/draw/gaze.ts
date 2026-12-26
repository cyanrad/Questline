import { Container, GlProgram, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import { isBoss } from '../data/enemies.ts';
import type { Enemy } from '../rules/enemies.ts';
import { clamp, distance, rad, type Rect, type Vec } from '../rules/geometry.ts';
import type { World } from '../rules/world.ts';
import { SENSES } from '../tuning.ts';
import { fan } from '../rules/sight.ts';
import { posing } from '../rules/tricks.ts';

/** Enough for the arc and for every corner that a gaze can meet. The ones that are left lie on top of the last. */
const POINTS = 120;
const HALF = rad(SENSES.cone) / 2;

const vertex = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vLook;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vLook = aUV;
}`;

/** `vLook` is where it is as the enemy sees it: straight ahead is x, and 1 is as far as anybody sees. */
const fragment = `
precision highp float;
in vec2 vLook;
out vec4 finalColor;
uniform float uTime;
uniform float uOpen;
uniform float uFront;
uniform float uHaze;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  float d = length(vLook);
  float side = abs(atan(vLook.y, vLook.x)) / ${HALF.toFixed(5)};
  float inside = smoothstep(1.0, 0.9, side) * smoothstep(uOpen, uOpen * 0.95, d);
  // They are slower to notice what is far away, and there it is dimmer.
  float body = mix(1.0, 0.42, smoothstep(0.0, 1.0, d));
  // Slow waves run outward, so that it is clear who looks and where to.
  float wave = pow(0.5 + 0.5 * sin(d * 30.0 - uTime * 3.2), 5.0);
  // Dust that hangs in the light.
  vec2 cell = vLook * 26.0 + vec2(-uTime * 0.25, uTime * 0.11);
  vec2 id = floor(cell);
  float born = hash(id);
  float mote = step(0.72, born) * smoothstep(0.16, 0.0, length(fract(cell) - 0.25 - 0.5 * vec2(hash(id + 7.0), hash(id + 13.0))));
  mote *= 0.5 + 0.5 * sin(uTime * 1.7 + born * 40.0);
  // How sure they are already. When it gets to the player, they know.
  float sure = uFront > 0.0 ? smoothstep(uFront + 0.012, uFront - 0.012, d) : 0.0;
  float rim = uFront > 0.0 ? smoothstep(0.05, 0.0, abs(d - uFront)) : 0.0;
  vec3 color = mix(vec3(0.80, 0.90, 0.46), vec3(1.0, 0.56, 0.20), max(sure, rim));
  float light = body * (0.52 + 0.16 * wave) + sure * 0.26 + rim * 0.26;
  float haze = body * (0.05 + 0.07 * wave) + mote * 0.5 * (1.0 - 0.5 * d) + sure * 0.1 + rim * 0.2;
  float a = inside * mix(light, haze, uHaze) * min(1.0, uOpen * 3.0);
  finalColor = vec4(color * a, a);
}`;

let program: GlProgram | undefined;

/** What one enemy can see, as light that comes from its eyes. */
class Gaze {
  /** How far it has opened, from 0 to 1. */
  open = 0;
  #geometry = new MeshGeometry({
    positions: new Float32Array((POINTS + 1) * 2), uvs: new Float32Array((POINTS + 1) * 2),
    indices: Uint32Array.from({ length: (POINTS - 1) * 3 }, (_, i) => (i % 3 ? Math.floor(i / 3) + (i % 3) : 0)),
  });
  #uniforms = [0, 1].map((haze) => new UniformGroup({
    uTime: { value: Math.random() * 40, type: 'f32' }, uOpen: { value: 0, type: 'f32' }, uFront: { value: 0, type: 'f32' }, uHaze: { value: haze, type: 'f32' },
  }));
  /** One lights up the ground, and the other hangs in the air above it. */
  #meshes = this.#uniforms.map((look) => {
    const mesh = new Mesh({ geometry: this.#geometry, shader: new Shader({ glProgram: (program ??= GlProgram.from({ vertex, fragment, name: 'gaze' })), resources: { look } }) });
    mesh.blendMode = 'add';
    return mesh;
  });

  constructor(lights: Container, air: Container) {
    lights.addChild(this.#meshes[0]);
    air.addChild(this.#meshes[1]);
  }

  update(e: Enemy, at: Vec, walls: Rect[], prey: Vec, dt: number): void {
    const { positions, uvs } = this.#geometry;
    const points = fan(at, e.angle, HALF, SENSES.sight, walls);
    [positions[0], positions[1], uvs[0], uvs[1]] = [at.x, at.y, 0, 0];
    for (let i = 0; i < POINTS; i++) {
      const { turn, far } = points[Math.min(i, points.length - 1)];
      const n = (i + 1) * 2;
      positions[n] = at.x + Math.cos(e.angle + turn) * far;
      positions[n + 1] = at.y + Math.sin(e.angle + turn) * far;
      uvs[n] = (Math.cos(turn) * far) / SENSES.sight;
      uvs[n + 1] = (Math.sin(turn) * far) / SENSES.sight;
    }
    this.#geometry.getBuffer('aPosition').update();
    this.#geometry.getBuffer('aUV').update();
    for (const { uniforms } of this.#uniforms) {
      uniforms.uTime += dt;
      uniforms.uOpen = 1 - (1 - this.open) ** 3;
      uniforms.uFront = clamp(e.doubt, 0, 1) * Math.min(1, distance(at, prey) / SENSES.sight);
    }
  }

  destroy(): void {
    for (const mesh of this.#meshes) {
      const { shader } = mesh;
      mesh.destroy();
      shader?.destroy();
    }
    this.#geometry.destroy();
  }
}

/** Whoever sneaks sees what the others see. */
export class Gazes {
  /** What hangs in the air, below everybody. */
  readonly air = new Container();
  #all = new Map<number, Gaze>();
  /** How far the player is into sneaking. The rest of the room gets darker with it. */
  focus = 0;

  draw(w: World, lights: Container, at: (e: Enemy) => Vec, dt: number): void {
    const sneaks = w.player.sneaking;
    this.focus = clamp(this.focus + (sneaks ? dt : -dt) * 4, 0, 1);
    const here = new Set<number>();
    for (const e of w.enemies) {
      // Those who are already after the player look everywhere.
      const looks = sneaks && e.mood !== 'hunting' && !isBoss(e.kind) && !posing(e);
      let gaze = this.#all.get(e.id);
      if (!gaze && !looks) continue;
      if (!gaze) this.#all.set(e.id, (gaze = new Gaze(lights, this.air)));
      gaze.open = clamp(gaze.open + (looks ? dt * 3 : -dt * 5), 0, 1);
      if (!gaze.open) continue;
      here.add(e.id);
      gaze.update(e, at(e), w.tall, w.player, dt);
    }
    for (const [id, gaze] of this.#all) {
      if (here.has(id)) continue;
      gaze.destroy();
      this.#all.delete(id);
    }
  }

  clear(): void {
    for (const gaze of this.#all.values()) gaze.destroy();
    this.#all.clear();
    this.focus = 0;
  }
}
