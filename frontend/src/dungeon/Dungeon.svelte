<script lang="ts" module>
  import type { WorldId } from './data/worlds.ts';
  import type { World as Place } from './rules/world.ts';

  /** The run that is going on. It is still there after looking at another page. */
  let session: { world: Place; id: string } | null = null;
  /** Where the last run went. */
  let where: WorldId = 'village';
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { game } from '../game.svelte.js';
  import { Status, connection } from '../shell/connection.svelte.js';
  import IconButton from '../ui/IconButton.svelte';
  import * as Saves from '../../bindings/questline/client/saves.js';
  import type { EnemyKind } from './data/enemies.ts';
  import { keyName, type Command } from './data/keys.ts';
  import { CLASSES, type AbilitySlot, type ClassData } from './data/abilities.ts';
  import { PRACTICE } from './data/rooms.ts';
  import { Scene } from './draw/scene.ts';
  import { Input } from './input.ts';
  import { settings } from './settings.svelte.js';
  import Apart from './menu/Apart.svelte';
  import Menu from './menu/Menu.svelte';
  import { needs } from './rules/abilities.ts';
  import { ORB_KINDS, beltOf, forget, gainXP, kitOf, needed } from './rules/hero.ts';
  import { HALL } from './data/village.ts';
  import type { Chamber } from './data/rooms.ts';
  import Minimap from './screens/Minimap.svelte';
  import { build } from './rules/map.ts';
  import { reap, type Harvest } from './rules/reap.ts';
  import { World, type Action, type Controls } from './rules/world.ts';
  import { run } from './run.svelte.js';
  import { available, rememberClasses } from './save/classes.svelte.js';
  import { content, pieceOf } from './save/content.svelte.js';
  import { progress } from './save/progress.svelte.js';
  import End from './screens/End.svelte';
  import Hints from './screens/Hints.svelte';
  import Hud, { type Notice, type Shown } from './screens/Hud.svelte';
  import Selector from './screens/Selector.svelte';
  import { trialOf } from './trial.ts';
  import { BLINK, SLOTS, STAMINA, STEP, VAULT } from './tuning.ts';

  /** After a longer break than this, the time in between is dropped instead of made up for. */
  const LONGEST = 0.1;
  const SLOW = 0.25;
  /** How often a save goes to the server in the middle of a run, and how long to wait for one from there before it. */
  const SYNC_EVERY = 60_000;
  const PATIENCE = 2000;
  const NOTICE_FOR = 3100;
  /** Test builds have keys to try things out with. */
  const testing = import.meta.env.MODE === 'development';

  let box: HTMLElement;
  let canvas: HTMLCanvasElement;
  let world: World;
  let input: Input;
  const scene = new Scene();

  /** Something of the robot's is tried out. It belongs to nobody, and the way out leads back to the robot. */
  const trying = game.playing;
  let running = $state(!!session);
  /** Whether the menu takes the place of the game. */
  let menu = $state(!!session);
  /** Somebody has pressed Enter, and the way in is being looked up. */
  let entering = $state(false);
  let ready = $state(false);
  let dead = $state(false);
  let won = $state(false);
  /** The boss that this run was won against. */
  let beaten = $state<EnemyKind | null>(null);
  let shown = $state.raw<Shown>({ health: 1, most: 1, stamina: STAMINA.most, mostStamina: STAMINA.most, resolve: 0, flasks: 0, allFlasks: 0, level: 0, abilities: { defend: null, move: null, ranged: null, special: null }, hooks: 0, belt: null, boss: null });
  /** Who is playing. */
  let who = $state.raw<ClassData>();
  let notices = $state.raw<Notice[]>([]);
  let trouble = $state('');
  let slow = $state(false);
  let shapes = $state(false);
  let safe = $state(false);
  let frames = $state(0);
  let current = $state.raw<{ here: Chamber; visited: Set<number> }>();

  function updateMap(): void {
    const here = world.room.chamber;
    // A room by itself has no map.
    if (trying && trying.kind !== 'world') return;
    if (here !== current?.here) current = here ? { here, visited: new Set(world.visited) } : undefined;
  }
  /** Which place to start in. The practice room and the hall are for testing. */
  let place = $state<'village' | 'king' | 'practice'>('village');

  const hero = $derived(progress.hero);
  const frozen = $derived(!!progress.apart && progress.slot === 'real');
  const playing = $derived(running && ready && !menu && !frozen && !dead && !won);

  let closed = false;
  let counted = 0;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Notices come one after the other. */
  function tell(notice: { [K in Notice['type']]: Omit<Extract<Notice, { type: K }>, 'id'> }[Notice['type']]): void {
    notices = [...notices, { ...notice, id: ++counted } as Notice];
    if (noticeTimer) return;
    const next = (): void => {
      noticeTimer = undefined;
      notices = notices.slice(1);
      if (notices.length) noticeTimer = setTimeout(next, NOTICE_FOR);
    };
    noticeTimer = setTimeout(next, NOTICE_FOR);
  }

  function show(next: World): void {
    world = next;
    updateMap();
    who = world.kit.class;
    world.safe = safe;
    // Only in test builds, to look at things that take long to get to.
    if (testing) Object.assign(window, { dungeon: world, hero: progress });
    dead = won = false;
    beaten = null;
    scene.show(world);
  }

  $effect(rememberClasses);

  /** Whether everything that the hero has is on this device. */
  let suits = $state(true);
  $effect.pre(() => {
    void [content.version, progress.hero, game.ideas];
    untrack(() => (suits = content.suits()));
  });

  /** What somebody tries out never touches the save. */
  function startTrial(): void {
    content.try(game.ideas);
    session = { world: trialOf(pieceOf(trying!), progress.hero && CLASSES[progress.hero.class] ? progress.hero.class : 'warrior', Date.now()), id: 'trial' };
    progress.running = running = true;
    show(session.world);
    go(true);
  }

  function leaveTrial(): void {
    run.active = false;
    game.go('robot');
  }

  function start(): void {
    const h = progress.hero;
    if (!h || !ready || !suits) return;
    // Older development saves may have the wizard selected without a purchase.
    if (!available(h.class)) { menu = true; return; }
    const seed = Date.now();
    const room = place === 'practice' ? PRACTICE : place === 'king' ? build('village', seed, HALL) : build(where, seed);
    session = { world: new World(room, seed, kitOf(h), { shortcut: h.shortcut, met: [...(h.king ? ['king' as const] : []), ...h.met], burnt: h.burnt, belt: beltOf(h) }), id: `run ${crypto.randomUUID()}` };
    h.lastPlayed = Date.now();
    progress.running = running = true;
    void Saves.Playing(true);
    progress.changed();
    show(session.world);
    go(true);
  }

  async function enter(world: WorldId): Promise<void> {
    if (entering || running || !ready || !progress.hero) return;
    [entering, where, place] = [true, world, 'village'];
    // What was played elsewhere comes first, but not for long.
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    await Promise.race([progress.sync(), wait(PATIENCE)]);
    entering = false;
    // Another page or the menu was opened in the meantime.
    if (closed || menu) return;
    if (!progress.apart) start();
  }

  /** Dying, winning and leaving are all the same: what was earned stays, and the way leads back to the worlds. */
  function end(): void {
    if (trying) return leaveTrial();
    if (!session) return;
    void Saves.Playing(false);
    if (progress.hero) forget(progress.hero, session.id);
    session = null;
    progress.running = running = dead = won = false;
    notices = [];
    progress.changed();
    go(false);
    menu = false;
    // What came in the meantime waited for this.
    content.apply();
    void progress.sync();
  }

  /** Goes on with the run, or opens the menu instead of it. */
  function go(on: boolean): void {
    menu = !on;
    run.active = on;
    input?.held.clear();
    if (on) (document.activeElement as HTMLElement | null)?.blur();
    else void progress.flush();
  }

  function gained(got: Harvest): void {
    const h = progress.hero!;
    if (got.changed) progress.changed();
    for (let i = got.levels - 1; i >= 0; i--) {
      const level = h.level - i;
      const slot = (Object.keys(SLOTS) as AbilitySlot[]).find((s) => CLASSES[h.class].levels[s] === level);
      tell({ type: 'level', level, ability: slot ? [slot, CLASSES[h.class].abilities[slot]] : null });
    }
    if (got.levels) scene.levelUp();
    for (const item of got.items) tell({ type: 'item', item });
    for (const good of got.goods) tell({ type: 'good', good });
    for (const { orb, x, y } of got.orbs) {
      scene.orb(orb, x, y);
      tell({ type: 'orb', orb });
    }
  }

  /** Only what is different, or the page would be busy with it in every frame. */
  function read(): void {
    const p = world.player;
    const { kit, hook } = world;
    const step = (part: number): number => Math.floor(Math.min(1, Math.max(0, part)) * 12 + 1e-6) / 12;
    const open = (slot: AbilitySlot, part: number): number | null => (kit.level >= kit.class.levels[slot] ? step(part) : null);
    const he = world.boss;
    const now: Shown = {
      health: Math.ceil(p.health), most: p.most, stamina: Math.round(p.stamina), mostStamina: kit.stamina, resolve: Math.round(p.resolve), flasks: p.flasks, allFlasks: Math.max(kit.flasks, p.flasks), level: kit.level,
      abilities: {
        defend: open('defend', world.arcane.mirror ? 0 : 1),
        move: open('move', world.on('second wind') || (world.has('return ticket') && world.on('way back')) ? 1 : 1 - p.rest / (kit.class.abilities.move === 'blink' ? BLINK.rest : VAULT.rest)),
        ranged: open('ranged', hook.out || hook.charges ? 1 : hook.hits / hook.needs),
        special: open('special', p.resolve / needs(world)),
      },
      hooks: hook.charges,
      belt: world.belt && { ...world.belt },
      boss: he && he.stage !== 'sits' && he.risen > 0.75 ? { name: he.data.name, health: Math.ceil(Math.max(0, he.enemy.health)), most: he.data.health } : null,
    };
    if (JSON.stringify(now) !== JSON.stringify(shown)) shown = now;
  }

  // The server was reached, or reached again.
  $effect(() => {
    if (connection.state.status === Status.Online && connection.round) untrack(() => void progress.load().then(() => progress.sync()));
  });

  onMount(() => {
    // The page may have been loaded anew in the middle of a run.
    void Saves.Playing(!!session);
    input = new Input(canvas, { active: () => run.active, find: (code) => settings.commandOf(code), press, other });
    const offs = [input.attach()];
    let frame = 0;
    let last = 0;
    let owed = 0;
    let deadFor = 0;
    let drawn = 0;
    let since = 0;

    function press(command: Command): void {
      settings.learn(command);
      if (dead || won) {
        if (deadFor > 0.8 && (command === 'slash' || command === 'interact')) end();
      } else if (!['up', 'down', 'left', 'right', 'run', 'sneak'].includes(command)) world.press(command as Action);
    }

    const starts: Record<string, typeof place> = { KeyN: 'village', KeyK: 'king', KeyP: 'practice' };

    function other(code: string): boolean {
      if (settings.asking) return false;
      if (code === 'Escape' || code === 'KeyI') {
        if (trying) {
          leaveTrial();
          return true;
        }
        if (frozen || !progress.hero || entering) return false;
        if (dead || won) end();
        else if (running) go(menu);
        else if (code === 'KeyI' || menu) menu = !menu;
        else return false;
        return true;
      }
      return testing && !trying && !menu && !frozen && test(code);
    }

    const others: Record<string, EnemyKind> = { Digit6: 'slinger', Digit7: 'doorman', Digit8: 'cutter', Digit9: 'firebug', KeyZ: 'mimic', KeyX: 'fuse', KeyV: 'burrower', KeyB: 'acolyte' };

    /** Keys to try things out with. */
    function test(code: string): boolean {
      const at = scene.toRoom(input.pointer.x, input.pointer.y);
      const put = (kind: EnemyKind, x = 0, y = 0) => world.add(kind, at.x + x, at.y + y, Math.random() * 6);
      const h = progress.hero!;
      if (code === 'Digit1') put('goblet');
      else if (code === 'Digit2') put('goblin');
      else if (code === 'Digit3') put('ogre');
      else if (code === 'Digit4') for (let i = 0; i < 7; i++) put('goblet', Math.cos(i * 0.9) * 40, Math.sin(i * 0.9) * 40);
      else if (code === 'Digit5') for (let i = 0; i < 3; i++) put('goblin', Math.cos(i * 2.1) * 34, Math.sin(i * 2.1) * 34);
      else if (code in others) put(others[code]);
      else if (code === 'Digit0') world.enemies = [];
      else if (code === 'KeyT') slow = !slow;
      else if (code === 'KeyH') scene.shapes = shapes = !shapes;
      else if (code === 'KeyG') world.safe = safe = !safe;
      else if (code === 'KeyL') {
        const levels = gainXP(h, needed(h.level) - h.xp, 'test', crypto.randomUUID());
        forget(h, 'test');
        if (levels) world.learn(kitOf(h));
        gained({ changed: true, xp: 1, levels, items: [], orbs: [], goods: [] });
      } else if (code === 'KeyO') {
        for (const orb of ORB_KINDS) h.orbs[orb]++;
        gained({ changed: true, xp: 0, levels: 0, items: [], orbs: ORB_KINDS.map((orb, i) => ({ orb, x: at.x + i * 26 - 39, y: at.y })), goods: [] });
      } else if (code === 'Backspace' || code in starts) {
        if (code in starts) place = starts[code];
        end();
        start();
      } else return false;
      return true;
    }

    const controls = (): Controls => {
      const on = (command: Parameters<typeof input.held.has>[0]): number => Number(input.held.has(command));
      return {
        move: { x: on('right') - on('left'), y: on('down') - on('up') },
        aim: scene.toRoom(input.pointer.x, input.pointer.y),
        run: !!on('run'),
        sneak: !!on('sneak'),
        hold: !!on('slash'),
      };
    };

    function draw(now: number): void {
      frame = requestAnimationFrame(draw);
      const passed = Math.min((now - last) / 1000, LONGEST);
      last = now;
      if (!run.active || !session) return;
      if (frozen && !trying) return go(false);
      drawn++;
      since += passed;
      if (since >= 1) {
        frames = Math.round(drawn / since);
        if (!trying) progress.hero!.played += Math.round(since);
        drawn = since = 0;
      }
      const dt = passed * (slow ? SLOW : 1);
      owed += dt;
      const c = controls();
      while (owed >= STEP) {
        world.step(c);
        owed -= STEP;
      }
      // Before the scene forgets what has happened.
      if (!trying && (world.happenings.length || world.won)) gained(reap(world, progress.hero!, session.id));
      updateMap();
      scene.shake = settings.shake;
      scene.key = keyName(settings.keys.interact);
      scene.draw(dt, owed / STEP, { x: input.pointer.x - box.clientWidth / 2, y: input.pointer.y - box.clientHeight / 2 });
      read();
      deadFor = world.player.act === 'dead' || world.won ? deadFor + dt : 0;
      dead = world.player.act === 'dead' && deadFor > 0.5;
      // The crown gets to roll first.
      won = world.won && deadFor > 3.4;
      beaten = won ? world.met : null;
    }

    const away = (): void => {
      if (trying) run.active = false;
      else if (playing) go(false);
    };
    // A trial has no menu, so it just waits.
    const back = (): void => void (trying && session && (run.active = true));
    window.addEventListener('blur', away);
    window.addEventListener('focus', back);
    const resizes = new ResizeObserver(() => scene.resize(box.clientWidth, box.clientHeight));
    const syncs = setInterval(() => running && void progress.sync(), SYNC_EVERY);
    offs.push(() => window.removeEventListener('blur', away), () => window.removeEventListener('focus', back), () => resizes.disconnect(), () => clearInterval(syncs), () => clearTimeout(noticeTimer));

    void progress.load().then(() => progress.sync());
    void scene.open(canvas).then(
      () => {
        if (closed) return scene.close();
        input.pointer = { x: box.clientWidth / 2 + 100, y: box.clientHeight / 2 };
        scene.resize(box.clientWidth, box.clientHeight);
        resizes.observe(box);
        ready = true;
        if (trying) void progress.load().then(() => closed || startTrial());
        else if (session) show(session.world);
        last = performance.now();
        frame = requestAnimationFrame(draw);
      },
      () => (trouble = 'This computer can’t draw the game. Its graphics may be switched off.'),
    );
    return () => {
      closed = true;
      run.active = false;
      if (trying) {
        session = null;
        progress.running = false;
        game.playing = null;
        content.try(null);
      }
      cancelAnimationFrame(frame);
      offs.forEach((off) => off());
      void progress.sync();
      scene.close();
    };
  });

  const help: [keys: string, what: string, on?: () => boolean][] = [
    ['1 2 3', 'Goblet, goblin, ogre'],
    ['4 5', 'A pack of either'],
    ['6 7 8 9', 'Slinger, doorman, cutter, firebug'],
    ['Z X V B', 'Mimic, fuse, burrower, acolyte'],
    ['0', 'Remove all'],
    ['L', 'Gain a level'],
    ['O', 'One orb of each'],
    ['T', 'Slow motion', () => slow],
    ['H', 'Hitboxes', () => shapes],
    ['G', 'No damage', () => safe],
    ['⌫', 'Start over'],
    ['N', 'New village', () => place === 'village'],
    ['K', 'To the king', () => place === 'king'],
    ['P', 'Practice room', () => place === 'practice'],
    ['I', 'Menu'],
  ];
