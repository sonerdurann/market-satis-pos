/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { cancelPendingSaves, db } from "../db";
import type { CashFlow } from "../types";
import { newId } from "../utils/id";
import { roundMoney } from "../utils/money";

export type ZReportPlan = {
  stamp: number;
  nextLastZReportTimestamp: number;
  devirTx: CashFlow | null;
  audit: string;
};

/** Z raporu damgası + isteğe bağlı nakit devir hareketi (damga+1ms). */
export function planZReport(args: {
  openingCash?: number;
  userName: string;
}): ZReportPlan {
  const stamp = Date.now();
  const openingCash = args.openingCash;
  const hasDevir = typeof openingCash === "number" && Number.isFinite(openingCash) && openingCash > 0;
  const devirTx: CashFlow | null = hasDevir
    ? {
        id: newId("cf_devir"),
        type: "Devir",
        amount: roundMoney(openingCash!),
        description: `Z Raporu devir bakiyesi (${new Date(stamp).toLocaleDateString("tr-TR")})`,
        date: new Date(stamp + 1).toISOString(),
        user: args.userName,
      }
    : null;
  return {
    stamp,
    nextLastZReportTimestamp: stamp,
    devirTx,
    audit: `Z raporu kesildi. Devir: ${hasDevir ? roundMoney(openingCash!).toFixed(2) : "0.00"}`,
  };
}

/** Atomically persist updated Z-report timestamp and optional opening cash carry-over tx. */
export async function persistZReport(
  plan: ZReportPlan,
  nextSettings: Record<string, unknown>
): Promise<void> {
  cancelPendingSaves([db.transactions]);
  await db.transaction("rw", [db.kv, db.transactions], async () => {
    await db.kv.put({ key: "mpos_store_settings", value: JSON.stringify(nextSettings) });
    if (plan.devirTx) {
      await db.transactions.add(plan.devirTx);
    }
  });
}
