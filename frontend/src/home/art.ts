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

/** Where painted drawings are kept. A new look for all of them needs a new name. */
const GALLERY = 'drawings-1';
let painting: Promise<unknown> = Promise.resolve();

/**
 * Paints a drawing, once and for all. That takes a few tenths of a second, in which the app can do nothing else.
 * So they are painted one at a time, with a breath in between, and kept for good.
 */
async function flatten(name: string, image: HTMLImageElement): Promise<string> {
  const gallery = await caches.open(GALLERY);
  const kept = await gallery.match(urlOf(name));
  if (kept) return URL.createObjectURL(await kept.blob());
  const turn = painting.then(async () => {
    await new Promise((done) => setTimeout(done, 40));
    image.src = urlOf(name);
    await image.decode();
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return canvas.convertToBlob({ type: 'image/webp', quality: 0.94 });
  });
  painting = turn.catch(() => {});
  const picture = await turn;
  await gallery.put(urlOf(name), new Response(picture));
  return URL.createObjectURL(picture);
}

/** Another server may have drawn something else under the same name. */
export async function forgetPictures(): Promise<void> {
  pictures.clear();
  await caches.delete(GALLERY);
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
      const url = isDrawing(name) ? await flatten(name, image) : urlOf(name);
      image.src = url;
      await image.decode();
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
