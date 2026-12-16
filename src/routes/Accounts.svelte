<script lang="ts">
  import { app, deleteAccount, deleteMethod, newTransfer, saveAccount, saveMethod, toast } from '../lib/store.svelte';
  import { accountBalances } from '../lib/sheets';
  import { money } from '../lib/format';
  import EyeToggle from '../lib/EyeToggle.svelte';
  import type { Account, Method } from '../lib/types';

  const balances = $derived(new Map(accountBalances(app.expenses, app.accounts).map((b) => [b.name, b.balance])));
  const total = $derived([...balances.values()].reduce((s, b) => s + b, 0));

  // Modulo aperto: un conto oppure una carta, con il nome originale per gestire le rinomine.
  let accForm: (Account & { aliasText: string }) | null = $state(null);
  let metForm: (Method & { aliasText: string }) | null = $state(null);
  let oldName: string | null = $state(null);

  const toAliases = (t: string) => t.split(',').map((x) => x.trim()).filter(Boolean);

  function editAccount(a: Account | null) {
    metForm = null;
    oldName = a?.name ?? null;
    accForm = a ? { ...a, aliasText: a.aliases.join(', ') } : { id: '', name: '', aliases: [], initial: 0, aliasText: '' };
  }

  function editMethod(m: Method | null, account = '') {
    accForm = null;
    oldName = m?.name ?? null;
    metForm = m ? { ...m, aliasText: m.aliases.join(', ') } : { id: '', name: '', account, aliases: [], aliasText: '' };
  }

  async function submitAccount() {
    if (!accForm?.name.trim()) return toast('Inserisci il nome del conto');
    const { aliasText, ...a } = accForm;
    try {
      await saveAccount({ ...a, name: a.name.trim(), aliases: toAliases(aliasText), initial: Number(a.initial) || 0 }, oldName);
      accForm = null;
    } catch (e) {
      toast((e as Error).message);
    }
  }

  async function submitMethod() {
    if (!metForm?.name.trim()) return toast('Inserisci il nome della carta');
    const { aliasText, ...m } = metForm;
    try {
      await saveMethod({ ...m, name: m.name.trim(), aliases: toAliases(aliasText) }, oldName);
      metForm = null;
    } catch (e) {
      toast((e as Error).message);
    }
  }

  async function removeAccount() {
    const a = app.accounts.find((x) => x.name === oldName);
    if (!a) return;
    const cards = app.methods.filter((m) => m.account === a.name).length;
    const msg = `Eliminare il conto «${a.name}»${cards ? ` e le sue ${cards} carte` : ''}? I movimenti già registrati restano.`;
    if (!confirm(msg)) return;
    accForm = null;
    await deleteAccount(a);
  }

  async function removeMethod() {
    const m = app.methods.find((x) => x.name === oldName);
    if (!m || !confirm(`Eliminare «${m.name}»? I movimenti già registrati restano.`)) return;
    metForm = null;
    await deleteMethod(m);
  }
</script>

<header>
  <h1>Conti</h1>
  <span class="tools"><EyeToggle /></span>
  <button class="btn primary" onclick={() => newTransfer()}>⇄ Sposta soldi</button>
</header>

{#if accForm}
  <div class="card form">
    <h2>{oldName ? 'Modifica conto' : 'Nuovo conto'}</h2>
    <label class="field"><span>Nome</span><input bind:value={accForm.name} placeholder="Es. Fineco" /></label>
    <label class="field">
      <span>Saldo iniziale (€)</span>
      <input type="number" inputmode="decimal" step="0.01" bind:value={accForm.initial} />
    </label>
    <label class="field">
      <span>Come lo chiami a voce (separati da virgola)</span>
      <input bind:value={accForm.aliasText} placeholder="Es. conto fineco, fineco bank" />
    </label>
    <p class="muted">Il saldo iniziale è quello del conto prima del primo movimento registrato in Saywise.</p>
    <div class="actions">
      <button class="btn" onclick={() => (accForm = null)}>Annulla</button>
      <button class="btn primary" onclick={submitAccount}>Salva</button>
    </div>
    {#if oldName}<button class="btn danger wide" onclick={removeAccount}>Elimina conto</button>{/if}
  </div>
{:else if metForm}
  <div class="card form">
    <h2>{oldName ? 'Modifica carta' : 'Nuova carta'}</h2>
    <label class="field"><span>Nome</span><input bind:value={metForm.name} placeholder="Es. Credito Intesa" /></label>
    <label class="field">
      <span>Addebitata sul conto</span>
      <select bind:value={metForm.account}>
        {#each app.accounts as a (a.id)}<option value={a.name}>{a.name}</option>{/each}
      </select>
    </label>
    <label class="field">
      <span>Come la chiami a voce (separati da virgola)</span>
      <input bind:value={metForm.aliasText} placeholder="Es. carta di credito intesa, visa" />
    </label>
    <div class="actions">
      <button class="btn" onclick={() => (metForm = null)}>Annulla</button>
      <button class="btn primary" onclick={submitMethod}>Salva</button>
    </div>
    {#if oldName}<button class="btn danger wide" onclick={removeMethod}>Elimina carta</button>{/if}
  </div>
{:else}
  <div class="card total">
    <span class="muted">Totale su tutti i conti</span>
    <strong class="amount" class:neg={total < 0}>{money(total)}</strong>
  </div>

  {#each app.accounts as a (a.id)}
    {@const bal = balances.get(a.name) ?? 0}
    <div class="card account">
      <button class="head" onclick={() => editAccount(a)}>
        <strong>🏦 {a.name}</strong>
        <span class="amount" class:neg={bal < 0}>{money(bal)}</span>
      </button>
      <ul class="cards">
        {#each app.methods.filter((m) => m.account === a.name) as m (m.id)}
          <li><button onclick={() => editMethod(m)}>💳 {m.name}</button></li>
        {/each}
        <li><button class="add" onclick={() => editMethod(null, a.name)}>+ Aggiungi carta</button></li>
      </ul>
    </div>
  {/each}

  <button class="btn wide" onclick={() => editAccount(null)}>+ Nuovo conto</button>
  <p class="muted note">
    I saldi partono dal saldo iniziale di ogni conto (tocca il conto per impostarlo) e si aggiornano con entrate,
    uscite e trasferimenti. Le spese con carta di credito vengono scalate subito dal conto collegato.
  </p>
{/if}

<style>
  header { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 1rem; }
  .tools { margin-right: auto; }
  h2 { margin-top: 0; }
  .total { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 1rem; }
  .total strong { font-size: 1.3rem; }
  .account { margin-bottom: 0.75rem; padding: 0.25rem 1.1rem; }
  .head { all: unset; cursor: pointer; display: flex; justify-content: space-between; width: 100%; padding: 0.75rem 0; }
  .cards { list-style: none; margin: 0; padding: 0 0 0.5rem; border-top: 1px solid var(--border); }
  .cards button { all: unset; cursor: pointer; display: block; width: 100%; padding: 0.5rem 0 0.25rem; font-size: 0.9rem; }
  .cards .add { color: var(--primary); font-weight: 600; }
  .neg { color: var(--danger); }
  .wide { width: 100%; }
  .actions { display: flex; gap: 0.5rem; margin: 0.5rem 0; }
  .actions .btn { flex: 1; }
  .note { margin-top: 1rem; }
</style>
