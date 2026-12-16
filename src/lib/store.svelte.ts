import { db, type LocalExpense } from './db';
import { ADDED_METHODS_V5, BASE_ACCOUNTS, BASE_MARKETS, BASE_METHODS, BASE_PRODUCTS } from './dictionary';
import { contiKey, sheetUrl } from './sheets';
import { simplify } from './parser/fuzzy';
import { parse, scoreDrafts, unitPrice } from './parser/parse';
import { syncAll, type SyncResult } from './sync';
import { getEmail, getToken } from './auth';
import type { Account, Draft, Expense, Market, Method, Product } from './types';
import { dueDates, occurrenceId, type Recurring } from './recurring';
import { toISODate } from './parser/date';
import { parseDebt, type Debt } from './debts';

export type Route = 'home' | 'conferma' | 'storico' | 'ricorrenti' | 'conti' | 'debiti' | 'impostazioni';

/** Bozza modificabile nella schermata di conferma. */
export interface EditDraft {
  id: string | null; // valorizzato quando si modifica una spesa esistente
  createdAt: string | null;
  draft: Draft;
  marketName: string;
  productName: string;
  paymentName: string;
  accountName: string; // entrate: conto di arrivo; trasferimenti: conto di partenza
  toAccountName: string; // trasferimenti: conto di arrivo
}

export const app = $state({
  route: 'home' as Route,
  editing: [] as EditDraft[],
  expenses: [] as LocalExpense[],
  markets: [...BASE_MARKETS] as Market[],
  products: [...BASE_PRODUCTS] as Product[],
  accounts: [] as Account[],
  methods: [] as Method[],
  debts: [] as Debt[],
  /** Promemoria da aprire nella sezione Dare e avere (dettato a voce o nuovo). */
  debtDraft: null as Debt | null,
  recurring: [] as Recurring[],
  pending: 0,
  syncStatus: null as SyncResult | null,
  syncing: false,
  email: getEmail(),
  loggedIn: Boolean(getToken()),
  toast: '',
});

let toastTimer: ReturnType<typeof setTimeout>;
export function toast(msg: string) {
  app.toast = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (app.toast = ''), 3000);
}

/**
 * Dizionario = base inclusa nell'app + voci create o modificate dall'utente.
 * Si abbinano per nome: una voce di base corretta dall'utente mantiene id (e tipo di market) originali.
 */
function merge<T extends { id: string; name: string }>(base: T[], user: T[], keep: (keyof T)[] = []): T[] {
  const map = new Map(base.map((x) => [simplify(x.name), x]));
  for (const u of user) {
    const b = map.get(simplify(u.name));
    const merged = { ...b, ...u, id: b?.id ?? u.id } as T;
    if (b) for (const k of keep) merged[k] = b[k];
    map.set(simplify(u.name), merged);
  }
  return [...map.values()];
}

/** Il foglio contiene solo i nomi: collego prodotto e market del dizionario e ricavo il tipo di spesa. */
function enrich(e: LocalExpense, markets: Market[], products: Product[]): LocalExpense {
  const flow = e.flow ?? 'uscita';
  const product = flow === 'uscita' && !e.productId ? products.find((p) => same(p.name, e.productName)) : null;
  const market = !e.marketId && e.marketName ? markets.find((m) => same(m.name, e.marketName)) : null;
  return {
    ...e,
    flow,
    payment: e.payment ?? '',
    account: e.account ?? '',
    toAccount: e.toAccount ?? '',
    productId: product?.id ?? e.productId,
    kind: product ? 'prodotto' : e.kind,
    marketId: flow === 'uscita' ? (market?.id ?? e.marketId) : null,
  };
}

