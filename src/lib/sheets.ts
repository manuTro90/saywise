/** Accesso al Google Sheet dell'utente tramite Sheets API e Drive API (permesso drive.file). */
import { clearToken, getToken } from './auth';
import { simplify } from './parser/fuzzy';
import type { Account, Expense, Market, Method, Product, Unit } from './types';
import type { Frequency, Recurring } from './recurring';
import type { Debt } from './debts';

export class AuthError extends Error {}

// v2: foglio con colonne ridotte e leggibili. Il foglio della versione 1 non viene più usato.
// v3: aggiunte le colonne Conto e Verso conto e il foglio Conti.
const APP_TAG = 'saywise-v3';
const SHEET_KEY = 'sheetId-v3';

/** Solo le colonne utili a chi legge il foglio; l'ID (ultima colonna, nascosta) serve per modifiche e doppioni. */
export const HEADERS = {
  Spese: ['Data', 'Tipo', 'Descrizione', 'Categoria', 'Importo', 'Market / fonte', 'Pagamento', 'Conto', 'Verso conto', 'Quantità', 'Unità', 'ID'],
  Prodotti: ['Nome', 'Alias', 'Categoria', 'Unità'],
  Market: ['Nome', 'Alias'],
  Ricorrenti: ['Descrizione', 'Tipo', 'Importo', 'Categoria', 'Market / fonte', 'Pagamento', 'Frequenza', 'Dal', 'Al', 'Ultima registrata', 'ID'],
  Conti: ['Nome', 'Tipo', 'Conto', 'Alias', 'Saldo iniziale'],
  'Dare e avere': ['Tipo', 'Persona', 'Importo', 'Descrizione', 'Data', 'Scadenza', 'Saldato', 'Saldato il', 'ID'],
} as const;
export type SheetName = keyof typeof HEADERS;

const col = (n: number) => String.fromCharCode(64 + n);
const lastCol = (s: SheetName) => col(HEADERS[s].length);
/** Colonna che identifica la riga: l'ID per le spese, il nome per prodotti e market. */
const keyCol = (s: SheetName) => (s === 'Spese' || s === 'Ricorrenti' || s === 'Dare e avere' ? lastCol(s) : 'A');
/** Nome del foglio per i riferimenti A1: tra apici, così funzionano anche i nomi con spazi. */
const q = (s: string) => `'${s}'`;
/** Chiave di una riga del foglio Conti: un conto e una carta possono avere lo stesso nome (es. Contanti). */
export const contiKey = (tipo: 'conto' | 'carta', name: string) => `${tipo}:${nameKey(name)}`;

/** Chiave stabile di un prodotto o market, ricavata dal nome. */
export const nameKey = (name: string) => simplify(name).replace(/ /g, '-');

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  if (!token) throw new AuthError('Accesso scaduto');
  const r = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (r.status === 401) {
    clearToken();
    throw new AuthError('Accesso scaduto');
  }
  if (!r.ok) throw new Error(`Google API ${r.status}: ${await r.text()}`);
  return r.status === 204 ? (undefined as T) : r.json();
}

const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

export function sheetUrl(): string | null {
  const id = localStorage.getItem(SHEET_KEY);
  return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : null;
}

