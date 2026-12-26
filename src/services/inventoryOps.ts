/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { cancelPendingSaves, db } from "../db";
import type {
  CashFlow,
  Customer,
  Product,
  Purchase,
  StockMovement,
  StockMovementType,
  Supplier,
} from "../types";
import { newId } from "../utils/id";
import { roundMoney } from "../utils/money";
import { roundQty } from "../utils/quantity";
import type { OpError } from "./saleOps";

export type StockMovementPlan = {
  ok: true;
  mov: StockMovement;
  nextProducts: Product[];
  nextMovements: StockMovement[];
  updatedProduct: Product;
  audit: string;
};

export type PurchasePlan = {
  ok: true;
  purchase: Purchase;
  nextPurchases: Purchase[];
  nextProducts: Product[];
  nextSuppliers: Supplier[];
  nextMovements: StockMovement[];
  newMovements: StockMovement[];
  touchedProducts: Product[];
  audit: string;
};

export type PaySupplierPlan = {
  ok: true;
  nextSuppliers: Supplier[];
  nextTransactions: CashFlow[];
  updatedSupplier: Supplier;
  newTx: CashFlow;
  audit: string;
};

export type PayDebtPlan = {
  ok: true;
  nextCustomers: Customer[];
  nextTransactions: CashFlow[];
  updatedCustomer: Customer;
  newTx: CashFlow;
  audit: string;
  notice?: string;
};

export function planStockMovement(args: {
  mov: StockMovement;
  products: Product[];
  movements: StockMovement[];
}): StockMovementPlan | OpError {
  const { mov, products, movements } = args;
  const product = products.find(p => p.id === mov.productId);
  if (!product) return { ok: false, error: "Ürün bulunamadı." };
  if (!Number.isFinite(mov.quantity) || mov.quantity === 0) {
    return { ok: false, error: "Stok hareketi kaydedilemedi: geçersiz miktar." };
  }
  if (!Number.isFinite(mov.price) || mov.price < 0) {
    return { ok: false, error: "Stok hareketi kaydedilemedi: geçersiz birim fiyat." };
  }
  const change = mov.type === "Çıkış" || mov.type === "Fire"
    ? -Math.abs(mov.quantity)
    : mov.type === "Sayım Farkı"
      ? mov.quantity
      : Math.abs(mov.quantity);
  const nextStock = roundQty(product.currentStock + change, product.unit);
  if (nextStock < 0) {
    return { ok: false, error: `Stok hareketi kaydedilemedi: ${product.name} negatif stoğa düşer.` };
  }
  const updatedProduct: Product = {
    ...product,
    currentStock: nextStock,
    lastPurchaseDate: mov.type === "Giriş" ? mov.date : product.lastPurchaseDate,
  };
  return {
    ok: true,
    mov,
    updatedProduct,
    nextProducts: products.map(p => (p.id === mov.productId ? updatedProduct : p)),
    nextMovements: [mov, ...movements],
    audit: `${mov.productName}: ${mov.type} ${mov.quantity}`,
  };
}