/** Passaggio al foglio v2 (colonne ridotte): le spese già sul telefono vengono ricopiate nel nuovo foglio. */
async function migrate() {
  if (['2', '3', '4', '5'].includes(localStorage.getItem('schema') ?? '')) return;
  const queued = new Set((await db.outbox.toArray()).map((o) => o.id));
  const expenses = await db.expenses.toArray();
  for (const e of expenses) if (!queued.has(e.id)) await db.outbox.add({ op: 'add', id: e.id, expense: e });
  for (const p of await db.products.toArray()) await db.outbox.add({ op: 'product', id: p.id, product: p });
  for (const m of await db.markets.toArray()) await db.outbox.add({ op: 'market', id: m.id, market: m });
  await db.expenses.toCollection().modify({ synced: 0 });
  localStorage.removeItem('sheetId');
  localStorage.setItem('schema', '2');
}

/** v3: le date erano scritte come testo; riscrivo le spese già inviate come vere date. */
async function migrateDates() {
  if (localStorage.getItem('schema') !== '2') return;
  const queued = new Set((await db.outbox.toArray()).map((o) => o.id));
  for (const e of await db.expenses.where('synced').equals(1).toArray()) {
    if (!queued.has(e.id)) await db.outbox.add({ op: 'update', id: e.id, expense: e });
  }
  localStorage.setItem('schema', '3');
}

/** Carta indicata per nome o alias; se è indicato un conto, la sua prima carta. */
function findMethod(name: string, methods: Method[], accounts: Account[]): Method | undefined {
  if (!name) return undefined;
  const byMethod = methods.find((m) => same(m.name, name) || m.aliases.some((a) => same(a, name)));
  if (byMethod) return byMethod;
  const acc = accounts.find((a) => same(a.name, name) || a.aliases.some((x) => same(x, name)));
  return acc ? methods.find((m) => m.account === acc.name) : undefined;
}

/**
 * v4: conti e carte. Crea quelli iniziali, collega le spese già registrate alla carta e al conto giusti
 * e ricopia tutto nel nuovo foglio (che ha le colonne Conto e Verso conto).
 */
async function migrateAccounts() {
  if (localStorage.getItem('schema') !== '3') return;
  // Dispositivo nuovo (nessuna spesa locale): conti e carte arriveranno dal foglio, se ci sono già.
  const freshInstall = !(await db.expenses.count());
  if (!(await db.accounts.count())) {
    await db.accounts.bulkPut(BASE_ACCOUNTS.map((a) => ({ ...a, id: contiKey('conto', a.name) })));
    await db.methods.bulkPut(BASE_METHODS.map((m) => ({ ...m, id: contiKey('carta', m.name) })));
  }
  const accounts = await db.accounts.toArray();
  const methods = await db.methods.toArray();
  // Le operazioni in coda erano per il vecchio foglio: le sostituisco con la copia completa.
  await db.outbox.clear();
  if (freshInstall) {
    // Li invio solo dopo aver visto che il foglio non ne contiene (vedi sync.ts).
    localStorage.setItem('seedConti', '1');
  } else {
    for (const a of accounts) await db.outbox.add({ op: 'account', id: a.id, account: a });
    for (const m of methods) await db.outbox.add({ op: 'method', id: m.id, method: m });
  }
  for (const e of await db.expenses.toArray()) {
    const m = findMethod(e.payment ?? '', methods, accounts);
    const flow = e.flow ?? 'uscita';
    const updated = {
      ...e, flow, payment: flow === 'uscita' ? (m?.name ?? e.payment ?? '') : '', account: m?.account ?? '', toAccount: '', synced: 0 as const,
    };
    await db.expenses.put(updated);
    await db.outbox.add({ op: 'add', id: e.id, expense: updated });
  }
  for (const p of await db.products.toArray()) await db.outbox.add({ op: 'product', id: p.id, product: p });
  for (const m of await db.markets.toArray()) await db.outbox.add({ op: 'market', id: m.id, market: m });
  for (const r of await db.recurring.toArray()) {
    const m = findMethod(r.payment, methods, accounts);
    const updated = { ...r, payment: r.flow === 'entrata' ? (m?.account ?? r.payment) : (m?.name ?? r.payment) };
    await db.recurring.put(updated);
    await db.outbox.add({ op: 'recurring', id: r.id, recurring: updated });
  }
  localStorage.removeItem('sheetId-v2');
  localStorage.setItem('schema', '4');
}

