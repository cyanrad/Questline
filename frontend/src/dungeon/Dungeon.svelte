<script lang="ts">
  import { onMount } from 'svelte';
  import type { EnemyKind } from './data/enemies.ts';
  import { STARTING_GEAR } from './data/items.ts';
  import { PRACTICE } from './data/rooms.ts';
  import { Scene } from './draw/scene.ts';
  import { Input } from './input.ts';
  import { buildVillage } from './rules/map.ts';
  import { World, type Controls } from './rules/world.ts';
  import { run } from './run.svelte.js';
  import Lights from './screens/Lights.svelte';
  import { ENEMIES, FLASK, SQUARE, STAMINA, STEP } from './tuning.ts';

  /** After a longer break than this, the time in between is dropped instead of made up for. */
  const LONGEST = 0.1;
  const SLOW = 0.25;

  let box: HTMLElement;
  let canvas: HTMLCanvasElement;
  let world: World;
  const scene = new Scene();

  let most = $state(STARTING_GEAR.armor.health);
  let health = $state(STARTING_GEAR.armor.health);
  let stamina = $state<number>(STAMINA.most);
  let paused = $state(false);
  let dead = $state(false);
  let won = $state(false);
  let flasks = $state<number>(FLASK.count);
  /** The health of the king, once he has stood up. */
  let king = $state<number | null>(null);
  let trouble = $state('');
  let slow = $state(false);
  let shapes = $state(false);
  let safe = $state(false);
  let frames = $state(0);

  /** Which place to start in. The practice room and the hall are for testing. */
  let place = $state<'village' | 'king' | 'practice'>('village');

  /** What stays between runs lives in the browser until the dungeon has a save file of its own. */
  const known = (what: string): boolean => localStorage.getItem(`dungeon.${what}`) === 'yes';
  const learnt = new Set<string>();
  function learn(what: string): void {
    // Asked in every frame, but writing it down once is enough.
    if (learnt.has(what)) return;
    learnt.add(what);
    localStorage.setItem(`dungeon.${what}`, 'yes');
  }

  /** What to show changes with every frame, so the world itself isn't a state. */
  function restart(): void {
    const seed = Date.now();
    if (place === 'practice') world = new World(PRACTICE, seed);
    else {
      const room = buildVillage(seed);
      const { hall } = room.places;
      // Right in front of the door of the hall, for testing.
      if (place === 'king') room.start = { x: hall.x - SQUARE * 3.5, y: hall.y + hall.h / 2 };
      world = new World(room, seed, STARTING_GEAR, { shortcut: known('shortcut'), king: known('king') });
    }
    world.safe = safe;
    // Only in test builds, to look at things that take long to get to.
    if (import.meta.env.MODE === 'development') Object.assign(window, { dungeon: world });
    won = false;
    scene.show(world);
    most = world.player.most;
    dead = false;
  }

  onMount(() => {
    const input = new Input(box, { active: () => run.active, press, other });
    const offs = [input.attach()];
    let frame = 0;
    let last = 0;
    let owed = 0;
    let deadFor = 0;
    let counted = 0;
    let since = 0;
    let closed = false;

    const pause = (yes: boolean): void => {
      paused = yes;
      run.active = !yes;
      input.held.clear();
    };

    function press(command: string): void {
      if (dead || won) {
        if (deadFor > 0.8 && (command === 'slash' || command === 'interact')) restart();
      } else if (command === 'slash' || command === 'dash' || command === 'heal' || command === 'interact') world.press(command);
    }

    const starts: Record<string, typeof place> = { KeyN: 'village', KeyK: 'king', KeyP: 'practice' };

    /** Keys to try things out with. */
    function other(code: string): boolean {
      if (code === 'Escape' || (paused && code === 'Mouse0')) {
        pause(!paused);
        return true;
      }
      if (paused) return false;
      const at = scene.toRoom(input.pointer.x, input.pointer.y);
      const put = (kind: EnemyKind, x = 0, y = 0) => world.add(kind, at.x + x, at.y + y, Math.random() * 6);
      if (code === 'Digit1') put('goblet');
      else if (code === 'Digit2') put('goblin');
      else if (code === 'Digit3') put('ogre');
      else if (code === 'Digit4') for (let i = 0; i < 7; i++) put('goblet', Math.cos(i * 0.9) * 40, Math.sin(i * 0.9) * 40);
      else if (code === 'Digit5') for (let i = 0; i < 3; i++) put('goblin', Math.cos(i * 2.1) * 34, Math.sin(i * 2.1) * 34);
      else if (code === 'Digit0') world.enemies = [];
      else if (code === 'KeyT') slow = !slow;
      else if (code === 'KeyH') scene.shapes = shapes = !shapes;
      else if (code === 'KeyG') world.safe = safe = !safe;
      else if (code === 'Backspace') restart();
      else if (code in starts) {
        place = starts[code];
        restart();
      }
      else return false;
      return true;
    }

    const controls = (): Controls => {
      const on = (command: Parameters<typeof input.held.has>[0]): number => Number(input.held.has(command));
      return {
        move: { x: on('right') - on('left'), y: on('down') - on('up') },
        aim: scene.toRoom(input.pointer.x, input.pointer.y),
        run: !!on('run'),
        sneak: !!on('sneak'),
      };
    };

    function draw(now: number): void {
      frame = requestAnimationFrame(draw);
      const passed = Math.min((now - last) / 1000, LONGEST);
      last = now;
      if (paused) return;
      counted++;
      since += passed;
      if (since >= 1) {
        frames = Math.round(counted / since);
        counted = since = 0;
      }
      const dt = passed * (slow ? SLOW : 1);
      owed += dt;
      const c = controls();
      while (owed >= STEP) {
        world.step(c);
        owed -= STEP;
      }
      scene.draw(dt, owed / STEP, { x: input.pointer.x - box.clientWidth / 2, y: input.pointer.y - box.clientHeight / 2 });
      health = world.player.health;
      // Whole numbers are enough for the lights, and spare the page most of the work.
      stamina = Math.round(world.player.stamina);
      flasks = world.player.flasks;
      const { king: he } = world;
      king = he && he.stage !== 'sits' && he.risen > 0.75 ? Math.max(0, he.enemy.health) : null;
      if (king !== null) learn('king');
      if (world.shortcut) learn('shortcut');
      deadFor = world.player.act === 'dead' || world.won ? deadFor + dt : 0;
      dead = world.player.act === 'dead' && deadFor > 0.5;
      // The crown gets to roll first.
      won = world.won && deadFor > 3.4;
    }

    const away = (): void => pause(true);
    window.addEventListener('blur', away);
    const resizes = new ResizeObserver(() => scene.resize(box.clientWidth, box.clientHeight));
    offs.push(() => window.removeEventListener('blur', away), () => resizes.disconnect());

    // Whatever was clicked to get here would otherwise be pressed again by the space bar.
    (document.activeElement as HTMLElement | null)?.blur();
    void scene.open(canvas).then(
      () => {
        if (closed) return scene.close();
        input.pointer = { x: box.clientWidth / 2 + 100, y: box.clientHeight / 2 };
        scene.resize(box.clientWidth, box.clientHeight);
        restart();
        resizes.observe(box);
        run.active = true;
        last = performance.now();
        frame = requestAnimationFrame(draw);
      },
      () => (trouble = 'This computer can’t draw the game. Its graphics may be switched off.'),
    );
    return () => {
      closed = true;
      run.active = false;
      cancelAnimationFrame(frame);
      offs.forEach((off) => off());
      scene.close();
    };
  });

  const help: [keys: string, what: string, on?: () => boolean][] = [
    ['1 2 3', 'Goblet, goblin, ogre'],
    ['4 5', 'A pack of either'],
    ['0', 'Remove all'],
    ['T', 'Slow motion', () => slow],
    ['H', 'Hitboxes', () => shapes],
    ['G', 'No damage', () => safe],
    ['⌫', 'Start over'],
    ['Esc', 'Pause'],
    ['N', 'New village', () => place === 'village'],
    ['K', 'To the king', () => place === 'king'],
    ['P', 'Practice room', () => place === 'practice'],
  ];
