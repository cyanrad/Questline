<script lang="ts">
  import { untrack } from 'svelte';
  import { Rewards } from '../../bindings/questline/services/index.js';
  import { Currency as Kind, game, type Reward, type RewardInput } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import EditForm from '../ui/EditForm.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import { DEFAULT_ICON, REWARD_ICONS } from './icons.js';
  import RewardIcon from './RewardIcon.svelte';

  /** Either a reward to edit, or the currency that a new one starts with. */
  let { subject, onclose }: { subject: Reward | Kind; onclose: () => void } = $props();

  const reward = untrack(() => (typeof subject === 'string' ? null : subject));
  const before: RewardInput = untrack(() => ({
    title: reward?.title ?? '',
    icon: reward?.icon ?? DEFAULT_ICON,
    minutes: reward?.minutes ?? null,
    currency: reward?.currency ?? (subject as Kind),
    price: reward?.price ?? 0,
  }));
  let form = $state<RewardInput>({ ...before });
  let price = $state(before.price ? String(before.price) : '');
  let error = $state('');
  /** The title the user has already been warned about and wants anyway. */
  let sureOf = $state<string | null>(null);

  const input = $derived<RewardInput>({ ...form, price: Number(price) || 0 });
  const dirty = $derived(JSON.stringify(input) !== JSON.stringify(before));
  const kinds = [
    { kind: Kind.Coin, name: 'coin' as const, label: 'Costs coins' },
    { kind: Kind.Gem, name: 'gem' as const, label: 'Costs gems' },
  ];
  const tone = $derived(form.currency === Kind.Gem ? 'gem' : 'coin');

  const similar = preview<Reward[] | null>([], () => Rewards.Similar(reward?.id ?? 0, form.title));
  const twin = $derived(form.title.trim() ? similar.value?.[0] : undefined);

  async function save(): Promise<void> {
    if (twin && sureOf !== form.title) {
      sureOf = form.title;
      throw new Error(`This looks a lot like “${twin.title}”. Save again if it really is something else.`);
    }
    await game.saveReward(reward?.id ?? null, $state.snapshot(input), sureOf === form.title);
  }
</script>

<EditForm
  label={reward ? 'Edit reward' : 'New reward'}
  placeholder="Name"
  saveIcon="lock"
  saveLabel="Save and lock for 7 days"
  bind:title={form.title}
  bind:error
  {dirty}
  {save}
  remove={reward ? () => game.removeReward(reward.id) : undefined}
  {onclose}
>
  <div class="icons well" role="radiogroup" aria-label="Picture" style:--tone="var(--{tone})">
    {#each Object.keys(REWARD_ICONS) as icon (icon)}
      <button
        type="button"
        role="radio"
        aria-checked={form.icon === icon}
        aria-label={icon.replaceAll('-', ' ')}
        title={icon.replaceAll('-', ' ')}
        onclick={() => (form.icon = icon)}
      >
        <RewardIcon name={icon} size={30} />
      </button>
    {/each}
  </div>

  <div class="row">
    <div class="kinds" role="radiogroup" aria-label="Currency">
      {#each kinds as k (k.kind)}
        <button
          type="button"
          role="radio"
          title={k.label}
          aria-label={k.label}
          aria-checked={form.currency === k.kind}
          onclick={() => (form.currency = k.kind)}
        >
          <Currency kind={k.name} size={16} />
        </button>
      {/each}
    </div>
    <input
      class="price well"
      type="text"
      inputmode="numeric"
      placeholder="Price"
      aria-label="Price"
      autocomplete="off"
      style:color="var(--{tone})"
      bind:value={() => price, (text) => (price = text.replace(/\D/g, '').slice(0, 7))}
    />
    <DurationInput bind:minutes={form.minutes} label="Time it buys, if any" placeholder="Time" />
    {#if twin}<span class="twin">Looks like “{twin.title}”</span>{/if}
  </div>
</EditForm>

<style>
  .icons {
    flex: 0 1 auto;
    min-height: 96px;
    max-height: 262px;
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(50px, 1fr));
    gap: 4px;
    padding: 8px;
    border-radius: var(--radius-m);
  }

  .icons button {
    display: grid;
    place-items: center;
    height: 50px;
    border-radius: var(--radius-s);
    color: var(--groove);
    transition: color var(--quick), background var(--quick);
  }

  .icons button:hover {
    color: var(--text);
  }

  .icons button[aria-checked='true'] {
    color: var(--tone);
    background: color-mix(in srgb, var(--tone) 16%, transparent);
  }

  .kinds {
    display: flex;
    gap: 2px;
  }

  .kinds button {
    display: grid;
    place-items: center;
    width: 34px;
    height: 32px;
    border-radius: var(--radius-s);
    filter: grayscale(1) brightness(0.6);
  }

  .kinds button:hover {
    filter: grayscale(0.4) brightness(0.8);
  }

  .kinds button[aria-checked='true'] {
    filter: none;
    background: var(--tint);
  }

  .price {
    width: 104px;
    height: 30px;
    padding: 0 11px;
    outline: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .price:focus {
    border-color: var(--line-strong);
  }

  .price::placeholder {
    color: var(--text-faint);
    font-weight: 400;
  }

  .twin {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--ember);
    font-size: 13px;
  }
</style>
