/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { db, kvGet } from "../db";
import type {
  Branch,
  BranchTransaction,
  CashFlow,
  Customer,
  Product,
  Purchase,
  Sale,
  StockMovement,
  Supplier,
  SystemLog,
  User,
} from "../types";
import { encryptBackupJson, decryptBackupJson, isEncryptedBackup } from "../utils/backupCrypto";
import type { ThemeConfig } from "../utils/themes";

export type BackupPayload = {
  version: string;
  timestamp: string;
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  suppliers: Supplier[];
  customers: Customer[];
  transactions: CashFlow[];
  purchases: Purchase[];
  users: User[];
  branches: Branch[];
  branchTransactions: BranchTransaction[];
  storeSettings: unknown;
  quickProductTabs: unknown;
  themeConfig: ThemeConfig;
  onboardingDone: boolean;
  logs: SystemLog[];
};

export async function buildBackupPayload(args: {
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  suppliers: Supplier[];
  customers: Customer[];
  transactions: CashFlow[];
  purchases: Purchase[];
  users: User[];
  storeSettings: unknown;
  quickProductTabs: unknown;
  themeConfig: ThemeConfig;
}): Promise<BackupPayload> {
  const [onboardingDone, logs, branchesArr, branchTxArr] = await Promise.all([
    kvGet<boolean>("mpos_onboarding_done"),
    db.logs.toArray(),
    db.branches.toArray(),
    db.branchTransactions.toArray(),
  ]);
  return {
    version: "1.3",
    timestamp: new Date().toISOString(),
    products: args.products,
    sales: args.sales,
    movements: args.movements,
    suppliers: args.suppliers,
    customers: args.customers,
    transactions: args.transactions,
    purchases: args.purchases,
    users: args.users,
    branches: branchesArr,
    branchTransactions: branchTxArr,
    storeSettings: args.storeSettings,
    quickProductTabs: args.quickProductTabs,
    themeConfig: args.themeConfig,
    onboardingDone: onboardingDone ?? false,
    logs,
  };
}

export function downloadEncryptedBackup(encrypted: string, filename: string): void {
  const backupBlob = new Blob([encrypted], { type: "application/json;charset=utf-8" });
  const backupUrl = URL.createObjectURL(backupBlob);
  const downloadAnchor = document.createElement("a");
  downloadAnchor.setAttribute("href", backupUrl);
  downloadAnchor.setAttribute("download", filename);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  document.body.removeChild(downloadAnchor);
  URL.revokeObjectURL(backupUrl);
}

export async function encryptAndDownloadBackup(payload: BackupPayload, passphrase: string): Promise<void> {
  const encrypted = await encryptBackupJson(JSON.stringify(payload), passphrase);
  downloadEncryptedBackup(encrypted, `Market_Backup_${new Date().toISOString().split("T")[0]}.mposbak`);
}

export type ParsedBackup = BackupPayload & { purchases?: Purchase[] };

export function validateBackupShape(parsed: unknown): { ok: true; data: ParsedBackup } | { ok: false; error: string } {
  if (!parsed || typeof parsed !== "object") return { ok: false, error: "Yedek dosyası okunamadı." };
  const p = parsed as Record<string, unknown>;
  const tablesOk =
    Array.isArray(p.products) &&
    Array.isArray(p.sales) &&
    Array.isArray(p.movements) &&
    Array.isArray(p.suppliers) &&
    Array.isArray(p.customers) &&
    Array.isArray(p.transactions) &&
    Array.isArray(p.users);
  if (!tablesOk) return { ok: false, error: "Yedek dosyası eksik tablolar içeriyor." };

  const rowsHaveId = (rows: unknown[]) =>
    rows.every(row => row !== null && typeof row === "object" && typeof (row as { id?: unknown }).id === "string");
  const purchasesRows = Array.isArray(p.purchases) ? p.purchases : [];
  const logsRows = Array.isArray(p.logs) ? p.logs : [];
  const branchesRows = Array.isArray(p.branches) ? p.branches : [];
  const branchTxRows = Array.isArray(p.branchTransactions) ? p.branchTransactions : [];
  if (
    !rowsHaveId(p.products as unknown[]) ||
    !rowsHaveId(p.sales as unknown[]) ||
    !rowsHaveId(p.movements as unknown[]) ||
    !rowsHaveId(p.suppliers as unknown[]) ||
    !rowsHaveId(p.customers as unknown[]) ||
    !rowsHaveId(p.transactions as unknown[]) ||
    !rowsHaveId(p.users as unknown[]) ||
    !rowsHaveId(purchasesRows) ||
    !rowsHaveId(logsRows) ||
    !rowsHaveId(branchesRows) ||
    !rowsHaveId(branchTxRows)
  ) {
    return { ok: false, error: "Yedek dosyası bozuk: bazı kayıtlarda geçerli id yok." };
  }
  return { ok: true, data: p as ParsedBackup };
}

export async function decryptBackupPlain(backupString: string, passphrase: string | null): Promise<string> {
  if (isEncryptedBackup(backupString)) {
    if (!passphrase) throw new Error("Parola gerekli.");
    return decryptBackupJson(backupString, passphrase);
  }
  return backupString;
}

export async function restoreBackupToDb(parsed: ParsedBackup): Promise<void> {
  const purchasesRows = Array.isArray(parsed.purchases) ? parsed.purchases : [];
  const logsRows = Array.isArray(parsed.logs) ? parsed.logs : [];
  const branchesRows = Array.isArray(parsed.branches) ? parsed.branches : [];
  const branchTxRows = Array.isArray(parsed.branchTransactions) ? parsed.branchTransactions : [];
  await db.transaction(
    "rw",
    [
      db.products, db.sales, db.movements, db.suppliers, db.customers,
      db.transactions, db.purchases, db.users, db.kv, db.logs,
      db.branches, db.branchTransactions,
    ],
    async () => {
      const restore = async <T extends { id: string }>(
        table: import("dexie").Table<T, string>,
        rows: T[]
      ) => {
        await table.clear();
        if (rows.length > 0) await table.bulkPut(rows);
      };
      await restore(db.products, parsed.products);
      await restore(db.sales, parsed.sales);
      await restore(db.movements, parsed.movements);
      await restore(db.suppliers, parsed.suppliers);
      await restore(db.customers, parsed.customers);
      await restore(db.transactions, parsed.transactions);
      await restore(db.purchases, purchasesRows);
      await restore(db.users, parsed.users);
      await restore(db.logs, logsRows);
      await restore(db.branches, branchesRows);
      await restore(db.branchTransactions, branchTxRows);

      if (parsed.storeSettings) {
        await db.kv.put({ key: "mpos_store_settings", value: JSON.stringify(parsed.storeSettings) });
      }
      if (parsed.quickProductTabs) {
        await db.kv.put({ key: "mpos_quick_buttons", value: JSON.stringify(parsed.quickProductTabs) });
      }
      if (parsed.themeConfig) {
        await db.kv.put({ key: "mpos_theme_config", value: JSON.stringify(parsed.themeConfig) });
      }
      if (parsed.onboardingDone != null) {
        await db.kv.put({ key: "mpos_onboarding_done", value: JSON.stringify(!!parsed.onboardingDone) });
      }
    }
  );
}
