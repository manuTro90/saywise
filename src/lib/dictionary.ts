import type { Account, Market, Method, Product } from './types';

/** Categorie e parole chiave che le fanno riconoscere quando il prodotto non è nel dizionario. */
export const CATEGORIES: { name: string; keywords: string[] }[] = [
  { name: 'Alimentari', keywords: ['spesa', 'spesa settimanale', 'alimentari', 'frutta', 'verdura', 'carne', 'pesce', 'formaggio', 'salumi', 'surgelati', 'bevande', 'vino', 'birra'] },
  { name: 'Casa e pulizia', keywords: ['detersivo', 'pulizia', 'pulizie', 'casa', 'lavastoviglie', 'lavatrice', 'sgrassatore', 'candeggina', 'spugne', 'lampadina', 'pile'] },
  { name: 'Igiene e cura persona', keywords: ['shampoo', 'bagnoschiuma', 'sapone', 'dentifricio', 'spazzolino', 'deodorante', 'crema', 'trucco', 'rasoio', 'assorbenti', 'pannolini'] },
  { name: 'Ristorazione', keywords: ['cena', 'pranzo', 'colazione', 'aperitivo', 'ristorante', 'pizzeria', 'bar', 'caffè al bar', 'sushi', 'kebab', 'gelato', 'asporto', 'delivery'] },
  { name: 'Trasporti', keywords: ['benzina', 'gasolio', 'diesel', 'carburante', 'pieno', 'autostrada', 'pedaggio', 'parcheggio', 'treno', 'biglietto', 'autobus', 'metro', 'taxi', 'meccanico', 'bollo'] },
  { name: 'Salute', keywords: ['farmacia', 'farmaco', 'farmaci', 'medicine', 'visita', 'dentista', 'ticket', 'analisi', 'oculista', 'occhiali'] },
  { name: 'Abbigliamento', keywords: ['vestiti', 'maglietta', 'pantaloni', 'scarpe', 'giacca', 'felpa', 'calze', 'abbigliamento'] },
  { name: 'Svago', keywords: ['cinema', 'teatro', 'concerto', 'libro', 'libri', 'videogioco', 'abbonamento', 'netflix', 'spotify', 'palestra', 'regalo', 'viaggio', 'hotel'] },
  { name: 'Bollette', keywords: ['bolletta', 'luce', 'gas', 'internet', 'telefono', 'ricarica', 'affitto', 'condominio', 'acqua di casa'] },
  { name: 'Animali', keywords: ['crocchette', 'veterinario', 'lettiera', 'cane', 'gatto', 'animali'] },
  { name: 'Altro', keywords: [] },
];

export const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);

/** Categorie delle entrate, con le parole che le fanno riconoscere. */
export const INCOME_CATEGORIES: { name: string; keywords: string[] }[] = [
  { name: 'Stipendio', keywords: ['stipendio', 'busta paga', 'tredicesima', 'quattordicesima', 'pensione'] },
  { name: 'Rimborsi', keywords: ['rimborso', 'rimborsato', 'restituito', 'ridato', 'reso'] },
  { name: 'Vendite', keywords: ['venduto', 'venduta', 'vendita', 'vinted', 'subito'] },
  { name: 'Regali', keywords: ['regalo', 'regalato', 'mancia'] },
  { name: 'Altre entrate', keywords: [] },
];
export const INCOME_CATEGORY_NAMES = INCOME_CATEGORIES.map((c) => c.name);

/** Parole che indicano un'entrata invece di una spesa. */
export const INCOME_WORDS = [
  'entrata', 'entrate', 'incassato', 'incassati', 'incasso', 'ricevuto', 'ricevuti', 'guadagnato', 'guadagnati',
  'accredito', 'accreditato', 'accreditati', 'stipendio', 'rimborso', 'rimborsato',
  'venduto', 'venduta', 'vinto', 'restituito', 'ridato', 'pensione', 'tredicesima',
];

const acc = (name: string, aliases: string[]): Account => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, aliases, initial: 0 });
const met = (name: string, account: string, aliases: string[]): Method => ({ id: name.toLowerCase().replace(/\W+/g, '-'), name, account, aliases });

