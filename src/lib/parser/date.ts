/** Riconoscimento delle date dette a voce: "ieri", "sabato", "il 3 dicembre", "3/12", "2 giorni fa". */

const WEEKDAYS = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];
const MONTHS = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, n: number): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + n);
  return r;
}

/** Una data nel futuro detta senza anno si riferisce all'anno scorso ("il 28 dicembre" detto a gennaio). */
function pastDate(today: Date, month: number, day: number, year?: number): Date | null {
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  let y = year ?? today.getFullYear();
  let d = new Date(y, month, day);
  if (d.getMonth() !== month) return null;
  if (year === undefined && d > today) d = new Date(--y, month, day);
  return d;
}

/**
 * Cerca una data nel testo (già semplificato: minuscole, senza accenti).
 * Restituisce la data e il testo senza le parole usate.
 */
export function extractDate(text: string, today: Date): { date: string; rest: string; found: boolean } {
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const rules: [RegExp, (m: RegExpMatchArray) => Date | null][] = [
    [/\b(?:l\s?altro\s?ieri|altroieri|avantieri)\b/, () => addDays(base, -2)],
    [/\bieri\b/, () => addDays(base, -1)],
    [/\boggi\b/, () => base],
    [/\b(\d{1,2})\s+giorni\s+fa\b/, (m) => addDays(base, -Number(m[1]))],
    [
      new RegExp(`\\b(?:il\\s+|l\\s)?(\\d{1,2})\\s+(${MONTHS.join('|')})(?:\\s+(\\d{4}))?\\b`),
      (m) => pastDate(base, MONTHS.indexOf(m[2]), Number(m[1]), m[3] ? Number(m[3]) : undefined),
    ],
    [
      /\b(?:il\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/,
      (m) => {
        const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : undefined;
        return pastDate(base, Number(m[2]) - 1, Number(m[1]), y);
      },
    ],
    [
      new RegExp(`\\b(?:(?:lo\\s+)?scors[oa]\\s+)?(${WEEKDAYS.join('|')})(?:\\s+scors[oa])?\\b`),
      (m) => {
        // Il giorno della settimana più recente, oggi compreso.
        const diff = (base.getDay() - WEEKDAYS.indexOf(m[1]) + 7) % 7;
        return addDays(base, -diff);
      },
    ],
  ];

  for (const [re, toDate] of rules) {
    const m = text.match(re);
    if (!m) continue;
    const d = toDate(m);
    if (!d) continue;
    const rest = (text.slice(0, m.index) + ' ' + text.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim();
    return { date: toISODate(d), rest, found: true };
  }
  return { date: toISODate(base), rest: text, found: false };
}