async function createSpreadsheet(): Promise<string> {
  const header = (title: SheetName) => ({
    values: HEADERS[title].map((h) => ({
      userEnteredValue: { stringValue: h },
      userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.88, green: 0.95, blue: 0.94 } },
    })),
  });
  const created = await api<{ spreadsheetId: string }>(SHEETS, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: 'Saywise', locale: 'it_IT', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      sheets: (Object.keys(HEADERS) as SheetName[]).map((title) => ({
        properties: { title, gridProperties: { frozenRowCount: 1 } },
        data: [
          {
            rowData: [header(title)],
            // Colonna ID nascosta nel foglio Spese.
            columnMetadata: HEADERS[title].map((h) => (h === 'ID' ? { hiddenByUser: true } : { pixelSize: h === 'Descrizione' ? 220 : 120 })),
          },
        ],
      })),
    }),
  });
  const id = created.spreadsheetId;
  await api(`https://www.googleapis.com/drive/v3/files/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ appProperties: { app: APP_TAG } }),
  });
  return id;
}

/** Trova il foglio creato dall'app (anche da un altro dispositivo) oppure lo crea. */
export async function ensureSpreadsheet(): Promise<string> {
  const cached = localStorage.getItem(SHEET_KEY);
  if (cached) return cached;
  const q = encodeURIComponent(`appProperties has { key='app' and value='${APP_TAG}' } and trashed=false`);
  const found = await api<{ files: { id: string }[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&orderBy=createdTime`,
  );
  const id = found.files[0]?.id ?? (await createSpreadsheet());
  localStorage.setItem(SHEET_KEY, id);
  return id;
}

/** Il foglio creato con il vecchio nome «Spese a Voce» viene rinominato una sola volta. I dati non cambiano. */
export async function renameSpreadsheet(): Promise<void> {
  if (localStorage.getItem('sheetName') === 'Saywise') return;
  const id = await ensureSpreadsheet();
  await api(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'PATCH', body: JSON.stringify({ name: 'Saywise' }) });
  localStorage.setItem('sheetName', 'Saywise');
}

export function forgetSpreadsheet(): void {
  localStorage.removeItem(SHEET_KEY);
}

// Valori scritti in modalità RAW: Google non li interpreta (niente formule, date o numeri "indovinati"
// secondo la lingua del foglio). Le date sono numeri seriali, mostrati come data dal formato della colonna.
const txt = (s: string | null | undefined) => s ?? '';
const num = (n: number | null) => (n === null ? '' : n);

/** "2026-12-14" → giorni dal 30/12/1899, il formato interno delle date di Google Sheets. */
export function isoToSerial(iso: string): number | string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

const FLOW_LABEL = { uscita: 'Uscita', entrata: 'Entrata', trasferimento: 'Trasferimento' } as const;
const toFlow = (v: string): Expense['flow'] =>
  v.toLowerCase().startsWith('entr') ? 'entrata' : v.toLowerCase().startsWith('trasf') ? 'trasferimento' : 'uscita';

export function expenseToRow(e: Expense): (string | number)[] {
  return [
    isoToSerial(e.date), FLOW_LABEL[e.flow], txt(e.productName), txt(e.category), e.total,
    txt(e.marketName), txt(e.payment), txt(e.account), txt(e.toAccount), num(e.quantity), e.unit ?? '', txt(e.id),
  ];
}

/** Le date arrivano come numero seriale (giorni dal 30/12/1899). */
function serialToISO(v: unknown): string {
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  return String(v ?? '');
}

const optNum = (v: unknown) => (v === '' || v === undefined || v === null ? null : Number(v));
const str = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());

/** Market, prodotto collegato e tipo (prodotto/scontrino) vengono ricavati dall'app al caricamento. */
function rowToExpense(r: unknown[]): Expense {
  const quantity = optNum(r[9]);
  const total = Number(r[4] ?? 0);
  return {
    id: str(r[11]), createdAt: '', date: serialToISO(r[0]), flow: toFlow(str(r[1])),
    productName: str(r[2]), category: str(r[3]), total, marketName: str(r[5]), payment: str(r[6]),
    account: str(r[7]), toAccount: str(r[8]), quantity, unit: (str(r[10]) || null) as Unit | null,
    unitPrice: quantity ? Math.round((total / quantity) * 10_000) / 10_000 : null,
    kind: quantity !== null ? 'prodotto' : 'scontrino', marketId: null, productId: null, raw: '',
  };
}

export const productToRow = (p: Product) => [txt(p.name), txt(p.aliases.join('|')), txt(p.category), p.unit];
export const marketToRow = (m: Market) => [txt(m.name), txt(m.aliases.join('|'))];
export const accountToRow = (a: Account) => [a.name, 'Conto', '', a.aliases.join('|'), a.initial];
export const methodToRow = (m: Method) => [m.name, 'Carta', m.account, m.aliases.join('|'), ''];

