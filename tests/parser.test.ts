import { describe, expect, it } from 'vitest';
import { parse } from '../src/lib/parser/parse';
import { wordToNumber } from '../src/lib/parser/numbers';
import { BASE_MARKETS, BASE_PRODUCTS } from '../src/lib/dictionary';

// Lunedì 14 dicembre 2026
const ctx = { markets: BASE_MARKETS, products: BASE_PRODUCTS, today: new Date(2026, 11, 14) };
const one = (s: string) => parse(s, ctx)[0];

describe('numeri a lettere', () => {
  it.each([
    ['trentadue', 32], ['ventuno', 21], ['centottanta', 180], ['duemilacinquecento', 2500], ['milano', null],
  ])('%s → %s', (w, n) => expect(wordToNumber(w)).toBe(n));
});

describe('parser', () => {
  it('prodotto con quantità, prezzo e market', () => {
    const d = one('Finish 60 pastiglie 11,90 € da Esselunga');
    expect(d.product?.name).toBe('Pastiglie lavastoviglie Finish');
    expect(d.market?.name).toBe('Esselunga');
    expect(d).toMatchObject({ total: 11.9, quantity: 60, unit: 'pz', kind: 'prodotto', category: 'Casa e pulizia' });
  });

  it('totale scontrino', () => {
    const d = one('Ho speso 32 euro da Esselunga per la spesa');
    expect(d).toMatchObject({ total: 32, kind: 'scontrino', category: 'Alimentari', date: '2026-12-14' });
    expect(d.market?.name).toBe('Esselunga');
  });

  it('numeri a voce e date', () => {
    const d = one('ieri dodici euro e novanta da lidl due chili di mele');
    expect(d).toMatchObject({ total: 12.9, quantity: 2, unit: 'kg', date: '2026-12-13' });
    expect(d.product?.name).toBe('Mele');
    expect(d.market?.name).toBe('Lidl');
  });

  it('errore di trascrizione del market', () => {
    expect(one('latte 1,29 da lì del').market?.name).toBe('Lidl');
  });

  it('più prodotti in una frase', () => {
    const ds = parse('da Lidl latte 1,29, poi pane 2,10', ctx);
    expect(ds.map((d) => [d.product?.name, d.total])).toEqual([['Latte', 1.29], ['Pane', 2.1]]);
    expect(ds.every((d) => d.market?.name === 'Lidl')).toBe(true);
  });

  it('market sconosciuto e ristorante', () => {
    const d = one('sabato cena al ristorante da Mario 45 euro');
    expect(d).toMatchObject({ total: 45, kind: 'scontrino', category: 'Ristorazione', date: '2026-12-12' });
    expect(d.market?.name).toBe('Mario');
    expect(d.product?.name).toBe('Cena');
  });

  it('Amazon e grammi', () => {
    const d = one('caffè 500 grammi 6,49 su Amazon');
    expect(d).toMatchObject({ quantity: 0.5, unit: 'kg', total: 6.49 });
    expect(d.market?.name).toBe('Amazon');
    expect(d.product?.name).toBe('Caffè');
  });
});

describe('pagamenti ed entrate', () => {
  it('metodo di pagamento', () => {
    const d = one('pane 2,10 da Conad con la carta Intesa');
    expect(d.payment?.name).toBe('Debito Intesa');
    expect(d.product?.name).toBe('Pane');
    expect(d.market?.name).toBe('Conad');
    expect(one('benzina 50 euro in contanti').payment?.name).toBe('Contanti');
    expect(one('ho speso 20 euro su Amazon con PayPal').payment?.name).toBe('PayPal');
  });

  it('entrate', () => {
    const d = one('ho ricevuto lo stipendio 1500 euro su Revolut');
    expect(d).toMatchObject({ flow: 'entrata', total: 1500, category: 'Stipendio', kind: 'scontrino' });
    expect(d.product?.name).toBe('Stipendio');
    expect(d.payment?.name).toBe('Carta Revolut');
    expect(one('incassato 40 euro per la bici venduta su vinted').category).toBe('Vendite');
    expect(one('latte 1,29 da Lidl').flow).toBe('uscita');
  });
});

