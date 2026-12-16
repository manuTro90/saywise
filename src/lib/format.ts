import { privacy } from './privacy.svelte';

const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
/** Importo in euro; in modalità privacy mostra solo dei pallini. */
export const money = (n: number) => (privacy.hidden ? '•••• €' : eur.format(n));

export function shortDate(iso: string): string {
  const [y, m, d] = (iso ?? '').split('-').map(Number);
  if (!y || !m || !d) return 'senza data';
  return new Date(y, m - 1, d).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

const UNIT_LABEL = { pz: 'pz', kg: 'kg', l: 'l' } as const;
export function qty(q: number | null, u: keyof typeof UNIT_LABEL | null): string {
  if (q === null || !u) return '';
  return `${q.toLocaleString('it-IT')} ${UNIT_LABEL[u]}`;
}
