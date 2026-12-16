<script lang="ts">
  import { app, reload, sync, toast } from '../lib/store.svelte';
  import { authConfigured, login, logout } from '../lib/auth';
  import { forgetSpreadsheet, sheetUrl } from '../lib/sheets';
  import { db } from '../lib/db';

  const url = $derived(app.loggedIn || app.syncStatus ? sheetUrl() : null);
  const status: Record<string, string> = {
    ok: 'Sincronizzato ✓',
    auth: 'Accesso necessario',
    offline: 'Offline: le spese partiranno appena torna la rete',
    error: 'Errore di sincronizzazione, riprova',
  };

  async function syncNow() {
    const r = await sync();
    if (r === 'auth') login();
    else toast(status[r]);
  }

  async function disconnect() {
    if (app.pending && !confirm(`Ci sono ${app.pending} modifiche non ancora inviate al foglio. Uscire comunque?`)) return;
    await logout();
    forgetSpreadsheet();
    await db.delete();
    location.reload();
  }
</script>

<h1>Impostazioni</h1>

<h2>Account Google</h2>
<div class="card">
  {#if !authConfigured}
    <p class="muted">Manca il Client ID di Google (VITE_GOOGLE_CLIENT_ID): segui la guida nel README.</p>
  {:else if app.email}
    <p>Collegato come <strong>{app.email}</strong></p>
    <p class="muted">{app.syncing ? 'Sincronizzazione…' : app.syncStatus ? status[app.syncStatus] : ''}</p>
    {#if app.pending}<p class="muted">{app.pending} modifiche in attesa di invio</p>{/if}
    <div class="row">
      <button class="btn primary" onclick={syncNow} disabled={app.syncing}>Sincronizza ora</button>
      <button class="btn" onclick={disconnect}>Esci</button>
    </div>
  {:else}
    <p class="muted">
      Accedi con Google: l'app crea un foglio «Saywise» nel tuo Drive e può vedere solo quel file.
    </p>
    <button class="btn primary" onclick={login}>Accedi con Google</button>
  {/if}
</div>

{#if url}
  <h2>Foglio Google</h2>
  <div class="card">
    <a href={url} target="_blank" rel="noopener">Apri «Saywise» in Google Sheets ↗</a>
  </div>
{/if}

<h2>Promemoria</h2>
<div class="card">
  <button class="btn" style="width: 100%" onclick={() => (app.route = 'debiti')}>🤝 Dare e avere</button>
</div>

<h2>Market</h2>
<div class="card">
  <p class="muted">
    {app.markets.length} market conosciuti. Quando correggi un market o un prodotto nella schermata di conferma,
    l'app impara come lo chiami e la volta dopo lo riconosce da sola.
  </p>
  <button class="btn" onclick={reload}>Ricarica dizionario</button>
</div>

<p class="muted version">Saywise · v{__APP_VERSION__}</p>

<style>
  .card p { margin-top: 0; }
  .version { text-align: center; margin-top: 2rem; }
  a { color: var(--primary); font-weight: 600; }
</style>