/** Conti e carte iniziali: modificabili dall'utente, poi vivono nel foglio "Conti". */
export const BASE_ACCOUNTS: Account[] = [
  acc('Intesa Sanpaolo', ['intesa', 'intesa san paolo', 'banca intesa', 'conto intesa']),
  acc('Webank', ['we bank', 'web bank', 'webbank', 'conto webank']),
  acc('BBVA', ['bi bi vu a', 'b b v a', 'conto bbva']),
  acc('Revolut', ['revolt', 'revolute', 'conto revolut']),
  acc('Contanti', ['contanti', 'cash', 'contante', 'portafoglio']),
];

export const BASE_METHODS: Method[] = [
  met('Debito Intesa', 'Intesa Sanpaolo', ['bancomat intesa', 'carta intesa', 'debito intesa', 'carta di debito intesa', 'carta intesa sanpaolo']),
  met('Debito Webank', 'Webank', ['bancomat webank', 'debito webank', 'carta di debito webank', 'carta webank']),
  met('Credito Webank', 'Webank', ['carta di credito webank', 'credito webank', 'carta di credito']),
  met('Debito BBVA', 'BBVA', ['carta bbva', 'debito bbva', 'bancomat bbva', 'carta di debito bbva']),
  met('Carta Revolut', 'Revolut', ['carta revolut', 'ricaricabile', 'ricaricabile revolut']),
  met('PayPal', 'Revolut', ['paypal', 'pay pal', 'pei pal']),
  met('Contanti', 'Contanti', ['contanti', 'cash', 'in contanti']),
  met('BancomatPay', 'Intesa Sanpaolo', ['bancomat pay', 'bancomatpay', 'bancomat pai', 'bancomat pei']),
  met('Satispay', 'Webank', ['satispay', 'satis pay', 'satis pei', 'satispai', 'satis pai']),
  // Addebiti diretti sul conto (bollette, rate, abbonamenti in RID/SDD)
  ...(['Intesa', 'Webank', 'BBVA', 'Revolut'] as const).map((short) =>
    met(`Addebito ${short}`, short === 'Intesa' ? 'Intesa Sanpaolo' : short, [
      `addebito ${short.toLowerCase()}`, `addebito su ${short.toLowerCase()}`, `addebito diretto ${short.toLowerCase()}`,
      `addebitato su ${short.toLowerCase()}`, `domiciliazione ${short.toLowerCase()}`, `rid ${short.toLowerCase()}`,
    ]),
  ),
];

/** Carte e metodi aggiunti dopo la prima versione: vengono creati anche per chi usa già l'app. */
export const ADDED_METHODS_V5 = ['BancomatPay', 'Satispay', 'Addebito Intesa', 'Addebito Webank', 'Addebito BBVA', 'Addebito Revolut'];

/** Parole che indicano uno spostamento di soldi tra due conti. */
export const TRANSFER_WORDS =
  /^(?:trasferit[oaie]|trasferimento|trasferisco|spostat[oaie]|sposto|girat[oaie]|giroconto|ricaricat[oaie]|ricarica|ricarico|prelevat[oaie]|prelievo|prelevo|versat[oaie]|versamento)$/;

/**
 * Descrizioni generiche: quando la frase contiene solo una di queste, la spesa è un totale
 * (scontrino) e non un singolo prodotto da confrontare.
 */
export const GENERIC_DESCRIPTIONS = new Set([
  'spesa', 'spesa settimanale', 'alimentari', 'cena', 'pranzo', 'colazione', 'aperitivo',
  'benzina', 'gasolio', 'carburante', 'pieno', 'bolletta', 'farmacia', 'medicine', 'farmaci',
  'vestiti', 'regalo', 'parcheggio', 'pedaggio', 'cinema', 'pulizie', 'detersivi',
]);

const m = (id: string, name: string, type: Market['type'], aliases: string[] = []): Market => ({
  id, name, type, aliases, favorite: false,
});

