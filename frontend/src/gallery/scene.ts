import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Fog,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Raycaster,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { PILLAR, layoutRooms, type Room, type Spot } from './layout.js';
import {
  GLOW, bannerTexture, beamGeometry, beamMaterial, cageTexture, glowTexture, pedestalGeometry, plates, sculpture, shockTexture, studio,
  type Rarity,
} from './sculpt.js';

export interface Exhibit {
  key: string;
  rarity: Rarity;
  position: number;
}

export interface Banner {
  key: string;
  icon: string;
  worn: boolean;
}

export interface Lantern {
  id: number;
  lit: boolean;
}

export interface World {
  /** Stands in each open room. */
  rooms: number[];
  exhibits: Exhibit[];
  banners: Banner[];
  lanterns: Lantern[];
}

/** The colors of the building itself. Themes choose them. */
export interface Palette {
  wall: string;
  stone: string;
  air: string;
  lamp: string;
  strip: string;
}

export type Thing =
  | { kind: 'exhibit' | 'banner'; key: string }
  | { kind: 'lantern'; key: string }
  | { kind: 'stand'; key: string };

const CEILING = 5.2;
const BACK = -3.1;
const BANNERS_PER_ROOM = 3;
const LANTERNS_PER_ROOM = 4;
const WALK_MS = 1100;
const PICTURE = 176;

/** How big an entrance each rarity makes. */
const POWER: Record<Rarity, number> = { iron: 0.7, bronze: 0.85, silver: 1, gold: 1.3, crystal: 1.6, mythic: 2.1 };

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const clamp = (t: number) => MathUtils.clamp(t, 0, 1);

/** Closes in on a target at its own pace, whatever the frame rate. */
class Glide {
  value: number;
  target: number;
  constructor(value: number) {
    this.value = this.target = value;
  }
  step(dt: number, speed: number): number {
    this.value += (this.target - this.value) * (1 - Math.exp(-dt * speed));
    return this.value;
  }
}

interface Piece {
  key: string;
  rarity: Rarity;
  spot: Spot;
  /** The sculpture, then its reflection. They move as one. */
  meshes: Mesh[];
  at: Vector3;
  lift: Glide;
  /** Grows from nothing once it has been carved. */
  size: Glide;
  hidden: boolean;
}

interface Stand {
  spot: Spot;
  ring: MeshBasicMaterial;
  beam: ShaderMaterial | null;
  taken: boolean;
}

interface Arrival {
  piece: Piece;
  start: number;
  landed: boolean;
  done: () => void;
}

/** Draws the gallery, moves through it, and reports what is under the pointer. */
export class GalleryScene {
  readonly canvas = document.createElement('canvas');
  readonly #renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(36, 1, 0.1, 80);
  readonly #lamps: SpotLight[] = [];
  readonly #flash = new PointLight('#fff', 0, 9, 1.6);
  readonly #shock: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly #built = new Group();
  readonly #mirror = new Group();
  readonly #dust: Points;
  readonly #stone = new MeshStandardMaterial({ metalness: 0.6, roughness: 0.48, envMapIntensity: 0.5 });
  readonly #wall = new MeshStandardMaterial({ map: plates(), metalness: 0.5, roughness: 0.6, envMapIntensity: 0.3 });
  /** Its reflection is so faint that lighting it properly would be wasted. */
  readonly #wallBelow = new MeshBasicMaterial({ map: this.#wall.map });
  readonly #strip = new MeshBasicMaterial();
  // Slightly see-through, because the reflections are a second, upside-down gallery underneath.
  readonly #floor = new MeshStandardMaterial({ metalness: 0.2, roughness: 0.5, envMapIntensity: 0.14, transparent: true, opacity: 0.74 });
  readonly #cage = new MeshBasicMaterial({ transparent: true, map: cageTexture() });
  readonly #stands = new Map<number, Stand>();
  readonly #ray = new Raycaster();
  /** Pictures of sculptures waiting for a moment between frames. */
  readonly #sittings: { make: () => void }[] = [];
  readonly #studio = new Scene();
  readonly #portrait = new PerspectiveCamera(24, 1, 0.1, 20);

  #rooms: Room[] = [];
  #pieces: Piece[] = [];
  #things: { object: Object3D; thing: Thing }[] = [];
  #flames: { id: string; core: MeshBasicMaterial; halo: MeshBasicMaterial; phase: number; lit: boolean; litAt: number }[] = [];
  #banners = new Map<string, { meshes: Mesh[]; size: number; hungAt: number }>();
  #arrivals: Arrival[] = [];
  #sparks: { points: Points; velocity: Float32Array; born: number }[] = [];
  #shockAt = -1e9;
  #shockPower = 1;

