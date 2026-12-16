import type { Account, Draft, Flow, Market, Method, Product, Unit } from '../types';
import { BASE_ACCOUNTS, BASE_METHODS, CATEGORIES, GENERIC_DESCRIPTIONS, INCOME_CATEGORIES, INCOME_WORDS, TRANSFER_WORDS } from '../dictionary';
import { wordsToDigits } from './numbers';
import { extractDate } from './date';
import { findBest, simplify } from './fuzzy';

export interface ParseContext {
  markets: Market[];
  products: Product[];
  methods?: Method[];
  accounts?: Account[];
  today?: Date;
}

const MARKET_THRESHOLD = 0.75;
const PRODUCT_THRESHOLD = 0.82;

const PREPOSITIONS = new Set(['da', 'dal', 'dalla', 'dallo', 'al', 'alla', 'allo', 'presso', 'su', 'sul', 'in', 'nel', 'nella', 'all']);

/** Luoghi generici: non sono nomi di market, ma suggeriscono la categoria. */
const PLACE_WORDS: Record<string, string | null> = {
  supermercato: null, negozio: null, market: null, discount: null, ipermercato: null, centro: null, commerciale: null,
  ristorante: 'Ristorazione', pizzeria: 'Ristorazione', trattoria: 'Ristorazione', osteria: 'Ristorazione',
  bar: 'Ristorazione', pub: 'Ristorazione', paninoteca: 'Ristorazione', distributore: 'Trasporti',
};

const FILLER = new Set([
  'ho', 'abbiamo', 'hai', 'speso', 'spesi', 'spendo', 'pagato', 'pagati', 'pagata', 'pago', 'comprato', 'comprati',
  'comprata', 'comprate', 'compro', 'preso', 'presi', 'presa', 'prese', 'acquistato', 'acquistati', 'costato',
  'costati', 'costa', 'costano', 'euro', 'centesimi', 'per', 'di', 'del', 'della', 'dello', 'dei', 'delle', 'degli',
  'il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'una', 'uno', 'e', 'ed', 'a', 'ad', 'in', 'con', 'al', 'alla', 'allo',
  'ai', 'alle', 'all', 'da', 'dal', 'dalla', 'dallo', 'dai', 'presso', 'su', 'sul', 'sulla', 'nel', 'nella', 'poi',
  'totale', 'circa', 'tipo', 'ok', 'allora', 'sono', 'che', 'mi', 'si', 'ci', 'prezzo', 'oggi', 'fatto', 'fatta',
  'ecco', 'quindi', 'anche', 'ancora', 'cioe', 'praticamente', 'pari', 'tot',
  // entrate: il verbo non fa parte della descrizione ("ho ricevuto lo stipendio" → "Stipendio")
  'entrata', 'entrate', 'incassato', 'incassati', 'incasso', 'ricevuto', 'ricevuti', 'guadagnato', 'guadagnati',
  'accredito', 'accreditato', 'accreditati', 'arrivato', 'arrivati', 'hanno', 'dato', 'vinto', 'e', 'mio', 'mia',
]);

/** Parole che accompagnano il metodo di pagamento e vanno tolte con lui ("con la carta Intesa"). */
const PAYMENT_PREFIX = new Set(['con', 'col', 'tramite', 'via', 'in', 'la', 'il', 'carta', 'conto', 'app']);

const EXPENSE_VERBS = /^(?:speso|spesi|comprato|comprati|comprata|acquistato|acquistati)$/;

function detectFlow(words: string[]): Flow {
  if (words.some((w) => TRANSFER_WORDS.test(w))) return 'trasferimento';
  if (words.some((w) => EXPENSE_VERBS.test(w))) return 'uscita';
  return words.some((w) => INCOME_WORDS.includes(w)) ? 'entrata' : 'uscita';
}

function incomeCategory(text: string): string {
  const padded = ` ${text} `;
  for (const c of INCOME_CATEGORIES) if (c.keywords.some((k) => padded.includes(` ${k} `))) return c.name;
  return 'Altre entrate';
}

type PayItem = { method: Method } | { account: Account };

/**
 * Carta o metodo di pagamento. Si può nominare la carta ("bancomat Intesa") o solo il conto ("Intesa"):
 * in quel caso, se il conto ha più carte, si propone la prima e il campo resta da confermare.
 */
