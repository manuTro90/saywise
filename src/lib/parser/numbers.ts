/** Conversione dei numeri italiani scritti a lettere ("trentadue", "duemilacinquecento") in cifre. */

const UNITS: Record<string, number> = {
  zero: 0, uno: 1, una: 1, un: 1, due: 2, tre: 3, 'tré': 3, quattro: 4, cinque: 5, sei: 6,
  sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14,
  quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19,
};

// Le decine perdono la vocale finale davanti a "uno" e "otto" (ventuno, trentotto).
const TENS: [string, number][] = [
  ['venti', 20], ['vent', 20], ['trenta', 30], ['trent', 30], ['quaranta', 40], ['quarant', 40],
  ['cinquanta', 50], ['cinquant', 50], ['sessanta', 60], ['sessant', 60], ['settanta', 70],
  ['settant', 70], ['ottanta', 80], ['ottant', 80], ['novanta', 90], ['novant', 90],
];

function below100(w: string): number | null {
  if (w === '') return 0;
  if (w in UNITS) return UNITS[w];
  for (const [prefix, value] of TENS) {
    if (w.startsWith(prefix)) {
      const rest = w.slice(prefix.length);
      if (rest === '') return value;
      if (rest in UNITS && UNITS[rest] < 10 && UNITS[rest] > 0) return value + UNITS[rest];
    }
  }
  return null;
}

function below1000(w: string): number | null {
  const i = w.indexOf('cento');
  if (i === -1) return below100(w);
  const left = w.slice(0, i);
  const right = w.slice(i + 5);
  const hundreds = left === '' ? 1 : below100(left);
  // "centottanta", "centotto": la "o" di "ottanta"/"otto" è finita dentro "cento".
  const rest = below100(right.startsWith('tt') ? 'o' + right : right);
  if (hundreds === null || hundreds > 9 || rest === null) return null;
  return hundreds * 100 + rest;
}

/** Converte una singola parola numerica italiana. Restituisce null se non è un numero. */
export function wordToNumber(word: string): number | null {
  const w = word.toLowerCase();
  if (w === 'mille') return 1000;
  if (w.startsWith('mille')) {
    const rest = below1000(w.slice(5));
    return rest === null ? null : 1000 + rest;
  }
  const i = w.indexOf('mila');
  if (i > 0) {
    const thousands = below1000(w.slice(0, i));
    const rest = below1000(w.slice(i + 4));
    if (thousands === null || rest === null) return null;
    return thousands * 1000 + rest;
  }
  return below1000(w);
}

/**
 * Sostituisce nel testo le parole numeriche con cifre e gestisce "virgola" e "e mezzo":
 * "dodici virgola novanta" → "12.90", "un chilo e mezzo" → "1.5 chilo".
 */
export function wordsToDigits(text: string): string {
  let out = text.replace(/[a-zàèéìòù]+/g, (w) => {
    // "un", "una", "uno" restano articoli se non seguiti da un'unità o da "euro": li tratto dopo.
    if (w === 'un' || w === 'una' || w === 'uno') return w;
    const n = wordToNumber(w);
    return n === null ? w : String(n);
  });

  // Articolo usato come numero: "un chilo", "una confezione", "un euro".
  out = out.replace(
    /\b(?:un|una|uno)\s+(?=(?:chilo|chilogrammo|kg|litro|etto|euro|confezione|pacco|bottiglia|rotolo|vasetto|busta|pezzo|lattina|scatola|kilo)\b)/g,
    '1 ',
  );
  out = out.replace(/\bmezzo\s+(chilo|kg|litro|kilo)\b/g, '0.5 $1');

  // "12 virgola 90" → "12.90"
  out = out.replace(/(\d+)\s+virgola\s+(\d+)/g, '$1.$2');
  // "1 chilo e mezzo" / "2 e mezzo"
  out = out.replace(/(\d+)\s+(chili|chilo|kg|litri|litro|kilo)\s+e\s+mezzo\b/g, (_, n, u) => `${Number(n) + 0.5} ${u}`);
  out = out.replace(/(\d+)\s+e\s+mezzo\b/g, (_, n) => `${Number(n) + 0.5}`);
  return out;
}