</script>

<div class={['box limelight', { low: health > 0 && health <= 30, playing: !paused && !dead && !won }]} bind:this={box} data-frames={frames}>
  <canvas bind:this={canvas}></canvas>
  <i class="edge"></i>

  <div class="bars">
    <div class="mine">
      <div class="rows">
        <Lights label="Health" value={health} {most} tone="#f4f4f5" />
        <Lights label="Stamina" value={stamina} most={STAMINA.most} tone="#4ade80" />
      </div>
      <div class="flasks" role="img" aria-label="{flasks} flasks">
        {#each { length: FLASK.count }, i}
          <svg viewBox="0 0 12 16" class={{ empty: i >= flasks }}><path d="M4.4 1h3.2M5 1v4.2L2.2 10a3.4 3.4 0 0 0 3 5h1.6a3.4 3.4 0 0 0 3-5L7 5.2V1" /><path class="drink" d="M3 10.2h6a2.4 2.4 0 0 1-2.2 3.6H5.2A2.4 2.4 0 0 1 3 10.2" /></svg>
        {/each}
      </div>
    </div>
    {#if king !== null}
      <div class="king">
        <span>Ogre King</span>
        <Lights label="Ogre King" value={king} most={ENEMIES.king.health} tone="#ff9a3c" count={48} />
      </div>
    {/if}
  </div>

  <dl>
    {#each help as [keys, what, on] (keys)}
      <div class={{ on: on?.() }}><dt>{keys}</dt><dd>{what}</dd></div>
    {/each}
    <div><dt>{frames || ''}</dt><dd>Frames per second</dd></div>
  </dl>

  {#if trouble}
    <p class="over">{trouble}</p>
  {:else if paused}
    <p class="over still">Paused</p>
  {:else if dead}
    <p class="over">You died</p>
  {:else if won}
    <p class="over won">The Ogre King is dead</p>
  {/if}
</div>

<style>
  .box {
    flex: 1;
    min-height: 0;
    position: relative;
    margin: 4px 12px 12px;
    overflow: hidden;
    border-radius: var(--radius-l);
    border: 1px solid var(--edge);
    background: #060607;
    /* It is set into the metal like every other recess. */
    box-shadow: 0 1px 0 var(--bevel);
    user-select: none;
  }

  /* The pointer of the system, so that it is never a frame behind. */
  .playing {
    cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='25' height='25'%3E%3Cg fill='none' stroke-linecap='round'%3E%3Cpath d='M12.5 3v5M12.5 17v5M3 12.5h5M17 12.5h5' stroke='%2309090b' stroke-width='4'/%3E%3Cpath d='M12.5 3v5M12.5 17v5M3 12.5h5M17 12.5h5' stroke='%23fff' stroke-width='1.8'/%3E%3C/g%3E%3Ccircle cx='12.5' cy='12.5' r='1.4' fill='%23fff' stroke='%2309090b'/%3E%3C/svg%3E") 12 12, crosshair;
  }

  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  .edge {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border-radius: inherit;
    box-shadow: inset 0 2px 7px #000, inset 0 0 0 1px #ffffff08, inset 0 0 28px #00000080;
  }

  /* Close to the end, the edges say so. */
  .edge::after {
    content: '';
    position: absolute;
    inset: 0;
    box-shadow: inset 0 0 130px 12px #a3303066;
    opacity: 0;
    transition: opacity 300ms;
  }

  .low .edge::after {
    opacity: 1;
  }

  .bars {
    isolation: isolate;
    position: absolute;
    top: 18px;
    left: 0;
    right: 0;
    display: grid;
    justify-items: center;
    justify-content: center;
    gap: 7px;
    pointer-events: none;
  }

  /* So that nothing that burns behind them makes them hard to read. */
  .bars::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: -60px 0 -34px;
    background: radial-gradient(closest-side, #060607f2, #060607a6 55%, transparent);
    width: 760px;
    margin: auto;
  }

  .mine {
    position: relative;
  }

  .rows {
    display: grid;
    gap: 7px;
  }

  .flasks {
    position: absolute;
    left: calc(100% + 14px);
    top: 50%;
    translate: 0 -50%;
    display: flex;
    gap: 5px;
  }

  svg {
    width: 13px;
    height: 17px;
    fill: none;
    stroke: #a1a1aa;
    stroke-width: 1.1;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .drink {
    fill: #ff7a45;
    stroke: none;
    filter: drop-shadow(0 0 3px #ff7a4599);
    transition: opacity 300ms;
  }

  .empty {
    opacity: 0.4;
  }

  .empty .drink {
    opacity: 0;
  }

  /* It burns in from the middle. */
  .king {
    display: grid;
    justify-items: center;
    gap: 6px;
    margin-top: 10px;
    animation: burn 1.1s ease-out;
  }

  .king span {
    font-size: 13px;
    font-weight: 600;
    color: #ffd9a8;
  }

  @keyframes burn {
    from { opacity: 0; clip-path: inset(-10px 50%); filter: brightness(3); }
    to { clip-path: inset(-10px -10px); }
  }

  dl {
    position: absolute;
    top: 14px;
    right: 16px;
    display: grid;
    gap: 3px;
    margin: 0;
    font-size: 12px;
    color: #a1a1aa;
    text-shadow: 0 0 4px #060607, 0 0 8px #060607;
    pointer-events: none;
  }

  /* Next to the lights there is no room for it. */
  @media (max-width: 1000px) {
    dl {
      top: 92px;
    }
  }

  dl div {
    display: grid;
    grid-template-columns: 40px 1fr;
    gap: 9px;
  }

  dt {
    text-align: right;
    font-weight: 600;
    color: #d4d4d8;
    font-variant-numeric: tabular-nums;
  }

  dd {
    margin: 0;
  }

  .on :is(dt, dd) {
    color: var(--ember);
  }

  .over {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    /* Above the middle, where the player is. */
    padding-bottom: 24%;
    margin: 0;
    background: #06060799;
    font-size: 26px;
    font-weight: 600;
    animation: appear 260ms ease;
    pointer-events: none;
  }

  .won {
    background: #06060755;
    color: #ffe2b0;
    animation-duration: 900ms;
  }

  @keyframes appear {
    from { opacity: 0; }
  }
</style>