/** Riga senza data e senza importo (contenuto cancellato a mano, ID rimasto nella colonna nascosta). */
const isEmptyRow = (r: unknown[]) => (r[0] === '' || r[0] === undefined) && (r[4] === '' || r[4] === undefined);

/** Cancella gli ID rimasti nelle righe svuotate a mano, così il foglio torna pulito. */
export async function clearOrphanIds(rows: number[]): Promise<void> {
  if (!rows.length) return;
  const id = await ensureSpreadsheet();
  const c = lastCol('Spese');
  await api(`${SHEETS}/${id}/values:batchClear`, {
    method: 'POST',
    body: JSON.stringify({ ranges: rows.map((r) => `Spese!${c}${r}`) }),
  });
}

const splitAliases = (v: unknown) => str(v).split('|').map((s) => s.trim()).filter(Boolean);

export function debtToRow(d: Debt): (string | number)[] {
  return [
    d.direction === 'dare' ? 'Da dare' : 'Da avere', d.person, d.total, d.description, isoToSerial(d.date),
    d.due ? isoToSerial(d.due) : '', d.done ? 'Sì' : 'No', d.doneDate ? isoToSerial(d.doneDate) : '', d.id,
  ];
}

function rowToDebt(r: unknown[]): Debt {
  const date = (v: unknown) => (v === '' || v === undefined || v === null ? null : serialToISO(v));
  return {
    direction: str(r[0]).toLowerCase().includes('dare') ? 'dare' : 'avere', person: str(r[1]), total: Number(r[2] ?? 0),
    description: str(r[3]), date: date(r[4]) ?? '', due: date(r[5]), done: /^s/i.test(str(r[6])), doneDate: date(r[7]), id: str(r[8]),
  };
}

export function recurringToRow(r: Recurring): (string | number)[] {
  return [
    r.description, r.flow === 'entrata' ? 'Entrata' : 'Uscita', r.total, r.category, r.marketName, r.payment,
    r.frequency, isoToSerial(r.start), r.end ? isoToSerial(r.end) : '', r.last ? isoToSerial(r.last) : '', r.id,
  ];
}

function rowToRecurring(r: unknown[]): Recurring {
  const date = (v: unknown) => (v === '' || v === undefined || v === null ? null : serialToISO(v));
  return {
    description: str(r[0]), flow: str(r[1]).toLowerCase().startsWith('entr') ? 'entrata' : 'uscita', total: Number(r[2] ?? 0),
    category: str(r[3]), marketName: str(r[4]), payment: str(r[5]), frequency: (str(r[6]) || 'mensile') as Frequency,
    start: date(r[7]) ?? '', end: date(r[8]), last: date(r[9]), id: str(r[10]),
  };
}