</script>

<div class={['box limelight', { low: running && shown.health > 0 && shown.health <= shown.most * 0.3, playing }]} bind:this={box} data-frames={frames}>
  <canvas bind:this={canvas}></canvas>
  <i class="edge"></i>

  {#if running && !menu}
    <i class="curtain"></i>
    {#if current}
      <Minimap {...current} />
    {/if}
    {#if who}<Hud {shown} of={who} notice={notices[0] ?? null} xp={trying ? 0 : hero!.xp / needed(hero!.level)} />{/if}
    {#if testing && !trying}
      <dl>
        {#each help as [keys, what, on] (keys)}
          <div class={{ on: on?.() }}><dt>{keys}</dt><dd>{what}</dd></div>
        {/each}
        <div><dt>{frames || ''}</dt><dd>Frames per second</dd></div>
      </dl>
    {/if}
    {#if dead || won}
      <End over={beaten} oncontinue={end} />
    {:else if hero && !trying && hero.level < 2}
      <Hints of={CLASSES[hero.class]} />
    {/if}
  {/if}

  {#if trouble || progress.trouble}
    <p class="over trouble">{trouble || progress.trouble}</p>
  {:else if trying}
    <!-- Only the run itself. -->
  {:else if !suits}
    <p class="over trouble">Something that you use was made elsewhere, and isn’t on this device yet. Connect to the server, or update the app.</p>
  {:else if frozen}
    <Apart mine={hero!} theirs={progress.apart!} />
  {:else if menu && hero}
    {#key content.version}<Menu {hero} {running} onchange={() => progress.changed()} onresume={() => go(true)} onleave={end}>
      {#snippet extras()}
        {#if testing}
          <label class="test"><input type="checkbox" checked={progress.slot === 'test'} onchange={(e) => void progress.load(e.currentTarget.checked ? 'test' : 'real')} />Everything unlocked</label>
        {/if}
      {/snippet}
    </Menu>{/key}
  {:else if !running && hero}
    {#key content.version}<Selector done={hero.done} {entering} onenter={(world) => void enter(world)} />{/key}
  {/if}

  {#if trying}
    <div class="button"><IconButton icon="back" label="Back to the robot (Esc)" onclick={leaveTrial} /></div>
  {:else if hero && suits && !frozen && !dead && !won && !entering}
    <div class="button"><IconButton icon="hero" label="Menu (I)" lit={menu} onclick={() => (running ? go(menu) : (menu = !menu))} /></div>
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
  .playing canvas {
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

  /* Always in the same place, whatever the box shows. */
  .button {
    position: absolute;
    z-index: 3;
    top: 12px;
    right: 12px;
  }

  dl {
    position: absolute;
    top: 50px;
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

  .trouble {
    padding: 0 12%;
    text-align: center;
    font-size: 18px;
  }

  /* Lifts once, when the run begins or goes on. */
  .curtain {
    position: absolute;
    inset: 0;
    background: #060607;
    opacity: 0;
    pointer-events: none;
    animation: lift 420ms ease-out;
  }

  @keyframes lift {
    from { opacity: 1; }
  }

  @keyframes appear {
    from { opacity: 0; }
  }

  .test {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--text-soft);
    font-size: 15px;
    font-weight: 500;
    cursor: pointer;
  }

  .test input {
    margin: 0;
    accent-color: var(--ember);
  }
</style>
