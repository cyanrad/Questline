import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  ExtrudeGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  type Material,
} from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EMBLEMS } from './emblems.js';
import { OUTLINES } from './outlines.js';

export type Rarity = 'iron' | 'bronze' | 'silver' | 'gold' | 'crystal' | 'mythic';

/** The light each rarity gives off, on its pedestal and when it arrives. */
export const GLOW: Record<Rarity, string> = {
  iron: '#aab2bf',
  bronze: '#e08a4a',
  silver: '#dfe8f5',
  gold: '#ffc94d',
  crystal: '#74dcff',
  mythic: '#b06bff',
};

const HEIGHT = 1.3;

export interface Sculpture {
  geometry: BufferGeometry;
  /** Two parts, as the geometry has: the carved faces, then the sides. */
  materials: Material[];
}

const geometries = new Map<string, BufferGeometry>();
const sculptures = new Map<string, Promise<Sculpture>>();

/** A solid piece of metal or crystal in the shape of an outline, carved on both faces. */
export function sculpture(icon: string, rarity: Rarity, detail: 128 | 512 = 512): Promise<Sculpture> {
  const key = `${icon}/${rarity}/${detail}`;
  let made = sculptures.get(key);
  if (!made) {
    made = relief(icon, rarity === 'crystal', detail).then((normalMap) => {
      const side = materialOf(rarity);
      const face = side.clone();
      face.normalMap = normalMap;
      return { geometry: solid(icon), materials: [face, side] };
    });
    sculptures.set(key, made);
  }
  return made;
}

let carver: Worker | null = null;
const waiting: ((data: Uint8Array<ArrayBuffer>) => void)[] = [];

/** Carving takes tens of milliseconds, so it happens on a thread of its own, one piece at a time. */
async function relief(icon: string, faceted: boolean, size: number): Promise<DataTexture> {
  if (!carver) {
    carver = new Worker(new URL('./relief.worker.ts', import.meta.url), { type: 'module' });
    // Replies come back in the order they were asked for.
    carver.onmessage = ({ data }: MessageEvent<Uint8Array<ArrayBuffer>>) => waiting.shift()!(data);
  }
  const data = await new Promise<Uint8Array<ArrayBuffer>>((resolve) => {
    waiting.push(resolve);
    carver!.postMessage({ outline: OUTLINES[icon], faceted, size });
  });
  const map = new DataTexture(data, size, size);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}

/** Extrudes a flat outline into a solid with beveled edges, standing on y = 0 and centered. */
function solid(icon: string): BufferGeometry {
  const known = geometries.get(icon);
  if (known) return known;
  const { paths } = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${OUTLINES[icon]}"/></svg>`);
  const parts = paths
    .flatMap((path) => path.toShapes())
    .map((shape) => new ExtrudeGeometry(shape, { depth: 50, bevelEnabled: true, bevelThickness: 15, bevelSize: 5, bevelSegments: 3, curveSegments: 5 }));
  // Faces first and sides after them, so the whole sculpture draws in two calls.
  const split = parts.map((part) => part.groups.map((g) => slice(part, g.start, g.count)));
  const faces = mergeGeometries(split.map(([face]) => face));
  const sides = mergeGeometries(split.map(([, side]) => side));
  const geometry = mergeGeometries([faces, sides], true);
  // The outline's own coordinates place the carving on the faces.
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 512, 1 - position.getY(i) / 512);
  // Drawings have y pointing down.
  geometry.scale(1, -1, 1);
  flipFaces(geometry);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const scale = HEIGHT / Math.max(box.max.y - box.min.y, (box.max.x - box.min.x) * 0.86);
  geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  geometries.set(icon, geometry);
  return geometry;
}

function slice(geometry: BufferGeometry, start: number, count: number): BufferGeometry {
  const part = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const from = geometry.getAttribute(name);
    const size = from.itemSize;
    part.setAttribute(name, new BufferAttribute(from.array.slice(start * size, (start + count) * size), size));
  }
  return part;
}