import { dueDates, nextDate, nthDate } from '../src/lib/recurring';

describe('ricorrenti', () => {
  const base = { id: 'r', description: 'Affitto', flow: 'uscita' as const, total: 700, category: 'Bollette', marketName: '', payment: '', end: null, last: null };
  it('fine mese nei mesi corti', () => {
    const r = { ...base, frequency: 'mensile' as const, start: '2026-01-31' };
    expect([0, 1, 2].map((n) => nthDate(r, n))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });
  it('scadenze arretrate e prossima', () => {
    const r = { ...base, frequency: 'mensile' as const, start: '2026-10-05' };
    expect(dueDates(r, '2026-12-14')).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(dueDates({ ...r, last: '2026-11-05' }, '2026-12-14')).toEqual(['2026-12-05']);
    expect(nextDate(r, '2026-12-14')).toBe('2027-01-05');
    expect(dueDates({ ...r, end: '2026-11-30' }, '2026-12-14')).toEqual(['2026-10-05', '2026-11-05']);
  });
  it('settimanale', () => {
    const r = { ...base, frequency: 'settimanale' as const, start: '2026-12-01' };
    expect(dueDates(r, '2026-12-14')).toEqual(['2026-12-01', '2026-12-08']);
  });
});

describe('conti e trasferimenti', () => {
  it('carta e conto', () => {
    expect(one('cena 30 euro con la carta di credito Webank').payment?.name).toBe('Credito Webank');
    const d = one('pane 2 euro con Webank');
    expect(d.payment).toMatchObject({ name: 'Debito Webank', confidence: 0.5 }); // due carte: da confermare
    expect(one('libro 12 euro su Amazon con PayPal').payment?.name).toBe('PayPal');
    expect(one('caffè 1,20 al bar con bancomat pay').payment?.name).toBe('BancomatPay');
    expect(one('pizza 8 euro con Satispay').payment?.name).toBe('Satispay');
    expect(one('bolletta luce 80 euro addebito su BBVA').payment?.name).toBe('Addebito BBVA');
    expect(one('pane 2 euro con il bancomat Intesa').payment?.name).toBe('Debito Intesa');
  });
  it('trasferimenti', () => {
    expect(one('trasferito 100 euro da Intesa a Revolut')).toMatchObject({ flow: 'trasferimento', total: 100, account: 'Intesa Sanpaolo', toAccount: 'Revolut' });
    expect(one('prelevato 50 euro da BBVA')).toMatchObject({ account: 'BBVA', toAccount: 'Contanti', total: 50 });
    expect(one('ricaricato Revolut 30 euro da Webank')).toMatchObject({ account: 'Webank', toAccount: 'Revolut', total: 30 });
    expect(one('versato 200 euro su Intesa')).toMatchObject({ account: 'Contanti', toAccount: 'Intesa Sanpaolo' });
  });
});

import { parseDebt } from '../src/lib/debts';

describe('dare e avere', () => {
  const t = new Date(2026, 11, 14);
  it.each([
    ['devo dare 20 euro a Marco per la cena', { direction: 'dare', person: 'Marco', total: 20, description: 'La cena' }],
    ['Luca mi deve 15 euro', { direction: 'avere', person: 'Luca', total: 15 }],
    ['ho prestato 50 euro a Giulia', { direction: 'avere', person: 'Giulia', total: 50 }],
    ['devo avere 30 euro da Sara per il regalo', { direction: 'avere', person: 'Sara', total: 30, description: 'Il regalo' }],
    ['Paolo mi ha prestato 10 euro', { direction: 'dare', person: 'Paolo', total: 10 }],
    ['devo 12,50 euro a Anna Rossi', { direction: 'dare', person: 'Anna Rossi', total: 12.5 }],
  ])('%s', (s, expected) => expect(parseDebt(s, t)).toMatchObject(expected));
  it('spesa normale', () => expect(parseDebt('latte 1,29 da Lidl', t)).toBeNull());
});
