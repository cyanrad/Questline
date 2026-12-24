<script lang="ts">
  import { untrack } from 'svelte';
  import type { Offer } from '../../bindings/questline/core/offers/models.js';
  import type { State } from '../../bindings/questline/core/home/models.js';
  import type { ChestState, Mastery } from '../game.svelte.js';
  import RewardIcon from '../rewards/RewardIcon.svelte';
  import { clock } from '../ui/clock.js';
  import Icon from '../ui/Icon.svelte';
  import type { IconName } from '../ui/icons.js';
  import { depict } from './art.js';
  import Swatch from './Swatch.svelte';
  import Tile from './Tile.svelte';

  // What is cheaper today and this week. A click leads to where it is sold.
  let {
    home,
    mastery,
    chest,
    visit,
  }: { home: State; mastery: Mastery[]; chest: ChestState | null; visit: (offer: Offer) => void } = $props();

  interface Ware {
    offer: Offer;
    name: string;
    price: number;
    was: number;
    gems?: number;
    art?: string;
    icon?: IconName;
    picture?: string;
    theme?: string;
  }

  /** Finds what an offer is about. It is null once it was bought, or can't be any more. */
  function wareOf(offer: Offer): Ware | null {
    const find = <T extends { key: string }>(list: T[] | null) => list?.find((t) => t.key === offer.item);
    const ware = ((): Omit<Ware, 'offer'> | null | undefined => {
      switch (offer.kind) {
        case 'room': {
          const room = find(home.rooms);
          return room && { ...room, art: `${room.key}-wall` };
        }
        case 'furniture':
          return find(home.furniture);
        case 'medal': {
          const medal = find(home.medals);
          return medal && { ...medal, art: `medal-${medal.key}` };
        }
        case 'theme': {
          const theme = find(home.themes);
          return theme && { ...theme, theme: theme.key };
        }
        case 'explore':
          return { name: 'A new hobby or side project', price: home.explorePrice, was: home.exploreWas, icon: 'explore' };
        case 'chest':
          return chest && { name: 'Mystery chest', price: chest.price, was: chest.was, icon: 'chest' };
        case 'mastery': {
          const reward = mastery.find((m) => String(m.id) === offer.item && m.claimedAt === null);
          return reward && { name: reward.title, price: reward.pearls, was: reward.was, gems: reward.gems, picture: reward.icon };
        }
      }
    })();
    const owned = ware && 'owned' in ware && ware.owned;
    return ware && !owned && !offer.taken ? { ...ware, offer } : null;
  }

  const wares = $derived((home.offers ?? []).map(wareOf).filter((w) => w !== null));
  const groups = $derived([false, true].map((weekly) => ({ weekly, list: wares.filter((w) => w.offer.weekly === weekly) })).filter((g) => g.list.length));

  function left(until: number): string {
    const minutes = Math.max(Math.ceil((until - clock.now) / 60_000), 1);
    if (minutes < 60) return `${minutes} min`;
    if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h`;
    return `${Math.floor(minutes / 1440)} days`;
  }
</script>

{#each groups as group (group.weekly)}
  <span class="until">
    <Icon name="duration" size={17} />
    <span>{left(group.list[0].offer.endsAt)}</span>
  </span>
  {#each group.list as ware (ware.offer.id)}
    <Tile name={ware.name} note="{ware.offer.percent}% off" price={ware.price} was={ware.was} gems={ware.gems ?? 0} hold={false} act={() => visit(ware.offer)}>
      {#if ware.theme}
        <Swatch theme={ware.theme} />
      {:else if ware.art}
        <img alt="" draggable="false" {@attach depict(untrack(() => ware.art!))} />
      {:else}
        <span class="icon">{#if ware.picture}<RewardIcon name={ware.picture} size={52} />{:else}<Icon name={ware.icon!} size={38} />{/if}</span>
      {/if}
    </Tile>
  {/each}
{:else}
  <p>You took everything. New offers come at midnight.</p>
{/each}

<style>
  .until {
    flex: none;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 6px;
    width: 56px;
    color: var(--text-soft);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  img {
    display: block;
    width: 108px;
    height: 88px;
    object-fit: contain;
  }

  .icon {
    display: grid;
    place-items: center;
    width: 96px;
    height: 88px;
    color: var(--pearl);
  }

  p {
    margin: auto;
    padding: 0 40px;
    color: var(--text-soft);
  }
</style>
