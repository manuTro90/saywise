<script lang="ts">
  import { app, deleteRecurring, saveRecurring, toast } from '../lib/store.svelte';
  import { CATEGORY_NAMES, INCOME_CATEGORY_NAMES } from '../lib/dictionary';
  import { FREQUENCIES, nextDate, type Recurring } from '../lib/recurring';
  import { toISODate } from '../lib/parser/date';
  import { money, shortDate } from '../lib/format';

  const today = toISODate(new Date());
  const label = (f: string) => FREQUENCIES.find((x) => x.value === f)?.label ?? f;

  let form: Recurring | null = $state(null);
  let isNew = $state(false);
  let saving = $state(false);

  function create() {
    isNew = true;
    form = {
      id: crypto.randomUUID(), description: '', flow: 'uscita', total: 0, category: 'Bollette', marketName: '',
      payment: '', frequency: 'mensile', start: today, end: null, last: null,
    };
  }

  function edit(r: Recurring) {
    isNew = false;
    form = { ...r };
  }

  function setFlow(flow: Recurring['flow']) {
    if (!form) return;
    if (form.flow !== flow) form.payment = '';
    form.flow = flow;
    const names = flow === 'entrata' ? INCOME_CATEGORY_NAMES : CATEGORY_NAMES;
    if (!names.includes(form.category)) form.category = flow === 'entrata' ? 'Stipendio' : 'Bollette';
  }

  async function save() {
    if (!form) return;
    if (!form.description.trim()) return toast('Inserisci una descrizione');
    if (!form.total || form.total <= 0) return toast("Inserisci l'importo");
    if (!form.start) return toast('Inserisci la data di inizio');
    if (form.end && form.end < form.start) return toast('La data di fine è prima di quella di inizio');
    saving = true;
    const r = { ...form, description: form.description.trim(), end: form.end || null, total: Number(form.total) };
    // Se cambia la data di inizio, le scadenze si ricalcolano da lì (quelle già registrate restano).
    form = null;
    await saveRecurring(r);
    saving = false;
  }

  async function remove() {
    if (!form || !confirm(`Eliminare «${form.description}»? Le spese già registrate restano nello storico.`)) return;
    const id = form.id;
    form = null;
    await deleteRecurring(id);
  }
</script>

<header>
  <h1>Ricorrenti</h1>
  {#if !form}<button class="btn primary" onclick={create}>+ Nuova</button>{/if}
</header>

<datalist id="rec-markets">
  {#each app.markets as m (m.id)}<option value={m.name}></option>{/each}
</datalist>

{#if form}
  {@const income = form.flow === 'entrata'}
  <div class="card">
    <div class="seg">
      <button class:active={!income} class="out" onclick={() => setFlow('uscita')}>− Uscita</button>
      <button class:active={income} class="in" onclick={() => setFlow('entrata')}>+ Entrata</button>
    </div>
    <label class="field"><span>Descrizione</span><input bind:value={form.description} placeholder={income ? 'Es. Stipendio' : 'Es. Affitto, Netflix, Palestra'} /></label>
    <div class="row">
      <label class="field"><span>Importo (€)</span><input type="number" inputmode="decimal" step="0.01" min="0" bind:value={form.total} /></label>
      <label class="field">
        <span>Frequenza</span>
        <select bind:value={form.frequency}>
          {#each FREQUENCIES as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
        </select>
      </label>
    </div>
    <div class="row">
      <label class="field"><span>Prima scadenza</span><input type="date" bind:value={form.start} /></label>
      <label class="field"><span>Fino al (facoltativo)</span><input type="date" bind:value={form.end} /></label>
    </div>
    <label class="field">
      <span>Categoria</span>
      <select bind:value={form.category}>
        {#each income ? INCOME_CATEGORY_NAMES : CATEGORY_NAMES as c (c)}<option value={c}>{c}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>{income ? 'Da chi (facoltativo)' : 'Market / fornitore (facoltativo)'}</span>
      <input bind:value={form.marketName} list={income ? undefined : 'rec-markets'} />
    </label>
    <label class="field">
      <span>{income ? 'Ricevuto sul conto' : 'Pagato con'}</span>
      <select bind:value={form.payment}>
        <option value="">—</option>
        {#if income}
          {#each app.accounts as a (a.id)}<option value={a.name}>{a.name}</option>{/each}
        {:else}
          {#each app.accounts as a (a.id)}
            <optgroup label={a.name}>
              {#each app.methods.filter((m) => m.account === a.name) as m (m.id)}<option value={m.name}>{m.name}</option>{/each}
            </optgroup>
          {/each}
        {/if}
      </select>
    </label>
    {#if isNew && form.start < today}
      <p class="muted">La prima scadenza è nel passato: le spese arretrate fino a oggi verranno registrate subito.</p>
    {:else if !isNew}
      <p class="muted">Le modifiche valgono per le prossime scadenze; quelle già registrate non cambiano.</p>
    {/if}
    <div class="actions">
      <button class="btn" onclick={() => (form = null)}>Annulla</button>
      <button class="btn primary" onclick={save} disabled={saving}>Salva</button>
    </div>
    {#if !isNew}<button class="btn danger" style="width: 100%" onclick={remove}>Elimina ricorrente</button>{/if}
  </div>
{:else if app.recurring.length}
  <ul class="list card">
    {#each app.recurring as r (r.id)}
      {@const next = nextDate(r, today)}
      <li>
        <button class="item" onclick={() => edit(r)}>
          <strong>{r.description}</strong>
          <span class="muted">
            {label(r.frequency)} · {next ? `prossima ${shortDate(next)}` : 'terminata'}{r.payment ? ` · ${r.payment}` : ''}
          </span>
        </button>
        <span class="amount" class:in={r.flow === 'entrata'}>{r.flow === 'entrata' ? '+' : ''}{money(r.total)}</span>
      </li>
    {/each}
  </ul>
{:else}
  <p class="muted">
    Nessuna spesa ricorrente. Aggiungi affitto, bollette, abbonamenti o lo stipendio: l'app li registrerà da sola alla scadenza.
  </p>
{/if}

<style>
  header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; }
  .seg { display: flex; background: var(--bg); border-radius: 10px; padding: 3px; margin-bottom: 1rem; }
  .seg button { flex: 1; border: 0; background: none; padding: 0.5rem; border-radius: 8px; font-size: 0.875rem; }
  .seg button.active.out { background: var(--danger); color: #fff; font-weight: 600; }
  .seg button.active.in { background: #16a34a; color: #fff; font-weight: 600; }
  .actions { display: flex; gap: 0.5rem; margin: 0.5rem 0; }
  .actions .btn { flex: 1; }
  .item { all: unset; display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; cursor: pointer; }
  .in { color: #16a34a; }
</style>
