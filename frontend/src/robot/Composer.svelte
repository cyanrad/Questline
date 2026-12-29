<script lang="ts">
  import { messageOf } from '../game.svelte.js';
  import { touch } from '../lib/phone.js';
  import IconButton from '../ui/IconButton.svelte';
  import ModelPicker from './ModelPicker.svelte';
  import type { Talk } from './talk.svelte.js';

  let { talk, placeholder, label, slim = false }: { talk: Talk; placeholder: string; label: string; slim?: boolean } = $props();

  const MOST_IMAGES = 6;
  /** Larger than this, a model sees no more of it. */
  const LARGEST = 1568;

  let error = $state('');
  let over = $state(false);
  let loading = $state(0);
  let field: HTMLTextAreaElement;
  let picker: HTMLInputElement;

  const ready = $derived(!talk.busy && !talk.sending && !loading && (talk.draft.trim() !== '' || talk.images.length > 0));

  export const focus = (): void => field.focus();

  async function attempt(action: () => Promise<void>): Promise<void> {
    try {
      error = '';
      await action();
    } catch (e) {
      error = messageOf(e);
    }
  }

  /** Whatever the webview can show can be attached. It is made small enough for a model on the way. */
  async function shrink(file: File): Promise<string> {
    const image = await createImageBitmap(file).catch(() => {
      throw new Error("this picture can't be read");
    });
    const scale = Math.min(LARGEST / Math.max(image.width, image.height), 1);
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [Math.max(Math.round(image.width * scale), 1), Math.max(Math.round(image.height * scale), 1)];
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL('image/webp', 0.92);
  }

  function add(files: Iterable<File>): boolean {
    const images = [...files].filter((f) => f.type.startsWith('image/'));
    if (!images.length) return false;
    void attempt(async () => {
      if (talk.images.length + images.length > MOST_IMAGES) throw new Error(`at most ${MOST_IMAGES} pictures at once`);
      loading++;
      try {
        for (const file of images) await talk.attach(await shrink(file));
      } finally {
        loading--;
      }
    });
    return true;
  }

  function send(): void {
    if (ready) void attempt(() => talk.say());
  }

  const start = (node: HTMLElement): void => {
    if (!touch) node.focus({ preventScroll: true });
  };
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={['composer well', { over }]}
  ondragover={(e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    over = true;
  }}
  ondragleave={() => (over = false)}
  ondrop={(e) => {
    e.preventDefault();
    over = false;
    add(e.dataTransfer?.files ?? []);
  }}
>
  {#if talk.images.length}
    <div class="images">
      {#each talk.images as name (name)}
        <button type="button" title="Take it out" aria-label="Take out this picture" onclick={() => (talk.images = talk.images.filter((n) => n !== name))}>
          <img src="/attached/{name}" alt="" />
        </button>
      {/each}
    </div>
  {/if}
  <textarea
    bind:this={field}
    bind:value={talk.draft}
    rows="1"
    maxlength="8000"
    {placeholder}
    aria-label={label}
    {@attach start}
    oninput={() => (error = '')}
    onpaste={(e) => {
      if (add(e.clipboardData?.files ?? [])) e.preventDefault();
    }}
    onkeydown={(e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      send();
    }}
  ></textarea>
  <div class="foot">
    <ModelPicker {talk} {slim} onerror={(message) => (error = message)} />
    <span class="actions">
      <IconButton icon="image" label="Attach a picture" onclick={() => picker.click()} />
      {#if talk.busy}
        <IconButton icon="stop" label="Stop" tone="var(--danger)" lit onclick={() => void talk.stop()} />
      {:else}
        <IconButton icon="send" label="Send (Enter)" lit={ready} disabled={!ready} onclick={send} />
      {/if}
    </span>
  </div>
  {#if error}<p role="alert">{error}</p>{/if}
  <input
    bind:this={picker}
    type="file"
    accept="image/*"
    multiple
    hidden
    onchange={() => {
      add(picker.files ?? []);
      picker.value = '';
    }}
  />
</div>

<style>
  .composer {
    border-radius: var(--radius-l);
    transition: border-color var(--quick);
  }

  .composer:focus-within,
  .over {
    border-color: var(--line-strong);
  }

  textarea {
    display: block;
    width: 100%;
    max-height: 168px;
    padding: 13px 16px 4px;
    border: 0;
    outline: 0;
    resize: none;
    background: none;
    color: inherit;
    font: inherit;
    line-height: 1.5;
    field-sizing: content;
  }

  textarea::placeholder {
    color: var(--text-faint);
  }

  .foot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 8px 7px 13px;
  }

  .actions {
    flex: none;
    display: flex;
    gap: 2px;
    margin-left: auto;
  }

  .images {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 14px 0;
  }

  .images button {
    border-radius: var(--radius-s);
    overflow: hidden;
    transition: opacity var(--quick);
  }

  .images button:hover {
    opacity: 0.45;
  }

  .images img {
    display: block;
    width: 58px;
    height: 58px;
    object-fit: cover;
  }

  p {
    margin: 0;
    padding: 0 16px 11px;
    color: var(--danger);
    font-size: 13px;
  }
</style>
