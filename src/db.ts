import Dexie, { Table } from "dexie";
import { newId } from "./utils/id";
import type {
  Product,
  Sale,
  StockMovement,
  Supplier,
  Customer,
  CashFlow,
  Purchase,
  User,
  SystemLog,
  Branch,
  BranchTransaction,
} from "./types";

// Tek-değer (key-value) kayıtları için: storeSettings, activeUser
interface KVRecord {
  key: string;
  value: string; // JSON string
}

class MarketDB extends Dexie {
  products!: Table<Product, string>;
  sales!: Table<Sale, string>;
  movements!: Table<StockMovement, string>;
  suppliers!: Table<Supplier, string>;
  customers!: Table<Customer, string>;
  transactions!: Table<CashFlow, string>;
  purchases!: Table<Purchase, string>;
  users!: Table<User, string>;
  kv!: Table<KVRecord, string>;
  logs!: Table<SystemLog, string>;
  branches!: Table<Branch, string>;
  branchTransactions!: Table<BranchTransaction, string>;

  constructor() {
    super("MarketPOS");
    // Version 1 — original schema (do not remove; Dexie needs the chain)
    this.version(1).stores({
      products: "id, barcode, name, category",
      sales: "id, date, invoiceNo, cashierId, customerId",
      movements: "id, date, productId, type",
      suppliers: "id, companyName",
      customers: "id, fullName, phone",
      transactions: "id, date, type",
      purchases: "id, date, invoiceNo, supplierId",
      users: "id, username, role",
      kv: "key",
    });
    // Version 2 — T3-12: add expiryDate index (for SKT expiry queries) + saleChannel on sales
    this.version(2).stores({
      products: "id, barcode, name, category, expiryDate",
      sales: "id, date, invoiceNo, cashierId, customerId, saleChannel",
      movements: "id, date, productId, type",
      suppliers: "id, companyName",
      customers: "id, fullName, phone",
      transactions: "id, date, type",
      purchases: "id, date, invoiceNo, supplierId",
      users: "id, username, role",
      kv: "key",
    });
    // Version 3 — T33: sistem audit log tablosu
    this.version(3).stores({
      products: "id, barcode, name, category, expiryDate",
      sales: "id, date, invoiceNo, cashierId, customerId, saleChannel",
      movements: "id, date, productId, type",
      suppliers: "id, companyName",
      customers: "id, fullName, phone",
      transactions: "id, date, type",
      purchases: "id, date, invoiceNo, supplierId",
      users: "id, username, role",
      kv: "key",
      logs: "id, timestamp, user, action",
    });
    // Version 4 — Şube & gelir/gider takibi
    this.version(4).stores({
      products: "id, barcode, name, category, expiryDate",
      sales: "id, date, invoiceNo, cashierId, customerId, saleChannel",
      movements: "id, date, productId, type",
      suppliers: "id, companyName",
      customers: "id, fullName, phone",
      transactions: "id, date, type",
      purchases: "id, date, invoiceNo, supplierId",
      users: "id, username, role",
      kv: "key",
      logs: "id, timestamp, user, action",
      branches: "id, name, createdAt",
      branchTransactions: "id, branchId, date, type",
    });
  }
}

export const db = new MarketDB();

// ─── KV helpers ───────────────────────────────────────────────────────────────
export async function kvGet<T>(key: string): Promise<T | null> {
  const row = await db.kv.get(key);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    console.warn(`Bozuk ayar kaydı karantinaya alındı: ${key}`);
    try {
      await db.kv.put({ key: `${key}__corrupt_${Date.now()}`, value: row.value });
      await db.kv.delete(key);
    } catch {
      /* karantina başarısız — null dön */
    }
    return null;
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value: JSON.stringify(value) });
}

/** Bozuk localStorage kaydını silmeden önce yedekle. */
function quarantineLocalStorageKey(lsKey: string, raw: string): void {
  try {
    localStorage.setItem(`mpos.__corrupt.${lsKey}.${Date.now()}`, raw);
  } catch {
    /* ignore */
  }
}

