import Dexie, { type Table } from 'dexie';
import type { Account, Expense, Market, Method, Product } from './types';
import type { Recurring } from './recurring';

export interface LocalExpense extends Expense {
  synced: 0 | 1;
}

/** Operazioni in attesa di essere inviate al Google Sheet, nell'ordine in cui sono state fatte. */
export type OutboxItem =
  | { seq?: number; op: 'add' | 'update'; id: string; expense: Expense }
  | { seq?: number; op: 'delete'; id: string }
  | { seq?: number; op: 'product'; id: string; product: Product }
  | { seq?: number; op: 'market'; id: string; market: Market }
  | { seq?: number; op: 'recurring'; id: string; recurring: Recurring }
  | { seq?: number; op: 'recurringDelete'; id: string }
  | { seq?: number; op: 'account'; id: string; account: Account }
  | { seq?: number; op: 'method'; id: string; method: Method }
  | { seq?: number; op: 'contiDelete'; id: string };

class SpeseDB extends Dexie {
  expenses!: Table<LocalExpense, string>;
  outbox!: Table<OutboxItem, number>;
  products!: Table<Product, string>; // prodotti creati o modificati dall'utente
  markets!: Table<Market, string>; // market creati o modificati dall'utente
  recurring!: Table<Recurring, string>;
  accounts!: Table<Account, string>;
  methods!: Table<Method, string>;

  constructor() {
    super('spese-a-voce');
    this.version(1).stores({
      expenses: 'id, date, synced',
      outbox: '++seq',
      products: 'id',
      markets: 'id',
    });
    this.version(2).stores({ recurring: 'id' });
    this.version(3).stores({ accounts: 'id', methods: 'id' });
  }
}

export const db = new SpeseDB();
