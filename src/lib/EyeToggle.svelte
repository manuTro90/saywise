<script lang="ts">
  import { privacy, toggleHidden } from './privacy.svelte';
</script>

<button class="eye" onclick={toggleHidden} aria-label={privacy.hidden ? 'Mostra importi' : 'Nascondi importi'} title={privacy.hidden ? 'Mostra importi' : 'Nascondi importi'}>
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
    {#if privacy.hidden}<line x1="3" y1="3" x2="21" y2="21" />{/if}
  </svg>
</button>

<style>
  .eye { border: 0; background: none; padding: 6px; border-radius: 10px; color: var(--muted); display: grid; place-items: center; }
  .eye:active { background: var(--border); }
  svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
</style>