// ─── Mevcut localStorage verisini IndexedDB'ye tek seferlik taşı ──────────────
export async function migrateFromLocalStorage(): Promise<{ errors: string[] }> {
  const migrated = await kvGet<boolean>("_ls_migrated");
  const retryKeys = (await kvGet<string[]>("_ls_migration_retry")) ?? [];
  if (migrated && retryKeys.length === 0) return { errors: [] };

  const keyMap: Record<string, string> = {
    mpos_products: "products",
    mpos_sales: "sales",
    mpos_movements: "movements",
    mpos_suppliers: "suppliers",
    mpos_customers: "customers",
    mpos_transactions: "transactions",
    mpos_purchases: "purchases",
    mpos_users: "users",
  };

  const keysToProcess = migrated && retryKeys.length > 0
    ? retryKeys
    : [
        ...Object.keys(keyMap),
        "mpos_store_settings",
        "mpos_active_user",
      ];

  const migratedKeys = new Set<string>();
  const errors: string[] = [];
  const stillPending: string[] = [];

  await db.transaction(
    "rw",
    [db.products, db.sales, db.movements, db.suppliers, db.customers,
     db.transactions, db.purchases, db.users, db.kv],
    async () => {
      for (const lsKey of keysToProcess) {
        const raw = localStorage.getItem(lsKey);
        if (!raw) {
          migratedKeys.add(lsKey);
          continue;
        }

        const tableName = keyMap[lsKey];
        if (tableName) {
          try {
            const arr = JSON.parse(raw) as { id: string }[];
            if (Array.isArray(arr)) {
              const valid = arr.filter(
                (row) => row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string"
              );
              if (valid.length > 0) {
                await (db as unknown as Record<string, Table<{ id: string }, string>>)[tableName].bulkPut(valid);
              }
              if (valid.length < arr.length) {
                errors.push(`${lsKey}: ${arr.length - valid.length} bozuk satır atlandı`);
              }
              migratedKeys.add(lsKey);
            } else {
              quarantineLocalStorageKey(lsKey, raw);
              errors.push(`${lsKey}: dizi değil`);
              stillPending.push(lsKey);
            }
          } catch {
            quarantineLocalStorageKey(lsKey, raw);
            errors.push(`${lsKey}: JSON bozuk`);
            stillPending.push(lsKey);
          }
          continue;
        }

        // storeSettings / activeUser
        try {
          await kvSet(lsKey, JSON.parse(raw));
          migratedKeys.add(lsKey);
        } catch {
          quarantineLocalStorageKey(lsKey, raw);
          errors.push(`${lsKey}: JSON bozuk`);
          stillPending.push(lsKey);
        }
      }

      await db.kv.put({ key: "_ls_migrated", value: JSON.stringify(true) });
      await db.kv.put({ key: "_ls_migration_retry", value: JSON.stringify(stillPending) });
      if (errors.length > 0) {
        await db.kv.put({
          key: "_ls_migration_log",
          value: JSON.stringify({ at: new Date().toISOString(), errors, pending: stillPending }),
        });
      }
    }
  );

  // Başarılı taşıma sonrası localStorage temizle (bozuk kalanlar silinmez)
  for (const key of migratedKeys) {
    if (!stillPending.includes(key)) localStorage.removeItem(key);
  }

  return { errors };
}

// ─── Debounced + incremental save (generation-safe) ───────────────────────────
// Atomik satış/iade yazılarıyla çakışmayı önlemek için generation + son snapshot.
const _saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
const _saveGenerations = new Map<string, number>();
const _pendingData = new Map<string, { id: string }[]>();

function tableKey(table: Table<unknown, string>): string {
  return (table as any).name as string;
}

async function syncTableSnapshot<T extends { id: string }>(
  table: Table<T, string>,
  items: T[]
): Promise<void> {
  await db.transaction("rw", table, async () => {
    const existingIds = (await table.toCollection().primaryKeys()) as string[];
    const newIdSet = new Set(items.map(i => i.id));
    const toDelete = existingIds.filter(id => !newIdSet.has(id));
    if (toDelete.length > 0) await table.bulkDelete(toDelete);
    if (items.length > 0) await table.bulkPut(items);
  });
}