function flipFaces(geometry: BufferGeometry): void {
  // Mirroring turned every triangle inside out.
  for (const { array, itemSize, count } of Object.values(geometry.attributes)) {
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < itemSize; k++) {
        const [b, c] = [(i + 1) * itemSize + k, (i + 2) * itemSize + k];
        [array[b], array[c]] = [array[c], array[b]];
      }
    }
  }
}

const materials = new Map<Rarity, MeshStandardMaterial>();

function materialOf(rarity: Rarity): MeshStandardMaterial {
  let material = materials.get(rarity);
  if (!material) {
    material = {
      iron: () => new MeshStandardMaterial({ color: '#767c88', metalness: 1, roughness: 0.46 }),
      bronze: () => new MeshStandardMaterial({ color: '#c0703a', metalness: 1, roughness: 0.33 }),
      silver: () => new MeshStandardMaterial({ color: '#eaf0fa', metalness: 1, roughness: 0.16 }),
      gold: () => new MeshStandardMaterial({ color: '#ffbf38', metalness: 1, roughness: 0.2 }),
      crystal: () =>
        new MeshPhysicalMaterial({
          color: '#1688c4', metalness: 0.7, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.86,
          emissive: '#0a6db0', emissiveIntensity: 0.5, iridescence: 0.4, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 120, iridescenceThicknessMaximum: 260,
        }),
      mythic: () =>
        new MeshPhysicalMaterial({
          color: '#7a2fd0', metalness: 1, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.05,
          emissive: '#3c0a86', emissiveIntensity: 0.35, iridescence: 0.55, iridescenceIOR: 1.8, iridescenceThicknessMinimum: 380, iridescenceThicknessMaximum: 520,
        }),
    }[rarity]();
    materials.set(rarity, material);
  }
  return material;
}

/** A photographer's dark studio. Metal is only as good as what it reflects. */
export function studio(): Scene {
  const scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(20, 20, 20), new MeshBasicMaterial({ color: '#07080b', side: BackSide })));
  const panel = (color: string, power: number, w: number, h: number, x: number, y: number, z: number) => {
    const light = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }));
    light.position.set(x, y, z);
    light.lookAt(0, 0, 0);
    scene.add(light);
  };
  panel('#fff2df', 15, 5, 2.2, 0, 8, 4);
  panel('#ffe2ba', 11, 1.3, 9, 7, 1, 5);
  panel('#a9c8ff', 10, 1.3, 9, -7, 1, 5);
  panel('#ffffff', 4, 6, 0.8, 0, 1.6, 9);
  panel('#8fa9ff', 9, 1.2, 8, -6, 2, -7);
  panel('#ffb27a', 9, 1.2, 8, 6, 2, -7);
  return scene;
}

/** Keeps what is built from a few numbers, since every room uses the same few. */
function remember<K, V>(make: (key: K) => V): (key: K) => V {
  const known = new Map<K, V>();
  return (key) => {
    let value = known.get(key);
    if (value === undefined) known.set(key, (value = make(key)));
    return value;
  };
}

export const pedestalGeometry = remember((top: number): BufferGeometry =>
  mergeGeometries([
    new BoxGeometry(1.06, 0.12, 1.06).translate(0, 0.06, 0),
    new BoxGeometry(0.86, top - 0.2, 0.86).translate(0, (top - 0.2) / 2 + 0.1, 0),
    new BoxGeometry(1, 0.1, 1).translate(0, top - 0.05, 0),
  ]),
);

