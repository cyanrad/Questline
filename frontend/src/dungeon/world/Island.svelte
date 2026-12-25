<script lang="ts" module>
  import { FIRES, FRAMES, GOBLINS, HEIGHT, TOP, WIDTH, cut, flames, village } from './village.ts';

  interface Pictures { base: ImageBitmap; goblins: ImageBitmap[]; fires: ImageBitmap[] }
  /** Cutting them out is slow, so it is done once for each size. The base comes first. */
  let painted: { wide: number; pictures: Partial<Pictures>; ready: Promise<void> } | null = null;

  async function bitmap(source: string, wide: number): Promise<ImageBitmap> {
    const image = new Image();
    image.src = `data:image/svg+xml,${encodeURIComponent(source)}`;
    await image.decode();
    const canvas = new OffscreenCanvas(wide, Math.round((wide * HEIGHT) / WIDTH));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.transferToImageBitmap();
  }

  function paint(wide: number): NonNullable<typeof painted> {
    if (painted?.wide === wide) return painted;
    const pictures: Partial<Pictures> = {};
    const ready = (async () => {
      pictures.base = await bitmap(cut(village(), 4), wide);
      const goblins: ImageBitmap[] = [];
      for (const { x, y, art } of GOBLINS) goblins.push(await bitmap(cut(`<g transform="translate(${x} ${y - 14})">${art}</g>`, 4, 2), wide));
      pictures.goblins = goblins;
      const fires: ImageBitmap[] = [];
      for (let i = 0; i < FRAMES; i++) fires.push(await bitmap(cut(flames(i), i + 2), wide));
      pictures.fires = fires;
    })();
    return (painted = { wide, pictures, ready });
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';

  /** Drawn at the pace of an old cartoon, which suits cut paper and costs almost nothing. */
  const PACE = 1000 / 12;
  const SMOKE = 9;
  const EMBERS = 26;

  let canvas: HTMLCanvasElement;

  onMount(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    // In steps, so that a window that changes its size doesn't paint everything over and over.
    const wide = Math.min(1600, Math.ceil((canvas.clientWidth * ratio) / 160) * 160 || WIDTH);
    const { pictures, ready } = paint(wide);
    canvas.width = wide;
    canvas.height = Math.round((wide * HEIGHT) / WIDTH);
    const c = canvas.getContext('2d')!;
    const scale = wide / WIDTH;
    let frame = 0;
    let tick = 0;
    let last = 0;

    function draw(): void {
      const { base, goblins, fires } = pictures;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      c.clearRect(0, 0, wide, canvas.height);
      if (!base) return;
      c.setTransform(scale, 0, 0, scale, 0, -TOP * scale);
      const big = FIRES.filter(([, , w]) => w > 60);
      // Smoke drifts away behind the houses.
      for (const [which, [x, y, , h]] of big.entries()) for (let i = 0; i < SMOKE; i++) {
        const t = (tick / 74 + i / SMOKE + which * 0.05) % 1;
        const r = 12 + t * 34 + (i % 3) * 5;
        const high = y - h * 0.45 - t * 250;
        // It is gone before the edge of the picture could cut it off.
        c.globalAlpha = Math.min(1, t * 5) * (1 - t) * 0.8 * Math.min(1, Math.max(0, (high - r - TOP) / 50));
        c.fillStyle = i % 2 ? '#2c262c' : '#38303a';
        c.beginPath();
        c.arc(x + Math.sin(t * 4 + i * 1.9) * 16 + t * t * 90, high, r, 0, 7);
        c.fill();
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.drawImage(base, 0, 0);
      goblins?.forEach((g, i) => {
        // Two quick hops, and then a rest.
        const beat = (tick + GOBLINS[i].beat) % 22;
        const up = beat < 8 ? Math.abs(Math.sin((beat / 4) * Math.PI)) * 9 : 0;
        c.drawImage(g, 0, -up * scale);
      });
      if (!fires) return;
      // The fire lights up whatever is close to it, and nothing else.
      c.setTransform(scale, 0, 0, scale, 0, -TOP * scale);
      c.globalCompositeOperation = 'source-atop';
      for (const [i, [x, y, w, h]] of FIRES.entries()) {
        const reach = (w > 60 ? 190 : w + 34) * (1 + 0.05 * Math.sin(tick * 1.7 + i * 2));
        const light = c.createRadialGradient(x, y - h * 0.2, 0, x, y - h * 0.2, reach);
        light.addColorStop(0, '#ff8a3a55');
        light.addColorStop(0.5, '#ff6a2a1f');
        light.addColorStop(1, '#ff5a2000');
        c.fillStyle = light;
        c.fillRect(x - reach, y - reach - h * 0.2, reach * 2, reach * 2);
      }
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.drawImage(fires[tick % FRAMES], 0, 0);
      c.setTransform(scale, 0, 0, scale, 0, -TOP * scale);
      for (let i = 0; i < EMBERS; i++) {
        const [x, y, w, h] = big[i % big.length];
        const t = (tick / (50 + (i % 5) * 9) + i * 0.618) % 1;
        c.globalAlpha = 1 - t;
        c.fillStyle = i % 3 ? '#ff9a3c' : '#ffd88a';
        const size = 1.5 + (i % 3) * 0.8;
        c.fillRect(x + Math.sin(i * 7.3) * w * 0.5 + Math.sin(t * 6 + i) * 18 + t * 36, y - h * 0.3 - t * 270, size, size);
      }
    }

    void ready.then(draw);
    const run = (now: number): void => {
      frame = requestAnimationFrame(run);
      if (now - last < PACE) return;
      last = now;
      tick++;
      draw();
    };
    if (!prefersReducedMotion.current) frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  });
</script>

<canvas bind:this={canvas} style:aspect-ratio="{WIDTH} / {HEIGHT}" aria-hidden="true"></canvas>

<style>
  canvas {
    display: block;
    width: 100%;
    animation: float 8s ease-in-out infinite alternate, arrive 420ms ease-out;
  }

  @keyframes float {
    from { translate: 0 -1.1%; }
    to { translate: 0 1.1%; }
  }

  @keyframes arrive {
    from { opacity: 0; }
  }
</style>