/** v5: BancomatPay, Satispay e addebiti diretti. Li aggiungo solo se mancano e se il loro conto esiste. */
async function migrateNewMethods() {
  if (localStorage.getItem('schema') !== '4') return;
  const accounts = new Set((await db.accounts.toArray()).map((a) => a.name));
  const existing = await db.methods.toArray();
  for (const name of ADDED_METHODS_V5) {
    const base = BASE_METHODS.find((m) => m.name === name)!;
    if (existing.some((m) => same(m.name, name)) || !accounts.has(base.account)) continue;
    const method = { ...base, id: contiKey('carta', base.name) };
    await db.methods.put(method);
    await db.outbox.add({ op: 'method', id: method.id, method });
  }
  localStorage.setItem('schema', '5');
}

/**
 * Ripara i dispositivi aperti con la versione che metteva in coda i conti iniziali:
 * se qui non è mai stato collegato un foglio, non ci sono spese e la coda contiene solo conti e carte,
 * la scarto. I conti verranno presi dal foglio (o inviati, se il foglio non ne ha) al primo accesso.
 */
async function healFreshQueue() {
  if (sheetUrl()) return;
  const items = await db.outbox.toArray();
  if (!items.length || !items.every((o) => o.op === 'account' || o.op === 'method')) return;
  if (await db.expenses.count()) return;
  await db.outbox.clear();
  localStorage.setItem('seedConti', '1');
}

/** Conto da cui escono i soldi pagando con una carta. */
export function accountOf(methodName: string): string {
  return app.methods.find((m) => same(m.name, methodName))?.account ?? '';
}

export async function reload() {
  await migrate();
  await migrateDates();
  await migrateAccounts();
  await migrateNewMethods();
  await healFreshQueue();
  const [expenses, markets, products, pending, recurring, accounts, methods] = await Promise.all([
    db.expenses.orderBy('date').reverse().toArray(),
    db.markets.toArray(),
    db.products.toArray(),
    db.outbox.count(),
    db.recurring.toArray(),
    db.accounts.toArray(),
    db.methods.toArray(),
  ]);
  app.debts = (await db.debts.toArray()).sort((a, b) => b.date.localeCompare(a.date));
  app.accounts = accounts.sort((a, b) => a.name.localeCompare(b.name));
  app.methods = methods.sort((a, b) => a.name.localeCompare(b.name));
  app.recurring = recurring.sort((a, b) => a.description.localeCompare(b.description));
  expenses.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  app.markets = merge(BASE_MARKETS, markets, ['type', 'favorite']);
  app.products = merge(BASE_PRODUCTS, products);
  app.expenses = expenses.map((e) => enrich(e, app.markets, app.products));
  app.pending = pending;
}

/** Registra le scadenze delle spese ricorrenti arrivate fino a oggi. Restituisce quante ne ha registrate. */
export async function generateRecurring(): Promise<number> {
  const today = toISODate(new Date());
  let count = 0;
  for (const r of await db.recurring.toArray()) {
    const dates = dueDates(r, today);
    if (!dates.length) continue;
    for (const date of dates) {
      const expense: Expense = {
        id: occurrenceId(r, date), createdAt: new Date().toISOString(), date, flow: r.flow,
        marketId: null, marketName: r.marketName, productId: null, productName: r.description, category: r.category,
        quantity: null, unit: null, total: r.total, unitPrice: null, kind: 'scontrino', raw: 'Ricorrente',
        // Per le entrate il campo indica il conto, per le uscite la carta.
        payment: r.flow === 'entrata' ? '' : r.payment,
        account: r.flow === 'entrata' ? r.payment : accountOf(r.payment),
        toAccount: '',
      };
      await db.expenses.put({ ...expense, synced: 0 });
      await db.outbox.add({ op: 'add', id: expense.id, expense });
    }
    const updated = { ...r, last: dates[dates.length - 1] };
    await db.recurring.put(updated);
    await db.outbox.add({ op: 'recurring', id: r.id, recurring: updated });
    count += dates.length;
  }
  return count;
}