  #room = 0;
  #x = 0;
  #from = 0;
  #walkedAt = -1e9;
  #size = { width: 1, height: 1 };
  #inset = new Glide(0);
  #pointer = new Vector2();
  #look = new Vector2();
  #punch = 0;
  #focus = new Glide(0);
  #focusOn = new Vector3();
  #light = new Glide(0);
  #hovered: string | null = null;
  #held: { piece: Piece; to: Vector3 } | null = null;
  #over: number | null = null;
  #frame = 0;
  #last = 0;
  #drawn = 0;
  /** How long recent frames took, and how much sharpness was given up to keep them short. */
  #pace: number[] = [];
  #sharpness = 1;

  constructor() {
    this.#renderer.toneMapping = ACESFilmicToneMapping;
    this.#renderer.toneMappingExposure = 1.1;
    this.#renderer.shadowMap.enabled = true;
    this.#renderer.shadowMap.autoUpdate = false;
    const generator = new PMREMGenerator(this.#renderer);
    const reflections = generator.fromScene(studio(), 0.015).texture;
    generator.dispose();
    for (const scene of [this.#scene, this.#studio]) {
      scene.environment = reflections;
      scene.environmentIntensity = 0.8;
    }
    // The building reflects less of the studio than what stands in it.
    for (const material of [this.#stone, this.#wall, this.#floor]) material.envMap = reflections;
    this.#scene.add(new AmbientLight('#8a93ad', 0.12));

    // Three lamps follow the visitor. One for every stand would cost far more and look the same.
    for (let i = 0; i < 3; i++) {
      const lamp = new SpotLight('#fff', 0, 14, 0.62, 0.85, 1.7);
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      lamp.shadow.camera.near = 2;
      lamp.shadow.camera.far = 11;
      lamp.shadow.bias = -0.0004;
      // Without this, faces that are nearly in line with the light get a saw-toothed edge.
      lamp.shadow.normalBias = 0.05;
      lamp.shadow.radius = 3;
      this.#lamps.push(lamp);
      this.#scene.add(lamp, lamp.target);
    }
    this.#dust = makeDust();
    this.#shock = new Mesh(
      new PlaneGeometry(2, 2),
      new MeshBasicMaterial({ map: shockTexture(), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }),
    );
    this.#shock.rotation.x = -Math.PI / 2;
    this.#mirror.scale.y = -1;
    this.#scene.add(this.#built, this.#mirror, this.#dust, this.#flash, this.#shock);

    const key = new SpotLight('#fff', 60, 12, 0.6, 0.8, 1.6);
    key.position.set(1.2, 3, 4);
    this.#studio.add(key, key.target);
    this.#portrait.position.set(0, 0.62, 3.75);
    this.#portrait.lookAt(0, 0.62, 0);
  }

  start(): void {
    this.#last = performance.now();
    this.#light.value = 0;
    this.#light.target = 1;
    const draw = (now: number) => {
      this.#frame = requestAnimationFrame(draw);
      this.#sittings.shift()?.make();
      this.#draw(now);
    };
    this.#frame = requestAnimationFrame(draw);
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
  }

  /** Prepares every shader ahead of time, so nothing stutters on the way in. */
  async prepare(): Promise<void> {
    await this.#renderer.compileAsync(this.#scene, this.#camera);
  }

  /** Something may cover the bottom of the view. What is on show stays above it. */
  resize(width: number, height: number, inset: number): void {
    if (width !== this.#size.width || height !== this.#size.height) {
      this.#size = { width, height };
      this.#sharpen(1);
      if (this.#frame === 0) this.#inset.value = inset;
    }
    this.#inset.target = inset;
  }

  #sharpen(sharpness: number): void {
    this.#sharpness = sharpness;
    this.#pace = [];
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5) * sharpness);
    this.#renderer.setSize(this.#size.width, this.#size.height, false);
  }

  /** On a screen too large for its graphics card, moving smoothly matters more than the last bit of sharpness. */
  #keepPace(elapsed: number): void {
    this.#pace.push(elapsed);
    if (this.#pace.length < 90) return;
    const typical = this.#pace.sort((a, b) => a - b)[45];
    this.#pace = [];
    if (typical > 20 && this.#sharpness > 0.6) this.#sharpen(this.#sharpness * 0.85);
  }

  paint(palette: Palette): void {
    this.#wall.color.set(palette.wall);
    this.#wallBelow.color.set(palette.wall).multiplyScalar(0.3);
    this.#stone.color.set(palette.stone);
    this.#strip.color.set(palette.strip);
    this.#floor.color.set(palette.air);
    this.#scene.background = new Color(palette.air);
    this.#scene.fog = new Fog(palette.air, 11, 26);
    for (const lamp of this.#lamps) lamp.color.set(palette.lamp);
    (this.#dust.material as PointsMaterial).color.set(palette.lamp);
  }

  get room(): number {
    return this.#room;
  }

  /** The room a banner, lantern or stand is in. */
  roomOf(thing: Thing): number {
    const found = this.#find(thing);
    if (!found) return this.#room;
    const x = found.object.getWorldPosition(new Vector3()).x;
    return this.#rooms.reduce((best, r) => (Math.abs(r.x - x) < Math.abs(this.#rooms[best].x - x) ? r.index : best), 0);
  }

  /** Rebuilds the gallery around new contents. Whatever was already there glides to its new place. */
  show(world: World): void {
    const before = new Map(this.#pieces.map((p) => [p.key, p]));
    this.#rooms = layoutRooms(world.rooms);
    this.#clear();
    this.#buildHall();
    for (const room of this.#rooms) for (const spot of room.spots) this.#buildStand(spot);
    // The room being looked at is carved first.
    const nearest = world.exhibits.toSorted((a, b) => this.#away(a) - this.#away(b));
    for (const exhibit of nearest) this.#buildPiece(exhibit, before.get(exhibit.key));
    this.#buildBanners(world.banners);
    this.#buildLanterns(world.lanterns);
    if (this.#walkedAt < 0) this.#x = this.#from = this.#rooms[this.#room].x;
  }

  /** Walks to a room. */
  go(room: number): void {
    const to = MathUtils.clamp(room, 0, this.#rooms.length - 1);
    if (to === this.#room) return;
    this.#from = this.#x;
    this.#room = to;
    this.#walkedAt = performance.now();
  }

  /** Walks into a room that has just opened. It is dark until someone is there. */
  async open(room: number): Promise<void> {
    this.go(room);
    this.#light.target = 0;
    await wait(WALK_MS - 200);
    this.#punch = 0.03;
    this.#light.target = 1;
  }

  // Pointing

  point(x: number, y: number): Thing | null {
    const box = this.canvas.getBoundingClientRect();
    this.#pointer.set(((x - box.x) / box.width) * 2 - 1, -(((y - box.y) / box.height) * 2 - 1));
    this.#ray.setFromCamera(this.#pointer, this.#camera);
    if (this.#held) {
      // It follows the pointer on a sheet of glass just in front of the stands.
      this.#ray.ray.intersectPlane(new Plane(new Vector3(0, 0, 1), -1.05), this.#held.to);
      this.#held.to.y = Math.max(this.#held.to.y - 0.6, 0.1);
      this.#over = this.#standNear(x, y);
      return null;
    }
    const thing = this.#hit();
    this.#hovered = thing?.kind === 'exhibit' ? thing.key : null;
    return thing;
  }

  leave(): void {
    this.#pointer.set(0, 0);
    this.#hovered = null;
  }

  /** Where the label of something belongs on the screen. */
  where(thing: Thing): { x: number; y: number } | null {
    const found = this.#find(thing);
    if (!found) return null;
    const at = found.object.getWorldPosition(new Vector3());
    at.y += thing.kind === 'exhibit' ? 1.52 : thing.kind === 'banner' ? -0.98 : -0.3;
    return this.#onScreen(at);
  }

  /** Picks up an artifact. */
  grab(key: string): void {
    const piece = this.#pieces.find((p) => p.key === key);
    if (piece) this.#held = { piece, to: piece.at.clone() };
  }

  /** Lets go of it, and returns the stand it was dropped on. */
  drop(): number | null {
    const [held, over] = [this.#held, this.#over];
    this.#held = this.#over = null;
    return held && over !== held.piece.spot.index ? over : null;
  }

  // Shows

  /** Brings something new down onto its stand. */
  async arrive(key: string): Promise<void> {
    const piece = this.#pieces.find((p) => p.key === key);
    if (!piece) return;
    piece.hidden = true;
    await sculpture(key, piece.rarity);
    this.#focusOn.set(piece.spot.x, piece.spot.top + 0.7, piece.spot.z);
    this.#focus.target = 1;
    await new Promise<void>((done) => this.#arrivals.push({ piece, start: performance.now(), landed: false, done }));
    this.#focus.target = 0;
  }

  /** Drops a banner open. */
  async unfurl(key: string): Promise<void> {
    const banner = this.#banners.get(key);
    if (!banner) return;
    banner.hungAt = performance.now();
    await wait(520);
    const at = banner.meshes[0].getWorldPosition(new Vector3());
    this.#burst(at.setY(at.y - 0.7), '#ffd873', 60, 0.7);
    this.#punch = 0.03;
    await wait(700);
  }

  /** Lights a lantern. */
  async ignite(id: number): Promise<void> {
    const flame = this.#flames.find((f) => f.id === String(id));
    if (!flame) return;
    flame.litAt = performance.now() + 250;
    await wait(280);
    const at = this.#find({ kind: 'lantern', key: flame.id })!.object.getWorldPosition(new Vector3());
    this.#burst(at, '#ffab42', 80, 0.8);
    await wait(900);
  }

  /** Takes a picture of a sculpture, for wherever it is shown flat. */
  async picture(icon: string, rarity: Rarity): Promise<string> {
    const { geometry, materials } = await sculpture(icon, rarity, 128);
    return new Promise((resolve) => {
      this.#sittings.push({
        make: () => {
          const mesh = new Mesh(geometry, materials);
          mesh.rotation.y = -0.42;
          this.#studio.add(mesh);
          // The corner of the real canvas is borrowed for a moment and drawn over in the same frame.
          const ratio = this.#renderer.getPixelRatio();
          const side = PICTURE / ratio;
          this.#renderer.setClearColor('#000', 0);
          this.#renderer.setViewport(0, 0, side, side);
          this.#renderer.setScissor(0, 0, side, side);
          this.#renderer.setScissorTest(true);
          this.#renderer.clear();
          this.#renderer.render(this.#studio, this.#portrait);
          this.#renderer.setScissorTest(false);
          this.#renderer.setViewport(0, 0, this.#size.width, this.#size.height);
          this.#studio.remove(mesh);
          const copy = document.createElement('canvas');
          copy.width = copy.height = PICTURE;
          copy.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - PICTURE, PICTURE, PICTURE, 0, 0, PICTURE, PICTURE);
          copy.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : ''));
        },
      });
    });
  }

  // Building

  #away(exhibit: Exhibit): number {
    const spot = this.#rooms.flatMap((r) => r.spots)[exhibit.position];
    return Math.abs((spot?.room ?? 0) - this.#room);
  }

  #clear(): void {
    for (const group of [this.#built, this.#mirror]) {
      group.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        if (object.userData.ownGeometry) object.geometry.dispose();
        if (object.userData.ownMaterial) (object.material as Material).dispose();
      });
      group.clear();
    }
    this.#pieces = [];
    this.#things = [];
    this.#flames = [];
    this.#banners.clear();
    this.#stands.clear();
  }

  /** Adds something along with its reflection in the floor. */
  #place<T extends Object3D>(make: () => T): T[] {
    const both = [make(), make()];
    this.#built.add(both[0]);
    this.#mirror.add(both[1]);
    return both;
  }

  /** Walls and floor run the whole length, and pillars divide them into rooms. */
  #buildHall(): void {
    const end = this.#rooms.at(-1)!;
    const [left, right] = [-14, end.x + end.width / 2 + 14];
    const span = right - left;
    const middle = (left + right) / 2;
    const face = new PlaneGeometry(span, CEILING);
    const uv = face.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * span) / 2.6, uv.getY(i) * (CEILING / 2.6));
    for (const [group, material] of [[this.#built, this.#wall], [this.#mirror, this.#wallBelow]] as const) {
      const wall = new Mesh(face, material);
      wall.position.set(middle, CEILING / 2, BACK);
      wall.receiveShadow = group === this.#built;
      wall.userData.ownGeometry = true;
      group.add(wall);
    }
    const floor = new Mesh(new PlaneGeometry(span, 14), this.#floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(middle, 0, 3.4);
    floor.receiveShadow = true;
    floor.userData.ownGeometry = true;
    this.#built.add(floor);

    const first = this.#rooms[0];
    for (const x of [first.x - first.width / 2 - PILLAR / 2, ...this.#rooms.map((r) => r.x + r.width / 2 + PILLAR / 2)]) {
      this.#place(() => {
        const pillar = new Group();
        const body = new Mesh(PILLAR_BODY, this.#stone);
        body.position.set(0, CEILING / 2, BACK + 0.75);
        const strip = new Mesh(PILLAR_STRIP, this.#strip);
        strip.position.set(0, CEILING / 2, BACK + 1.51);
        pillar.add(body, strip);
        pillar.position.x = x;
        return pillar;
      });
    }
  }

  #buildStand(spot: Spot): void {
    const ring = new MeshBasicMaterial({ color: '#5b5b66', transparent: true, opacity: 0.3 });
    const [real] = this.#place(() => {
      const group = new Group();
      const base = new Mesh(pedestalGeometry(spot.top), this.#stone);
      base.castShadow = base.receiveShadow = true;
      const light = new Mesh(STAND_RING, ring);
      light.rotation.x = -Math.PI / 2;
      light.position.y = spot.top + 0.004;
      light.userData.ownMaterial = true;
      group.add(base, light);
      group.position.set(spot.x, 0, spot.z);
      return group;
    });
    this.#stands.set(spot.index, { spot, ring, beam: null, taken: false });
    this.#things.push({ object: real, thing: { kind: 'stand', key: String(spot.index) } });
  }

  #buildPiece({ key, rarity, position }: Exhibit, before: Piece | undefined): void {
    const stand = this.#stands.get(position);
    if (!stand) return;
    const { spot, ring } = stand;
    ring.color.set(GLOW[rarity]);
    ring.opacity = 1;
    stand.taken = true;
    stand.beam = beamMaterial(GLOW[rarity]);
    const beam = new Mesh(beamGeometry(CEILING + 1.6 - spot.top), stand.beam);
    beam.position.set(spot.x, spot.top, spot.z);
    beam.userData.ownMaterial = true;
    this.#built.add(beam);

    const piece: Piece = {
      key, rarity, spot, meshes: [],
      at: before?.at ?? new Vector3(spot.x, spot.top + 0.09, spot.z),
      lift: before?.lift ?? new Glide(0),
      size: before?.size ?? new Glide(0),
      hidden: false,
    };
    this.#pieces.push(piece);
    // An empty stand-in, until it has been carved.
    const holders = this.#place(() => new Group());
    this.#things.push({ object: holders[0], thing: { kind: 'exhibit', key } });
    holders[0].position.copy(piece.at);
    void sculpture(key, rarity).then(({ geometry, materials }) => {
      if (holders[0].parent !== this.#built) return;
      piece.size.target = 1;
      piece.meshes = holders.map((holder) => {
        const mesh = new Mesh(geometry, materials);
        mesh.castShadow = holder === holders[0];
        holder.add(mesh);
        return mesh;
      });
    });
  }

  /** Spreads things over the rooms from the first one on, and closer together once there are too many. */
  #across(i: number, count: number, usual: number, widest: number): { x: number; gap: number } {
    const each = Math.max(usual, Math.ceil(count / this.#rooms.length));
    const room = this.#rooms[Math.floor(i / each)];
    const gap = Math.min(widest, (room.width - 0.3) / each);
    return { x: room.x + ((i % each) - (each - 1) / 2) * gap, gap };
  }

  /** Titles hang on the back wall. */
  #buildBanners(banners: Banner[]): void {
    for (const [i, banner] of banners.entries()) {
      const { x, gap } = this.#across(i, banners.length, BANNERS_PER_ROOM, 2.05);
      const size = Math.min(gap / 1.12, 1);
      const cloth = new MeshStandardMaterial({ map: bannerTexture(banner.icon, banner.worn), roughness: 0.92, metalness: 0, transparent: true });
      const meshes = this.#place(() => {
        const mesh = new Mesh(BANNER, cloth);
        mesh.position.set(x, 4.72, BACK + 0.12);
        mesh.scale.setScalar(size);
        mesh.userData.ownMaterial = true;
        return mesh;
      });
      this.#banners.set(banner.key, { meshes, size, hungAt: -1e9 });
      // Its middle is what is pointed at, but it hangs from its top.
      const middle = new Object3D();
      middle.position.set(x, 3.86, BACK + 0.12);
      this.#built.add(middle);
      this.#things.push({ object: middle, thing: { kind: 'banner', key: banner.key } });
    }
  }

  /** Every pursuit burns as a lantern under the ceiling, and goes dark when it is over. */
  #buildLanterns(lanterns: Lantern[]): void {
    for (const [i, lantern] of lanterns.entries()) {
      const { x } = this.#across(i, lanterns.length, LANTERNS_PER_ROOM, 1.9);
      const drop = 1.05 + ((i * 37) % 5) * 0.08;
      const core = new MeshBasicMaterial({ color: '#2b2b31' });
      const halo = new MeshBasicMaterial({
        color: '#ff9a2e', map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0,
      });
      const [real] = this.#place(() => {
        const group = new Group();
        const chain = new Mesh(CHAIN, this.#stone);
        chain.scale.y = drop + 1;
        chain.position.y = (drop + 1) / 2 + 0.17;
        const flame = new Mesh(FLAME, core);
        const aura = new Mesh(AURA, halo);
        aura.position.z = 0.14;
        flame.userData.ownMaterial = aura.userData.ownMaterial = true;
        group.add(chain, flame, new Mesh(LANTERN, this.#cage), aura);
        group.position.set(x, CEILING - drop - 0.17, 0.4);
        return group;
      });
      this.#flames.push({ id: String(lantern.id), core, halo, phase: i * 2.1, lit: lantern.lit, litAt: -1e9 });
      this.#things.push({ object: real, thing: { kind: 'lantern', key: String(lantern.id) } });
    }
  }

  // Every frame

  #draw(now: number): void {
    const dt = Math.min((now - this.#last) / 1000, 0.05);
    this.#keepPace(now - this.#last);
    this.#last = now;
    if (!this.#rooms.length) return;
    this.#moveCamera(now, dt);
    this.#light.step(dt, 2.2);
    this.#moveLamps();
    this.#drawPieces(now, dt);
    this.#drawArrivals(now);
    this.#drawStands(dt);
    this.#drawBanners(now);
    this.#drawFlames(now);
    this.#drawDust(dt);
    this.#drawSparks(now, dt);
    // Everything turns so slowly that nobody can see its shadow skip every other frame.
    this.#renderer.shadowMap.needsUpdate = this.#drawn++ % 2 === 0;
    this.#renderer.render(this.#scene, this.#camera);
  }

  #moveCamera(now: number, dt: number): void {
    const room = this.#rooms[this.#room];
    const walk = ease(clamp((now - this.#walkedAt) / WALK_MS));
    this.#x = this.#from + (room.x - this.#from) * walk;
    this.#look.lerp(this.#pointer, 1 - Math.exp(-dt * 3.2));
    this.#punch *= Math.exp(-dt * 7);

    // What is on show is framed in the part of the canvas that nothing covers.
    const { width, height } = this.#size;
    const open = Math.max(height - this.#inset.step(dt, 9), 80);
    this.#camera.aspect = width / open;
    this.#camera.setViewOffset(width, open, 0, 0, width, height);

    const half = Math.tan(MathUtils.degToRad(this.#camera.fov / 2));
    const wide = Math.max(room.width + 0.7, 6.4) / 2 / (half * this.#camera.aspect);
    const distance = Math.max(wide, 2.35 / half) + 0.6 + Math.sin(walk * Math.PI) * 0.9;
    const shake = Math.sin(now * 0.055) * this.#punch;
    // Something arriving draws the visitor closer.
    const near = this.#focus.step(dt, 2.6) * 0.42;
    this.#camera.position
      .set(this.#x + this.#look.x * 0.75, 2.35 + this.#look.y * 0.3, distance)
      .lerp(this.#focusOn, near);
    this.#camera.position.y += shake;
    const aim = new Vector3(this.#x + this.#look.x * 0.18, 2.1, -0.6).lerp(this.#focusOn, near * 1.5);
    aim.y += shake * 0.6;
    this.#camera.lookAt(aim);
  }

  #moveLamps(): void {
    const width = this.#rooms[this.#room].width;
    for (const [i, lamp] of this.#lamps.entries()) {
      const x = this.#x + (i - 1) * width * 0.31;
      lamp.position.set(x, CEILING + 0.7, 3.1);
      lamp.target.position.set(x, 0.9, -0.9);
      lamp.intensity = 150 * this.#light.value;
    }
  }

  #drawPieces(now: number, dt: number): void {
    const time = now / 1000;
    for (const p of this.#pieces) {
      const held = this.#held?.piece.key === p.key;
      p.lift.target = held || p.key === this.#hovered ? 1 : 0;
      const lift = p.lift.step(dt, 9);
      const size = p.size.step(dt, 6) * (1 + lift * 0.09);
      const phase = p.spot.index * 1.7;
      const rest = held
        ? this.#held!.to
        : new Vector3(p.spot.x, p.spot.top + 0.09 + lift * 0.1 + Math.sin(time * 1.1 + phase) * 0.012, p.spot.z);
      p.at.lerp(rest, 1 - Math.exp(-dt * (held ? 16 : 7)));
      const turn = Math.sin(time * 0.42 + phase) * 0.62 + lift * 0.25;
      this.#pose(p, p.at.y, turn, p.hidden ? 0 : size);
    }
  }

  #pose(p: Piece, y: number, turn: number, size: number): void {
    for (const mesh of p.meshes) {
      const holder = mesh.parent!;
      holder.visible = size > 0.01;
      holder.position.set(p.at.x, y, p.at.z);
      holder.rotation.y = turn;
      holder.scale.setScalar(Math.max(size, 0.01));
    }
  }

  #drawArrivals(now: number): void {
    for (const a of this.#arrivals) {
      const { piece } = a;
      const power = POWER[piece.rarity];
      const [hang, fall] = [900 + power * 260, 300];
      const t = now - a.start - 450;
      if (t < 0) continue;
      const rest = piece.spot.top + 0.09;
      // It hangs in the light, turning ever faster, and then drops.
      const hanging = clamp(t / hang);
      const falling = clamp((t - hang) / fall);
      const y = rest + (2.5 - ease(hanging) * 1.45) * (1 - falling ** 3);
      const since = t - hang - fall;
      const squash = since > 0 ? 0.13 * Math.exp(-since / 130) : 0;
      const settle = clamp(since / 700);
      const spin = since > 0 ? 0 : (1 - ease(hanging)) * 9 + (1 - falling) * Math.PI * 2 * power;
      this.#pose(piece, y, spin + settle * (Math.sin(now / 1000 * 0.42 + piece.spot.index * 1.7) * 0.62), ease(clamp(t / 380)) * (1 + squash));

      const beam = this.#stands.get(piece.spot.index)?.beam;
      if (beam) beam.uniforms.strength.value = since > 0 ? 1 + 3.2 * power * Math.exp(-since / 420) : 0.3 + hanging * 2.2 * power;
      if (since > 0 && !a.landed) {
        a.landed = true;
        this.#punch = 0.075 * power;
        this.#shockAt = now;
        this.#shockPower = power;
        this.#shock.position.set(piece.spot.x, piece.spot.top + 0.02, piece.spot.z);
        this.#shock.material.color.set(GLOW[piece.rarity]);
        this.#flash.color.set(GLOW[piece.rarity]);
        this.#flash.position.set(piece.spot.x, piece.spot.top + 0.9, piece.spot.z + 1);
        this.#burst(new Vector3(piece.spot.x, piece.spot.top + 0.1, piece.spot.z), GLOW[piece.rarity], Math.round(110 * power), power);
      }
      if (since > 1000) {
        piece.hidden = false;
        piece.size.value = 1;
        a.done();
      }
    }
    this.#arrivals = this.#arrivals.filter((a) => a.piece.hidden);

    const age = (now - this.#shockAt) / 750;
    this.#shock.visible = age < 1;
    this.#shock.scale.setScalar(0.4 + (1 - (1 - clamp(age)) ** 3) * 4.4 * this.#shockPower);
    this.#shock.material.opacity = (1 - clamp(age)) ** 1.6;
    this.#flash.intensity = age < 1.4 ? 46 * this.#shockPower * Math.exp(-age * 4) : 0;
  }

  /** While something is being carried, the stand it would go to lights up. */
  #drawStands(dt: number): void {
    for (const [index, stand] of this.#stands) {
      const inviting = this.#held !== null && index === this.#over;
      const rest = stand.taken ? 1 : 0.3;
      const pull = this.#held && !stand.taken ? 0.65 : rest;
      stand.ring.opacity += ((inviting ? 1 : pull) - stand.ring.opacity) * (1 - Math.exp(-dt * 12));
      if (!stand.taken) stand.ring.color.set(inviting ? '#ffffff' : '#7b7b88');
    }
  }

  #drawBanners(now: number): void {
    for (const { meshes, size, hungAt } of this.#banners.values()) {
      const t = (now - hungAt) / 520;
      // It drops open, bounces once at the end of its length and hangs still.
      const open = t < 1 ? Math.max(t, 0.02) ** 2.2 : 1 + Math.sin((t - 1) * 9) * 0.05 * Math.exp(-(t - 1) * 3);
      for (const mesh of meshes) mesh.scale.y = open * size;
    }
  }

  #drawFlames(now: number): void {
    const time = now / 1000;
    for (const f of this.#flames) {
      if (!f.lit || now < f.litAt) continue;
      const flicker = 0.82 + Math.sin(time * 7.3 + f.phase) * 0.09 + Math.sin(time * 12.7 + f.phase * 2) * 0.06;
      const flare = f.litAt > 0 ? 1.6 * Math.exp(-(now - f.litAt) / 320) : 0;
      f.halo.opacity = (0.66 * flicker + flare) * this.#light.value;
      f.core.color.set('#ffb24a').multiplyScalar(0.75 + flicker * 0.45);
    }
  }

  #drawDust(dt: number): void {
    const dust = this.#dust.geometry.getAttribute('position');
    this.#dust.position.x = this.#x;
    for (let i = 0; i < dust.count; i++) {
      const y = dust.getY(i) + dt * (0.03 + (i % 7) * 0.006);
      dust.setY(i, y > CEILING ? 0 : y);
    }
    dust.needsUpdate = true;
  }

  #burst(at: Vector3, color: string, count: number, power: number): void {
    const position = new Float32Array(count * 3);
    const velocity = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      position.set([at.x, at.y, at.z], i * 3);
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.8 + Math.random() * 2.9) * (0.7 + power * 0.35);
      velocity.set([Math.cos(angle) * speed, 0.8 + Math.random() * 3 * (0.75 + power * 0.25), Math.sin(angle) * speed * 0.7], i * 3);
    }
    const points = new Points(
      new BufferGeometry().setAttribute('position', new BufferAttribute(position, 3)),
      new PointsMaterial({ color, size: 0.085, map: glowTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending }),
    );
    points.frustumCulled = false;
    this.#scene.add(points);
    this.#sparks.push({ points, velocity, born: performance.now() });
  }

  #drawSparks(now: number, dt: number): void {
    this.#sparks = this.#sparks.filter(({ points, velocity, born }) => {
      const age = (now - born) / 1500;
      const material = points.material as PointsMaterial;
      if (age > 1) {
        this.#scene.remove(points);
        points.geometry.dispose();
        material.dispose();
        return false;
      }
      const position = points.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        velocity[i * 3 + 1] -= dt * 5.4;
        const y = position.getY(i) + velocity[i * 3 + 1] * dt;
        if (y < 0.02) velocity[i * 3 + 1] *= -0.42;
        position.setXYZ(i, position.getX(i) + velocity[i * 3] * dt, Math.max(y, 0.02), position.getZ(i) + velocity[i * 3 + 2] * dt);
      }
      position.needsUpdate = true;
      material.opacity = clamp(1 - age) ** 1.4;
      return true;
    });
  }

  // Finding things

  #find(thing: Thing): { object: Object3D; thing: Thing } | undefined {
    return this.#things.find((t) => t.thing.kind === thing.kind && t.thing.key === thing.key);
  }

  #onScreen(at: Vector3): { x: number; y: number } {
    const box = this.canvas.getBoundingClientRect();
    const p = at.clone().project(this.#camera);
    return { x: box.x + ((p.x + 1) / 2) * box.width, y: box.y + ((1 - p.y) / 2) * box.height };
  }

  /** Nearness to the line of sight is kinder than exact shapes, which are full of holes. */
  #hit(): Thing | null {
    const size = { exhibit: 1, banner: 0.85, lantern: 1.7, stand: 1.1 };
    let best: Thing | null = null;
    let nearest = 0.6;
    for (const { object, thing } of this.#things) {
      const at = object.getWorldPosition(new Vector3());
      if (Math.abs(at.x - this.#x) > this.#rooms[this.#room].width / 2) continue;
      if (thing.kind === 'stand' && this.#stands.get(Number(thing.key))!.taken) continue;
      if (thing.kind === 'exhibit') at.y += 0.62;
      if (thing.kind === 'stand') at.y += 0.9;
      const distance = this.#ray.ray.distanceToPoint(at) * size[thing.kind];
      if (distance < nearest) [nearest, best] = [distance, thing];
    }
    return best;
  }

  #standNear(x: number, y: number): number | null {
    let best: number | null = null;
    let nearest = this.#size.width * 0.09;
    for (const { spot } of this.#stands.values()) {
      if (spot.room !== this.#room) continue;
      const at = this.#onScreen(new Vector3(spot.x, spot.top + 0.6, spot.z));
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance < nearest) [nearest, best] = [distance, spot.index];
    }
    return best;
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const PILLAR_BODY = new BoxGeometry(PILLAR, CEILING, 1.5);
const PILLAR_STRIP = new BoxGeometry(0.05, CEILING - 0.5, 0.02);
const STAND_RING = new RingGeometry(0.4, 0.435, 56);
const BANNER = new PlaneGeometry(0.98, 1.72).translate(0, -0.86, 0);
const CHAIN = new BoxGeometry(0.018, 1, 0.018);
const FLAME = new SphereGeometry(0.085, 16, 12);
const LANTERN = new BoxGeometry(0.24, 0.34, 0.24);
const AURA = new PlaneGeometry(1.5, 1.5);

function makeDust(): Points {
  const count = 260;
  const position = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    position.set([(Math.random() - 0.5) * 16, Math.random() * CEILING, (Math.random() - 0.4) * 6], i * 3);
  }
  const points = new Points(
    new BufferGeometry().setAttribute('position', new BufferAttribute(position, 3)),
    new PointsMaterial({ size: 0.022, map: glowTexture(), transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }),
  );
  points.frustumCulled = false;
  return points;
}
