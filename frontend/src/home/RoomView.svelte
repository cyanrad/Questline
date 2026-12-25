<script lang="ts">
  import { onMount } from 'svelte';
  import type { Furniture, Room } from '../../bindings/questline/core/home/models.js';
  import { SHEETS, load, type Picture } from './art.js';
  import type { Daylight } from './daylight.js';
  import { LIFT_MS, SLIP, phone } from '../lib/phone.js';
  import { DEPTH, DISTANCE, EYE_LEVEL, ROOM_CM, project, unproject, type Frame } from './geometry.js';

  let {
    room,
    furniture,
    width,
    height,
    light,
    pointer,
    onmove,
    onhover,
  }: {
    room: Room;
    /** Only what is standing in it. */
    furniture: Furniture[];
    width: number;
    height: number;
    light: Daylight;
    /** Where the visitor looks, from -1 to 1 both ways. */
    pointer: { x: number; y: number };
    onmove: (key: string, x: number, y: number, z: number) => void;
    onhover: (piece: Furniture | null, element: HTMLElement | null) => void;
  } = $props();

  let stage: HTMLElement;
  let lamps: HTMLElement;
  let sheets = $state.raw<Record<(typeof SHEETS)[number], string> | null>(null);
  let pictures = $state.raw<Record<string, Picture>>({});

  const unit = $derived(height / ROOM_CM);
  const depth = $derived(height * DEPTH);

  $effect(() => {
    const wanted = furniture.map((f) => f.art).filter((name) => !(name in pictures));
    if (!wanted.length) return;
    let gone = false;
    void Promise.all(wanted.map(async (name) => [name, await load(name)] as const)).then((loaded) => {
      if (!gone) pictures = { ...pictures, ...Object.fromEntries(loaded) };
    });
    return () => (gone = true);
  });

  onMount(() => {
    void Promise.all(SHEETS.map((name) => load(`${room.key}-${name}`))).then(([wall, side, floor, ceiling]) => {
      sheets = { wall: wall.url, side: side.url, floor: floor.url, ceiling: ceiling.url };
    });

    // Looking around moves only the vanishing point, so the front of the room never leaves the edges of the view.
    let frame = 0;
    const look = () => {
      const [dx, dy] = [pointer.x - eye.x, pointer.y - eye.y];
      if (Math.abs(dx) + Math.abs(dy) > 0.0004) {
        eye.x += dx * 0.07;
        eye.y += dy * 0.07;
        const origin = `${50 + eye.x * 3.4}% ${(EYE_LEVEL + eye.y * 0.022) * 100}%`;
        stage.style.perspectiveOrigin = lamps.style.perspectiveOrigin = origin;
      }
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => {
      letGo();
      cancelAnimationFrame(frame);
    };
  });

  const eye = { x: 0, y: 0 };
  const seen = (): Frame => ({ width, height, eye: { x: width * (0.5 + eye.x * 0.034), y: height * (EYE_LEVEL + eye.y * 0.022) } });

  /** Where a piece stands while it is being carried. */
  let carried = $state.raw<{ key: string; x: number; y: number; z: number } | null>(null);
  let grip: { piece: Furniture; from: { x: number; y: number }; offset: { x: number; y: number } } | null = null;

  let lifting = 0;

  const spotOf = (f: Furniture) => (carried?.key === f.key ? carried : f.place);

  function stand(f: Furniture, size: Picture): string {
    const { x, y, z } = spotOf(f);
    const [w, h] = [size.width * unit, size.height * unit];
    const [left, top, back] = [x * width, y * height, -z * depth];
    // Every picture has a rim of 3 cm around it for its rough edge.
    const rim = 3 * unit;
    switch (f.place.on) {
      case 'floor':
        return `translate3d(${left - w / 2}px, ${height - h + rim}px, ${back}px)`;
      case 'rug':
        return `translate3d(${left - w / 2}px, ${height - h / 2 - 1}px, ${back}px) rotateX(90deg)`;
      case 'ceiling':
        return `translate3d(${left - w / 2}px, ${-rim * 0.4}px, ${back}px)`;
      case 'left':
        return `translate3d(${-w / 2 + 2}px, ${top - h / 2}px, ${back}px) rotateY(90deg)`;
      case 'right':
        return `translate3d(${width - w / 2 - 2}px, ${top - h / 2}px, ${back}px) rotateY(-90deg)`;
      default:
        return `translate3d(${left - w / 2}px, ${top - h / 2}px, ${-depth + 3}px)`;
    }
  }

  function local(e: PointerEvent): { x: number; y: number } {
    const box = stage.getBoundingClientRect();
    return { x: e.clientX - box.x, y: e.clientY - box.y };
  }

  function onpointerdown(e: PointerEvent, piece: Furniture): void {
    if (e.button !== 0 || !piece.owned) return;
    const at = local(e);
    const anchor = project(seen(), piece.place);
    grip = { piece, from: at, offset: { x: at.x - anchor.x, y: at.y - anchor.y } };
    if (e.pointerType === 'touch') {
      // A finger that moves right away looks around. One that rests picks the piece up.
      lifting = window.setTimeout(() => {
        phone?.tick();
        onhover(null, null);
        carried = { key: piece.key, ...piece.place };
      }, LIFT_MS);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onpointermove(e: PointerEvent): void {
    if (!grip) return;
    const at = local(e);
    if (e.pointerType === 'touch') {
      if (!carried) {
        if (Math.hypot(at.x - grip.from.x, at.y - grip.from.y) > SLIP) letGo();
        return;
      }
      e.stopPropagation();
    }
    if (!carried && Math.hypot(at.x - grip.from.x, at.y - grip.from.y) < 6) return;
    if (!carried) onhover(null, null);
    const { piece, offset } = grip;
    const picture = pictures[piece.art];
    const wide = (picture.width * unit) / width;
    const size = { x: wide * 0.7, y: (picture.height * unit) / height, z: ((piece.place.on === 'rug' ? picture.height : picture.width) * unit) / depth };
    carried = { key: piece.key, ...unproject(seen(), piece.place.on, { x: at.x - offset.x, y: at.y - offset.y }, size) };
  }

  function onpointerup(): void {
    if (grip && carried) {
      const { key, x, y, z } = carried;
      onmove(key, x, y, z);
    }
    letGo();
  }

  function letGo(): void {
    clearTimeout(lifting);
    grip = null;
  }

  // It is let go only once its new place is known, so it never jumps back in between.
  $effect(() => {
    void furniture;
    carried = null;
  });

  /** The element of a piece, for showing off that it just arrived. */
  export const find = (key: string): HTMLElement | null => stage.querySelector(`[data-piece="${CSS.escape(key)}"]`);

  const standing = $derived(furniture.filter((f) => f.art in pictures));
</script>

<div class={['room', { ready: sheets && standing.length === furniture.length }]}>
  <div class="stage" bind:this={stage} style:perspective="{height * DISTANCE}px" style:perspective-origin="50% {EYE_LEVEL * 100}%">
    <div class="space">
      {#if sheets}
        <!-- Each sheet reaches a pixel past its edge, or a hairline of nothing shows between them. -->
        <div class="sheet" style:width="{width + 2}px" style:height="{height + 2}px" style:transform="translate3d(-1px, -1px, {-depth}px)" style:background-image="url({sheets.wall})"></div>
        <div class="sheet left" style:width="{depth + 2}px" style:height="{height + 2}px" style:transform="translate3d(0, -1px, 1px) rotateY(90deg)" style:--sheet="url({sheets.side})"></div>
        <div class="sheet right" style:width="{depth + 2}px" style:height="{height + 2}px" style:transform="translate3d({width}px, -1px, {-depth - 1}px) rotateY(-90deg)" style:--sheet="url({sheets.side})"></div>
        <div class="sheet floor" style:width="{width + 2}px" style:height="{depth + 2}px" style:transform="translate3d(-1px, {height}px, {-depth - 1}px) rotateX(90deg)" style:--sheet="url({sheets.floor})"></div>
        <div class="sheet ceiling" style:width="{width + 2}px" style:height="{depth + 2}px" style:transform="translate3d(-1px, 0, 1px) rotateX(-90deg)" style:--sheet="url({sheets.ceiling})"></div>
      {/if}
      {#each standing as piece (piece.key)}
        {const picture = $derived(pictures[piece.art])}
        {const at = $derived(spotOf(piece))}
        {#if piece.place.on === 'floor'}
          <i
            class="shadow"
            style:width="{picture.width * unit}px"
            style:height="{picture.width * unit * 0.24}px"
            style:transform="translate3d({at.x * width - (picture.width * unit) / 2}px, {height - picture.width * unit * 0.12 - 2}px, {-at.z * depth}px) rotateX(90deg)"
          ></i>
        {/if}
        {#if piece.sky && light.sun > 0.05}
          <!-- Sun from the window, lying on the floor. -->
          <i
            class="sun"
            style:width="{picture.width * unit * 0.86}px"
            style:height="{depth * 0.5}px"
            style:opacity={light.sun}
            style:transform="translate3d({at.x * width - picture.width * unit * 0.43}px, {height - 1}px, {-depth}px) rotateX(90deg) skewX(-14deg)"
          ></i>
        {/if}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class={['piece', piece.place.on, { carried: carried?.key === piece.key, idea: !piece.owned && !piece.fixture }]}
          data-piece={piece.key}
          style:width="{picture.width * unit}px"
          style:height="{picture.height * unit}px"
          style:transform={stand(piece, picture)}
          onpointerdown={(e) => onpointerdown(e, piece)}
          {onpointermove}
          {onpointerup}
          onpointercancel={() => {
            letGo();
            carried = null;
          }}
          onpointerenter={(e) => !grip && onhover(piece, e.currentTarget)}
          onpointerleave={() => !carried && onhover(null, null)}
        >
          {#if piece.sky}<i class={['sky', piece.sky, { stars: light.stars }]} style:--sky={light.sky}></i>{/if}
          <img src={picture.url} alt={piece.name} draggable="false" />
        </div>
      {/each}
    </div>
  </div>
  <i class="night" style:opacity={Math.min(light.dark * 1.75, 1)}></i>
  <!-- Lamps shine through the dark, so they are drawn once more on top of it. -->
  <div class="stage lamps" bind:this={lamps} style:perspective="{height * DISTANCE}px" style:perspective-origin="50% {EYE_LEVEL * 100}%" style:opacity={0.4 + light.dark * 1.1}>
    <div class="space">
      {#each standing as piece (piece.key)}
        {#if piece.glow}
          {const picture = $derived(pictures[piece.art])}
          <div class="lamp" style:width="{picture.width * unit}px" style:height="{picture.height * unit}px" style:transform={stand(piece, picture)}>
            <i
              style:--glow={piece.glow.color}
              style:left="{piece.glow.x * 100}%"
              style:top="{piece.glow.y * 100}%"
              style:width="{piece.glow.radius * 2 * unit}px"
              style:margin="{-piece.glow.radius * unit}px"
            ></i>
          </div>
        {/if}
      {/each}
    </div>
  </div>
</div>

<style>
  .room,
  .stage,
  .space,
  .night {
    position: absolute;
    inset: 0;
  }

  .room {
    overflow: hidden;
    opacity: 0;
    transition: opacity 260ms ease;
  }

  .ready {
    opacity: 1;
  }

  /* It is an invisible sheet across the front of the room, which would catch everything meant for what is behind it. */
  .stage,
  .space {
    pointer-events: none;
  }

  .space {
    transform-style: preserve-3d;
  }

  .sheet,
  .piece,
  .lamp,
  .shadow,
  .sun {
    position: absolute;
    left: 0;
    top: 0;
  }

  .sheet {
    background-size: 100% 100%;
    pointer-events: none;
  }

  /* Light falls off toward the visitor, and the walls turn away from it. */
  .sheet.left {
    transform-origin: 0 0;
    background-image: linear-gradient(90deg, #2a1a2e8c, #2a1a2e38), var(--sheet);
  }

  .sheet.right {
    transform-origin: 0 0;
    background-image: linear-gradient(270deg, #2a1a2e99, #2a1a2e52), var(--sheet);
  }

  .sheet.floor {
    transform-origin: 0 0;
    background-image: linear-gradient(#2a1a2e4d, #2a1a2e00 38%, #2a1a2e73), var(--sheet);
  }

  .sheet.ceiling {
    transform-origin: 0 0;
    background-image: linear-gradient(#2a1a2e8c, #2a1a2e4d), var(--sheet);
  }

  .shadow {
    border-radius: 50%;
    background: radial-gradient(closest-side, #1a0e1ed0, #1a0e1e85 55%, #1a0e1e00);
    pointer-events: none;
  }

  .sun {
    transform-origin: 0 0;
    background: linear-gradient(#fff0b85c, #fff0b838 40%, #fff0b800);
    pointer-events: none;
  }

  .piece {
    cursor: grab;
    touch-action: none;
    pointer-events: auto;
    will-change: transform;
  }

  .carried {
    cursor: grabbing;
  }

  /* Only imagined so far. */
  .idea {
    cursor: default;
  }

  .idea img {
    animation: imagined 2.4s ease-in-out infinite;
  }

  img {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    transform-origin: 50% 100%;
    transition: filter var(--quick), transform 220ms cubic-bezier(0.3, 1.4, 0.5, 1);
  }

  .piece:hover img {
    filter: brightness(1.12);
  }

  .carried.floor img,
  .carried.rug img {
    transform: translateY(-3%) scale(1.02);
  }

  .wall img,
  .ceiling img,
  .left img,
  .right img {
    transform-origin: 50% 50%;
  }

  .piece.ceiling img {
    transform-origin: 50% 0;
  }

  @keyframes imagined {
    50% { opacity: 0.62; }
  }

  .sky {
    position: absolute;
    inset: 7%;
    background: var(--sky);
  }

  .sky.round {
    border-radius: 50%;
  }

  .stars {
    background:
      radial-gradient(circle, #fff 0.9px, #fff0 1.4px) 0 0 / 31px 27px, radial-gradient(circle, #ffe9b8 0.8px, #fff0 1.3px) 13px 9px / 43px 37px, var(--sky);
  }

  .night {
    background: #473f86;
    mix-blend-mode: multiply;
    pointer-events: none;
    transition: opacity 900ms ease;
  }

  .lamps {
    mix-blend-mode: screen;
    pointer-events: none;
  }

  .lamp i {
    position: absolute;
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--glow) 72%, transparent), color-mix(in srgb, var(--glow) 24%, transparent) 42%, transparent);
  }
</style>