export async function saveRecurring(r: Recurring) {
  const plain = $state.snapshot(r) as Recurring;
  await db.recurring.put(plain);
  await db.outbox.add({ op: 'recurring', id: plain.id, recurring: plain });
  const n = await generateRecurring();
  await reload();
  toast(n ? `Ricorrente salvata: registrate ${n} scadenze` : 'Ricorrente salvata');
  void sync();
}

export async function deleteRecurring(id: string) {
  await db.recurring.delete(id);
  await db.outbox.add({ op: 'recurringDelete', id });
  await reload();
  toast('Ricorrente eliminata');
  void sync();
}

export async function sync(): Promise<SyncResult> {
  app.syncing = true;
  await generateRecurring();
  let r = await syncAll();
  // Dopo aver scaricato le ricorrenti create su un altro dispositivo, registro le loro scadenze.
  if (r === 'ok' && (await generateRecurring())) r = await syncAll();
  app.syncing = false;
  app.syncStatus = r;
  app.loggedIn = Boolean(getToken());
  app.email = getEmail();
  await reload();
  return r;
}

/** Analizza una o più alternative del riconoscimento vocale e apre la conferma con la migliore. */
export function analyze(alternatives: string[]) {
  // "Luca mi deve 15 euro": è un promemoria di dare/avere, non una spesa.
  for (const t of alternatives) {
    const debt = parseDebt(t);
    if (debt) {
      app.debtDraft = { ...debt, id: crypto.randomUUID(), due: null, done: false, doneDate: null };
      app.route = 'debiti';
      return;
    }
  }
  const ctx = { markets: app.markets, products: app.products, methods: app.methods, accounts: app.accounts };
  const best = alternatives
    .map((t) => parse(t, ctx))
    .reduce((a, b) => (scoreDrafts(b) > scoreDrafts(a) ? b : a));
  app.editing = best.map((draft) => ({
    id: null,
    createdAt: null,
    draft,
    marketName: draft.market?.name ?? '',
    productName: draft.product?.name ?? '',
    paymentName: draft.payment?.name ?? '',
    accountName: draft.account ?? accountOf(draft.payment?.name ?? ''),
    toAccountName: draft.toAccount ?? '',
  }));
  app.route = 'conferma';
}

export function editExpense(e: Expense) {
  app.editing = [
    {
      id: e.id,
      createdAt: e.createdAt,
      marketName: e.marketName,
      productName: e.productName,
      paymentName: e.payment,
      accountName: e.account,
      toAccountName: e.toAccount,
      draft: {
        date: e.date,
        market: e.marketId || e.marketName ? { id: e.marketId, name: e.marketName, span: '', confidence: 1 } : null,
        product: { id: e.productId, name: e.productName, span: '', confidence: 1 },
        category: e.category,
        quantity: e.quantity,
        unit: e.unit,
        total: e.total,
        priceConfidence: 1,
        kind: e.kind,
        raw: e.raw,
        payment: e.payment ? { name: e.payment, span: '', confidence: 1 } : null,
        account: e.account || null,
        toAccount: e.toAccount || null,
        flow: e.flow,
      },
    },
  ];
  app.route = 'conferma';
}

const slug = (s: string) => simplify(s).replace(/ /g, '-') || crypto.randomUUID();
const same = (a: string, b: string) => simplify(a) === simplify(b);

/**
 * Risolve il market scelto: se esiste lo usa, altrimenti lo crea.
 * Se la frase lo chiamava in un altro modo ("lì del"), quel nome diventa un alias e la prossima volta viene riconosciuto.
 */
async function resolveMarket(name: string, span: string): Promise<Market | null> {
  if (!name.trim()) return null;
  let m = app.markets.find((x) => same(x.name, name) || x.aliases.some((a) => same(a, name)));
  let changed = false;
  if (!m) {
    m = { id: slug(name), name: name.trim(), aliases: [], type: 'altro', favorite: false };
    changed = true;
  }
  if (span && !same(span, m.name) && !m.aliases.some((a) => same(a, span))) {
    m = { ...m, aliases: [...m.aliases, span] };
    changed = true;
  }
  if (changed) {
    const plain = $state.snapshot(m) as Market;
    await db.markets.put(plain);
    await db.outbox.add({ op: 'market', id: plain.id, market: plain });
  }
  return m;
}

