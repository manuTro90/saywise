import { db } from './db';
import { getToken } from './auth';
import { AuthError, accountToRow, appendRows, clearOrphanIds, debtToRow, deleteRow, methodToRow, ensureLayout, renameSpreadsheet, writeSummary, expenseToRow, marketToRow, nameKey, productToRow, readAll, readKeys, recurringToRow, upsertRow } from './sheets';

export type SyncResult = 'ok' | 'auth' | 'offline' | 'error';

/** Invia le operazioni in coda. Le spese con un id già presente nel foglio non vengono duplicate. */
async function flush(): Promise<void> {
  const items = await db.outbox.orderBy('seq').toArray();
  if (!items.length) return;
  let existing: Set<string> | null = null;
  let recurringTouched = false;

  for (const item of items) {
    switch (item.op) {
      case 'add':
        existing ??= new Set(await readKeys('Spese'));
        if (!existing.has(item.id)) await appendRows('Spese', [expenseToRow(item.expense)]);
        existing.add(item.id);
        break;
      case 'update':
        await upsertRow('Spese', item.id, expenseToRow(item.expense));
        break;
      case 'delete':
        await deleteRow('Spese', item.id);
        break;
      case 'product':
        await upsertRow('Prodotti', nameKey(item.product.name), productToRow(item.product));
        break;
      case 'market':
        await upsertRow('Market', nameKey(item.market.name), marketToRow(item.market));
        break;
      case 'recurring':
        await upsertRow('Ricorrenti', item.id, recurringToRow(item.recurring));
        recurringTouched = true;
        break;
      case 'recurringDelete':
        await deleteRow('Ricorrenti', item.id);
        break;
      case 'account':
        await upsertRow('Conti', item.id, accountToRow(item.account));
        break;
      case 'method':
        await upsertRow('Conti', item.id, methodToRow(item.method));
        break;
      case 'contiDelete':
        await deleteRow('Conti', item.id);
        break;
      case 'debt':
        await upsertRow('Dare e avere', item.id, debtToRow(item.debt));
        break;
      case 'debtDelete':
        await deleteRow('Dare e avere', item.id);
        break;
    }
    await db.outbox.delete(item.seq!);
    if (item.op === 'add' || item.op === 'update') await db.expenses.update(item.id, { synced: 1 });
  }
  // Le date del foglio Ricorrenti restano date anche nelle righe appena scritte.
  if (recurringTouched) await ensureLayout();
}

/** Scarica dal foglio: così le modifiche fatte a mano nello Sheet o da un altro telefono arrivano in app. */
async function pull(): Promise<Awaited<ReturnType<typeof readAll>>> {
  const data = await readAll();
  const pending = new Set((await db.outbox.toArray()).map((o) => o.id));
  await db.transaction('rw', [db.expenses, db.products, db.markets, db.recurring, db.accounts, db.methods, db.debts], async () => {
    const remoteIds = new Set(data.expenses.map((e) => e.id));
    const stale = (await db.expenses.where('synced').equals(1).primaryKeys()).filter((id) => !remoteIds.has(id) && !pending.has(id));
    await db.expenses.bulkDelete(stale);
    await db.expenses.bulkPut(data.expenses.filter((e) => !pending.has(e.id)).map((e) => ({ ...e, synced: 1 as const })));
    await db.products.bulkPut(data.products.filter((p) => !pending.has(p.id)));
    await db.markets.bulkPut(data.markets.filter((m) => !pending.has(m.id)));
    // Conti e carte: il foglio è la fonte di verità (se ne contiene), tranne le modifiche ancora da inviare.
    if (data.accounts.length || data.methods.length) {
      for (const [table, remote] of [[db.accounts, data.accounts], [db.methods, data.methods]] as const) {
        const ids = new Set(remote.map((x) => x.id));
        const local = await table.toArray();
        await table.bulkDelete(local.filter((x) => !ids.has(x.id) && !pending.has(x.id)).map((x) => x.id));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (table as any).bulkPut(remote.filter((x) => !pending.has(x.id)));
      }
    }
    // Dare e avere: il foglio è la fonte di verità, tranne le modifiche ancora da inviare.
    const remoteDebts = new Set(data.debts.map((d) => d.id));
    const localDebts = await db.debts.toArray();
    await db.debts.bulkDelete(localDebts.filter((d) => !remoteDebts.has(d.id) && !pending.has(d.id)).map((d) => d.id));
    await db.debts.bulkPut(data.debts.filter((d) => !pending.has(d.id)));
    // Ricorrenti: il foglio è la fonte di verità, tranne quelle con modifiche ancora da inviare.
    const remoteRec = new Set(data.recurring.map((r) => r.id));
    const localRec = await db.recurring.toArray();
    await db.recurring.bulkDelete(localRec.filter((r) => !remoteRec.has(r.id) && !pending.has(r.id)).map((r) => r.id));
    // "last" più avanzato vince: evita di registrare di nuovo scadenze già registrate su questo telefono.
    const localLast = new Map(localRec.map((r) => [r.id, r.last]));
    await db.recurring.bulkPut(
      data.recurring.filter((r) => !pending.has(r.id)).map((r) => {
        const l = localLast.get(r.id);
        return l && (!r.last || l > r.last) ? { ...r, last: l } : r;
      }),
    );
  });
  return data;
}

let running: Promise<SyncResult> | null = null;
let layoutChecked = false;

export function syncAll(): Promise<SyncResult> {
  running ??= (async (): Promise<SyncResult> => {
    if (!navigator.onLine) return 'offline';
    if (!getToken()) return 'auth';
    try {
      if (!layoutChecked) {
        await ensureLayout();
        await renameSpreadsheet();
        layoutChecked = true;
      }
      await flush();
      const data = await pull();
      // Dispositivo nuovo e foglio senza conti: invio i conti e le carte iniziali.
      if (localStorage.getItem('seedConti')) {
        if (!data.accounts.length && !data.methods.length) {
          for (const account of await db.accounts.toArray()) await db.outbox.add({ op: 'account', id: account.id, account });
          for (const method of await db.methods.toArray()) await db.outbox.add({ op: 'method', id: method.id, method });
          await flush();
        }
        localStorage.removeItem('seedConti');
      }
      await clearOrphanIds(data.orphanRows);
      await writeSummary(data.expenses, data.accounts.length ? data.accounts : await db.accounts.toArray());
      return 'ok';
    } catch (e) {
      if (e instanceof AuthError) return 'auth';
      console.error(e);
      return navigator.onLine ? 'error' : 'offline';
    }
  })().finally(() => (running = null));
  return running;
}
