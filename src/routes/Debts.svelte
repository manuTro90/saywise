<script lang="ts">
  import { app, deleteDebt, saveDebt, toast, toggleDebt } from '../lib/store.svelte';
  import { money, shortDate } from '../lib/format';
  import { toISODate } from '../lib/parser/date';
  import type { Debt, DebtDirection } from '../lib/debts';

  const today = toISODate(new Date());
  let show = $state<'aperti' | 'saldati'>('aperti');
  // Se arrivo dal microfono, il promemoria dettato è già nel modulo.
  let form: Debt | null = $state(app.debtDraft);
  let isNew = $state(Boolean(app.debtDraft));
  app.debtDraft = null;

  const open = $derived(app.debts.filter((d) => !d.done));
  const toHave = $derived(open.filter((d) => d.direction === 'avere').reduce((s, d) => s + d.total, 0));
  const toGive = $derived(open.filter((d) => d.direction === 'dare').reduce((s, d) => s + d.total, 0));
  const list = $derived(
    show === 'aperti'
      ? [...open].sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.date.localeCompare(a.date))
      : app.debts.filter((d) => d.done).sort((a, b) => (b.doneDate ?? '').localeCompare(a.doneDate ?? '')),
  );

  function create(direction: DebtDirection) {
    isNew = true;
    form = { id: crypto.randomUUID(), direction, person: '', total: 0, description: '', date: today, due: null, done: false, doneDate: null };
  }

  function edit(d: Debt) {
    isNew = false;
    form = { ...d };
  }

  async function save() {
    if (!form) return;
    if (!form.person.trim()) return toast('Inserisci la persona');
    if (!form.total || form.total <= 0) return toast("Inserisci l'importo");
    const d = { ...form, person: form.person.trim(), description: form.description.trim(), total: Number(form.total), due: form.due || null };
    form = null;
    await saveDebt(d);
    toast(isNew ? 'Promemoria salvato' : 'Promemoria aggiornato');
  }

  async function remove() {
    if (!form || !confirm(`Eliminare il promemoria con ${form.person}?`)) return;
    const id = form.id;
    form = null;
    await deleteDebt(id);
  }
</script>

<header>
  <h1>Dare e avere</h1>
</header>

{#if form}
  {@const give = form.direction === 'dare'}
  <div class="card">
    <div class="seg dir">
      <button class:active={!give} class="have" onclick={() => (form!.direction = 'avere')}>Devo avere</button>
      <button class:active={give} class="give" onclick={() => (form!.direction = 'dare')}>Devo dare</button>
    </div>
    <label class="field">
      <span>{give ? 'A chi' : 'Da chi'}</span>
      <input bind:value={form.person} placeholder="Es. Marco" />
    </label>
    <div class="row">
      <label class="field">
        <span>Importo (€)</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" bind:value={form.total} />
      </label>
      <label class="field"><span>Data</span><input type="date" bind:value={form.date} /></label>
    </div>
    <label class="field">
      <span>Per cosa (facoltativo)</span>
      <input bind:value={form.description} placeholder="Es. cena di sabato" />
    </label>
    <label class="field"><span>Entro il (facoltativo)</span><input type="date" bind:value={form.due} /></label>
    <div class="actions">
      <button class="btn" onclick={() => (form = null)}>Annulla</button>
      <button class="btn primary" onclick={save}>Salva</button>
    </div>
    {#if !isNew}<button class="btn danger wide" onclick={remove}>Elimina promemoria</button>{/if}
  </div>
{:else}
  <div class="totals">
    <button class="card have" onclick={() => create('avere')}>
      <span class="muted">Devo avere</span>
      <strong>{money(toHave)}</strong>
      <span class="add">+ Aggiungi</span>
    </button>
    <button class="card give" onclick={() => create('dare')}>
      <span class="muted">Devo dare</span>
      <strong>{money(toGive)}</strong>
      <span class="add">+ Aggiungi</span>
    </button>
  </div>

  <div class="seg">
    <button class:active={show === 'aperti'} onclick={() => (show = 'aperti')}>Da saldare ({open.length})</button>
    <button class:active={show === 'saldati'} onclick={() => (show = 'saldati')}>Saldati</button>
  </div>

  {#if list.length}
    <ul class="list card">
      {#each list as d (d.id)}
        {@const late = !d.done && d.due !== null && d.due < today}
        <li class:done={d.done}>
          <button
            class="check"
            class:on={d.done}
            onclick={() => toggleDebt(d)}
            aria-label={d.done ? 'Riapri' : 'Segna come saldato'}
          >{d.done ? '✓' : ''}</button>
          <button class="item" onclick={() => edit(d)}>
            <strong>{d.direction === 'dare' ? `A ${d.person}` : `Da ${d.person}`}</strong>
            <span class="muted">
              {d.description ? `${d.description} · ` : ''}{shortDate(d.date)}
              {#if d.done && d.doneDate}· saldato il {shortDate(d.doneDate)}
              {:else if d.due}<span class:late>· entro il {shortDate(d.due)}</span>{/if}
            </span>
          </button>
          <span class="amount" class:give-c={d.direction === 'dare'} class:have-c={d.direction === 'avere'}>
            {d.direction === 'dare' ? '−' : '+'}{money(d.total)}
          </span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="muted">
      {show === 'aperti'
        ? 'Nessun promemoria aperto. Puoi anche dettarli: «Luca mi deve 15 euro», «devo dare 20 euro a Marco per la cena».'
        : 'Nessun promemoria saldato.'}
    </p>
  {/if}
{/if}

<style>
  header { margin-bottom: 1rem; }
  .totals { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 1rem; }
  .totals .card { display: flex; flex-direction: column; gap: 4px; text-align: left; font: inherit; color: inherit; cursor: pointer; }
  .totals strong { font-size: 1.25rem; }
  .totals .have strong { color: #16a34a; }
  .totals .give strong { color: var(--danger); }
  .add { font-size: 0.8rem; color: var(--primary); font-weight: 600; }
  .seg { display: flex; background: var(--border); border-radius: 10px; padding: 3px; margin-bottom: 0.75rem; }
  .seg button { flex: 1; border: 0; background: none; padding: 0.45rem; border-radius: 8px; font-size: 0.875rem; }
  .seg button.active { background: var(--card); font-weight: 600; }
  .dir { background: var(--bg); margin-bottom: 1rem; }
  .dir button.active.have { background: #16a34a; color: #fff; }
  .dir button.active.give { background: var(--danger); color: #fff; }
  .check {
    flex: 0 0 auto; width: 26px; height: 26px; border-radius: 50%; border: 2px solid var(--border);
    background: none; padding: 0; color: #fff; font-weight: 700; font-size: 0.85rem;
  }
  .check.on { background: #16a34a; border-color: #16a34a; }
  .item { all: unset; display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; cursor: pointer; }
  .done .item, .done .amount { opacity: 0.55; }
  .done .item strong { text-decoration: line-through; }
  .late { color: var(--danger); font-weight: 600; }
  .give-c { color: var(--danger); }
  .have-c { color: #16a34a; }
  .actions { display: flex; gap: 0.5rem; margin: 0.5rem 0; }
  .actions .btn { flex: 1; }
  .wide { width: 100%; }
</style>
