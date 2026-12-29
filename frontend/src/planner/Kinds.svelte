<script lang="ts">
  import { KINDS } from './calendar.ts';

  // What time can be for when it isn't for a task, as a row of colors.
  let { value, disabled = false, onpick }: {
    /** The one it has. Without it every color is lit, and picking one is all there is to do. */
    value?: string;
    disabled?: boolean;
    onpick: (kind: string) => void;
  } = $props();

  const nameOf = (kind: string) => kind.charAt(0).toUpperCase() + kind.slice(1);
</script>

<div role="group" aria-label="Kind" class={{ open: value === undefined }}>
  {#each Object.entries(KINDS) as [kind, tone] (kind)}
    <button
      type="button" style:--tone={tone} title={nameOf(kind)} aria-label={nameOf(kind)} aria-pressed={value === undefined ? undefined : kind === value}
      {disabled} onclick={() => kind !== value && onpick(kind)}
    ></button>
  {/each}
</div>

<style>
  div {
    display: flex;
    align-items: center;
    margin: -6px 0 -4px -6px;
  }

  button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 26px;
  }

  button::before {
    content: '';
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--tone) 38%, var(--led-off));
    transition: background var(--quick), box-shadow var(--quick);
  }

  .open {
    margin-left: -7px;
  }

  .open button {
    width: 28px;
  }

  .open button::before {
    width: 14px;
    height: 14px;
  }

  .open button::before,
  button:hover:enabled::before {
    background: var(--tone);
  }

  .open button:hover:enabled::before,
  button[aria-pressed='true']::before {
    background: var(--tone);
    box-shadow: 0 0 0 2px var(--panel), 0 0 0 3.5px var(--tone);
  }

  button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  @media (hover: none) {
    button,
    .open button {
      width: 38px;
      height: 38px;
    }
  }
</style>
