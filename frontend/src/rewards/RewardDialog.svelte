<script lang="ts">
  import { untrack } from 'svelte';
  import { Rewards } from '../../bindings/questline/services/index.js';
  import { Currency as Kind, game, type Reward, type RewardInput } from '../game.svelte.js';
  import Currency from '../ui/Currency.svelte';
  import DurationInput from '../ui/DurationInput.svelte';
  import EditForm from '../ui/EditForm.svelte';
  import { preview } from '../ui/preview.svelte.js';
  import { DEFAULT_ICON } from './icons.js';
  import PicturePicker from './PicturePicker.svelte';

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
  /** A new picture alone doesn't lock it. */
  const onlyPicture = $derived(!!reward && JSON.stringify({ ...input, icon: '' }) === JSON.stringify({ ...before, icon: '' }));
  const kinds = [
    { kind: Kind.Coin, name: 'coin' as const, label: 'Costs coins' },
    { kind: Kind.Gem, name: 'gem' as const, label: 'Costs gems' },
  ];
  const tone = $derived(form.currency === Kind.Gem ? 'gem' : 'coin');

  const similar = preview<Reward[] | null>([], () => Rewards.Similar(reward?.id ?? 0, form.title));
  const twin = $derived(form.title.trim() ? similar.value?.[0] : undefined);

  async function save(): Promise<void> {
    if (twin && !onlyPicture && sureOf !== form.title) {
      sureOf = form.title;
      throw new Error(`This looks a lot like “${twin.title}”. Save again if it really is something else.`);
    }
    await game.saveReward(reward?.id ?? null, $state.snapshot(input), sureOf === form.title);
  }
</script>

<EditForm
  label={reward ? 'Edit reward' : 'New reward'}
  placeholder="Name"
  saveIcon={onlyPicture ? 'check' : 'lock'}
  saveLabel={onlyPicture ? 'Save' : 'Save and lock for 7 days'}
  bind:title={form.title}
  bind:error
  {dirty}
  {save}
  remove={reward ? () => game.removeReward(reward.id) : undefined}
  {onclose}
>
  <PicturePicker bind:icon={form.icon} tone="var(--{tone})" />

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
