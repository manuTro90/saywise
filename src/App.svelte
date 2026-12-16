<script lang="ts">
  import { onMount } from 'svelte';
  import { registerSW } from 'virtual:pwa-register';
  import { app, reload, sync } from './lib/store.svelte';
  import { handleRedirect, login, scopeMissing } from './lib/auth';
  import Home from './routes/Home.svelte';
  import Confirm from './routes/Confirm.svelte';
  import History from './routes/History.svelte';
  import Settings from './routes/Settings.svelte';
  import RecurringView from './routes/Recurring.svelte';
  import Accounts from './routes/Accounts.svelte';
  import Debts from './routes/Debts.svelte';
  import EyeToggle from './lib/EyeToggle.svelte';

  let updateSW: ((reload?: boolean) => Promise<void>) | null = $state(null);
  let needRefresh = $state(false);
  let missingScope = $state(scopeMissing());
  const autoListen = new URLSearchParams(location.search).get('azione') === 'voce';

  onMount(() => {
    updateSW = registerSW({ onNeedRefresh: () => (needRefresh = true) });
    window.addEventListener('online', () => void sync());
    void (async () => {
      await handleRedirect();
      missingScope = scopeMissing();
      await reload();
      await sync();
    })();
  });

  const tabs = [
    { id: 'home', label: 'Spese', icon: '🎤' },
    { id: 'storico', label: 'Storico', icon: '📋' },
    { id: 'ricorrenti', label: 'Ricorrenti', icon: '🔁' },
    { id: 'conti', label: 'Conti', icon: '🏦' },
    { id: 'impostazioni', label: 'Altro', icon: '⚙️' },
  ] as const;
</script>

<main>
  {#if needRefresh}
    <div class="banner">
      Nuova versione disponibile
      <button class="btn primary" onclick={() => updateSW?.(true)}>Aggiorna</button>
    </div>
  {/if}

  {#if missingScope}
    <div class="banner">
      Serve il permesso su Google Drive: accedi di nuovo e spunta la casella di Drive.
      <button class="btn primary" onclick={login}>Accedi</button>
    </div>
  {:else if app.pending > 0 && app.syncStatus === 'auth'}
    <div class="banner">
      {app.pending} {app.pending === 1 ? 'modifica' : 'modifiche'} da inviare al foglio
      <button class="btn primary" onclick={login}>Accedi</button>
    </div>
  {/if}

  <!-- Occhio della privacy: in alto a destra in ogni pagina tranne "Altro". Con float il titolo della pagina gli scorre accanto. -->
  {#if app.route !== 'impostazioni'}
    <div class="eye-slot"><EyeToggle /></div>
  {/if}

  {#if app.route === 'home'}
    <Home {autoListen} />
  {:else if app.route === 'conferma'}
    <Confirm />
  {:else if app.route === 'storico'}
    <History />
  {:else if app.route === 'ricorrenti'}
    <RecurringView />
  {:else if app.route === 'conti'}
    <Accounts />
  {:else if app.route === 'debiti'}
    <Debts />
  {:else}
    <Settings />
  {/if}
</main>

{#if app.route !== 'conferma'}
  <nav>
    {#each tabs as t (t.id)}
      <button class:active={app.route === t.id} onclick={() => (app.route = t.id)}>
        <span>{t.icon}</span>{t.label}
      </button>
    {/each}
  </nav>
{/if}

{#if app.toast}
  <div class="toast">{app.toast}</div>
{/if}

<style>
  main { max-width: 560px; margin: 0 auto; padding: 1rem 1rem 6rem; padding-top: max(1rem, env(safe-area-inset-top)); }
  .eye-slot { float: right; margin: 0 0 0.25rem 0.5rem; }
  .banner {
    display: flex; align-items: center; justify-content: space-between; gap: 0.75rem;
    background: var(--warn-bg); border-radius: var(--radius); padding: 0.6rem 0.6rem 0.6rem 1rem; margin-bottom: 1rem; font-size: 0.9rem;
  }
  nav {
    position: fixed; bottom: 0; left: 0; right: 0; display: flex; background: var(--card);
    border-top: 1px solid var(--border); padding-bottom: env(safe-area-inset-bottom);
  }
  nav button {
    flex: 1; border: 0; background: none; padding: 0.6rem 0; display: flex; flex-direction: column;
    align-items: center; gap: 2px; font-size: 0.75rem; color: var(--muted);
  }
  nav button span { font-size: 1.3rem; }
  nav button.active { color: var(--primary); font-weight: 600; }
  .toast {
    position: fixed; bottom: 5.5rem; left: 50%; transform: translateX(-50%); background: var(--text); color: var(--bg);
    padding: 0.6rem 1.1rem; border-radius: 999px; font-size: 0.9rem;
  }
</style>
