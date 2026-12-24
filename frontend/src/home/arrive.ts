import { prefersReducedMotion } from 'svelte/motion';
import { sparks } from '../rewards/flights.js';

const LAND = 'cubic-bezier(0.5, 0, 0.9, 0.5)';

/** Something new moves in. Furniture falls into place, pictures are slammed onto the wall and rugs roll out. */
export async function arrive(piece: HTMLElement, on: string, room: HTMLElement): Promise<void> {
  const picture = piece.querySelector('img')!;
  if (prefersReducedMotion.current) return;
  const box = piece.getBoundingClientRect();
  const heavy = Math.min(Math.max((box.width * box.height) / 26000, 0.35), 1.5);

  const thud = () => {
    sparks(new DOMRect(box.x, on === 'floor' ? box.bottom - 12 : box.y, box.width, on === 'floor' ? 12 : box.height), '#efd9ae', Math.round(12 + heavy * 12));
    const push = 7 * heavy;
    room.animate(
      [{ transform: 'none' }, { transform: `translateY(${push}px)` }, { transform: `translateY(${-push * 0.6}px)` }, { transform: `translateY(${push * 0.3}px)` }, { transform: 'none' }],
      { duration: 300, easing: 'ease-out' },
    );
  };

  if (on === 'rug') {
    await picture.animate(
      [{ transform: 'scaleX(0.02)', filter: 'brightness(1.5)' }, { transform: 'scaleX(1.03)', offset: 0.8 }, { transform: 'none', filter: 'none' }],
      { duration: 620, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
    ).finished;
  } else if (on === 'floor') {
    await picture.animate(
      [{ transform: `translateY(${-box.bottom - 40}px) rotate(${heavy > 0.8 ? -3 : -9}deg)` }, { transform: 'none' }],
      { duration: 460, easing: LAND },
    ).finished;
    thud();
    await picture.animate(
      [{ transform: 'scale(1.14, 0.8)' }, { transform: 'scale(0.95, 1.07)' }, { transform: 'scale(1.03, 0.97)' }, { transform: 'none' }],
      { duration: 420, easing: 'ease-out' },
    ).finished;
  } else if (on === 'ceiling') {
    await picture.animate(
      [
        { transform: 'translateY(-110%)' }, { transform: 'translateY(6%) rotate(7deg)', offset: 0.36 }, { transform: 'rotate(-5deg)', offset: 0.56 },
        { transform: 'rotate(3deg)', offset: 0.74 }, { transform: 'rotate(-1.4deg)', offset: 0.88 }, { transform: 'none' },
      ],
      { duration: 1250, easing: 'ease-in-out' },
    ).finished;
  } else {
    await picture.animate([{ transform: 'scale(2.3) rotate(-8deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: LAND }).finished;
    thud();
    await picture.animate([{ transform: 'rotate(3.4deg)' }, { transform: 'rotate(-2.2deg)' }, { transform: 'rotate(1deg)' }, { transform: 'none' }], { duration: 480, easing: 'ease-out' }).finished;
  }
}