export const BASE_MARKETS: Market[] = [
  m('esselunga', 'Esselunga', 'supermercato', ['esse lunga', 'esselunga superstore']),
  m('conad', 'Conad', 'supermercato', ['conad city', 'conad superstore', 'spazio conad']),
  m('coop', 'Coop', 'supermercato', ['ipercoop', 'coop alleanza', 'unicoop']),
  m('lidl', 'Lidl', 'discount', ['lidel', 'liddle', 'lidal']),
  m('eurospin', 'Eurospin', 'discount', ['euro spin']),
  m('carrefour', 'Carrefour', 'supermercato', ['carrefour express', 'carrefour market', 'carfur']),
  m('pam', 'Pam', 'supermercato', ['pam panorama', 'panorama']),
  m('penny', 'Penny Market', 'discount', ['penny']),
  m('md', 'MD', 'discount', ['emme di', 'md discount']),
  m('aldi', 'Aldi', 'discount', []),
  m('despar', 'Despar', 'supermercato', ['eurospar', 'interspar', 'spar']),
  m('iper', 'Iper', 'supermercato', ['iper la grande i', 'ipermercato']),
  m('bennet', 'Bennet', 'supermercato', ['benet']),
  m('famila', 'Famila', 'supermercato', ['familia']),
  m('tigros', 'Tigros', 'supermercato', []),
  m('il-gigante', 'Il Gigante', 'supermercato', ['gigante']),
  m('unes', 'Unes', 'supermercato', ['u2']),
  m('crai', 'Crai', 'supermercato', []),
  m('sigma', 'Sigma', 'supermercato', []),
  m('todis', 'Todis', 'discount', []),
  m('deco', 'Decò', 'supermercato', ['deco']),
  m('simply', 'Simply', 'supermercato', []),
  m('ins', "In's Mercato", 'discount', ['ins', 'in s mercato']),
  m('amazon', 'Amazon', 'online', ['amazon prime']),
  m('tigota', 'Tigotà', 'negozio', ['tigota']),
  m('acqua-sapone', 'Acqua & Sapone', 'negozio', ['acqua e sapone']),
  m('ikea', 'IKEA', 'negozio', []),
  m('decathlon', 'Decathlon', 'negozio', []),
  m('mediaworld', 'MediaWorld', 'negozio', ['media world']),
  m('unieuro', 'Unieuro', 'negozio', []),
  m('farmacia', 'Farmacia', 'negozio', []),
  m('mercato', 'Mercato rionale', 'altro', ['mercato', 'mercatino']),
];

const p = (id: string, name: string, category: string, unit: Product['unit'], aliases: string[] = []): Product => ({
  id, name, category, unit, aliases,
});