export async function readAll(): Promise<{
  expenses: Expense[]; orphanRows: number[]; debts: Debt[]; products: Product[]; markets: Market[]; recurring: Recurring[]; accounts: Account[]; methods: Method[];
}> {
  const id = await ensureSpreadsheet();
  const ranges = (Object.keys(HEADERS) as SheetName[]).map((s) => `ranges=${encodeURIComponent(`${q(s)}!A2:${lastCol(s)}`)}`).join('&');
  const res = await api<{ valueRanges: { values?: unknown[][] }[] }>(
    `${SHEETS}/${id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`,
  );
  const [s, p, m, ric, conti, deb] = res.valueRanges.map((v) => v.values ?? []);
  const isCard = (r: unknown[]) => str(r[1]).toLowerCase().startsWith('cart');
  return {
    // Righe con l'ID ma senza data né importo: il contenuto è stato cancellato a mano, quindi la spesa non c'è più.
    expenses: s.filter((r) => r[11] && !isEmptyRow(r)).map(rowToExpense),
    debts: deb.filter((r) => r[8] && r[2] !== '' && r[2] !== undefined).map(rowToDebt),
    orphanRows: s.flatMap((r, i) => (r[11] && isEmptyRow(r) ? [i + 2] : [])),
    products: p.filter((r) => r[0]).map((r) => ({
      id: nameKey(str(r[0])), name: str(r[0]), aliases: splitAliases(r[1]), category: str(r[2]) || 'Altro', unit: (str(r[3]) || 'pz') as Unit,
    })),
    markets: m.filter((r) => r[0]).map((r) => ({
      id: nameKey(str(r[0])), name: str(r[0]), aliases: splitAliases(r[1]), type: 'altro' as const, favorite: false,
    })),
    recurring: ric.filter((r) => r[10] && r[7]).map(rowToRecurring),
    accounts: conti.filter((r) => r[0] && !isCard(r)).map((r) => ({
      id: contiKey('conto', str(r[0])), name: str(r[0]), aliases: splitAliases(r[3]), initial: Number(r[4] || 0),
    })),
    methods: conti.filter((r) => r[0] && isCard(r)).map((r) => ({
      id: contiKey('carta', str(r[0])), name: str(r[0]), account: str(r[2]), aliases: splitAliases(r[3]),
    })),
  };
}

async function sheetIds(id: string): Promise<Record<string, number>> {
  const meta = await api<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
    `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`,
  );
  return Object.fromEntries(meta.sheets.map((s) => [s.properties.title, s.properties.sheetId]));
}

const EURO = { numberFormat: { type: 'CURRENCY', pattern: '#,##0.00 "€";-#,##0.00 "€"' } };

/**
 * Crea il foglio "Riepilogo" se manca e applica i formati (data, euro) alle colonne.
 * È idempotente: si può ripetere a ogni avvio, e corregge anche i fogli creati da versioni precedenti.
 */
export async function ensureLayout(): Promise<void> {
  const id = await ensureSpreadsheet();
  let ids = await sheetIds(id);
  // Fogli aggiunti dalle versioni successive dell'app.
  const missing = ['Riepilogo', ...Object.keys(HEADERS)].filter((t) => ids[t] === undefined);
  if (missing.length) {
    await api(`${SHEETS}/${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: { properties: { title, ...(title === 'Riepilogo' && { index: 0 }), gridProperties: { frozenRowCount: title === 'Riepilogo' ? 0 : 1 } } },
        })),
      }),
    });
    ids = await sheetIds(id);
    for (const title of missing.filter((t): t is SheetName => t in HEADERS)) {
      await api(`${SHEETS}/${id}/values/${encodeURIComponent(`${q(title)}!A1`)}?valueInputOption=RAW`, {
        method: 'PUT',
        body: JSON.stringify({ values: [HEADERS[title]] }),
      });
    }
  }
  const C = ids.Ricorrenti;
  const K = ids.Conti;
  const D = ids['Dare e avere'];
  const debLast = HEADERS['Dare e avere'].length;
  const ricLast = HEADERS.Ricorrenti.length;
  const range = (sheetId: number, r1: number, r2: number | null, c1: number, c2: number) => ({
    sheetId, startRowIndex: r1, ...(r2 !== null && { endRowIndex: r2 }), startColumnIndex: c1, endColumnIndex: c2,
  });
  const fmt = (r: object, userEnteredFormat: object, fields: string) => ({
    repeatCell: { range: r, cell: { userEnteredFormat }, fields: `userEnteredFormat(${fields})` },
  });
  const head = { textFormat: { bold: true }, backgroundColor: { red: 0.88, green: 0.95, blue: 0.94 } };
  const S = ids.Spese;
  const R = ids.Riepilogo;
  await api(`${SHEETS}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        fmt(range(S, 1, null, 0, 1), { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } }, 'numberFormat'),
        fmt(range(S, 1, null, 4, 5), EURO, 'numberFormat'),
        fmt(range(C, 0, 1, 0, ricLast), head, 'textFormat,backgroundColor'),
        fmt(range(K, 1, null, 4, 5), EURO, 'numberFormat'),
        fmt(range(D, 0, 1, 0, debLast), head, 'textFormat,backgroundColor'),
        fmt(range(D, 1, null, 2, 3), EURO, 'numberFormat'),
        fmt(range(D, 1, null, 4, 6), { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } }, 'numberFormat'),
        fmt(range(D, 1, null, 7, 8), { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } }, 'numberFormat'),
        { updateDimensionProperties: { range: { sheetId: D, dimension: 'COLUMNS', startIndex: debLast - 1, endIndex: debLast }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } },
        fmt(range(C, 1, null, 2, 3), EURO, 'numberFormat'),
        fmt(range(C, 1, null, 7, 10), { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } }, 'numberFormat'),
        { updateDimensionProperties: { range: { sheetId: C, dimension: 'COLUMNS', startIndex: ricLast - 1, endIndex: ricLast }, properties: { hiddenByUser: true }, fields: 'hiddenByUser' } },
        fmt(range(R, 0, 1, 0, 4), head, 'textFormat,backgroundColor'),
        fmt(range(R, 5, 6, 0, 4), head, 'textFormat,backgroundColor'),
        fmt(range(R, 3, 4, 0, 4), { textFormat: { bold: true } }, 'textFormat'),
        fmt(range(R, 1, 4, 1, 2), EURO, 'numberFormat'),
        fmt(range(R, 6, null, 0, 1), { numberFormat: { type: 'DATE', pattern: 'mmmm yyyy' } }, 'numberFormat'),
        fmt(range(R, 6, null, 1, 4), EURO, 'numberFormat'),
        { updateDimensionProperties: { range: { sheetId: R, dimension: 'COLUMNS', startIndex: 0, endIndex: 4 }, properties: { pixelSize: 150 }, fields: 'pixelSize' } },
      ],
    }),
  });
}