async function resolveProduct(name: string, span: string, d: Draft): Promise<Product | null> {
  if (d.kind === 'scontrino' || !name.trim()) return null;
  let p = app.products.find((x) => same(x.name, name) || x.aliases.some((a) => same(a, name)));
  let changed = false;
  if (!p) {
    p = { id: slug(name), name: name.trim(), aliases: [], category: d.category, unit: d.unit ?? 'pz' };
    changed = true;
  }
  if (span && !same(span, p.name) && !p.aliases.some((a) => same(a, span))) {
    p = { ...p, aliases: [...p.aliases, span] };
    changed = true;
  }
  if (changed) {
    const plain = $state.snapshot(p) as Product;
    await db.products.put(plain);
    await db.outbox.add({ op: 'product', id: plain.id, product: plain });
  }
  return p;
}

export async function saveAll(): Promise<void> {
  for (const ed of app.editing) {
    const d = ed.draft;
    if (d.total === null || Number.isNaN(d.total)) throw new Error('Manca il prezzo');
    const income = d.flow === 'entrata';
    const transfer = d.flow === 'trasferimento';
    if (transfer && (!ed.accountName || !ed.toAccountName)) throw new Error('Scegli il conto di partenza e quello di arrivo');
    if (transfer && ed.accountName === ed.toAccountName) throw new Error('I due conti devono essere diversi');
    // Per le entrate la fonte (es. il datore di lavoro) non entra nell'elenco dei market.
    const market = income || transfer ? null : await resolveMarket(ed.marketName, d.market?.span ?? '');
    const product = income || transfer ? null : await resolveProduct(ed.productName, d.product?.span ?? '', d);
    const quantity = !income && !transfer && d.kind === 'prodotto' ? d.quantity : null;
    const payment = income || transfer ? '' : ed.paymentName.trim();
    const expense: Expense = {
      id: ed.id ?? crypto.randomUUID(),
      createdAt: ed.createdAt ?? new Date().toISOString(),
      date: d.date,
      marketId: market?.id ?? null,
      marketName: transfer ? '' : (market?.name ?? ed.marketName.trim()),
      productId: product?.id ?? null,
      productName: product?.name ?? (ed.productName.trim() || (income ? 'Entrata' : transfer ? 'Trasferimento' : 'Spesa')),
      category: d.category,
      quantity,
      unit: quantity ? d.unit : null,
      total: d.total,
      unitPrice: unitPrice(d.total, quantity),
      kind: income || transfer ? 'scontrino' : d.kind,
      raw: d.raw,
      payment,
      account: income || transfer ? ed.accountName : accountOf(payment),
      toAccount: transfer ? ed.toAccountName : '',
      flow: d.flow,
    };
    await db.expenses.put({ ...expense, synced: 0 });
    await db.outbox.add({ op: ed.id ? 'update' : 'add', id: expense.id, expense });
  }
  const n = app.editing.length;
  app.editing = [];
  app.route = 'home';
  await reload();
  toast(n > 1 ? `${n} spese salvate` : 'Spesa salvata');
  void sync();
}

export async function removeExpense(id: string) {
  await db.expenses.delete(id);
  await db.outbox.add({ op: 'delete', id });
  await reload();
  toast('Spesa eliminata');
  void sync();
}

/** Apre la conferma con un trasferimento vuoto (pulsante "Sposta soldi"). */
export function newTransfer(from = '') {
  app.editing = [{
    id: null, createdAt: null, marketName: '', productName: 'Trasferimento', paymentName: '', accountName: from, toAccountName: '',
    draft: {
      date: toISODate(new Date()), market: null, product: { id: null, name: 'Trasferimento', span: '', confidence: 1 },
      category: 'Trasferimento', quantity: null, unit: null, total: null, priceConfidence: 1, kind: 'scontrino', raw: '',
      payment: null, account: from || null, toAccount: null, flow: 'trasferimento',
    },
  }];
  app.route = 'conferma';
}

