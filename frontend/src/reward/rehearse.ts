import { Particles, burst, fountain, ring } from './particles.js';
import { paint } from './sprites.js';

/**
 * Draws one of everything a reward uses, onto a tiny canvas. The graphics driver prepares each kind
 * of drawing the first time it sees it, which can take a tenth of a second. Better now than mid-show.
 */
export function rehearse(canvas: HTMLCanvasElement): void {
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  const picture = paint(32, 32, (p) => {
    p.fillStyle = '#fff';
    p.beginPath();
    p.arc(16, 16, 12, 0, 7);
    p.fill();
  });
  const particles = new Particles();
  const colors = ['#e6c069', '#fff'];
  particles.add(ring(32, 32, 30, '#fff'), { ...ring(32, 32, 30, '#fff'), inward: true }, ...burst(32, 32, 6, 60, colors), ...fountain(32, 32, 6, 60, colors));
  particles.add({ shape: 'square', color: '#fff', x: 8, y: 8, vx: 0, vy: 0, size: 6, delay: 0, life: 1 });
  particles.add({ shape: 'shard', color: '', picture, x: 20, y: 20, vx: 0, vy: 0, size: 24, delay: 0, life: 1, spin: 3 });
  for (let i = 0; i < 12; i++) particles.draw(g, 0.05);

  for (const mode of ['lighter', 'source-over'] as const) {
    g.globalCompositeOperation = mode;
    g.globalAlpha = 0.5;
    g.drawImage(picture, 4, 4, 40, 40);
    g.save();
    g.translate(32, 32);
    g.rotate(0.4);
    g.scale(1, 0.6);
    g.drawImage(picture, -20, -20, 40, 40);
    g.restore();
    g.fillStyle = g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(4, 60);
    g.lineTo(30, 8);
    g.lineTo(58, 50);
    g.stroke();
    const light = g.createLinearGradient(0, 0, 0, 64);
    light.addColorStop(0, '#fff');
    light.addColorStop(1, 'transparent');
    g.fillStyle = light;
    g.fill();
  }
}
