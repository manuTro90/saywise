const eur = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
export const money = (n: number) => eur.format(n);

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
