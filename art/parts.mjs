/** Pieces that turn up in more than one room. */
import { CREAM, INK, block, dice, dk, drum, foliage, leaf, line, lt, mix, move, oval, path, rect, splat, tuft } from './ink.mjs';

const WOOD = '#b9783f';

/** A window with a view of hills. Its glass is left open, because the sky behind it changes with the hour. */
export function windowed(w, h, frame, curtain, { cols = 3, rows = 1, sill = true, hills = ['#4d7a5c', '#3a5f55'] } = {}) {
  const [x0, y0] = [curtain ? 34 : 6, curtain ? 14 : 6];
  const [iw, ih] = [w - x0 * 2, h - y0 - (sill ? 9 : 6)];
  let art = '';
  if (hills) {
    const base = y0 + ih;
    art += path(hills[0], `M${x0} ${base - ih * 0.24}q${iw * 0.2} ${-ih * 0.16} ${iw * 0.42} ${-ih * 0.02}t${iw * 0.58} ${-ih * 0.05}V${base}H${x0}Z`);
    art += foliage('#5d8f58', x0 + iw * 0.84, base - ih * 0.3, iw * 0.15, ih * 0.17, 7, 60, 4) + path(hills[1], `M${x0} ${base - ih * 0.1}q${iw * 0.3} ${-ih * 0.1} ${iw * 0.6} ${ih * 0.02}t${iw * 0.4} ${-ih * 0.04}V${base}H${x0}Z`);
  }
  const bar = (x, y, bw, bh) => rect(dk(frame, 0.3), x, y, bw, bh) + rect(frame, x, y, Math.max(bw - 1.8, 2), Math.max(bh - 1.8, 2));
  for (let i = 1; i < cols; i++) art += bar(x0 + (iw * i) / cols - 2.5, y0, 5, ih);
  for (let i = 1; i < rows; i++) art += bar(x0, y0 + (ih * i) / rows - 2, iw, 4);
  art += bar(x0 - 6, y0 - 6, iw + 12, 7) + bar(x0 - 6, y0 - 6, 7, ih + 10) + bar(x0 + iw - 1, y0 - 6, 7, ih + 10) + bar(x0 - 6, y0 + ih - 2, iw + 12, 7);
  if (sill) art += block(lt(frame, 0.1), x0 - 12, y0 + ih + 3, iw + 24, 6, 1);
  if (curtain) {
    const fold = (x, side) => {
      let c = path(dk(curtain, 0.2), `M${x} 6H${x + side * 40}Q${x + side * 36} ${h * 0.5} ${x + side * 42} ${h}H${x}Z`);
      for (let i = 0; i < 4; i++) c += path(i % 2 ? curtain : lt(curtain, 0.12), `M${x + side * (2 + i * 9.6)} 6h${side * 6.4}q${side * -1} ${h * 0.5} ${side * (0.6 + i * 0.3)} ${h - 7}h${side * -6.6}Z`);
      return c;
    };
    art += fold(3, 1) + fold(w - 3, -1) + rect(dk(WOOD, 0.35), -1, 2, w + 2, 4.6, 2) + rect(WOOD, -1, 2, w + 2, 2.8, 2) + oval(dk(WOOD, 0.1), 0, 4.4, 4) + oval(dk(WOOD, 0.1), w, 4.4, 4);
  }
  return art;
}

/** A framed picture. What is in it is drawn on a field from 0,0 to w,h. */
export const framed = (w, h, frame, picture, mat = CREAM, border = 5) =>
  block(frame, 0, 0, w, h, 1) + rect(mat, border, border, w - border * 2, h - border * 2) + move(border + 4, border + 4, picture(w - border * 2 - 8, h - border * 2 - 8));

export const landscape = (sky, sun, near, far) => (w, h) =>
  rect(sky, 0, 0, w, h) + oval(sun, w * 0.66, h * 0.36, h * 0.13) + path(far, `M0 ${h * 0.62}q${w * 0.25} ${-h * 0.26} ${w * 0.5} ${-h * 0.04}t${w * 0.5} ${-h * 0.03}V${h}H0Z`) + path(near, `M0 ${h * 0.8}q${w * 0.3} ${-h * 0.18} ${w * 0.62} ${h * 0.02}t${w * 0.38} ${-h * 0.05}V${h}H0Z`);

/** A rug seen from straight above. */
export function rug(w, h, field, border, accent, seed = 1, round = false) {
  const roll = dice(seed);
  let art = '';
  if (round) {
    for (const [k, c] of [[1, border], [0.92, lt(border, 0.3)], [0.87, field], [0.6, accent], [0.53, field], [0.24, border], [0.15, accent]]) art += oval(c, w / 2, h / 2, (w / 2) * k, (h / 2) * k);
    for (let i = 0; i < 16; i++) art += oval(lt(accent, 0.3), w / 2 + Math.cos(i * 0.3927) * w * 0.37, h / 2 + Math.sin(i * 0.3927) * h * 0.37, 3.4);
    return art;
  }
  for (let x = 2; x < w; x += 4.4) art += line(CREAM, `M${x} -5V${h + 5}`, 1.5);
  art += rect(border, 0, 0, w, h, 1) + rect(lt(border, 0.35), 5, 5, w - 10, h - 10) + rect(border, 8, 8, w - 16, h - 16) + rect(field, 20, 20, w - 40, h - 40) + rect(accent, 25, 25, w - 50, 2) + rect(accent, 25, h - 27, w - 50, 2) + rect(accent, 25, 25, 2, h - 50) + rect(accent, w - 27, 25, 2, h - 50);
  const flower = (x, y, s, c) => move(x, y, Array.from({ length: 6 }, (_, i) => leaf(c, s, s * 0.45, i * 60)).join('') + oval(CREAM, 0, 0, s * 0.24));
  for (let x = 14; x < w - 6; x += 18) art += flower(x, 14, 4.6, accent) + flower(x, h - 14, 4.6, accent);
  for (let y = 32; y < h - 24; y += 18) art += flower(14, y, 4.6, accent) + flower(w - 14, y, 4.6, accent);
  for (let i = 0; i < (w * h) / 900; i++) {
    const [x, y] = [roll(36, w - 36), roll(36, h - 36)];
    art += flower(x, y, roll(4, 7), roll.pick([accent, border, lt(border, 0.4)]));
  }
  return art + move(w / 2, h / 2, Array.from({ length: 12 }, (_, i) => leaf(i % 2 ? border : accent, h * 0.2, h * 0.055, i * 30)).join('') + oval(CREAM, 0, 0, h * 0.045) + oval(accent, 0, 0, h * 0.025));
}

/** A lit lampshade on a base. It gives off its light from the shade. */
export const shade = (c, x, y, w, h, narrow = 0.22) =>
  path(dk(c, 0.16), `M${x + w * narrow} ${y}H${x + w * (1 - narrow)}L${x + w} ${y + h}H${x}Z`) + path(c, `M${x + w * narrow} ${y}H${x + w * (0.92 - narrow)}L${x + w * 0.86} ${y + h}H${x}Z`) +
  path(lt(c, 0.6), `M${x + w * (narrow + 0.1)} ${y}H${x + w * (0.72 - narrow)}L${x + w * 0.6} ${y + h}H${x + w * 0.12}Z`) + rect(dk(c, 0.3), x, y + h - 1.6, w, 2.2, 1);

export { WOOD, INK, splat, tuft, drum, foliage, mix };
