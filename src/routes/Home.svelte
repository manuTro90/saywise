<script lang="ts">
  import { onMount } from 'svelte';
  import { app, analyze, toast } from '../lib/store.svelte';
  import { listen, speechSupported, type Listening } from '../lib/speech';
  import { money } from '../lib/format';
  import ExpenseItem from '../lib/ExpenseItem.svelte';
  import EyeToggle from '../lib/EyeToggle.svelte';

  let { autoListen = false }: { autoListen?: boolean } = $props();

  let listening: Listening | null = $state(null);
  let typed = $state('');

  const month = $derived.by(() => {
    const prefix = new Date().toISOString().slice(0, 7);
    const list = app.expenses.filter((e) => e.date.startsWith(prefix));
    const sum = (flow: string) => list.filter((e) => e.flow === flow).reduce((s, e) => s + e.total, 0);
    return { out: sum('uscita'), in: sum('entrata') };
  });

  const openDebts = $derived(app.debts.filter((d) => !d.done));
  const toHave = $derived(openDebts.filter((d) => d.direction === 'avere').reduce((s, d) => s + d.total, 0));
  const toGive = $derived(openDebts.filter((d) => d.direction === 'dare').reduce((s, d) => s + d.total, 0));

  async function toggleMic() {
    if (listening) return listening.stop();
    typed = '';
    try {
      listening = listen((t) => (typed = t));
      const alternatives = await listening.result;
      if (alternatives.length) {
        typed = '';
        analyze(alternatives);
      }
      else toast('Non ho sentito nulla, riprova');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      listening = null;
    }
  }

  function submitText(ev: SubmitEvent) {
    ev.preventDefault();
    if (typed.trim()) analyze([typed]);
  }

  // Dalla scorciatoia "Nuova spesa" Chrome di solito permette di avviare subito il microfono;
  // se lo blocca, basta un tap sul pulsante.
  onMount(() => {
    if (autoListen && speechSupported) void toggleMic();
  });
</script>

<header>
  <h1>Saywise</h1>
  <EyeToggle />
</header>
<div class="card totals">
  <div><span class="muted">Uscite del mese</span><strong>{money(month.out)}</strong></div>
  <div><span class="muted">Entrate</span><strong class="in">{money(month.in)}</strong></div>
  <div><span class="muted">Saldo</span><strong>{money(month.in - month.out)}</strong></div>
</div>

<button class="card debts" onclick={() => (app.route = 'debiti')}>
  <span>🤝 Dare e avere</span>
  <span>
    {#if toHave}<strong class="in">+{money(toHave)}</strong>{/if}
    {#if toGive}<strong class="out">−{money(toGive)}</strong>{/if}
    {#if !openDebts.length}<span class="muted">nessuno in sospeso ›</span>{/if}
  </span>
</button>

<section class="entry">
  <form onsubmit={submitText} class="bar-input">
    <input
      bind:value={typed}
      placeholder={listening ? 'Ti ascolto…' : 'Scrivi o detta: pane 2,10 da Conad'}
      readonly={Boolean(listening)}
    />
    {#if speechSupported}
      <button
        type="button"
        class="icon-btn mic"
        class:on={listening}
        onclick={toggleMic}
        aria-label={listening ? 'Ferma la dettatura' : 'Detta una spesa'}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" />
        </svg>
      </button>
    {/if}
    <button class="btn primary">Vai</button>
  </form>
  <p class="hint">
    {#if listening}
      Parla pure, tocca di nuovo il microfono per fermare
    {:else}
      Es. «Finish 60 pastiglie 11,90 da Esselunga con Revolut»
    {/if}
  </p>
</section>

<h2>Ultime spese</h2>
{#if app.expenses.length}
  <ul class="list card">
    {#each app.expenses.slice(0, 10) as e (e.id)}
      <ExpenseItem {e} />
    {/each}
  </ul>
{:else}
  <p class="muted">Nessuna spesa ancora. Premi il microfono e prova!</p>
{/if}

<style>
  header { display: flex; justify-content: space-between; align-items: center; }
  .totals { display: flex; justify-content: space-between; margin-top: 0.75rem; padding: 0.75rem 1rem; }
  .totals div { display: flex; flex-direction: column; gap: 2px; }
  .totals .in { color: #16a34a; }
  .debts {
    display: flex; justify-content: space-between; align-items: center; width: 100%; margin-top: 0.75rem;
    padding: 0.7rem 1rem; font: inherit; color: inherit; cursor: pointer; text-align: left;
  }
  .debts strong { margin-left: 0.6rem; }
  .debts .in { color: #16a34a; }
  .debts .out { color: var(--danger); }
  .entry { padding: 1.5rem 0 0.25rem; }
  .bar-input { display: flex; gap: 0.5rem; align-items: center; }
  .bar-input input {
    flex: 1; min-width: 0; padding: 0.75rem 0.85rem; border: 1px solid var(--border); border-radius: 12px; background: var(--card);
  }
  .icon-btn {
    flex: 0 0 auto; width: 46px; height: 46px; border-radius: 12px; border: 1px solid var(--border);
    background: var(--card); display: grid; place-items: center; padding: 0;
  }
  .icon-btn svg { width: 24px; height: 24px; }
  .mic svg rect { fill: var(--primary); }
  .mic svg path { stroke: var(--primary); stroke-width: 2; stroke-linecap: round; }
  .mic.on { background: var(--danger); border-color: var(--danger); animation: pulse 1.2s infinite; }
  .mic.on svg rect { fill: #fff; }
  .mic.on svg path { stroke: #fff; }
  @keyframes pulse { 50% { box-shadow: 0 0 0 8px rgb(220 38 38 / 0.2); } }
  .hint { margin: 0.6rem 0 0; font-size: 0.85rem; color: var(--muted); text-align: center; }
</style>
