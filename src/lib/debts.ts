import { extractPrice, normalize } from './parser/parse';
import { extractDate } from './parser/date';

/** "dare": soldi che devo restituire; "avere": soldi che qualcuno deve a me. */
export type DebtDirection = 'dare' | 'avere';

export interface Debt {
  id: string;
  direction: DebtDirection;
  person: string;
  total: number;
  description: string;
  date: string; // YYYY-MM-DD
  due: string | null; // scadenza facoltativa
  done: boolean;
  doneDate: string | null;
}

const capitalize = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

// Parole che chiudono il nome della persona ("a Marco per la cena" → "Marco").
const STOP = new Set(['per', 'di', 'euro', 'entro', 'da', 'a', 'ad', 'e', 'che', 'il', 'la', 'lo', 'oggi', 'ieri', 'domani', 'mi', 'ha', 'hanno']);

function personAfter(words: string[], index: number): string {
  const name: string[] = [];
  for (let i = index; i < words.length && name.length < 3; i++) {
    if (STOP.has(words[i]) || /^\d/.test(words[i])) break;
    name.push(words[i]);
  }
  return capitalize(name.join(' '));
}

function personBefore(words: string[], index: number): string {
  const name: string[] = [];
  for (let i = index - 1; i >= 0 && name.length < 3; i--) {
    if (STOP.has(words[i]) || /^\d/.test(words[i]) || /^(?:ho|che|devo)$/.test(words[i])) break;
    name.unshift(words[i]);
  }
  return capitalize(name.join(' '));
}

/**
 * Riconosce un promemoria di dare/avere in una frase detta a voce. Restituisce null se la frase è una spesa normale.
 * Esempi: "devo dare 20 euro a Marco per la cena", "Luca mi deve 15 euro", "ho prestato 50 euro a Giulia",
 * "devo avere 30 euro da Sara", "Paolo mi ha prestato 10 euro".
 */
export function parseDebt(raw: string, today = new Date()): Omit<Debt, 'id' | 'done' | 'doneDate' | 'due'> | null {
  const { date, rest } = extractDate(normalize(raw), today);
  const words = rest.split(' ').filter((w) => w && w !== ',');
  const text = ` ${words.join(' ')} `;
  const at = (re: RegExp) => {
    const m = text.match(re);
    if (!m) return -1;
    return text.slice(0, m.index).trim().split(' ').filter(Boolean).length;
  };

  let direction: DebtDirection | null = null;
  let person = '';

  let i: number;
  if ((i = at(/ (?:mi deve|mi devono|mi doveva) /)) !== -1) {
    // "Luca mi deve 15 euro"
    direction = 'avere';
    person = personBefore(words, i);
  } else if ((i = at(/ (?:mi ha prestato|mi hanno prestato|mi ha anticipato|mi ha pagato) /)) !== -1) {
    // "Paolo mi ha prestato 10 euro": ora li devo restituire
    direction = 'dare';
    person = personBefore(words, i);
  } else if (at(/ (?:ho prestato|ho anticipato|gli ho prestato|le ho prestato) /) !== -1 || at(/ devo (?:avere|ricevere|riavere) /) !== -1) {
    direction = 'avere';
  } else if (at(/ devo (?:dare|restituire|ridare|rendere) /) !== -1 || at(/ devo \d+(?:\.\d+)? euro (?:a|ad) /) !== -1) {
    direction = 'dare';
  }
  if (!direction) return null;

  if (!person) {
    // Il nome segue "a" (dare/prestare a qualcuno) oppure "da" (avere da qualcuno).
    const prep = direction === 'avere' && at(/ devo (?:avere|ricevere|riavere) /) !== -1 ? ['da', 'dal', 'dalla'] : ['a', 'ad', 'al', 'alla'];
    const p = words.findIndex((w) => prep.includes(w));
    if (p !== -1) person = personAfter(words, p + 1);
  }

  const price = extractPrice(words);
  const per = price.words.indexOf('per');
  const description = per !== -1 ? price.words.slice(per + 1).join(' ') : '';
  return {
    direction,
    person,
    total: price.total ?? 0,
    description: description ? description.charAt(0).toUpperCase() + description.slice(1) : '',
    date,
  };
}