function findPayment(words: string[], methods: Method[], accounts: Account[]) {
  const candidates = [
    ...methods.map((m) => ({ item: { method: m } as PayItem, names: [m.name, ...m.aliases] })),
    ...accounts.map((a) => ({ item: { account: a } as PayItem, names: [a.name, ...a.aliases] })),
  ];
  const match = findBest(words, candidates, 0.8, 4);
  if (!match) return { payment: null, words };
  let method: Method | undefined;
  let confidence = match.score;
  if ('method' in match.item) method = match.item.method;
  else {
    const name = match.item.account.name;
    const own = methods.filter((m) => m.account === name);
    method = own[0];
    if (own.length !== 1) confidence = 0.5;
  }
  if (!method) return { payment: null, words };
  let start = match.start;
  while (start > 0 && PAYMENT_PREFIX.has(words[start - 1])) start--;
  return {
    payment: { name: method.name, span: words.slice(match.start, match.end).join(' '), confidence },
    words: [...words.slice(0, start), ...words.slice(match.end)],
  };
}

const FROM_WORDS = new Set(['da', 'dal', 'dalla', 'dallo', 'dall']);
const TO_WORDS = new Set(['a', 'al', 'alla', 'allo', 'all', 'su', 'sul', 'sulla', 'verso', 'in', 'nel', 'nella']);

/** Trasferimento: conto di partenza e di arrivo ("da Intesa a Revolut", "prelevato da Intesa", "ricaricato Revolut da BBVA"). */
function parseTransfer(words: string[], raw: string, date: string, ctx: ParseContext): Draft {
  const accounts = ctx.accounts ?? BASE_ACCOUNTS;
  const methods = ctx.methods ?? BASE_METHODS;
  // Una carta nominata vale come il suo conto ("dalla carta Revolut").
  const candidates = [
    ...accounts.map((a) => ({ item: a.name, names: [a.name, ...a.aliases] })),
    ...methods.map((m) => ({ item: m.account, names: [m.name, ...m.aliases] })),
  ];
  let rest = [...words];
  const found: { name: string; role: 'from' | 'to' | null; score: number }[] = [];
  for (let i = 0; i < 2; i++) {
    const m = findBest(rest, candidates, 0.8, 4);
    if (!m) break;
    const prev = rest[m.start - 1] ?? '';
    const role = FROM_WORDS.has(prev) ? 'from' : TO_WORDS.has(prev) ? 'to' : null;
    found.push({ name: m.item, role, score: m.score });
    rest = [...rest.slice(0, role ? m.start - 1 : m.start), ...rest.slice(m.end)];
  }
  found.sort((a, b) => (a.role === 'from' ? -1 : 0) - (b.role === 'from' ? -1 : 0));

  const has = (re: RegExp) => words.some((w) => re.test(w));
  const cash = accounts.find((a) => simplify(a.name) === 'contanti')?.name ?? null;
  let from = found.find((f) => f.role === 'from')?.name ?? null;
  let to = found.find((f) => f.role === 'to')?.name ?? null;
  const loose = found.filter((f) => !f.role).map((f) => f.name);
  let description = 'Trasferimento';

  if (has(/^preliev|^prelev/)) {
    description = 'Prelievo';
    from ??= loose.shift() ?? null;
    to ??= cash;
  } else if (has(/^versa/)) {
    description = 'Versamento';
    to ??= loose.shift() ?? null;
    from ??= cash;
  } else if (has(/^ricaric/)) {
    // "ricaricato Revolut da BBVA": il conto nominato senza "da" è quello ricaricato.
    description = 'Ricarica';
    to ??= loose.shift() ?? null;
    from ??= loose.shift() ?? null;
  } else {
    from ??= loose.shift() ?? null;
    to ??= loose.shift() ?? null;
  }

  const price = extractPrice(rest);
  return {
    date, raw, flow: 'trasferimento', market: null, payment: null, account: from, toAccount: to,
    product: { id: null, name: description, span: '', confidence: 1 },
    category: 'Trasferimento', quantity: null, unit: null, kind: 'scontrino',
    total: price.total, priceConfidence: from && to ? price.confidence : Math.min(price.confidence, 0.5),
  };
}


