import { Events } from '@wailsio/runtime';
import type { Painting, Trial } from '../../bindings/questline/core/event/models.js';
import { Ideas } from '../../bindings/questline/api/index.js';
import { load } from '../home/art.js';

/** How wide the robot sees a room, and how large anything else. */
const WIDE = 760;
const LARGEST = 560;

/** Shows the robot what it drew. Only the app can paint a drawing, so the core asks for it. */
export const paintForRobot = (): (() => void) =>
  Events.On('paint', ({ data }) => {
    if (data.dungeon) return void tryOut(data.id, data.dungeon);
    void paint(data)
      .then((picture) => Ideas.Painted(data.id, picture))
      .catch(() => {}); // Then it goes on without having seen it.
  });

/** Things for the dungeon are tried out before they are painted. */
async function tryOut(id: number, trial: Trial): Promise<void> {
  try {
    const { tryOut } = await import('./dungeon.js');
    const { picture, complaints } = await tryOut(trial);
    await Ideas.Tried(id, picture ? await encode(picture) : '', complaints);
  } catch (error) {
    await Ideas.Tried(id, '', [error instanceof Error ? error.message : String(error)]).catch(() => {});
  }
}

async function encode(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<string> {
  const how = { type: 'image/webp', quality: 0.85 };
  const blob = canvas instanceof OffscreenCanvas ? await canvas.convertToBlob(how) : await new Promise<Blob | null>((done) => canvas.toBlob(done, how.type, how.quality));
  const bytes = new Uint8Array(await blob!.arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

async function paint({ kind, art, x, y }: Painting): Promise<string> {
  const pictures = await Promise.all(
    (art ?? []).map(async (name) => {
      const { url } = await load(name);
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    }),
  );
  return encode(kind === 'room' ? room(pictures, x, y) : single(pictures[0]));
}

function sheet(width: number, height: number, ground: string): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const canvas = new OffscreenCanvas(Math.round(width), Math.round(height));
  const g = canvas.getContext('2d')!;
  g.fillStyle = ground;
  g.fillRect(0, 0, canvas.width, canvas.height);
  return [canvas, g];
}

function single(image: HTMLImageElement): OffscreenCanvas {
  const scale = Math.min(LARGEST / Math.max(image.naturalWidth, image.naturalHeight), 1);
  const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
  const [canvas, g] = sheet(w, h, '#7f9a8c');
  g.drawImage(image, 0, 0, w, h);
  return canvas;
}

/** The far wall with its window, below it the floor, and next to it the ceiling and the side wall. */
function room([wall, floor, ceiling, side, window]: HTMLImageElement[], x: number, y: number): OffscreenCanvas {
  const high = (image: HTMLImageElement, wide: number) => (wide * image.naturalHeight) / image.naturalWidth;
  const small = WIDE * 0.5;
  const top = high(wall, WIDE);
  const floorHigh = high(floor, small);
  const [canvas, g] = sheet(WIDE + small, top + floorHigh, '#1a1220');
  g.drawImage(wall, 0, 0, WIDE, top);
  if (window) {
    const scale = WIDE / wall.naturalWidth;
    const [w, h] = [window.naturalWidth * scale, window.naturalHeight * scale];
    g.fillStyle = '#9cc4dc';
    g.fillRect(x * WIDE - w * 0.44, y * top - h * 0.44, w * 0.88, h * 0.88);
    g.drawImage(window, x * WIDE - w / 2, y * top - h / 2, w, h);
  }
  g.drawImage(floor, 0, top, small, floorHigh);
  g.drawImage(ceiling, small, top, small, high(ceiling, small));
  g.drawImage(side, WIDE, 0, small, high(side, small));
  return canvas;
}
