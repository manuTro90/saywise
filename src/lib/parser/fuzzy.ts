/** Normalizza per i confronti: minuscole, senza accenti, solo lettere/cifre/spazi. */
export function simplify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Somiglianza tra 0 e 1. Confronta anche le versioni senza spazi, così
 * il riconoscimento vocale che spezza le parole ("lì del" per "Lidl") viene perdonato.
 */
export function similarity(a: string, b: string): number {
  const x = simplify(a);
  const y = simplify(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const score = (p: string, q: string) => 1 - levenshtein(p, q) / Math.max(p.length, q.length);
  const best = Math.max(score(x, y), score(x.replace(/ /g, ''), y.replace(/ /g, '')));
  // Le parole molto corte danno falsi positivi: "md" contro "me" non deve valere 0.5.
  const minLen = Math.min(x.length, y.length);
  if (minLen <= 3) return best === 1 ? 1 : 0;
  if (minLen <= 5) return best >= 0.8 ? best : 0;
  return best;
}

export interface Candidate<T> {
  item: T;
  names: string[];
}

export interface Match<T> {
  item: T;
  score: number;
  start: number; // indice della prima parola
  end: number; // indice dopo l'ultima parola
}

/**
 * Cerca il candidato migliore tra tutti i gruppi di 1..maxWords parole consecutive del testo.
 * A parità di punteggio preferisce i gruppi più lunghi ("pastiglie finish" batte "finish").
 */
export function findBest<T>(
  words: string[],
  candidates: Candidate<T>[],
  threshold: number,
  maxWords = 4,
): Match<T> | null {
  let best: Match<T> | null = null;
  for (let start = 0; start < words.length; start++) {
    for (let len = 1; len <= maxWords && start + len <= words.length; len++) {
      const phrase = words.slice(start, start + len).join(' ');
      for (const c of candidates) {
        for (const name of c.names) {
          const s = similarity(phrase, name);
          if (s < threshold) continue;
          const better =
            !best ||
            s > best.score + 0.001 ||
            (Math.abs(s - best.score) <= 0.001 && len > best.end - best.start);
          if (better) best = { item: c.item, score: s, start, end: start + len };
        }
      }
    }
  }
  return best;
}
