/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { cancelPendingSaves, db } from "../db";
import type { Product, Sale, StockMovement, StockMovementType } from "../types";
import { newId } from "../utils/id";
import { roundQty } from "../utils/quantity";

export type ProductUpdatePlan = {
  nextProducts: Product[];
  nextMovements: StockMovement[];
  movement: StockMovement | null;
  updated: Product;
};

export type BulkPricePlan = {
  nextProducts: Product[];
  affectedCount: number;
  floorHits: number;
  audit: string;
};

export type BulkStockPlan = {
  nextProducts: Product[];
  nextMovements: StockMovement[];
  newMovements: StockMovement[];
  audit: string;
};

export function planUpdateProduct(args: {
  product: Product;
  products: Product[];
  movements: StockMovement[];
  userName: string;
}): ProductUpdatePlan {
  const { product: prod, products, movements, userName } = args;
  const oldProd = products.find(p => p.id === prod.id);
  let movement: StockMovement | null = null;
  if (oldProd && oldProd.currentStock !== prod.currentStock) {
    const diff = roundQty(prod.currentStock - oldProd.currentStock, prod.unit);
    movement = {
      id: newId("mov_edit"),
      productId: prod.id,
      productName: prod.name,
      type: "Sayım Farkı" as StockMovementType,
      quantity: diff,
      price: prod.purchasePrice,
      date: new Date().toISOString(),
      description: "Ürün kartı düzenlemesinde stok manuel güncellendi.",
      user: userName,
    };
  }
  return {
    updated: prod,
    movement,
    nextProducts: products.map(p => (p.id === prod.id ? prod : p)),
    nextMovements: movement ? [movement, ...movements] : movements,
  };
}

export function productDeleteWarnings(args: {
  product: Product;
  sales: Sale[];
  movements: StockMovement[];
}): string[] {
  const { product: prod, sales, movements } = args;
  const warnings: string[] = [];
  const hasSales = sales.some(s => !s.isReturned && s.details.some(d => d.productId === prod.id));
  if (hasSales) {
    warnings.push(`"${prod.name}" ürününün aktif satış geçmişi var. Silmek raporlardaki kategori ve kar dağılımını bozabilir.`);
  }
  const hasMovements = movements.some(m => m.productId === prod.id);
  if (hasMovements && !hasSales) {
    warnings.push(`"${prod.name}" ürününün stok hareketi geçmişi var. Silindikten sonra bu hareketler ürünsüz kalır.`);
  }
  if (prod.currentStock > 0) {
    warnings.push(`"${prod.name}" ürününün rafta ${prod.currentStock} adet stoğu var. Silmek bu stoku yok eder.`);
  }
  return warnings;
}

export function planBulkUpdatePrices(args: {
  products: Product[];
  category: string;
  percentChange: number;
  isIncrease: boolean;
}): BulkPricePlan {
  const { products, category, percentChange, isIncrease } = args;
  const affected = products.filter(p => category === "" || p.category === category);
  const mult = isIncrease ? 1 + percentChange / 100 : 1 - percentChange / 100;
  const floorHits = !isIncrease ? affected.filter(p => p.salePrice * mult < 0.01).length : 0;
  const nextProducts = products.map(p => {
    if (category !== "" && p.category !== category) return p;
    return { ...p, salePrice: Math.max(0.01, parseFloat((p.salePrice * mult).toFixed(2))) };
  });
  return {
    nextProducts,
    affectedCount: affected.length,
    floorHits,
    audit: `${affected.length} ürün (${category || "Tüm kategoriler"}) %${percentChange} ${isIncrease ? "artırıldı" : "indirildi"}.`,
  };
}

export function planBulkUpdateStock(args: {
  products: Product[];
  movements: StockMovement[];
  category: string;
  delta: number;
  userName: string;
}): BulkStockPlan | null {
  const { products, movements, category, delta, userName } = args;
  const affectedProducts = products.filter(p => category === "" || p.category === category);
  if (affectedProducts.length === 0 || delta === 0) return null;

  const nextProducts = products.map(p => {
    if (category !== "" && p.category !== category) return p;
    return { ...p, currentStock: Math.max(0, roundQty(p.currentStock + delta, p.unit)) };
  });

  const now = new Date().toISOString();
  const newMovements: StockMovement[] = affectedProducts.map((p) => {
    const actualChange = delta > 0 ? delta : Math.max(delta, -p.currentStock);
    return {
      id: newId("mov_bulk"),
      productId: p.id,
      productName: p.name,
      type: (delta > 0 ? "Giriş" : "Çıkış") as StockMovementType,
      quantity: Math.abs(roundQty(actualChange, p.unit)),
      price: p.purchasePrice,
      date: now,
      description: `Toplu stok güncellemesi (${category === "" ? "Tüm kategoriler" : category}).`,
      user: userName,
    };
  }).filter(m => m.quantity > 0);

  return {
    nextProducts,
    newMovements,
    nextMovements: newMovements.length > 0 ? [...newMovements, ...movements] : movements,
    audit: `${affectedProducts.length} ürün stok güncellendi (Δ ${delta}).`,
  };
}

export async function persistProductUpdate(plan: ProductUpdatePlan): Promise<void> {
  cancelPendingSaves([db.products, db.movements]);
  await db.transaction("rw", [db.products, db.movements], async () => {
    await db.products.put(plan.updated);
    if (plan.movement) await db.movements.add(plan.movement);
  });
}

export async function persistBulkProducts(nextProducts: Product[], previousProducts: Product[]): Promise<void> {
  const productMap = new Map(previousProducts.map(p => [p.id, p]));
  const changed = nextProducts.filter(p => p !== productMap.get(p.id));
  if (changed.length === 0) return;
  cancelPendingSaves([db.products]);
  await db.products.bulkPut(changed);
}

export async function persistBulkStock(plan: BulkStockPlan, previousProducts: Product[]): Promise<void> {
  cancelPendingSaves([db.products, db.movements]);
  const productMap = new Map(previousProducts.map(p => [p.id, p]));
  const changed = plan.nextProducts.filter(p => p !== productMap.get(p.id));
  await db.transaction("rw", [db.products, db.movements], async () => {
    if (changed.length > 0) await db.products.bulkPut(changed);
    if (plan.newMovements.length > 0) await db.movements.bulkAdd(plan.newMovements);
  });
}

export async function persistDeleteProduct(productId: string): Promise<void> {
  cancelPendingSaves([db.products]);
  await db.products.delete(productId);
}

export async function persistBulkDeleteProducts(productIds: string[]): Promise<void> {
  if (productIds.length === 0) return;
  cancelPendingSaves([db.products]);
  await db.products.bulkDelete(productIds);
}

export async function persistBulkAddProducts(newProducts: Product[]): Promise<void> {
  if (newProducts.length === 0) return;
  cancelPendingSaves([db.products]);
  await db.products.bulkPut(newProducts);
}