/** Saldo di ogni conto: saldo iniziale + entrate − uscite ± trasferimenti. */
export function accountBalances(expenses: Expense[], accounts: Account[]) {
  const map = new Map(accounts.map((a) => [a.name, { name: a.name, initial: a.initial, balance: a.initial, in: 0, out: 0 }]));
  for (const e of expenses) {
    const from = map.get(e.account);
    if (e.flow === 'entrata' && from) (from.balance += e.total), (from.in += e.total);
    if (e.flow === 'uscita' && from) (from.balance -= e.total), (from.out += e.total);
    if (e.flow === 'trasferimento') {
      if (from) from.balance -= e.total;
      const to = map.get(e.toAccount);
      if (to) to.balance += e.total;
    }
  }
  return [...map.values()];
}

/** Riscrive il foglio "Riepilogo": totali complessivi e tabella mese per mese (dal più recente). */
export async function writeSummary(expenses: Expense[], accounts: Account[]): Promise<void> {
  const id = await ensureSpreadsheet();
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const months = new Map<string, { in: number; out: number }>();
  let tin = 0;
  let tout = 0;
  for (const e of expenses) {
    const key = e.date.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    const m = months.get(key) ?? { in: 0, out: 0 };
    if (e.flow === 'entrata') (m.in += e.total), (tin += e.total);
    else if (e.flow === 'uscita') (m.out += e.total), (tout += e.total);
    months.set(key, m);
  }
  const rows = [...months.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([k, m]) => [isoToSerial(`${k}-01`), r2(m.in), r2(m.out), r2(m.in - m.out)]);
  const balances = accountBalances(expenses, accounts);
  const values: (string | number)[][] = [
    ['Totale complessivo', '', '', ''],
    ['Entrate', r2(tin), '', ''],
    ['Uscite', r2(tout), '', ''],
    ['Saldo', r2(tin - tout), '', ''],
    ['', '', '', ''],
    ['Mese', 'Entrate', 'Uscite', 'Saldo'],
    ...rows,
    ['', '', '', ''],
    ['Conto', 'Saldo iniziale', 'Movimenti', 'Saldo attuale'],
    ...balances.map((b) => [b.name, r2(b.initial), r2(b.balance - b.initial), r2(b.balance)]),
  ];
  await api(`${SHEETS}/${id}/values/${encodeURIComponent('Riepilogo!A1:D')}:clear`, { method: 'POST' });
  // Formati della tabella dei conti, che si sposta in base al numero di mesi.
  const ids = await sheetIds(id);
  const start = 7 + rows.length; // riga dell'intestazione "Conto" (0-based)
  const R = ids.Riepilogo;
  await api(`${SHEETS}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        { repeatCell: { range: { sheetId: R, startRowIndex: 6, startColumnIndex: 0, endColumnIndex: 4 }, cell: { userEnteredFormat: {} }, fields: 'userEnteredFormat(textFormat,backgroundColor)' } },
        { repeatCell: { range: { sheetId: R, startRowIndex: 6, endRowIndex: start, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'mmmm yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } },
        { repeatCell: { range: { sheetId: R, startRowIndex: start, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }, fields: 'userEnteredFormat.numberFormat' } },
        { repeatCell: { range: { sheetId: R, startRowIndex: start, endRowIndex: start + 1, startColumnIndex: 0, endColumnIndex: 4 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.88, green: 0.95, blue: 0.94 } } }, fields: 'userEnteredFormat(textFormat,backgroundColor)' } },
      ],
    }),
  });
  await api(`${SHEETS}/${id}/values/${encodeURIComponent('Riepilogo!A1')}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values }),
  });
}