const UNIT_WORDS: [RegExp, Unit, number][] = [
  [/^(?:kg|chili|chilo|chilogrammi|chilogrammo|kili|kilo)$/, 'kg', 1],
  [/^(?:g|gr|grammi|grammo)$/, 'kg', 0.001],
  [/^(?:etti|etto|hg)$/, 'kg', 0.1],
  [/^(?:l|lt|litri|litro)$/, 'l', 1],
  [/^(?:ml|millilitri)$/, 'l', 0.001],
  [/^(?:cl|centilitri)$/, 'l', 0.01],
  [
    /^(?:pz|pezzi|pezzo|pastiglie|pastiglia|capsule|capsula|cialde|cialda|rotoli|rotolo|bottiglie|bottiglia|confezioni|confezione|pacchi|pacco|vasetti|vasetto|lattine|lattina|buste|busta|scatole|scatola|scatolette|tabs|lavaggi|bustine|uova)$/,
    'pz',
    1,
  ],
];

function unitOf(word: string): [Unit, number] | null {
  for (const [re, unit, factor] of UNIT_WORDS) if (re.test(word)) return [unit, factor];
  return null;
}

const isNumber = (w: string) => /^\d+(?:\.\d+)?$/.test(w);

const round = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Minuscole, senza accenti, decimali con il punto, "€" → "euro", numeri in cifre. */
export function normalize(raw: string): string {
  let t = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  t = t.replace(/€/g, ' euro ').replace(/\beur\b/g, 'euro');
  t = t.replace(/(\d)\s*,\s*(\d)/g, '$1.$2'); // 11,90 → 11.90
  t = t.replace(/(\d)\s*(euro|kg|g|gr|l|ml|cl|pz)\b/g, '$1 $2'); // 11.90euro → 11.90 euro
  t = t.replace(/\bx\s?(\d+)\b/g, '$1 pz'); // x6 → 6 pz
  t = t.replace(/(?<!\d)\.|\.(?!\d)/g, ' '); // punti che non sono decimali
  t = t.replace(/[,;]/g, ' , ');
  t = t.replace(/[^a-z0-9.,/ ]+/g, ' ');
  t = wordsToDigits(t);
  return t.replace(/\s+/g, ' ').trim();
}

interface Segment {
  words: string[];
}

export function extractPrice(words: string[]): { total: number | null; confidence: number; words: string[] } {
  const w = [...words];
  const take = (start: number, len: number, value: number, confidence: number) => {
    w.splice(start, len);
    return { total: round(value, 2), confidence, words: w };
  };

  // "11.90 euro", "11 euro e 90", "11 euro 90 centesimi"
  for (let i = 0; i < w.length - 1; i++) {
    if (!isNumber(w[i]) || w[i + 1] !== 'euro') continue;
    let len = 2;
    let value = Number(w[i]);
    let j = i + 2;
    if (w[j] === 'e') j++;
    if (Number.isInteger(value) && w[j] && /^\d{1,2}$/.test(w[j]) && !unitOf(w[j + 1] ?? '')) {
      value += Number(w[j]) / 100;
      len = j - i + 1;
      if (w[j + 1] === 'centesimi') len++;
    }
    return take(i, len, value, 0.95);
  }
  // "ho speso 32", "pagato 11.90"
  for (let i = 0; i < w.length - 1; i++) {
    if (/^(?:speso|spesi|pagato|pagati|costato|costa|costano|prezzo|totale)$/.test(w[i]) && isNumber(w[i + 1]) && !unitOf(w[i + 2] ?? '')) {
      return take(i + 1, 1, Number(w[i + 1]), 0.9);
    }
  }
  // "11 e 90" (senza la parola euro)
  for (let i = 0; i < w.length - 2; i++) {
    if (/^\d+$/.test(w[i]) && w[i + 1] === 'e' && /^\d{2}$/.test(w[i + 2]) && !unitOf(w[i + 3] ?? '')) {
      return take(i, 3, Number(w[i]) + Number(w[i + 2]) / 100, 0.8);
    }
  }
  // Ultimo numero non seguito da un'unità: meglio se decimale.
  let candidate = -1;
  for (let i = w.length - 1; i >= 0; i--) {
    if (!isNumber(w[i]) || unitOf(w[i + 1] ?? '')) continue;
    if (w[i].includes('.')) {
      candidate = i;
      break;
    }
    if (candidate === -1) candidate = i;
  }
  if (candidate !== -1) return take(candidate, 1, Number(w[candidate]), w[candidate].includes('.') ? 0.7 : 0.5);
  return { total: null, confidence: 0, words: w };
}

