import type { GalleryScene } from './scene.js';
import type { Rarity } from './sculpt.js';

const pictures = new Map<string, Promise<string>>();

/** A flat picture of a sculpture. Each is only ever taken once. */
export function pictureOf(scene: GalleryScene, key: string, rarity: Rarity): Promise<string> {
  let picture = pictures.get(key);
  if (!picture) pictures.set(key, (picture = scene.picture(key, rarity)));
  return picture;
}
