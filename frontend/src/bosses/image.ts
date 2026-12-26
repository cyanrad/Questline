import { ART, type BossName, type Ink } from './art.js';

const cache = new WeakMap<Ink, Map<string, string>>();

/** The boss as an image, in the colors of where it is shown. Without its splat, only the figure is left. */
export function bossImage(boss: BossName, splat = true, where = document.documentElement): string {
  return inkImage(ART[boss], `--boss-${boss}`, splat, where);
}

/** Any figure on a splat, by the custom property that holds its color. */
export function inkImage(ink: Ink, tone: string, splat = true, where = document.documentElement): string {
  const style = getComputedStyle(where);
  const color = style.getPropertyValue(tone).trim();
  const ground = style.getPropertyValue('--plate').trim();
  const key = `${color} ${ground} ${splat}`;
  const known = cache.get(ink) ?? new Map<string, string>();
  cache.set(ink, known);
  let url = known.get(key);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(draw(ink, color, ground, splat))}`;
    known.set(key, url);
  }
  return url;
}

function draw({ seed, splat: ink, layers }: Ink, color: string, ground: string, splat: boolean): string {
  const mix = (percent: number, other: string) => `color-mix(in srgb,${color} ${percent}%,${other})`;
  const tones = { low: mix(26, ground), mid: mix(58, ground), high: mix(88, '#fff') };
  const paths = [...(splat ? [{ tone: 'low' as const, transform: undefined, d: ink }] : []), ...layers]
    .map((l) => `<path style="fill:${tones[l.tone]}" d="${l.d}"${l.transform ? ` transform="${l.transform}"` : ''}/>`)
    .join('');
  // The filter roughens every edge, so it looks thrown on rather than printed.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="632" height="632" viewBox="-60 -60 632 632">
<filter id="ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence baseFrequency=".035" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter>
<g filter="url(#ink)">${paths}</g></svg>`;
}

const bitmaps = new Map<string, Promise<string>>();

/**
 * The boss as a flat bitmap for cards. The drawing's ink filter is slow, so it runs once here
 * instead of every time a card is painted.
 */
export const bossBitmap = (boss: BossName, size: number): Promise<string> => inkBitmap(bossImage(boss), size);

/** The same for any of these images. */
export function inkBitmap(source: string, size: number): Promise<string> {
  const pixels = Math.ceil(size * Math.max(window.devicePixelRatio, 1) * 1.25);
  const key = `${pixels} ${source}`;
  let bitmap = bitmaps.get(key);
  if (!bitmap) {
    bitmap = rasterize(source, pixels);
    bitmaps.set(key, bitmap);
  }
  return bitmap;
}

async function rasterize(source: string, pixels: number): Promise<string> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  canvas.getContext('2d')!.drawImage(image, 0, 0, pixels, pixels);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  return blob ? URL.createObjectURL(blob) : source;
}