function extractQuantity(words: string[]): { quantity: number | null; unit: Unit | null; words: string[] } {
  const w = [...words];
  for (let i = 0; i < w.length - 1; i++) {
    if (!isNumber(w[i])) continue;
    const u = unitOf(w[i + 1]);
    if (!u) continue;
    const quantity = round(Number(w[i]) * u[1]);
    // "6 uova": la parola è anche il prodotto, quindi la lascio nel testo.
    w.splice(i, w[i + 1] === 'uova' ? 1 : 2);
    return { quantity, unit: u[0], words: w };
  }
  // Un numero intero rimasto da solo è un numero di pezzi: "latte 2 1.29".
  const i = w.findIndex((x) => /^\d{1,3}$/.test(x));
  if (i !== -1) {
    const quantity = Number(w[i]);
    w.splice(i, 1);
    if (quantity > 0) return { quantity, unit: 'pz', words: w };
  }
  return { quantity: null, unit: null, words: w };
}

function categoryFromKeywords(text: string): string | null {
  const padded = ` ${text} `;
  let best: { name: string; len: number } | null = null;
  for (const c of CATEGORIES) {
    for (const k of c.keywords) {
      if (padded.includes(` ${k} `) && (!best || k.length > best.len)) best = { name: c.name, len: k.length };
    }
  }
  return best?.name ?? null;
}

function findMarket(words: string[], markets: Market[]) {
  const candidates = markets.map((m) => ({ item: m, names: [m.name, ...m.aliases] }));
  const match = findBest(words, candidates, MARKET_THRESHOLD, 3);
  if (match) {
    // Se è preceduto da una preposizione ("da Lidl"), tolgo anche quella.
    const start = match.start > 0 && PREPOSITIONS.has(words[match.start - 1]) ? match.start - 1 : match.start;
    return {
      market: { id: match.item.id, name: match.item.name, span: words.slice(match.start, match.end).join(' '), confidence: match.score },
      words: [...words.slice(0, start), ...words.slice(match.end)],
    };
  }
  // Market sconosciuto: il nome dopo "da", "al", "presso"... ("da Mario").
  for (let i = 0; i < words.length - 1; i++) {
    if (!PREPOSITIONS.has(words[i])) continue;
    const name: string[] = [];
    for (let j = i + 1; j < words.length && name.length < 2; j++) {
      const x = words[j];
      if (isNumber(x) || x === ',' || FILLER.has(x) || x in PLACE_WORDS || unitOf(x)) break;
      name.push(x);
    }
    if (!name.length) continue;
    const span = name.join(' ');
    return {
      market: { id: null, name: span.split(' ').map(capitalize).join(' '), span, confidence: 0.4 },
      words: [...words.slice(0, i), ...words.slice(i + 1 + name.length)],
    };
  }
  return { market: null, words };
}

function splitSegments(words: string[]): Segment[] {
  const segments: Segment[] = [{ words: [] }];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const isSep = w === ',' || w === 'poi' || (w === 'e' && words[i + 1] === 'poi');
    if (isSep) {
      if (segments[segments.length - 1].words.length) segments.push({ words: [] });
      if (w === 'e') i++;
      continue;
    }
    segments[segments.length - 1].words.push(w);
  }
  const withPrice = segments.filter((s) => s.words.some((x, i) => isNumber(x) && !unitOf(s.words[i + 1] ?? '')));
  // Più prodotti solo se ogni pezzo con contenuto ha il suo prezzo; altrimenti è una frase sola.
  if (withPrice.length > 1 && withPrice.length === segments.filter((s) => s.words.length).length) return withPrice;
  return [{ words: words.filter((w) => w !== ',') }];
}

