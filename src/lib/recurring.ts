import type { Flow } from './types';

export type Frequency = 'settimanale' | 'mensile' | 'bimestrale' | 'trimestrale' | 'semestrale' | 'annuale';

export const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: 'settimanale', label: 'Ogni settimana' },
  { value: 'mensile', label: 'Ogni mese' },
  { value: 'bimestrale', label: 'Ogni 2 mesi' },
  { value: 'trimestrale', label: 'Ogni 3 mesi' },
  { value: 'semestrale', label: 'Ogni 6 mesi' },
  { value: 'annuale', label: 'Ogni anno' },
];

const MONTHS: Record<Exclude<Frequency, 'settimanale'>, number> = {
  mensile: 1, bimestrale: 2, trimestrale: 3, semestrale: 6, annuale: 12,
};

export interface Recurring {
  id: string;
  description: string;
  flow: Flow;
  total: number;
  category: string;
  marketName: string;
  payment: string;
  frequency: Frequency;
  start: string; // YYYY-MM-DD: prima scadenza, che fissa anche il giorno (es. ogni 27 del mese)
  end: string | null; // ultima data possibile, inclusa
  last: string | null; // ultima scadenza già registrata
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** n-esima scadenza a partire dall'inizio. Il giorno 31 diventa l'ultimo del mese nei mesi più corti. */
export function nthDate(r: Pick<Recurring, 'start' | 'frequency'>, n: number): string {
  const [y, m, d] = r.start.split('-').map(Number);
  if (r.frequency === 'settimanale') {
    const t = new Date(Date.UTC(y, m - 1, d + 7 * n));
    return t.toISOString().slice(0, 10);
  }
  const total = m - 1 + MONTHS[r.frequency] * n;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return iso(year, month, Math.min(d, lastDay));
}

/** Scadenze non ancora registrate fino a oggi (incluso). */
export function dueDates(r: Recurring, today: string): string[] {
  const out: string[] = [];
  for (let n = 0; n < 2000; n++) {
    const date = nthDate(r, n);
    if (date > today || (r.end && date > r.end)) break;
    if (!r.last || date > r.last) out.push(date);
  }
  return out;
}

/** Prossima scadenza dopo oggi, o null se la ricorrenza è finita. */
export function nextDate(r: Recurring, today: string): string | null {
  for (let n = 0; n < 2000; n++) {
    const date = nthDate(r, n);
    if (r.end && date > r.end) return null;
    if (date > today && (!r.last || date > r.last)) return date;
  }
  return null;
}

/** Id della spesa generata: uguale su ogni dispositivo, così due telefoni non creano doppioni. */
export const occurrenceId = (r: Recurring, date: string) => `${r.id}_${date}`;
