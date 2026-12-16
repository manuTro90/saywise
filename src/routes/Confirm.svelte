<script lang="ts">
  import { app, accountOf, removeExpense, saveAll, toast, type EditDraft } from '../lib/store.svelte';
  import { CATEGORY_NAMES, INCOME_CATEGORY_NAMES } from '../lib/dictionary';
  import { money } from '../lib/format';
  import { unitPrice } from '../lib/parser/parse';
  import type { Flow } from '../lib/types';

  const LOW = 0.7;
  let saving = $state(false);
  const editingExisting = $derived(app.editing.length === 1 && app.editing[0].id !== null);
  const titles: Record<Flow, string> = { uscita: 'Uscita', entrata: 'Entrata', trasferimento: 'Trasferimento' };

  function setFlow(ed: EditDraft, flow: Flow) {
    const d = ed.draft;
    d.flow = flow;
    if (flow === 'trasferimento') {
      d.category = 'Trasferimento';
      d.kind = 'scontrino';
      ed.accountName ||= accountOf(ed.paymentName);
      if (!ed.productName || ed.productName === 'Spesa' || ed.productName === 'Entrata') ed.productName = 'Trasferimento';
      return;
    }
    const names = flow === 'entrata' ? INCOME_CATEGORY_NAMES : CATEGORY_NAMES;
    if (!names.includes(d.category)) d.category = flow === 'entrata' ? 'Altre entrate' : 'Altro';
    if (flow === 'entrata') {
      d.kind = 'scontrino';
      ed.accountName ||= accountOf(ed.paymentName);
    }
  }

  async function save() {
    saving = true;
    try {
      await saveAll();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      saving = false;
    }
  }

  async function remove() {
    const id = app.editing[0].id!;
    if (!confirm('Eliminare questo movimento?')) return;
    app.editing = [];
    app.route = 'storico';
    await removeExpense(id);
  }

  function cancel() {
    app.route = editingExisting ? 'storico' : 'home';
    app.editing = [];
  }
</script>

