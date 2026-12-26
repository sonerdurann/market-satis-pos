/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 *
 * Askıdaki fişler — tek kaynak IndexedDB (KV). localStorage yalnızca yedek ayna.
 */

import { kvGet, kvSet } from "../db";
import type { Customer, SaleDetail } from "../types";

export const HELD_CARTS_KEY = "mpos_held_carts";
/** Askıdaki fişler bu süreden sonra otomatik düşer (rezerv stok serbest kalır). */
export const HELD_CART_MAX_AGE_MS = 48 * 60 * 60 * 1000;

export type HeldCart = {
  id: string;
  /** ISO timestamp — yaşlandırma için */
  heldAt: string;
  /** Ekranda gösterilen kısa saat metni */
  timestamp: string;
  cart: SaleDetail[];
  customer: Customer | null;
  discountRate: number;
  note: string;
  channel: "Market" | "Yemek";
};

function isSaleDetailLike(row: unknown): row is SaleDetail {
  if (!row || typeof row !== "object") return false;
  const d = row as SaleDetail;
  return typeof d.productId === "string" && typeof d.quantity === "number" && d.quantity > 0;
}

export function normalizeHeldCart(raw: unknown): HeldCart | null {
  if (!raw || typeof raw !== "object") return null;
  const h = raw as Partial<HeldCart> & { cart?: unknown };
  if (typeof h.id !== "string" || !Array.isArray(h.cart)) return null;
  const cart = h.cart.filter(isSaleDetailLike);
  if (cart.length === 0) return null;
  const heldAt = typeof h.heldAt === "string" && h.heldAt
    ? h.heldAt
    : new Date().toISOString();
  return {
    id: h.id,
    heldAt,
    timestamp: typeof h.timestamp === "string" ? h.timestamp : new Date(heldAt).toLocaleTimeString("tr-TR"),
    cart,
    customer: (h.customer as Customer | null) ?? null,
    discountRate: typeof h.discountRate === "number" ? h.discountRate : 0,
    note: typeof h.note === "string" ? h.note : "",
    channel: h.channel === "Yemek" ? "Yemek" : "Market",
  };
}

export function pruneHeldCarts(carts: HeldCart[], now = Date.now()): HeldCart[] {
  return carts.filter(c => {
    const t = Date.parse(c.heldAt);
    if (!Number.isFinite(t)) return true;
    return now - t <= HELD_CART_MAX_AGE_MS;
  });
}

export function computeReservedStock(carts: HeldCart[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const hc of carts) {
    for (const item of hc.cart) {
      map[item.productId] = (map[item.productId] || 0) + item.quantity;
    }
  }
  return map;
}

function readLocalStorageHeld(): HeldCart[] {
  try {
    const raw = localStorage.getItem(HELD_CARTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return pruneHeldCarts(parsed.map(normalizeHeldCart).filter((x): x is HeldCart => !!x));
  } catch {
    return [];
  }
}

/** KV birincil; boş KV + dolu LS → migrate. Asla boş liste ile rezervi silmeden önce LS'yi yok sayma. */
export async function loadHeldCarts(): Promise<HeldCart[]> {
  let fromKv: HeldCart[] = [];
  try {
    const saved = await kvGet<unknown>(HELD_CARTS_KEY);
    if (Array.isArray(saved)) {
      fromKv = pruneHeldCarts(saved.map(normalizeHeldCart).filter((x): x is HeldCart => !!x));
    }
  } catch {
    fromKv = [];
  }

  const fromLs = readLocalStorageHeld();

  if (fromKv.length > 0) {
    // KV güncel kaynak — LS aynasını güncelle
    try { localStorage.setItem(HELD_CARTS_KEY, JSON.stringify(fromKv)); } catch { /* ignore */ }
    return fromKv;
  }

  if (fromLs.length > 0) {
    await kvSet(HELD_CARTS_KEY, fromLs).catch(() => {});
    return fromLs;
  }

  return [];
}

export async function saveHeldCarts(carts: HeldCart[]): Promise<void> {
  const pruned = pruneHeldCarts(carts);
  await kvSet(HELD_CARTS_KEY, pruned);
  try {
    localStorage.setItem(HELD_CARTS_KEY, JSON.stringify(pruned));
  } catch {
    /* storage dolu — KV birincil kaldı */
  }
}

export function createHeldCart(input: {
  cart: SaleDetail[];
  customer: Customer | null;
  discountRate: number;
  note: string;
  channel: "Market" | "Yemek";
  id: string;
}): HeldCart {
  const now = new Date();
  return {
    id: input.id,
    heldAt: now.toISOString(),
    timestamp: now.toLocaleTimeString("tr-TR"),
    cart: [...input.cart],
    customer: input.customer,
    discountRate: input.discountRate,
    note: input.note,
    channel: input.channel,
  };
}