/** Aggiorna le spese che citano un conto o una carta rinominati, così storico e saldi restano corretti. */
async function renameInExpenses(field: 'account' | 'payment', from: string, to: string) {
  for (const e of await db.expenses.toArray()) {
    const changes: Partial<Expense> = {};
    if (e[field] === from) changes[field] = to;
    if (field === 'account' && e.toAccount === from) changes.toAccount = to;
    if (!Object.keys(changes).length) continue;
    const updated = { ...e, ...changes, synced: 0 as const };
    await db.expenses.put(updated);
    await db.outbox.add({ op: 'update', id: e.id, expense: updated });
  }
}

export async function saveAccount(a: Account, oldName: string | null) {
  const plain = { ...($state.snapshot(a) as Account), id: contiKey('conto', a.name) };
  if (app.accounts.some((x) => same(x.name, plain.name) && (!oldName || !same(x.name, oldName)))) {
    throw new Error('Esiste già un conto con questo nome');
  }
  if (oldName && oldName !== plain.name) {
    const oldId = contiKey('conto', oldName);
    await db.accounts.delete(oldId);
    await db.outbox.add({ op: 'contiDelete', id: oldId });
    for (const m of app.methods.filter((x) => x.account === oldName)) {
      const updated = { ...$state.snapshot(m) as Method, account: plain.name };
      await db.methods.put(updated);
      await db.outbox.add({ op: 'method', id: updated.id, method: updated });
    }
    await renameInExpenses('account', oldName, plain.name);
  }
  await db.accounts.put(plain);
  await db.outbox.add({ op: 'account', id: plain.id, account: plain });
  await reload();
  toast('Conto salvato');
  void sync();
}

export async function deleteAccount(a: Account) {
  for (const m of app.methods.filter((x) => x.account === a.name)) {
    await db.methods.delete(m.id);
    await db.outbox.add({ op: 'contiDelete', id: m.id });
  }
  await db.accounts.delete(a.id);
  await db.outbox.add({ op: 'contiDelete', id: a.id });
  await reload();
  toast('Conto eliminato');
  void sync();
}

export async function saveMethod(m: Method, oldName: string | null) {
  const plain = { ...($state.snapshot(m) as Method), id: contiKey('carta', m.name) };
  if (app.methods.some((x) => same(x.name, plain.name) && (!oldName || !same(x.name, oldName)))) {
    throw new Error('Esiste già una carta con questo nome');
  }
  if (oldName && oldName !== plain.name) {
    const oldId = contiKey('carta', oldName);
    await db.methods.delete(oldId);
    await db.outbox.add({ op: 'contiDelete', id: oldId });
    await renameInExpenses('payment', oldName, plain.name);
  }
  await db.methods.put(plain);
  await db.outbox.add({ op: 'method', id: plain.id, method: plain });
  await reload();
  toast('Carta salvata');
  void sync();
}

export async function deleteMethod(m: Method) {
  await db.methods.delete(m.id);
  await db.outbox.add({ op: 'contiDelete', id: m.id });
  await reload();
  toast('Carta eliminata');
  void sync();
}

export async function saveDebt(d: Debt) {
  const plain = $state.snapshot(d) as Debt;
  await db.debts.put(plain);
  await db.outbox.add({ op: 'debt', id: plain.id, debt: plain });
  await reload();
  void sync();
}

/** Segna come saldato (o riapre) un promemoria. */
export async function toggleDebt(d: Debt) {
  const done = !d.done;
  await saveDebt({ ...(($state.snapshot(d)) as Debt), done, doneDate: done ? toISODate(new Date()) : null });
  toast(done ? 'Segnato come saldato' : 'Riaperto');
}

export async function deleteDebt(id: string) {
  await db.debts.delete(id);
  await db.outbox.add({ op: 'debtDelete', id });
  await reload();
  toast('Promemoria eliminato');
  void sync();
}