<header>
  <h1>{editingExisting ? 'Modifica' : 'Conferma'}</h1>
  {#if app.editing[0]?.draft.raw && app.editing[0].draft.raw !== 'Ricorrente'}
    <p class="muted">«{app.editing[0].draft.raw}»</p>
  {/if}
</header>

<datalist id="markets">
  {#each app.markets as m (m.id)}<option value={m.name}></option>{/each}
</datalist>
<datalist id="products">
  {#each app.products as p (p.id)}<option value={p.name}></option>{/each}
</datalist>

{#each app.editing as ed, i (i)}
  {@const d = ed.draft}
  <div class="card">
    <div class="seg flow">
      {#each ['uscita', 'entrata', 'trasferimento'] as const as f (f)}
        <button class:active={d.flow === f} class={f} onclick={() => setFlow(ed, f)}>{titles[f]}</button>
      {/each}
    </div>

    {#if d.flow === 'uscita'}
      <div class="seg">
        <button class:active={d.kind === 'prodotto'} onclick={() => (d.kind = 'prodotto')}>Prodotto</button>
        <button class:active={d.kind === 'scontrino'} onclick={() => (d.kind = 'scontrino')}>Totale / scontrino</button>
      </div>
    {/if}

    <label class="field" class:incerto={(d.product?.confidence ?? 1) < LOW}>
      <span>{d.flow === 'uscita' && d.kind === 'prodotto' ? 'Prodotto' : 'Descrizione'}</span>
      <input bind:value={ed.productName} list={d.flow === 'uscita' && d.kind === 'prodotto' ? 'products' : undefined} />
    </label>

    <div class="row">
      <label class="field" class:incerto={d.priceConfidence < LOW}>
        <span>Importo (€)</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" bind:value={d.total} />
      </label>
      <label class="field">
        <span>Data</span>
        <input type="date" bind:value={d.date} />
      </label>
    </div>

    {#if d.flow === 'trasferimento'}
      <div class="row">
        <label class="field" class:incerto={!ed.accountName}>
          <span>Da conto</span>
          <select bind:value={ed.accountName}>
            <option value="">—</option>
            {#each app.accounts as a (a.id)}<option value={a.name}>{a.name}</option>{/each}
          </select>
        </label>
        <label class="field" class:incerto={!ed.toAccountName}>
          <span>A conto</span>
          <select bind:value={ed.toAccountName}>
            <option value="">—</option>
            {#each app.accounts as a (a.id)}<option value={a.name}>{a.name}</option>{/each}
          </select>
        </label>
      </div>
    {:else}
      <label class="field" class:incerto={d.flow === 'uscita' && (d.market?.confidence ?? 0) < LOW}>
        <span>{d.flow === 'entrata' ? 'Da chi (facoltativo)' : 'Market / negozio'}</span>
        <input
          bind:value={ed.marketName}
          list={d.flow === 'entrata' ? undefined : 'markets'}
          placeholder={d.flow === 'entrata' ? 'Es. datore di lavoro' : 'Dove?'}
        />
      </label>

      {#if d.flow === 'entrata'}
        <label class="field">
          <span>Ricevuto sul conto</span>
          <select bind:value={ed.accountName}>
            <option value="">—</option>
            {#each app.accounts as a (a.id)}<option value={a.name}>{a.name}</option>{/each}
          </select>
        </label>
      {:else}
        <label class="field" class:incerto={d.payment !== null && d.payment.confidence < LOW}>
          <span>Pagato con</span>
          <select bind:value={ed.paymentName}>
            <option value="">—</option>
            {#each app.accounts as a (a.id)}
              <optgroup label={a.name}>
                {#each app.methods.filter((m) => m.account === a.name) as m (m.id)}<option value={m.name}>{m.name}</option>{/each}
              </optgroup>
            {/each}
            {#if app.methods.some((m) => !app.accounts.some((a) => a.name === m.account))}
              <optgroup label="Senza conto">
                {#each app.methods.filter((m) => !app.accounts.some((a) => a.name === m.account)) as m (m.id)}
                  <option value={m.name}>{m.name}</option>
                {/each}
              </optgroup>
            {/if}
            {#if ed.paymentName && !app.methods.some((m) => m.name === ed.paymentName)}
              <option value={ed.paymentName}>{ed.paymentName}</option>
            {/if}
          </select>
        </label>
      {/if}

      {#if d.flow === 'uscita' && d.kind === 'prodotto'}
        <div class="row">
          <label class="field">
            <span>Quantità</span>
            <input type="number" inputmode="decimal" step="any" min="0" bind:value={d.quantity} />
          </label>
          <label class="field">
            <span>Unità</span>
            <select bind:value={d.unit}>
              <option value={null}>—</option>
              <option value="pz">pezzi</option>
              <option value="kg">kg</option>
              <option value="l">litri</option>
            </select>
          </label>
        </div>
        {#if d.total && d.quantity && d.unit}
          <p class="muted">Prezzo unitario: {money(unitPrice(d.total, d.quantity) ?? 0)} / {d.unit}</p>
        {/if}
      {/if}

      <label class="field">
        <span>Categoria</span>
        <select bind:value={d.category}>
          {#each d.flow === 'entrata' ? INCOME_CATEGORY_NAMES : CATEGORY_NAMES as c (c)}<option value={c}>{c}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
{/each}

<div class="actions">
  <button class="btn" onclick={cancel}>Annulla</button>
  <button class="btn primary" onclick={save} disabled={saving}>
    {app.editing.length > 1 ? `Salva ${app.editing.length} spese` : 'Salva'}
  </button>
</div>
{#if editingExisting}
  <button class="btn danger" style="width: 100%" onclick={remove}>Elimina</button>
{/if}

<style>
  header { margin-bottom: 1rem; }
  header p { margin: 0.25rem 0 0; font-style: italic; }
  .card { margin-bottom: 1rem; }
  .seg { display: flex; background: var(--bg); border-radius: 10px; padding: 3px; margin-bottom: 1rem; }
  .seg button { flex: 1; border: 0; background: none; padding: 0.5rem 0.25rem; border-radius: 8px; font-size: 0.85rem; }
  .seg button.active { background: var(--card); font-weight: 600; box-shadow: 0 1px 3px rgb(0 0 0 / 0.15); }
  .flow button.active.uscita { background: var(--danger); color: #fff; }
  .flow button.active.entrata { background: #16a34a; color: #fff; }
  .flow button.active.trasferimento { background: #2563eb; color: #fff; }
  .actions { display: flex; gap: 0.5rem; margin-bottom: 0.5rem; }
  .actions .btn { flex: 1; }
</style>
