import { prefersReducedMotion } from 'svelte/motion';

const middle = (box: DOMRect) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** Where something has to be put to fly over everything. An open dialog is above the whole page, so then it goes in there. */
const sky = (): Element => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body;

/** Puts a copy of an element on top of everything, centered on a point, for one journey. */
function lift(source: Element, at: { x: number; y: number }, size: number): HTMLElement {
  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;z-index:30;left:${at.x - size / 2}px;top:${at.y - size / 2}px;width:${size}px;height:${size}px;pointer-events:none;will-change:transform`;
  holder.style.color = getComputedStyle(source).color;
  const copy = source.cloneNode(true) as SVGElement;
  copy.setAttribute('width', String(size));
  copy.setAttribute('height', String(size));
  holder.append(copy);
  sky().append(holder);
  return holder;
}

/** Sends coins, gems or pearls from the balance into something. More for a higher price, but never a crowd. */
export async function pay(kind: string, price: number, into: Element): Promise<void> {
  const purse = document.querySelector(`[data-counter="${kind}"] svg`);
  if (!purse || prefersReducedMotion.current) return;
  const from = middle(purse.getBoundingClientRect());
  const to = middle(into.getBoundingClientRect());
  const count = Math.min(5 + Math.round(Math.log2(price + 1) * 1.6), 20);
  await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const coin = lift(purse, from, 15);
      const [x, y] = [to.x - from.x, to.y - from.y];
      const bend = (Math.random() - 0.5) * 220;
      await coin.animate(
        [
          { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
          { transform: `translate(${x * 0.35 + bend}px, ${y * 0.3}px) scale(1.5)`, opacity: 1, offset: 0.4 },
          { transform: `translate(${x}px, ${y}px) scale(0.5)`, opacity: 1 },
        ],
        { duration: 460, delay: i * 26, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)', fill: 'both' },
      ).finished;
      coin.remove();
    }),
  );
}

/** Throws a picture in an arc from one place into another. */
export async function toss(picture: Element, from: DOMRect, into: Element): Promise<void> {
  if (prefersReducedMotion.current) return;
  const start = middle(from);
  const target = into.getBoundingClientRect();
  const end = middle(target);
  const item = lift(picture, start, from.width);
  const small = (target.width * 0.62) / from.width;
  const [x, y] = [end.x - start.x, end.y - start.y];
  await item.animate(
    [
      { transform: 'none' },
      { transform: `translate(${x * 0.4}px, ${Math.min(y, 0) * 0.4 - 90}px) scale(${(1 + small) / 2 + 0.12}) rotate(-14deg)`, offset: 0.42, easing: 'ease-in' },
      { transform: `translate(${x}px, ${y}px) scale(${small}) rotate(0deg)` },
    ],
    { duration: 520, easing: 'ease-out', fill: 'both' },
  ).finished;
  item.remove();
}

/** Small squares thrown out from a point. */
export function sparks(at: DOMRect, color: string, count = 14): void {
  if (prefersReducedMotion.current) return;
  const { x, y } = middle(at);
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    const size = 3 + Math.random() * 4;
    bit.style.cssText = `position:fixed;z-index:30;left:${x}px;top:${y}px;width:${size}px;height:${size}px;background:${i % 3 ? color : '#fff'};pointer-events:none`;
    sky().append(bit);
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const reach = 38 + Math.random() * 62;
    void bit.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${Math.cos(angle) * reach}px, ${Math.sin(angle) * reach}px) scale(0.2)`, opacity: 0 },
      ],
      { duration: 420 + Math.random() * 260, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'both' },
    ).finished.then(() => bit.remove());
  }
}

/** Something from the hotbar is used: it rises, swells and is gone. */
export async function use(picture: Element, color: string): Promise<void> {
  const box = picture.getBoundingClientRect();
  if (prefersReducedMotion.current) return;
  const item = lift(picture, middle(box), box.width);
  const rise = item.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(-120px) scale(3.4)', opacity: 1, offset: 0.55, easing: 'ease-in' },
      { transform: 'translateY(-138px) scale(4.6)', opacity: 0 },
    ],
    { duration: 820, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)', fill: 'both' },
  );
  setTimeout(() => sparks(item.getBoundingClientRect(), color, 22), 430);
  await rise.finished;
  item.remove();
}