export const BASE_PRODUCTS: Product[] = [
  // Alimentari
  p('latte', 'Latte', 'Alimentari', 'l', ['latte intero', 'latte parzialmente scremato', 'latte scremato']),
  p('pane', 'Pane', 'Alimentari', 'kg', ['pagnotta', 'filone']),
  p('pasta', 'Pasta', 'Alimentari', 'kg', ['spaghetti', 'penne', 'fusilli', 'rigatoni', 'maccheroni']),
  p('riso', 'Riso', 'Alimentari', 'kg', ['riso basmati', 'riso carnaroli']),
  p('uova', 'Uova', 'Alimentari', 'pz', ['uovo']),
  p('acqua', 'Acqua minerale', 'Alimentari', 'l', ['acqua', 'acqua naturale', 'acqua frizzante', 'bottiglie d acqua']),
  p('caffe', 'Caffè', 'Alimentari', 'kg', ['caffe', 'caffè macinato', 'capsule caffè', 'cialde caffè']),
  p('biscotti', 'Biscotti', 'Alimentari', 'kg', ['frollini']),
  p('mele', 'Mele', 'Alimentari', 'kg', ['mela']),
  p('banane', 'Banane', 'Alimentari', 'kg', ['banana']),
  p('arance', 'Arance', 'Alimentari', 'kg', ['arancia']),
  p('pomodori', 'Pomodori', 'Alimentari', 'kg', ['pomodoro', 'pomodorini']),
  p('insalata', 'Insalata', 'Alimentari', 'pz', ['lattuga', 'insalata in busta']),
  p('patate', 'Patate', 'Alimentari', 'kg', ['patata']),
  p('zucchine', 'Zucchine', 'Alimentari', 'kg', ['zucchina']),
  p('carote', 'Carote', 'Alimentari', 'kg', ['carota']),
  p('cipolle', 'Cipolle', 'Alimentari', 'kg', ['cipolla']),
  p('olio-evo', 'Olio extravergine', 'Alimentari', 'l', ['olio', 'olio di oliva', 'olio extra vergine', 'olio evo']),
  p('zucchero', 'Zucchero', 'Alimentari', 'kg', []),
  p('farina', 'Farina', 'Alimentari', 'kg', ['farina 00']),
  p('yogurt', 'Yogurt', 'Alimentari', 'pz', ['yogurt greco']),
  p('mozzarella', 'Mozzarella', 'Alimentari', 'pz', ['mozzarelle']),
  p('parmigiano', 'Parmigiano', 'Alimentari', 'kg', ['parmigiano reggiano', 'grana', 'grana padano']),
  p('prosciutto-cotto', 'Prosciutto cotto', 'Alimentari', 'kg', ['cotto']),
  p('prosciutto-crudo', 'Prosciutto crudo', 'Alimentari', 'kg', ['crudo']),
  p('pollo', 'Pollo', 'Alimentari', 'kg', ['petto di pollo', 'cosce di pollo']),
  p('macinato', 'Carne macinata', 'Alimentari', 'kg', ['macinato', 'carne trita']),
  p('tonno', 'Tonno in scatola', 'Alimentari', 'pz', ['tonno']),
  p('passata', 'Passata di pomodoro', 'Alimentari', 'pz', ['passata', 'pelati', 'polpa di pomodoro']),
  p('burro', 'Burro', 'Alimentari', 'kg', []),
  p('birra', 'Birra', 'Alimentari', 'l', ['birre']),
  p('vino', 'Vino', 'Alimentari', 'l', ['vino rosso', 'vino bianco']),
  p('surgelati', 'Verdure surgelate', 'Alimentari', 'kg', ['minestrone surgelato', 'spinaci surgelati']),
  // Casa e pulizia
  p('pastiglie-lavastoviglie-finish', 'Pastiglie lavastoviglie Finish', 'Casa e pulizia', 'pz', ['finish', 'pastiglie finish', 'finish quantum', 'finish powerball']),
  p('pastiglie-lavastoviglie', 'Pastiglie lavastoviglie', 'Casa e pulizia', 'pz', ['pastiglie lavastoviglie', 'tabs lavastoviglie']),
  p('detersivo-lavatrice', 'Detersivo lavatrice', 'Casa e pulizia', 'l', ['detersivo lavatrice', 'detersivo per lavatrice', 'dash', 'dixan', 'omino bianco']),
  p('ammorbidente', 'Ammorbidente', 'Casa e pulizia', 'l', ['coccolino', 'lenor']),
  p('detersivo-piatti', 'Detersivo piatti', 'Casa e pulizia', 'l', ['detersivo piatti', 'detersivo per i piatti', 'svelto', 'nelsen']),
  p('carta-igienica', 'Carta igienica', 'Casa e pulizia', 'pz', ['rotoli carta igienica', 'scottonelle', 'foxy']),
  p('carta-cucina', 'Carta da cucina', 'Casa e pulizia', 'pz', ['scottex', 'rotoloni', 'carta cucina', 'tuttopiù']),
  p('sacchetti-spazzatura', 'Sacchetti spazzatura', 'Casa e pulizia', 'pz', ['sacchi spazzatura', 'sacchetti immondizia', 'sacchi neri']),
  p('sgrassatore', 'Sgrassatore', 'Casa e pulizia', 'l', ['chanteclair', 'smac']),
  p('candeggina', 'Candeggina', 'Casa e pulizia', 'l', ['ace', 'varechina']),
  // Igiene
  p('dentifricio', 'Dentifricio', 'Igiene e cura persona', 'pz', []),
  p('shampoo', 'Shampoo', 'Igiene e cura persona', 'l', []),
  p('bagnoschiuma', 'Bagnoschiuma', 'Igiene e cura persona', 'l', ['docciaschiuma']),
  p('deodorante', 'Deodorante', 'Igiene e cura persona', 'pz', []),
  p('pannolini', 'Pannolini', 'Igiene e cura persona', 'pz', ['pampers']),
  // Trasporti
  p('benzina', 'Benzina', 'Trasporti', 'l', ['carburante', 'pieno', 'gasolio', 'diesel']),
];
