import { ARMORS, SWORDS, type Stroke } from '../data/looks.ts';
import type { lesson } from '../rules/lesson.ts';
import { VAULT } from '../tuning.ts';

const paths = new Map<string, Path2D>();
const ice = '#89e9df', violet = '#c098ff', gold = '#ffd694', white = '#fff', red = '#ff735f';

/** A fixed camera and high-contrast telegraphs keep even a fast counter legible. */
export function paintLesson(g: CanvasRenderingContext2D, run: ReturnType<typeof lesson>, time: number) {
  const { w, center, width, events, c } = run;
  const p = w.player, scale = g.canvas.width / width;
  const mage = w.kit.class.id === 'wizard';
  g.setTransform(scale, 0, 0, scale, g.canvas.width / 2 - center.x * scale, g.canvas.height / 2 - center.y * scale);
  g.fillStyle = '#111115';
  g.fillRect(center.x - width, center.y - width, width * 2, width * 2);
  g.lineCap = 'round';
  function line(x: number, y: number, u: number, v: number, color: string, size = 2) {
    g.strokeStyle = color; g.lineWidth = size; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke();
  }
  function ring(x: number, y: number, r: number, color: string, size = 0, from = 0, to = 2 * Math.PI) {
    g.beginPath(); g.arc(x, y, r, from, to);
    if (size) { g.strokeStyle = color; g.lineWidth = size; g.stroke(); }
    else { g.fillStyle = color; g.fill(); }
  }
  function strokes(list: Stroke[]) {
    for (const s of list) {
      if (!paths.has(s.d)) paths.set(s.d, new Path2D(s.d));
      const path = paths.get(s.d)!;
      if (s.fill) { g.fillStyle = s.fill; g.fill(path); }
      if (s.line) { g.strokeStyle = s.line; g.lineWidth = s.width ?? 1; g.stroke(path); }
    }
  }
  for (let x = 180; x < 1100; x += 24) for (let y = 216; y < 600; y += 24) ring(x, y, 1, '#2d2d34');
  for (const b of w.room.walls) {
    g.fillStyle = '#535362'; g.fillRect(b.x, b.y, b.w, b.h);
    for (let y = b.y; y < b.y + b.h; y += 20) line(b.x, y, b.x + b.w, y, '#25252a');
  }
  for (const stairs of w.room.links) for (const a of [stairs.a, stairs.b]) {
    for (let i = 0; i < 5; i++) line(a.x - 14 + i, a.y - 12 + 6*i, a.x + 14 - i, a.y - 12 + 6*i, ice, 3);
  }
  const { mirror, rift, prisms } = w.arcane;
  if (rift) { ring(rift.x, rift.y, 44, '#53e4d634'); ring(rift.x, rift.y, 98 * rift.left + 4, ice, 2); }
  if (mirror) { ring(mirror.x, mirror.y, 14, ice, 3); line(mirror.x, mirror.y, c.aim.x, c.aim.y, '#7affdc66'); }
  for (const a of prisms) {
    g.save(); g.translate(a.x, a.y); g.scale(0.75, 1.25); g.rotate(Math.PI / 4);
    g.fillStyle = violet; g.fillRect(-10, -10, 20, 20); g.fillStyle = white; g.fillRect(-9, -9, 6, 16); g.restore();
  }
  for (const e of w.enemies) {
    const { x, y, angle } = e;
    if (e.act === 'attack' && e.part !== 'recovery') {
      const ratio = e.part === 'windup' ? Math.min(1, e.t / e.attack.windup) : 1;
      ring(x, y, 33, '#f655463d', 62, angle - 1, angle + 1);
      ring(x, y, 63, red, 4, angle - 1, angle - 1 + ratio * 2);
    }
    g.save(); g.translate(x, y); g.rotate(angle);
    if (e.marks.judged || e.marks.exposed) ring(0, 0, 20, gold, 3);
    line(-8, -18, 0, 0, '#58b365', 6); line(-8, 18, 0, 0, '#58b365', 6);
    ring(0, 0, 14, '#43884c'); ring(4, 0, 10, '#72c957');
    for (const sign of [-1, 1]) ring(9, sign * 4, 2, '#18181b');
    line(9, 14, 29, 14, '#986641', 4); line(19, 13, 31, 13, '#dbb59c', 7);
    g.restore();
    if (e.stunned > 0) for (let i = -1; i <= 1; i++) ring(x + i * 8, y - 22 + Math.sin(i + time * 12) * 2, 2.6, gold);
  }
  const h = w.hook.out;
  if (h) { line(p.x, p.y, h.x, h.y, gold, 3); ring(h.x, h.y, 6, white, 2); }
  const jump = p.act === 'vault' ? Math.sin(p.t / VAULT.time * Math.PI) * 22 : 0;
  ring(p.x, p.y, 15, '#0007');
  g.save(); g.translate(p.x, p.y - jump);
  if (p.act === 'drink') ring(0, 0, 21, '#69ec93', 4, -1.57, -1.57 + p.t * 7);
  if (p.act === 'reckon' || p.act === 'doom') ring(0, 0, 21 + p.t * 36, gold, 3);
  if (p.act === 'cast') {
    line(0, 0, c.aim.x - p.x, c.aim.y - p.y, '#d897ff77');
    for (let i = 0; i < 5; i++) ring(i * 9 - 18, -26, 3.3, i < Math.floor(p.light + 1e-6) ? white : '#584475');
  }
  g.rotate(p.angle);
  const armor = ARMORS[w.kit.worn.armor]!;
  g.save(); g.scale(1.47, 1.47); strokes(armor.under ?? []); ring(0, 0, 10, armor.body); strokes(armor.over); g.restore();
  if (p.act === 'slash') {
    const arc = p.slash.arc * Math.PI / 360;
    const color = p.slash.finisher ? gold : white;
    ring(0, 0, p.slash.reach, color, p.part === 'active' ? 6 : 1, -arc, arc);
    const sweep = p.part === 'windup' ? -1 : p.part === 'active' ? 2 * p.t / p.slash.active - 1 : 1;
    g.rotate(arc * sweep * p.side);
  }
  if (p.act === 'guard') ring(0, 0, 24, ice, 5, -1.25, 1.25);
  g.translate(7, 10); strokes(SWORDS[w.kit.worn.sword]!.strokes); g.restore();
  for (const { event: e, at } of events) {
    const t = (time - at) / 0.37;
    if (t < 0 || t > 1) continue;
    g.globalAlpha = 1 - t;
    switch (e.type) {
      case 'ray': {
        const u = e.x + Math.cos(e.angle) * e.reach, v = e.y + Math.sin(e.angle) * e.reach;
        line(e.x, e.y, u, v, e.stars === 6 ? '#f66daf' : violet, e.half * 2);
        line(e.x, e.y, u, v, white, e.half * 0.85); break;
      }
      case 'blink': line(e.x, e.y, e.to.x, e.to.y, ice, 4); break;
      case 'dash': line(e.x, e.y, p.x, p.y, '#97daff77', 14); break;
      case 'rift': case 'shatter': case 'plunge': case 'reckoning':
        ring(e.x, e.y, e.reach * (e.type === 'rift' ? 1 - t : t), mage ? ice : gold, 7); break;
      case 'hit': case 'die': case 'dust': case 'hurt': case 'dodge': case 'deflect':
        ring(e.x, e.y, 10 + 24 * t, e.type === 'hurt' ? red : e.type === 'dodge' || e.type === 'deflect' ? ice : white, 4);
        break;
    }
    g.globalAlpha = 1;
  }
  // Keep damage legible at every zoom, including the increases from Lens and Staredown.
  g.textAlign = 'center';
  g.font = 'bold ' + width / 24 + 'px system-ui';
  g.lineWidth = width / 110;
  g.strokeStyle = '#111115';
  g.fillStyle = gold;
  for (const hit of run.damage) {
    const t = (time - hit.at) / 0.52;
    if (t < 0 || t > 1) continue;
    const above = hit.y - center.y > -width * 0.13;
    const y = hit.y + (above ? -1 : 1) * (22 + 13 * t);
    g.globalAlpha = Math.min(1, (1 - t) * 4);
    g.strokeText(String(hit.amount), hit.x, y);
    g.fillText(String(hit.amount), hit.x, y);
    g.globalAlpha = 1;
  }
  // Show health, stamina and Resolve on the same scales throughout a clip.
  g.setTransform(2, 0, 0, 2, 0, 0);
  for (const [i, part] of [p.health / p.most, p.stamina / 100, p.resolve / 100].entries()) {
    g.fillStyle = '#393941'; g.fillRect(10, 9 + i * 6, 72, 3);
    g.fillStyle = [white, '#62dc86', gold][i]; g.fillRect(10, 9 + i * 6, 72 * part, 3);
  }
}
