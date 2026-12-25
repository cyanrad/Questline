import { CanvasSource, Texture } from 'pixi.js';

const TAU = Math.PI * 2;

type Paint = (g: CanvasRenderingContext2D) => void;

/** Everything is painted once in white, larger than it is shown, and then only moved around and tinted. */
function texture(width: number, height: number, paint: Paint, fine = 1): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * fine);
  canvas.height = Math.ceil(height * fine);
  const g = canvas.getContext('2d')!;
  g.scale(fine, fine);
  paint(g);
  return new Texture({ source: new CanvasSource({ resource: canvas, resolution: fine, autoGenerateMipmaps: true }) });
}

/** A lamp that is on. This is all that anybody in the dungeon looks like. */
export const dot = (): Texture => texture(128, 128, (g) => {
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(64, 64, 62, 0, TAU);
  g.fill();
});

/** What a lamp throws on the glass around it. */
export const glow = (): Texture => texture(128, 128, (g) => {
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, '#fff');
  light.addColorStop(0.22, '#ffffffa0');
  light.addColorStop(0.5, '#ffffff30');
  light.addColorStop(0.75, '#ffffff0c');
  light.addColorStop(1, '#fff0');
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
});

/** A thin circle, for waves. */
export const circle = (): Texture => texture(256, 256, (g) => {
  g.beginPath();
  g.arc(128, 128, 124, 0, TAU);
  g.lineWidth = 5;
  g.strokeStyle = '#fff';
  g.stroke();
});

/** Marks over somebody's head, made of the same dots as the lights of the app. */
const dots = (rows: string[]): Texture => texture(rows[0].length * 4, rows.length * 4, (g) => {
  g.fillStyle = '#fff';
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== '#') return;
    g.beginPath();
    g.arc(x * 4 + 2, y * 4 + 2, 1.6, 0, TAU);
    g.fill();
  }));
}, 4);
export const question = (): Texture => dots(['.##.', '#..#', '..#.', '.#..', '....', '.#..']);
export const alarm = (): Texture => dots(['#', '#', '#', '#', '.', '#']);
