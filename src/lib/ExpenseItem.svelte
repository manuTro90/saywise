<script lang="ts">
  import type { LocalExpense } from './db';
  import { money, qty, shortDate } from './format';
  import { editExpense } from './store.svelte';

  let { e }: { e: LocalExpense } = $props();
</script>

<li>
  <button class="item" onclick={() => editExpense(e)}>
    <strong>{e.productName}</strong>
    <span class="muted">
      {#if e.flow === 'trasferimento'}
        {shortDate(e.date)} · {e.account || '?'} → {e.toAccount || '?'}
      {:else}
        {shortDate(e.date)}{e.marketName ? ` · ${e.marketName}` : ''}{e.quantity ? ` · ${qty(e.quantity, e.unit)}` : ''}{e.payment || e.account ? ` · ${e.payment || e.account}` : ''}
      {/if}
      {#if !e.synced}· ⏳{/if}
    </span>
  </button>
  <span class="amount" class:in={e.flow === 'entrata'} class:tr={e.flow === 'trasferimento'}>
    {e.flow === 'entrata' ? '+' : e.flow === 'trasferimento' ? '⇄ ' : ''}{money(e.total)}
  </span>
</li>

<style>
  .item { all: unset; display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; cursor: pointer; }
  .in { color: #16a34a; }
  .tr { color: #2563eb; }
  strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