function parseSegment(
  seg: Segment,
  ctx: ParseContext,
  common: { date: string; market: Draft['market']; raw: string; payment: Draft['payment']; flow: Flow },
): Draft {
  const price = extractPrice(seg.words);
  const base = { date: common.date, market: common.market, raw: common.raw, payment: common.payment, flow: common.flow, account: null, toAccount: null };

  if (common.flow === 'entrata') {
    // Le entrate non hanno prodotti né quantità: solo descrizione, fonte e categoria.
    const text = price.words.filter((w) => !FILLER.has(w) && !isNumber(w) && !(w in PLACE_WORDS)).join(' ');
    return {
      ...base,
      product: { id: null, name: text ? capitalize(text) : 'Entrata', span: '', confidence: 1 },
      category: incomeCategory(text),
      quantity: null,
      unit: null,
      total: price.total,
      priceConfidence: price.confidence,
      kind: 'scontrino',
    };
  }

  const qty = extractQuantity(price.words);

  let placeCategory: string | null = null;
  const content = qty.words.filter((w) => {
    if (w in PLACE_WORDS) {
      placeCategory ??= PLACE_WORDS[w];
      return false;
    }
    return !FILLER.has(w) && !isNumber(w);
  });
  const text = content.join(' ');

  let product: Draft['product'] = null;
  let category: string | null = null;
  let unit = qty.unit;

  if (content.length) {
    const candidates = ctx.products.map((p) => ({ item: p, names: [p.name, ...p.aliases] }));
    const match = findBest(content, candidates, PRODUCT_THRESHOLD);
    if (match && match.end - match.start === content.length) {
      product = { id: match.item.id, name: match.item.name, span: text, confidence: match.score };
      category = match.item.category;
    } else if (match) {
      // Prodotto simile ma con parole in più ("latte di soia"): nuovo prodotto, stessa categoria.
      product = { id: null, name: capitalize(text), span: text, confidence: 0.5 };
      category = match.item.category;
    } else {
      product = { id: null, name: capitalize(text), span: text, confidence: 0.4 };
    }
    const known = match ? ctx.products.find((p) => p.id === match.item.id) : null;
    if (unit === 'pz' && known && known.unit !== 'pz' && qty.quantity !== null) {
      // "2 latte" quando il latte si misura in litri: lascio i pezzi, sarà l'utente a correggere.
      unit = 'pz';
    }
  }

  category ??= categoryFromKeywords(text) ?? placeCategory;
  if (!category && common.market) {
    const m = ctx.markets.find((x) => x.id === common.market!.id);
    if (m && (m.type === 'supermercato' || m.type === 'discount')) category = 'Alimentari';
  }
  category ??= 'Altro';

  const generic = !content.length || GENERIC_DESCRIPTIONS.has(simplify(text));
  const kind = generic && qty.quantity === null ? 'scontrino' : 'prodotto';
  if (!product) product = { id: null, name: 'Spesa', span: '', confidence: 1 };
  if (kind === 'scontrino' && product.id) {
    // Un totale non è un prodotto da confrontare: tengo solo la descrizione.
    product = { ...product, id: null };
  }

  return {
    ...base,
    product,
    category,
    quantity: kind === 'prodotto' ? qty.quantity : null,
    unit: kind === 'prodotto' ? unit : null,
    total: price.total,
    priceConfidence: price.confidence,
    kind,
  };
}

/** Trasforma una frase detta a voce in una o più spese da confermare. */
export function parse(raw: string, ctx: ParseContext): Draft[] {
  const today = ctx.today ?? new Date();
  const normalized = normalize(raw);
  const { date, rest } = extractDate(normalized, today);
  const all = rest.split(' ').filter(Boolean);
  const flow = detectFlow(all);
  if (flow === 'trasferimento') return [parseTransfer(all, raw.trim(), date, ctx)];
  const { payment, words } = findPayment(all, ctx.methods ?? BASE_METHODS, ctx.accounts ?? BASE_ACCOUNTS);
  const found = findMarket(words, ctx.markets);
  // Per un'entrata il "market" è la fonte (es. "da Mario"), non un negozio del dizionario.
  const market = flow === 'entrata' && found.market?.id ? { ...found.market, id: null } : found.market;
  const segments = flow === 'entrata' ? [{ words: found.words.filter((w) => w !== ',') }] : splitSegments(found.words);
  return segments.map((s) => parseSegment(s, ctx, { date, market, raw: raw.trim(), payment, flow }));
}

/** Punteggio complessivo, per scegliere la migliore tra le alternative del riconoscimento vocale. */
export function scoreDrafts(drafts: Draft[]): number {
  if (!drafts.length) return 0;
  return (
    drafts.reduce(
      (sum, d) =>
        sum +
        (d.total !== null ? d.priceConfidence : 0) +
        (d.market?.confidence ?? 0) +
        (d.product?.confidence ?? 0),
      0,
    ) / drafts.length
  );
}

export function unitPrice(total: number, quantity: number | null): number | null {
  if (!quantity || quantity <= 0) return null;
  return round(total / quantity, 4);
}