type SaveErrorListener = (message: string) => void;
let _saveErrorListener: SaveErrorListener | null = null;

export function onSaveTableError(listener: SaveErrorListener | null): void {
  _saveErrorListener = listener;
}

export function saveTable<T extends { id: string }>(
  table: Table<T, string>,
  items: T[],
  debounceMs = 300
): void {
  const key = tableKey(table as Table<unknown, string>);
  _pendingData.set(key, items as { id: string }[]);
  const gen = (_saveGenerations.get(key) ?? 0) + 1;
  _saveGenerations.set(key, gen);

  const prev = _saveTimers.get(key);
  if (prev) clearTimeout(prev);

  _saveTimers.set(key, setTimeout(async () => {
    _saveTimers.delete(key);
    const genAtStart = _saveGenerations.get(key);
    const snapshot = (_pendingData.get(key) ?? []) as T[];
    try {
      await syncTableSnapshot(table, snapshot);
      // Yazım sırasında atomik işlem veya yeni saveTable geldiyse en güncel snapshot'ı yaz
      if (_saveGenerations.get(key) !== genAtStart) {
        const latest = (_pendingData.get(key) ?? []) as T[];
        await syncTableSnapshot(table, latest);
      }
    } catch (err) {
      console.error("saveTable error:", err);
      _saveErrorListener?.(
        "Veri diske yazılamadı. Depolama dolu olabilir — hemen yedek alın."
      );
    }
  }, debounceMs));
}

/** Atomik DB yazımı öncesi bekleyen debounce'u iptal et; bayat yazım stok bozmasın. */
export function cancelPendingSave(table: Table<{ id: string }, string>): void {
  const key = tableKey(table as Table<unknown, string>);
  const prev = _saveTimers.get(key);
  if (prev) clearTimeout(prev);
  _saveTimers.delete(key);
  _saveGenerations.set(key, (_saveGenerations.get(key) ?? 0) + 1);
}

export function cancelPendingSaves(
  tables: Table<{ id: string }, string>[]
): void {
  for (const table of tables) cancelPendingSave(table);
}

/**
 * Atomik yazım sonrası React state ile _pendingData'yı hizala.
 * Devam eden bayat saveTable yazımı gen kontrolünde bu snapshot'ı geri yazar.
 */
export function primeTableState<T extends { id: string }>(
  table: Table<T, string>,
  items: T[]
): void {
  const key = tableKey(table as Table<unknown, string>);
  _pendingData.set(key, items as { id: string }[]);
  _saveGenerations.set(key, (_saveGenerations.get(key) ?? 0) + 1);
  const prev = _saveTimers.get(key);
  if (prev) clearTimeout(prev);
  _saveTimers.delete(key);
}

// ─── Audit log yazıcı (fire-and-forget) ──────────────────────────────────────
export function addAuditLog(user: string, role: string, action: string, details: string): void {
  const log: SystemLog = {
    id: newId("log"),
    timestamp: new Date().toISOString(),
    user,
    role,
    action,
    details
  };
  db.logs.add(log).catch((err) => { console.warn("[Audit] log yazılamadı:", err); });
}

// ─── Tüm veritabanını sıfırla (tüm tablolar temizlenir) ─────────────────────
export async function resetDatabase(): Promise<void> {
  await db.transaction("rw",
    [db.products, db.sales, db.movements, db.suppliers, db.customers,
     db.transactions, db.purchases, db.users, db.kv, db.logs,
     db.branches, db.branchTransactions],
    async () => {
      await db.products.clear();
      await db.sales.clear();
      await db.movements.clear();
      await db.suppliers.clear();
      await db.customers.clear();
      await db.transactions.clear();
      await db.purchases.clear();
      await db.users.clear();
      await db.kv.clear();
      await db.logs.clear();
      await db.branches.clear();
      await db.branchTransactions.clear();
    }
  );
  Object.keys(localStorage)
    .filter(k => k.startsWith("mpos_"))
    .forEach(k => localStorage.removeItem(k));
}
