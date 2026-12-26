<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { CLASSES, type ClassId } from '../data/abilities.ts';
  import type { Worn } from '../data/items.ts';
  import { PRACTICE, type Room } from '../data/rooms.ts';
  import { Scene } from '../draw/scene.ts';
  import { makeKit } from '../rules/kit.ts';
  import { lesson } from '../rules/lesson.ts';
  import { World, type Controls } from '../rules/world.ts';
  import { STEP } from '../tuning.ts';

  /**
   * A class in the flesh, drawn by the game itself. It stands close and looks at the pointer, and while it is the one
   * that is looked at, it fights its way through everything it can do.
   */
  let { id, worn, performs, cheers, wide, high, shown, close: near = 0, fine = 1.25 }: {
    id: ClassId;
    worn: Worn;
    performs: boolean;
    /** It was just chosen. */
    cheers: boolean;
    /** The size of the picture, and how much of its width is in sight while it performs. */
    wide: number;
    high: number;
    shown: number;
    /** How many units are in sight from top to bottom, where there are no words below. */
    close?: number;
    /** How many pixels it is drawn with for each one on the screen. */
    fine?: number;
  } = $props();

  /** Where every lesson begins, so that the camera only has to move back. */
  const [X, Y] = [520, 400];
  /** How many units are in sight from top to bottom while it only stands there. */
  const CLOSE = 170;
  const SPEED = 0.8;
  const [FADE, PAUSE] = [0.16, 0.3];

  const corners = [[-190, -150], [-190, 170], [330, -150], [330, 170]].map(([x, y]) => ({ x: X + x, y: Y + y }));
  /** Each at home in another part of the dungeon. */
  const HOME: Partial<Record<ClassId, Partial<Room>>> = {
    warrior: {
      ambient: 0x6a5247, torches: corners,
      floors: [{ x: 0, y: 0, w: PRACTICE.width, h: PRACTICE.height, floor: 'slabs' }, { x: X - 60, y: 0, w: 120, h: PRACTICE.height, floor: 'rug' }],
    },
    wizard: { ambient: 0x35404f, crystals: corners, torches: [], floors: [{ x: 0, y: 0, w: PRACTICE.width, h: PRACTICE.height, floor: 'rock' }] },
  };

  /** Those that were made share one, lit by what they carry themselves. */
  const SHARED: Partial<Room> = { ambient: 0x4a4550, torches: corners, floors: [{ x: 0, y: 0, w: PRACTICE.width, h: PRACTICE.height, floor: 'planks' }] };

  let canvas: HTMLCanvasElement;
  let ready = $state(false);
  let dark = $state(false);
  const scene = new Scene();

  onMount(() => {
    let closed = false;
    let frame = 0;
    let last = 0;
    let owed = 0;
    /** Which of its abilities it shows, or none. */
    let run: ReturnType<typeof lesson> | null = null;
    let turn = 0;
    let t = 0;
    /** What the camera sees, and what it moves to. */
    let eye = { x: X, y: Y, width: 0 };
    let pointer: { x: number; y: number } | null = null;
    let cheered = false;
    const abilities = Object.values(CLASSES[id].abilities);
    const c: Controls = { move: { x: 0, y: 0 }, aim: { x: X, y: Y + 100 }, run: false, sneak: false };

    const dressed = (w: World): World => {
      w.kit = { ...w.kit, worn };
      Object.assign(w.room, HOME[id] ?? SHARED);
      // From so close a carpet is nothing but red.
      if (near) w.room.floors = w.room.floors.filter((f) => f.floor !== 'rug');
      return w;
    };
    const still = dressed(new World({ ...PRACTICE, walls: [], edges: [], enemies: [], start: { x: X, y: Y } }, 7, makeKit(20, undefined, {}, [], id)));

    function stand(): void {
      run = null;
      turn = t = 0;
      scene.show(still);
    }
    function next(): void {
      run = lesson(abilities[turn++ % abilities.length], id);
      t = 0;
      scene.show(dressed(run.w));
    }

    function draw(now: number): void {
      frame = requestAnimationFrame(draw);
      const passed = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Something else was put on.
      if (still.kit.worn !== worn) {
        still.kit = { ...still.kit, worn };
        if (!run) scene.show(still);
      }
      const wants = performs && !cheers && !prefersReducedMotion.current;
      if (wants && !run) next();
      // Out of sight it goes back to its place.
      if (run && (!wants || t > run.duration + PAUSE)) {
        dark = true;
        t += passed;
        if (t > (wants ? run.duration + PAUSE : 0) + FADE && canvas.dataset.dark === 'done') {
          if (wants) next();
          else stand();
          dark = false;
          canvas.dataset.dark = '';
        }
      } else if (run) t += passed * SPEED;

      let part = 1;
      if (run) {
        run.advance(Math.min(t, run.duration + PAUSE));
        part = run.part;
      } else {
        if (pointer) {
          const box = canvas.getBoundingClientRect();
          c.aim = scene.toRoom(((pointer.x - box.left) / box.width) * wide, ((pointer.y - box.top) / box.height) * high);
        }
        for (owed += passed; owed >= STEP; owed -= STEP) still.step(c);
        part = owed / STEP;
      }
      // The words are below, so it stands a little higher than the middle.
      const close = near ? { x: X, y: Y, width: (near * wide) / high } : { x: X, y: Y + CLOSE * 0.09, width: (CLOSE * wide) / high };
      const full = run && { x: run.center.x, y: run.center.y + run.width * 0.07, width: (run.width * wide) / shown };
      const to = full ?? close;
      if (!eye.width || prefersReducedMotion.current) eye = { ...to };
      const quick = 1 - Math.exp(-passed * (run ? 3.4 : 9));
      eye = { x: eye.x + (to.x - eye.x) * quick, y: eye.y + (to.y - eye.y) * quick, width: eye.width + (to.width - eye.width) * quick };
      scene.frame = { center: eye, width: eye.width };
      if (cheers && !cheered && !run) {
        cheered = true;
        scene.levelUp();
      }
      scene.draw(passed, part, { x: 0, y: 0 });
    }

    const point = (e: PointerEvent): void => void (pointer = { x: e.clientX, y: e.clientY });
    window.addEventListener('pointermove', point);
    void scene.open(canvas, fine, false).then(() => {
      if (closed) return scene.close();
      untrack(() => scene.resize(wide, high));
      stand();
      ready = true;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    }, () => {});
    return () => {
      closed = true;
      window.removeEventListener('pointermove', point);
      cancelAnimationFrame(frame);
      scene.close();
    };
  });

  $effect(() => {
    const [w, h] = [wide, high];
    if (ready) scene.resize(w, h);
  });
</script>

<canvas aria-hidden="true" class={{ dark: dark || !ready }} style:width="{wide}px" style:height="{high}px" bind:this={canvas}
  ontransitionend={() => dark && (canvas.dataset.dark = 'done')}></canvas>

<style>
  canvas {
    position: absolute;
    left: 50%;
    top: 0;
    translate: -50% 0;
    transition: opacity 160ms;
  }

  .dark {
    opacity: 0;
  }
</style>
