import { prefersReducedMotion } from 'svelte/motion';
import { hold } from '../reward/hold.js';

const SVG = 'http://www.w3.org/2000/svg';
const DURATION = 1300;
/** The popup that asked for this is still closing. */
const DELAY = 130;
/** How far embers can fly beyond the card. */
const MARGIN = 90;

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  born: number;
  life: number;
}

let count = 0;

/** Adds the filter that burns whatever wears it. Its three cuts start below the noise, where nothing is burnt yet. */
export function addFire(): { url: string; cuts: SVGElement[]; remove: () => void } {
  const id = `burn-${++count}`;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'fixed';
  // Noise decides where the card burns first. Three cuts of it give the paper, the char and the flame.
  svg.innerHTML = `<filter id="${id}" x="-5%" y="-10%" width="110%" height="120%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".022 .03" numOctaves="4" seed="${count * 7}" result="noise"/>
    <feColorMatrix in="noise" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.6 .7 0 0 0" result="height"/>
    <feComponentTransfer in="height" result="paper"><feFuncA type="linear" slope="26"/></feComponentTransfer>
    <feComponentTransfer in="height" result="char"><feFuncA type="linear" slope="26"/></feComponentTransfer>
    <feComponentTransfer in="height" result="flame"><feFuncA type="linear" slope="26"/></feComponentTransfer>
    <feComposite in="SourceGraphic" in2="paper" operator="in" result="left"/>
    <feFlood flood-color="#160a05"/><feComposite in2="char" operator="in"/><feComposite in2="SourceAlpha" operator="in" result="charred"/>
    <feFlood flood-color="#ff7a1c"/><feComposite in2="flame" operator="in"/><feComposite in2="SourceAlpha" operator="in" result="burning"/>
    <feGaussianBlur in="burning" stdDeviation="5" result="glow"/>
    <feMerge><feMergeNode in="glow"/><feMergeNode in="burning"/><feMergeNode in="charred"/><feMergeNode in="left"/></feMerge>
  </filter>`;
  document.body.append(svg);
  return { url: `url(#${id})`, cuts: [...svg.querySelectorAll('feFuncA')], remove: () => svg.remove() };
}

/**
 * Burns a card away like paper: holes with glowing edges eat through it while embers rise. The card stays
 * where it is until nothing is left of it. Returns a way to put the fire out early.
 */
export function burn(node: HTMLElement, onburnt: () => void): () => void {
  if (prefersReducedMotion.current) {
    // Not right away, because the card is only just learning that it burns.
    const timer = setTimeout(onburnt);
    return () => clearTimeout(timer);
  }

  const fire = addFire();
  const [paper, char, flame] = fire.cuts;

  const { offsetWidth, offsetHeight } = node;
  const canvas = document.createElement('canvas');
  const ratio = window.devicePixelRatio;
  const width = offsetWidth + MARGIN * 2;
  const height = offsetHeight + MARGIN * 2;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.cssText = `position:fixed;z-index:30;pointer-events:none;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const g = canvas.getContext('2d')!;
  g.scale(ratio, ratio);

  const embers: Ember[] = Array.from({ length: Math.round(offsetWidth / 2.2) }, () => ({
    x: MARGIN + Math.random() * offsetWidth,
    y: MARGIN + Math.random() * offsetHeight,
    vx: (Math.random() - 0.5) * 40,
    vy: -50 - Math.random() * 110,
    size: 1 + Math.random() * 2.4,
    born: Math.random() * 0.75,
    life: 0.2 + Math.random() * 0.3,
  }));

  // On a layer of its own, or every flicker would repaint the cards around it.
  node.style.willChange = 'transform, filter';
  let release: (() => void) | null = null;
  const start = performance.now() + DELAY;

  let frame = requestAnimationFrame(function draw(now) {
    const u = (now - start) / DURATION;
    if (u >= 1) {
      onburnt();
      return;
    }
    frame = requestAnimationFrame(draw);
    if (u < 0) return;
    if (!release) {
      node.style.filter = fire.url;
      release = hold(node.closest('main') ?? node);
    }
    // The embers stay with the card if its column is scrolled. This is read before anything is changed, or the
    // browser would have to work out the whole board again to answer.
    const box = node.getBoundingClientRect();
    canvas.style.transform = `translate(${box.x - MARGIN}px, ${box.y - MARGIN}px)`;

    // Nearly all of the noise lies between 0.75 and 1.2, so sweep the cuts across that.
    const cut = 0.74 + u * 0.6;
    const intercept = (at: number) => String(-26 * at);
    paper.setAttribute('intercept', intercept(cut));
    char.setAttribute('intercept', intercept(cut - 0.05));
    flame.setAttribute('intercept', intercept(cut - 0.1));

    g.clearRect(0, 0, width, height);
    g.globalCompositeOperation = 'lighter';
    for (const e of embers) {
      const age = (u - e.born) / e.life;
      if (age < 0 || age > 1) continue;
      const seconds = age * e.life * (DURATION / 1000);
      const x = e.x + e.vx * seconds + Math.sin(age * 9 + e.x) * 5;
      const y = e.y + e.vy * seconds;
      g.globalAlpha = 1 - age;
      g.fillStyle = age < 0.35 ? '#ffd48a' : '#ff6a1c';
      g.fillRect(x, y, e.size, e.size);
    }
  });

  return () => {
    cancelAnimationFrame(frame);
    fire.remove();
    canvas.remove();
    release?.();
  };
}
