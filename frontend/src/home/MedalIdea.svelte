<script lang="ts">
  import type { Medal } from '../../bindings/questline/core/home/models.js';
  import type { Idea } from '../game.svelte.js';
  import Verdict from '../ideas/Verdict.svelte';
  import Currency from '../ui/Currency.svelte';
  import { depict } from './art.js';

  // A medal that isn't in the book yet. It lies loosely on the page.
  let { idea, medal }: { idea: Idea; medal: Medal } = $props();
</script>

<div class="idea">
  <img alt="" draggable="false" {@attach depict(`medal-${medal.key}`)} />
  <b>{medal.name}</b>
  {#if medal.needs}<small>{medal.needs.text}</small>{/if}
  <span class="foot">
    <span class="price"><Currency kind="pearl" size={11} />{medal.price}</span>
    <Verdict {idea} yes="Put it in the book" />
  </span>
</div>

<style>
  .idea {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    min-height: 0;
    padding: 8px 8px 4px;
    border: 1.5px dashed #e4d8f28c;
    border-radius: 8px;
    color: #fff2e2;
    animation: conjure 520ms cubic-bezier(0.2, 0.9, 0.3, 1.25);
  }

  img {
    flex: 1;
    min-height: 0;
    width: 100%;
    object-fit: contain;
  }

  b {
    margin-top: 5px;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.2;
    text-align: center;
  }

  small {
    margin-top: 3px;
    color: #b9a6c4;
    font-size: 11px;
    line-height: 1.2;
    text-align: center;
  }

  .foot,
  .price {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .price {
    font-size: 12.5px;
    font-weight: 600;
  }
</style>
