<script lang="ts">
  import { app } from '../lib/store.svelte';
  import { money } from '../lib/format';
  import { simplify } from '../lib/parser/fuzzy';
  import ExpenseItem from '../lib/ExpenseItem.svelte';

  let month = $state(new Date().toISOString().slice(0, 7));
  let query = $state('');
  let flow = $state<'tutti' | 'uscita' | 'entrata' | 'trasferimento'>('tutti');
  let account = $state('');

  const filtered = $derived(
    app.expenses.filter((e) => {
      if (month && !e.date.startsWith(month)) return false;
      if (flow !== 'tutti' && e.flow !== flow) return false;
      if (account && e.account !== account && e.toAccount !== account) return false;
      if (!query) return true;
      return simplify(`${e.productName} ${e.marketName} ${e.category} ${e.payment} ${e.account}`).includes(simplify(query));
    }),
  );
  const outs = $derived(filtered.filter((e) => e.flow === 'uscita'));
  const total = $derived(outs.reduce((s, e) => s + e.total, 0));
  const income = $derived(filtered.filter((e) => e.flow === 'entrata').reduce((s, e) => s + e.total, 0));
  const byCategory = $derived(
    Object.entries(
      outs.reduce<Record<string, number>>((acc, e) => ((acc[e.category] = (acc[e.category] ?? 0) + e.total), acc), {}),
    ).sort((a, b) => b[1] - a[1]),
  );
</script>

<h1>Storico</h1>

<div class="row filters">
  <label class="field"><span>Mese</span><input type="month" bind:value={month} /></label>
  <label class="field"><span>Cerca</span><input bind:value={query} placeholder="prodotto, market…" /></label>
</div>

<label class="field">
  <span>Conto</span>
  <select bind:value={account}>
    <option value="">Tutti i conti</option>
    {#each app.accounts as a (a.id)}<option value={a.name}>{a.name}</option>{/each}
  </select>
</label>

<div class="seg">
  {#each [['tutti', 'Tutti'], ['uscita', 'Uscite'], ['entrata', 'Entrate'], ['trasferimento', 'Trasf.']] as [v, l] (v)}
    <button class:active={flow === v} onclick={() => (flow = v as typeof flow)}>{l}</button>
  {/each}
</div>

<div class="card summary">
  <div class="total"><span class="muted">Uscite</span><span class="amount">{money(total)}</span></div>
  <div class="total"><span class="muted">Entrate</span><span class="amount in">{money(income)}</span></div>
  <div class="total"><span class="muted">Saldo</span><span class="amount">{money(income - total)}</span></div>
  {#each byCategory as [cat, sum] (cat)}
    <div class="cat">
      <span>{cat}</span>
      <span class="bar"><span style="width: {(sum / total) * 100}%"></span></span>
      <span class="amount">{money(sum)}</span>
    </div>
  {/each}
</div>

<h2>{filtered.length} spese</h2>
{#if filtered.length}
  <ul class="list card">
    {#each filtered as e (e.id)}
      <ExpenseItem {e} />
    {/each}
  </ul>
{/if}

<style>
  .filters { margin-top: 1rem; }
  .seg { display: flex; background: var(--border); border-radius: 10px; padding: 3px; margin-bottom: 0.75rem; }
  .seg button { flex: 1; border: 0; background: none; padding: 0.45rem; border-radius: 8px; font-size: 0.875rem; }
  .seg button.active { background: var(--card); font-weight: 600; }
  .in { color: #16a34a; }
  .summary { display: flex; flex-direction: column; gap: 0.5rem; }
  .total { display: flex; justify-content: space-between; font-size: 1.1rem; }
  .cat { display: grid; grid-template-columns: 9rem 1fr auto; align-items: center; gap: 0.5rem; font-size: 0.85rem; }
  .bar { height: 8px; background: var(--bg); border-radius: 4px; overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--primary); }
</style>