/** Chiavi delle righe (dalla riga 1), per trovare quella da aggiornare o eliminare. */
export async function readKeys(sheet: SheetName): Promise<string[]> {
  const id = await ensureSpreadsheet();
  const c = keyCol(sheet);
  const range = sheet === 'Conti' ? 'Conti!A:B' : `${q(sheet)}!${c}:${c}`;
  const res = await api<{ values?: string[][] }>(`${SHEETS}/${id}/values/${encodeURIComponent(range)}`);
  return (res.values ?? []).map((r) => {
    if (sheet === 'Spese' || sheet === 'Ricorrenti' || sheet === 'Dare e avere') return r[0] ?? '';
    if (sheet === 'Conti') return contiKey((r[1] ?? '').toLowerCase().startsWith('cart') ? 'carta' : 'conto', r[0] ?? '');
    return nameKey(r[0] ?? '');
  });
}

export async function appendRows(sheet: SheetName, rows: (string | number)[][]): Promise<void> {
  const id = await ensureSpreadsheet();
  await api(`${SHEETS}/${id}/values/${encodeURIComponent(`${q(sheet)}!A1`)}:append?valueInputOption=RAW&insertDataOption=OVERWRITE`, {
    method: 'POST',
    body: JSON.stringify({ values: rows }),
  });
}

/** Aggiorna la riga con quella chiave, oppure la aggiunge in fondo. */
export async function upsertRow(sheet: SheetName, key: string, values: (string | number)[]): Promise<void> {
  const id = await ensureSpreadsheet();
  const index = (await readKeys(sheet)).indexOf(key);
  if (index === -1) return appendRows(sheet, [values]);
  const range = encodeURIComponent(`${q(sheet)}!A${index + 1}:${lastCol(sheet)}${index + 1}`);
  await api(`${SHEETS}/${id}/values/${range}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [values] }),
  });
}

export async function deleteRow(sheet: SheetName, key: string): Promise<void> {
  const id = await ensureSpreadsheet();
  const index = (await readKeys(sheet)).indexOf(key);
  if (index === -1) return;
  const meta = await api<{ sheets: { properties: { sheetId: number; title: string } }[] }>(
    `${SHEETS}/${id}?fields=sheets.properties(sheetId,title)`,
  );
  const sheetId = meta.sheets.find((s) => s.properties.title === sheet)?.properties.sheetId;
  if (sheetId === undefined) return;
  await api(`${SHEETS}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: index, endIndex: index + 1 } } }],
    }),
  });
}
