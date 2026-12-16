export type Unit = 'pz' | 'kg' | 'l';

export type ExpenseKind = 'prodotto' | 'scontrino';

export type Flow = 'uscita' | 'entrata' | 'trasferimento';

/** Conto (bancario, ricaricabile, contanti) con il saldo di partenza. */
export interface Account {
  id: string;
  name: string;
  aliases: string[];
  initial: number;
}

/** Carta o metodo di pagamento, collegato a un conto (da cui escono i soldi). */
export interface Method {
  id: string;
  name: string;
  account: string; // nome del conto
  aliases: string[];
}

export type MarketType = 'supermercato' | 'discount' | 'online' | 'negozio' | 'altro';

export interface Market {
  id: string;
  name: string;
  aliases: string[];
  type: MarketType;
  favorite: boolean;
}

export interface Product {
  id: string;
  name: string;
  aliases: string[];
  category: string;
  unit: Unit;
}

export interface Expense {
  id: string;
  createdAt: string; // ISO datetime
  date: string; // YYYY-MM-DD
  marketId: string | null;
  marketName: string;
  productId: string | null;
  productName: string; // nome del prodotto o descrizione (es. "Cena")
  category: string;
  quantity: number | null; // espressa nell'unità base
  unit: Unit | null;
  total: number;
  unitPrice: number | null; // total / quantity
  kind: ExpenseKind;
  raw: string; // testo originale dettato
  payment: string; // carta o metodo, es. "Debito Intesa"
  account: string; // conto: da cui escono (o in cui entrano) i soldi
  toAccount: string; // solo trasferimenti: conto di arrivo
  flow: Flow;
}

/** Una spesa riconosciuta dal parser, ancora da confermare. */
export interface Draft {
  date: string;
  market: { id: string | null; name: string; span: string; confidence: number } | null;
  product: { id: string | null; name: string; span: string; confidence: number } | null;
  category: string;
  quantity: number | null;
  unit: Unit | null;
  total: number | null;
  priceConfidence: number;
  kind: ExpenseKind;
  raw: string;
  payment: { name: string; span: string; confidence: number } | null;
  account: string | null; // trasferimenti: conto di partenza
  toAccount: string | null; // trasferimenti: conto di arrivo
  flow: Flow;
}