export function planPurchase(args: {
  purchase: Purchase;
  products: Product[];
  purchases: Purchase[];
  suppliers: Supplier[];
  movements: StockMovement[];
  userName: string;
}): PurchasePlan | OpError {
  const { purchase: pur, products, purchases, suppliers, movements, userName } = args;
  if (!pur.details || pur.details.length === 0) {
    return { ok: false, error: "Alış kaydedilemedi: faturada ürün kalemi yok." };
  }
  const supplierExists = suppliers.some(s => s.id === pur.supplierId);
  if (!supplierExists) {
    return { ok: false, error: "Alış kaydedilemedi: tedarikçi bulunamadı." };
  }
  const invalidLine = pur.details.find(
    d => !Number.isFinite(d.quantity) || d.quantity <= 0 || !Number.isFinite(d.purchasePrice) || d.purchasePrice < 0
  );
  if (invalidLine) {
    return { ok: false, error: `Alış kaydedilemedi: "${invalidLine.productName}" kaleminde geçersiz miktar veya fiyat.` };
  }
  const duplicate = purchases.find(p => p.invoiceNo === pur.invoiceNo);
  if (duplicate) {
    return {
      ok: false,
      error: `Bu fatura numarası (${pur.invoiceNo}) daha önce girilmiş!\nTarih: ${new Date(duplicate.date).toLocaleDateString("tr-TR")}, Tedarikçi: ${duplicate.supplierName}`,
    };
  }
  const missing = pur.details.filter(d => !products.some(p => p.id === d.productId));
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Alış kaydedilemedi: katalogda olmayan ürün(ler):\n${missing.map(d => d.productName || d.productId).join("\n")}`,
    };
  }

  // Aggregate duplicate productId lines before computing stock & weighted average cost
  const aggregated = new Map<string, { totalQty: number; totalCost: number; lastUnitPrice: number }>();
  for (const line of pur.details) {
    const prev = aggregated.get(line.productId);
    const lineCost = line.quantity * line.purchasePrice;
    if (prev) {
      prev.totalQty += line.quantity;
      prev.totalCost += lineCost;
      prev.lastUnitPrice = line.purchasePrice;
    } else {
      aggregated.set(line.productId, { totalQty: line.quantity, totalCost: lineCost, lastUnitPrice: line.purchasePrice });
    }
  }

  const nextProducts = products.map(p => {
    const agg = aggregated.get(p.id);
    if (!agg) return p;
    const newQty = roundQty(p.currentStock + agg.totalQty, p.unit);
    const currentValue = Math.max(0, p.currentStock) * p.purchasePrice;
    const newAvgPrice = newQty > 0
      ? parseFloat(((currentValue + agg.totalCost) / newQty).toFixed(8))
      : agg.lastUnitPrice;
    return {
      ...p,
      currentStock: newQty,
      purchasePrice: newAvgPrice,
      lastPurchaseDate: pur.date,
    };
  });

  const nextSuppliers = suppliers.map(s => {
    if (s.id !== pur.supplierId) return s;
    return {
      ...s,
      balance: roundMoney(s.balance + pur.grandTotal),
      lastPurchaseDate: pur.date,
    };
  });

  const newMovements: StockMovement[] = pur.details.map((line) => ({
    id: newId("mov_pur"),
    productId: line.productId,
    productName: line.productName,
    type: "Giriş" as StockMovementType,
    quantity: line.quantity,
    price: line.purchasePrice,
    date: pur.date,
    description: `Toptancı alım faturası (${pur.invoiceNo}) girişi.`,
    user: userName,
  }));

  return {
    ok: true,
    purchase: pur,
    nextPurchases: [pur, ...purchases],
    nextProducts,
    nextSuppliers,
    newMovements,
    nextMovements: [...newMovements, ...movements],
    touchedProducts: nextProducts.filter((p, i) => p !== products[i]),
    audit: `Fatura ${pur.invoiceNo} (${pur.supplierName}): ${pur.details.length} kalem, ${pur.grandTotal.toFixed(2)} tutarında giriş yapıldı.`,
  };
}

export function planPaySupplier(args: {
  id: string;
  amount: number;
  suppliers: Supplier[];
  transactions: CashFlow[];
  userName: string;
}): PaySupplierPlan | OpError {
  const { id, amount, suppliers, transactions, userName } = args;
  const supplierObj = suppliers.find(s => s.id === id);
  if (!supplierObj || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Geçersiz tedarikçi ödemesi." };
  }
  const updatedSupplier = { ...supplierObj, balance: roundMoney(supplierObj.balance - amount) };
  const newTx: CashFlow = {
    id: newId("cf_supplier_payment"),
    type: "Para Çıkış",
    amount: roundMoney(amount),
    description: `${supplierObj.companyName} firmasına borç ödemesi.`,
    date: new Date().toISOString(),
    user: userName,
  };
  return {
    ok: true,
    updatedSupplier,
    newTx,
    nextSuppliers: suppliers.map(s => (s.id === id ? updatedSupplier : s)),
    nextTransactions: [newTx, ...transactions],
    audit: `${supplierObj.companyName}: ${roundMoney(amount).toFixed(2)} ödendi.`,
  };
}

export function planPayDebt(args: {
  id: string;
  amount: number;
  customers: Customer[];
  transactions: CashFlow[];
  userName: string;
  currency: string;
}): PayDebtPlan | OpError {
  const { id, amount, customers, transactions, userName, currency } = args;
  const customerObj = customers.find(c => c.id === id);
  if (!customerObj || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Geçersiz tahsilat." };
  }
  if (customerObj.balance <= 0) {
    return { ok: false, error: "Bu müşterinin açık veresiye borcu yok." };
  }
  const paid = roundMoney(Math.min(amount, customerObj.balance));
  if (paid <= 0) return { ok: false, error: "Geçersiz tahsilat tutarı." };
  const notice = paid < amount - 0.001
    ? `Tahsilat tutarı borçtan fazla olamaz. ${paid.toFixed(2)} ${currency} tahsil edildi.`
    : undefined;
  const updatedCustomer = { ...customerObj, balance: roundMoney(customerObj.balance - paid) };
  const newTx: CashFlow = {
    id: newId("cf_customer_payment"),
    type: "Para Giriş",
    amount: paid,
    description: `${customerObj.fullName} veresiye borç tahsilatı.`,
    date: new Date().toISOString(),
    user: userName,
  };
  return {
    ok: true,
    updatedCustomer,
    newTx,
    nextCustomers: customers.map(c => (c.id === id ? updatedCustomer : c)),
    nextTransactions: [newTx, ...transactions],
    audit: `${customerObj.fullName}: ${paid.toFixed(2)} tahsil edildi.`,
    notice,
  };
}

export async function persistStockMovement(plan: StockMovementPlan): Promise<void> {
  cancelPendingSaves([db.movements, db.products]);
  await db.transaction("rw", [db.movements, db.products], async () => {
    await db.movements.add(plan.mov);
    await db.products.put(plan.updatedProduct);
  });
}

export async function persistPurchase(plan: PurchasePlan): Promise<void> {
  cancelPendingSaves([db.purchases, db.products, db.suppliers, db.movements]);
  await db.transaction("rw", [db.purchases, db.products, db.suppliers, db.movements], async () => {
    await db.purchases.add(plan.purchase);
    if (plan.touchedProducts.length > 0) await db.products.bulkPut(plan.touchedProducts);
    const supplier = plan.nextSuppliers.find(s => s.id === plan.purchase.supplierId);
    if (supplier) await db.suppliers.put(supplier);
    if (plan.newMovements.length > 0) await db.movements.bulkAdd(plan.newMovements);
  });
}

export async function persistPaySupplier(plan: PaySupplierPlan): Promise<void> {
  cancelPendingSaves([db.suppliers, db.transactions]);
  await db.transaction("rw", [db.suppliers, db.transactions], async () => {
    await db.suppliers.put(plan.updatedSupplier);
    await db.transactions.add(plan.newTx);
  });
}

export async function persistPayDebt(plan: PayDebtPlan): Promise<void> {
  cancelPendingSaves([db.customers, db.transactions]);
  await db.transaction("rw", [db.customers, db.transactions], async () => {
    await db.customers.put(plan.updatedCustomer);
    await db.transactions.add(plan.newTx);
  });
}