/** A cone of light, brightest at the lamp and fading as it widens. */
export function beamMaterial(color: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { color: { value: new Color(color) }, strength: { value: 1 } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
      void main() {
        vUv = uv;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-view.xyz);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform vec3 color; uniform float strength; varying vec2 vUv; varying vec3 vNormal; varying vec3 vView;
      void main() {
        // Thin at the silhouette and dense in the middle, like dust in a spotlight.
        float body = pow(abs(dot(vNormal, vView)), 2.2);
        gl_FragColor = vec4(color, body * pow(vUv.y, 1.5) * 0.56 * strength);
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

export const beamGeometry = remember((height: number): BufferGeometry =>
  new CylinderGeometry(0.16, 0.86, height, 40, 1, true).translate(0, height / 2, 0),
);

/** Draws a texture on a canvas once. */
function texture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const made = new CanvasTexture(canvas);
  made.colorSpace = SRGBColorSpace;
  made.anisotropy = 8;
  return made;
}

/** Steel plates with carved seams and rivets, to match the rest of the app. */
export function plates(): CanvasTexture {
  const made = texture(512, 512, (g) => {
    g.fillStyle = '#8c8c94';
    g.fillRect(0, 0, 512, 512);
    // Brushed grain.
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgb(${Math.random() < 0.5 ? '255 255 255' : '0 0 0'} / ${Math.random() * 0.045})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 1, 20 + Math.random() * 90);
    }
    const seam = (x: number, y: number, w: number, h: number) => {
      g.fillStyle = '#26262b';
      g.fillRect(x, y, w, h);
      g.fillStyle = '#c4c4cd55';
      if (w < h) g.fillRect(x + w, y, 1.5, h);
      else g.fillRect(x, y + h, w, 1.5);
    };
    seam(0, 0, 5, 512);
    seam(0, 0, 512, 5);
    seam(0, 338, 512, 4);
    for (const [x, y] of [[24, 24], [488, 24], [24, 318], [488, 318], [24, 362], [488, 362], [24, 490], [488, 490]]) {
      const bolt = g.createRadialGradient(x - 1.5, y - 1.5, 0, x, y, 7);
      bolt.addColorStop(0, '#d8d8e0');
      bolt.addColorStop(0.6, '#77777f');
      bolt.addColorStop(1, '#2c2c31');
      g.fillStyle = bolt;
      g.beginPath();
      g.arc(x, y, 6, 0, Math.PI * 2);
      g.fill();
    }
  });
  made.wrapS = made.wrapT = RepeatWrapping;
  return made;
}

/** A soft round light. */
export const glowTexture = remember((_: void) =>
  texture(64, 64, (g) => {
    const light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, '#fff');
    light.addColorStop(0.3, '#ffffff70');
    light.addColorStop(1, '#fff0');
    g.fillStyle = light;
    g.fillRect(0, 0, 64, 64);
  }),
);

/** A wave of light with a sharp front, seen from above. */
export const shockTexture = (): CanvasTexture =>
  texture(256, 256, (g) => {
    const wave = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    wave.addColorStop(0.3, '#fff0');
    wave.addColorStop(0.84, '#ffffff40');
    wave.addColorStop(0.95, '#fff');
    wave.addColorStop(1, '#fff0');
    g.fillStyle = wave;
    g.fillRect(0, 0, 256, 256);
  });

/** The iron frame of a lantern. */
export const cageTexture = (): CanvasTexture =>
  texture(64, 96, (g) => {
    g.strokeStyle = '#17171b';
    g.lineWidth = 9;
    g.strokeRect(4, 4, 56, 88);
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(32, 4);
    g.lineTo(32, 92);
    g.moveTo(4, 48);
    g.lineTo(60, 48);
    g.stroke();
  });

/** A hanging cloth with a forked end. The title being worn is woven in red and gold. */
export const bannerTexture = (icon: string, worn: boolean): CanvasTexture => (worn ? wornBanner : plainBanner)(icon);
const wornBanner = remember((icon: string) => cloth(icon, ['#3d1113', '#74201f'], '#e3b341', '#f2c654'));
const plainBanner = remember((icon: string) => cloth(icon, ['#17181f', '#2b2d38'], '#6d7180', '#a9aebd'));

function cloth(icon: string, folds: [string, string], hem: string, thread: string): CanvasTexture {
  return texture(256, 448, (g) => {
    const shape = new Path2D('M10 6H246V436L128 372 10 436Z');
    const fill = g.createLinearGradient(0, 0, 256, 0);
    for (let i = 0; i <= 6; i++) fill.addColorStop(i / 6, folds[i % 2]);
    g.fillStyle = fill;
    g.fill(shape);
    g.strokeStyle = hem;
    g.lineWidth = 6;
    g.stroke(shape);
    g.translate(48, 96);
    g.scale(160 / 512, 160 / 512);
    g.fillStyle = thread;
    g.fill(new Path2D(EMBLEMS[icon]));
  });
}
