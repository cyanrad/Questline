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

/** Whether the agent drew it. Those are shapes with a filter over them, which are slow to paint again and again. */
const isDrawing = (name: string): boolean => /^(medal-)?(my|idea)-/.test(name);

/** Paints a drawing once and for all. */
async function flatten(image: HTMLImageElement): Promise<string> {
  const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' }));
}

/** Puts a picture into an image. */
export const depict =
  (name: string) =>
  (node: HTMLImageElement): void => {
    if (!isDrawing(name)) node.src = urlOf(name);
    else load(name).then(({ url }) => (node.src = url), () => {});
  };

/** Loads a picture and prepares it for the screen, once. */
export function load(name: string): Promise<Picture> {
  let picture = pictures.get(name);
  if (!picture) {
    picture = (async () => {
      const image = new Image();
      image.src = urlOf(name);
      await image.decode();
      const url = isDrawing(name) ? await flatten(image) : image.src;
      return { url, width: image.naturalWidth / DENSITY, height: image.naturalHeight / DENSITY };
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
