import type { Furniture } from '../../bindings/questline/core/home/models.js';

/** Pixels per centimeter in every picture of the home. */
const DENSITY = 4;

export interface Picture {
  url: string;
  /** In centimeters. */
  width: number;
  height: number;
}

const pictures = new Map<string, Promise<Picture>>();

export const urlOf = (name: string): string => `/art/${name}.webp`;

/** Loads a picture and prepares it for the screen, once. */
export function load(name: string): Promise<Picture> {
  let picture = pictures.get(name);
  if (!picture) {
    picture = (async () => {
      const image = new Image();
      image.src = urlOf(name);
      await image.decode();
      return { url: image.src, width: image.naturalWidth / DENSITY, height: image.naturalHeight / DENSITY };
    })();
    // One that failed may work the next time.
    picture.catch(() => pictures.delete(name));
    pictures.set(name, picture);
  }
  return picture;
}

export const SHEETS = ['wall', 'side', 'floor', 'ceiling'] as const;

/** Loads everything there is to see in a room. */
export function preload(room: string, furniture: Furniture[]): void {
  const names = [...SHEETS.map((sheet) => `${room}-${sheet}`), ...furniture.filter((f) => f.room === room && f.owned).map((f) => f.art)];
  // One that can't be loaded now is tried again when it is needed.
  for (const name of names) load(name).catch(() => {});
}
