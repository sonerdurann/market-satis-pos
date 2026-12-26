/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { cancelPendingSaves, db } from "../db";
import type { CashFlow, Customer, Product, Sale, SaleDetail, StockMovement } from "../types";
import { businessHour } from "../utils/date";
import { newDocumentNo, newId } from "../utils/id";
import { roundMoney, sumMoney } from "../utils/money";
import { roundQty } from "../utils/quantity";
import {
  buildFullReturnCashFlows,
  buildOverpaymentRefund,
  buildPartialReturnCashFlows,
  buildSaleCashFlows,
} from "./saleCash";

/** Single source of truth for computing partial-return refund totals. */
export function computePartialReturnAmount(originalSale: Sale, returnItems: SaleDetail[]): number {
  const originalLineTotal = sumMoney(originalSale.details.map(d => d.totalPrice));
  const selectedLineTotal = sumMoney(returnItems.map(d => d.totalPrice));
  if (originalLineTotal <= 0 || selectedLineTotal <= 0) return 0;
  const refundRatio = Math.min(1, selectedLineTotal / originalLineTotal);
  return roundMoney(originalSale.grandTotal * refundRatio);
}

function aggregateQuantities(details: SaleDetail[]): Map<string, number> {
  const qtyByProduct = new Map<string, number>();
  for (const d of details) {
    qtyByProduct.set(d.productId, (qtyByProduct.get(d.productId) ?? 0) + d.quantity);
  }
  return qtyByProduct;
}

export type OpError = { ok: false; error: string };

export type CompleteSalePlan = {
  ok: true;
  sale: Sale;
  nextProducts: Product[];
  nextCustomers: Customer[];
  nextSales: Sale[];
  nextMovements: StockMovement[];
  nextTransactions: CashFlow[];
  saleMovements: StockMovement[];
  txsToAdd: CashFlow[];
  touchedCustomerId?: string;
  audit: string;
};

export type FullReturnPlan = {
  ok: true;
  returnDate: string;
  nextSales: Sale[];
  nextProducts: Product[];
  nextMovements: StockMovement[];
  nextTransactions: CashFlow[];
  nextCustomers: Customer[];
  returnMovements: StockMovement[];
  returnTxs: CashFlow[];
  updatedCustomer: Customer | null;
  /** Already collected credit amount that must be handed back in cash. */
  cashBackToCustomer: number;
  originalSale: Sale;
  audit: string;
};

export type PartialReturnPlan = {
  ok: true;
  returnDate: string;
  returnSale: Sale;
  returnItems: SaleDetail[];
  nextSales: Sale[];
  nextProducts: Product[];
  nextMovements: StockMovement[];
  nextTransactions: CashFlow[];
  nextCustomers: Customer[];
  returnMovements: StockMovement[];
  refundTransactions: CashFlow[];
  updatedCustomer: Customer | null;
  /** Already collected credit amount that must be handed back in cash. */
  cashBackToCustomer: number;
  originalSale: Sale;
  audit: string;
};

export function planCompleteSale(args: {
  sale: Sale;
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  movements: StockMovement[];
  transactions: CashFlow[];
  cashierName: string;
  currency: string;
}): CompleteSalePlan | OpError {
  const { sale, products, customers, sales, movements, transactions, cashierName, currency } = args;

  if (!sale.details || sale.details.length === 0) {
    return { ok: false, error: "Satış kaydedilemedi: sepet boş." };
  }
  const invalidQty = sale.details.find(d => !Number.isFinite(d.quantity) || d.quantity <= 0);
  if (invalidQty) {
    return { ok: false, error: `Satış kaydedilemedi: "${invalidQty.productName}" için geçersiz miktar.` };
  }

  const missing = sale.details.find(detail => !products.some(p => p.id === detail.productId));
  if (missing) {
    return {
      ok: false,
      error: `Satış kaydedilemedi: "${missing.productName}" ürünü katalogda bulunamadı.`,
    };
  }

  const deductedByProduct = aggregateQuantities(sale.details);
  const nextProducts = products.map((product) => {
    const qty = deductedByProduct.get(product.id);
    return qty ? { ...product, currentStock: roundQty(product.currentStock - qty, product.unit), lastSaleDate: sale.date } : product;
  });

  const saleMovements: StockMovement[] = sale.details.map(detail => ({
    id: newId("mov_sale"),
    productId: detail.productId,
    productName: detail.productName,
    type: "Çıkış",
    quantity: detail.quantity,
    price: detail.purchasePrice,
    date: sale.date,
    description: `POS satış fişi (${sale.invoiceNo}) çıkışı.`,
    user: sale.cashierName,
  }));

  const nextCustomers = customers.map((customer) => {
    if (customer.id !== sale.customerId) return customer;
    const pointsEarned = sale.pointsEarned ?? Math.floor(sale.grandTotal * 0.05);
    const pointsUsed = sale.loyaltyPointsUsed || 0;
    const balanceIncrease = sale.paymentMethod === "Veresiye"
      ? sale.grandTotal
      : sale.paymentMethod === "Karma"
        ? sale.karmaDetails?.find(item => item.method === "Veresiye")?.amount ?? 0
        : 0;
    return {
      ...customer,
      balance: roundMoney(customer.balance + balanceIncrease),
      loyaltyPoints: Math.max(0, customer.loyaltyPoints - pointsUsed) + pointsEarned,
    };
  });

  const txsToAdd = buildSaleCashFlows(sale, cashierName);
  const nextSales = [sale, ...sales];
  const nextMovements = [...saleMovements, ...movements];
  const nextTransactions = txsToAdd.length > 0 ? [...txsToAdd, ...transactions] : transactions;

  return {
    ok: true,
    sale,
    nextProducts,
    nextCustomers,
    nextSales,
    nextMovements,
    nextTransactions,
    saleMovements,
    txsToAdd,
    touchedCustomerId: sale.customerId,
    audit: `Fiş ${sale.invoiceNo} kaydedildi. Tutar: ${sale.grandTotal.toFixed(2)} ${currency}`,
  };
}

export function planFullReturn(args: {
  saleId: string;
  sales: Sale[];
  products: Product[];
  customers: Customer[];
  movements: StockMovement[];
  transactions: CashFlow[];
  userName: string;
  currency?: string;
}): FullReturnPlan | OpError {
  const { saleId, sales, products, customers, movements, transactions, userName, currency = "₺" } = args;

  const sale = sales.find((s) => s.id === saleId);
  if (!sale || sale.isReturned) {
    return { ok: false, error: "Satış bulunamadı veya zaten iade edilmiş." };
  }
  if (sales.some(s => s.originalSaleId === saleId && s.returnKind === "Kısmi")) {
    return {
      ok: false,
      error: "Bu fişte kısmi iade kayıtları var. Mükerrer iade oluşmaması için kalan kalemleri kısmi iade ile seçin.",
    };
  }

  const returnDate = new Date().toISOString();

  const returnMovements: StockMovement[] = sale.details.map(d => ({
    id: newId("sm_return"),
    productId: d.productId,
    productName: d.productName,
    type: "İade" as const,
    quantity: d.quantity,
    price: d.unitPrice,
    date: returnDate,
    description: `Fiş iadesi: ${sale.invoiceNo}`,
    user: userName
  }));

  const returnTxs = buildFullReturnCashFlows(sale, returnDate, userName);
  let cashBackToCustomer = 0;

  let updatedCustomer: Customer | null = null;
  if (sale.customerId) {
    const pointsEarned = sale.pointsEarned ?? Math.floor(sale.grandTotal * 0.05);
    const pointsUsed = sale.loyaltyPointsUsed || 0;
    let debtToReverse = 0;
    if (sale.paymentMethod === "Veresiye") {
      debtToReverse = sale.grandTotal;
    } else if (sale.paymentMethod === "Karma" && sale.karmaDetails) {
      debtToReverse = sale.karmaDetails.find(k => k.method === "Veresiye")?.amount ?? 0;
    }
    const current = customers.find(c => c.id === sale.customerId);
    if (current) {
      // Tahsilat sonrası iade negatif bakiye üretmesin
      const cappedDebt = Math.min(debtToReverse, Math.max(0, current.balance));
      cashBackToCustomer = roundMoney(debtToReverse - cappedDebt);
      returnTxs.push(...buildOverpaymentRefund(sale, cashBackToCustomer, returnDate, userName));
      updatedCustomer = {
        ...current,
        balance: roundMoney(current.balance - cappedDebt),
        loyaltyPoints: Math.max(0, current.loyaltyPoints - pointsEarned + pointsUsed)
      };
    }
  }

  const returnQtyByProduct = aggregateQuantities(sale.details);
  const nextSales = sales.map((s) => s.id === saleId ? { ...s, isReturned: true, returnedDate: returnDate } : s);
  const nextProducts = products.map((p) => {
    const qty = returnQtyByProduct.get(p.id);
    return qty ? { ...p, currentStock: roundQty(p.currentStock + qty, p.unit) } : p;
  });
  const nextMovements = [...returnMovements, ...movements];
  const nextTransactions = returnTxs.length > 0 ? [...returnTxs, ...transactions] : transactions;
  const nextCustomers = updatedCustomer
    ? customers.map((c) => c.id === updatedCustomer!.id ? updatedCustomer! : c)
    : customers;

  return {
    ok: true,
    returnDate,
    nextSales,
    nextProducts,
    nextMovements,
    nextTransactions,
    nextCustomers,
    returnMovements,
    returnTxs,
    updatedCustomer,
    cashBackToCustomer,
    originalSale: sale,
    audit: `Fiş ${sale.invoiceNo} iade edildi. Tutar: ${sale.grandTotal.toFixed(2)} ${currency}`,
  };
}

export function planPartialReturn(args: {
  saleId: string;
  returnItems: SaleDetail[];
  sales: Sale[];
  products: Product[];
  customers: Customer[];
  movements: StockMovement[];
  transactions: CashFlow[];
  activeUser: { id: string; fullName: string };
  currency?: string;
}): PartialReturnPlan | OpError {
  const { saleId, returnItems, sales, products, customers, movements, transactions, activeUser, currency = "₺" } = args;

  const originalSale = sales.find(s => s.id === saleId);
  if (!originalSale || returnItems.length === 0) {
    return { ok: false, error: "Satış bulunamadı veya iade kalemi seçilmedi." };
  }
  if (originalSale.isReturned && originalSale.returnKind !== "Kısmi") {
    return { ok: false, error: "Bu fiş zaten tam iade edilmiş." };
  }

  const originalQtyByProduct = aggregateQuantities(originalSale.details);
  const requestedQtyByProduct = aggregateQuantities(returnItems);
  const previouslyReturned = sales
    .filter(s => s.originalSaleId === saleId && s.returnKind === "Kısmi")
    .flatMap(s => s.details)
    .reduce<Record<string, number>>((totals, detail) => {
      totals[detail.productId] = (totals[detail.productId] ?? 0) + detail.quantity;
      return totals;
    }, {});
  const invalidItem = returnItems.find(item => {
    const originalQty = originalQtyByProduct.get(item.productId) ?? 0;
    const requestedQty = requestedQtyByProduct.get(item.productId) ?? 0;
    return (
      originalQty <= 0 ||
      !Number.isFinite(item.quantity) ||
      item.quantity <= 0 ||
      requestedQty + (previouslyReturned[item.productId] ?? 0) > originalQty + 1e-6
    );
  });
  if (invalidItem) {
    return {
      ok: false,
      error: `Kısmi iade kaydedilemedi: ${invalidItem.productName} için iade edilebilir miktar aşıldı.`,
    };
  }

  const returnDate = new Date().toISOString();
  const originalLineTotal = sumMoney(originalSale.details.map(d => d.totalPrice));
  const selectedLineTotal = sumMoney(returnItems.map(d => d.totalPrice));
  const refundRatio = originalLineTotal > 0 ? Math.min(1, selectedLineTotal / originalLineTotal) : 0;
  const partialGrandTotal = computePartialReturnAmount(originalSale, returnItems);
  const partialSubTotal = sumMoney(returnItems.map(d => d.unitPrice * d.quantity));
  const partialVatTotal = roundMoney(originalSale.vatTotal * refundRatio);
  const partialDiscountTotal = roundMoney(originalSale.discountTotal * refundRatio);

  const returnSale: Sale = {
    id: newId("sale_return"),
    invoiceNo: newDocumentNo("IAD-"),
    date: returnDate,
    hour: businessHour(returnDate),
    cashierId: activeUser.id,
    cashierName: activeUser.fullName,
    customerId: originalSale.customerId,
    customerName: originalSale.customerName,
    details: returnItems,
    subTotal: roundMoney(partialSubTotal),
    vatTotal: partialVatTotal,
    discountTotal: partialDiscountTotal,
    generalDiscountRate: 0,
    generalDiscountAmount: 0,
    grandTotal: partialGrandTotal,
    paymentMethod: originalSale.paymentMethod,
    karmaDetails: originalSale.paymentMethod === "Karma" && originalSale.karmaDetails
      ? originalSale.karmaDetails
          .map(k => ({ method: k.method, amount: roundMoney(k.amount * refundRatio) }))
          .filter(k => k.amount > 0)
      : undefined,
    note: `Kısmi iade: ${originalSale.invoiceNo}`,
    isReturned: true,
    returnedDate: returnDate,
    originalSaleId: originalSale.id,
    returnKind: "Kısmi",
    saleChannel: originalSale.saleChannel
  };

  const returnMovements: StockMovement[] = returnItems.map((d) => ({
    id: newId("sm_pret"),
    productId: d.productId,
    productName: d.productName,
    type: "İade" as const,
    quantity: d.quantity,
    price: d.unitPrice,
    date: returnDate,
    description: `Kısmi iade: ${originalSale.invoiceNo}`,
    user: activeUser.fullName
  }));

  const refundTransactions = buildPartialReturnCashFlows(
    originalSale,
    refundRatio,
    returnDate,
    activeUser.fullName
  );

  let cashBackToCustomer = 0;
  let updatedCustomer: Customer | null = null;
  if (originalSale.customerId && originalSale.grandTotal > 0) {
    const ratio = partialGrandTotal / originalSale.grandTotal;
    const totalPointsEarned = originalSale.pointsEarned ?? Math.floor(originalSale.grandTotal * 0.05);
    const pointsToReverse = Math.floor(totalPointsEarned * ratio);
    const pointsToRestore = Math.floor((originalSale.loyaltyPointsUsed ?? 0) * ratio);
    const current = customers.find(c => c.id === originalSale.customerId);
    if (current) {
      const creditShare = originalSale.paymentMethod === "Veresiye"
        ? partialGrandTotal
        : originalSale.paymentMethod === "Karma"
          ? roundMoney((originalSale.karmaDetails?.find(item => item.method === "Veresiye")?.amount ?? 0) * refundRatio)
          : 0;
      // Tahsilat sonrası kısmi iade negatif bakiye üretmesin
      const cappedCredit = Math.min(creditShare, Math.max(0, current.balance));
      cashBackToCustomer = roundMoney(creditShare - cappedCredit);
      refundTransactions.push(...buildOverpaymentRefund(originalSale, cashBackToCustomer, returnDate, activeUser.fullName));
      updatedCustomer = {
        ...current,
        balance: roundMoney(current.balance - cappedCredit),
        loyaltyPoints: Math.max(0, current.loyaltyPoints - pointsToReverse + pointsToRestore)
      };
    }
  }

  const nextSales = [returnSale, ...sales];
  const nextProducts = products.map(p => {
    const qty = requestedQtyByProduct.get(p.id);
    return qty ? { ...p, currentStock: roundQty(p.currentStock + qty, p.unit) } : p;
  });
  const nextMovements = [...returnMovements, ...movements];
  const nextTransactions = refundTransactions.length > 0 ? [...refundTransactions, ...transactions] : transactions;
  const nextCustomers = updatedCustomer
    ? customers.map(c => c.id === updatedCustomer!.id ? updatedCustomer! : c)
    : customers;

  return {
    ok: true,
    returnDate,
    returnSale,
    returnItems,
    nextSales,
    nextProducts,
    nextMovements,
    nextTransactions,
    nextCustomers,
    returnMovements,
    refundTransactions,
    updatedCustomer,
    cashBackToCustomer,
    originalSale,
    audit: `Fiş ${originalSale.invoiceNo} kısmi iade: ${returnItems.map(d => `${d.productName} x${d.quantity}`).join(", ")} — Toplam: ${partialGrandTotal.toFixed(2)} ${currency}`,
  };
}

export async function persistCompleteSale(plan: CompleteSalePlan, previousProducts: Product[]): Promise<void> {
  const { sale, nextProducts, nextCustomers, saleMovements, txsToAdd } = plan;
  cancelPendingSaves([db.sales, db.products, db.movements, db.customers, db.transactions]);
  await db.transaction("rw", [db.sales, db.products, db.movements, db.customers, db.transactions], async () => {
    await db.sales.add(sale);
    const productMap = new Map(previousProducts.map(p => [p.id, p]));
    await db.products.bulkPut(nextProducts.filter(p => p !== productMap.get(p.id)));
    await db.movements.bulkAdd(saleMovements);
    if (sale.customerId) {
      const customer = nextCustomers.find(item => item.id === sale.customerId);
      if (customer) await db.customers.put(customer);
    }
    if (txsToAdd.length > 0) await db.transactions.bulkAdd(txsToAdd);
  });
}

export async function persistFullReturn(plan: FullReturnPlan, saleId: string): Promise<void> {
  const { returnDate, originalSale, returnMovements, returnTxs, updatedCustomer } = plan;
  cancelPendingSaves([db.sales, db.products, db.movements, db.transactions, db.customers]);
  await db.transaction("rw", [db.sales, db.products, db.movements, db.transactions, db.customers], async () => {
    const live = await db.sales.get(saleId);
    if (!live || live.isReturned) throw new Error("ALREADY_RETURNED");
    await db.sales.update(saleId, { isReturned: true, returnedDate: returnDate });
    const qtyByProduct = aggregateQuantities(originalSale.details);
    for (const [productId, qty] of qtyByProduct.entries()) {
      const p = await db.products.get(productId);
      if (p) await db.products.update(productId, { currentStock: roundQty(p.currentStock + qty, p.unit) });
    }
    await db.movements.bulkAdd(returnMovements);
    if (returnTxs.length > 0) await db.transactions.bulkAdd(returnTxs);
    if (updatedCustomer) await db.customers.put(updatedCustomer);
  });
}

export async function persistPartialReturn(plan: PartialReturnPlan): Promise<void> {
  const { returnSale, returnItems, returnMovements, refundTransactions, updatedCustomer } = plan;
  cancelPendingSaves([db.sales, db.products, db.movements, db.transactions, db.customers]);
  await db.transaction("rw", [db.sales, db.products, db.movements, db.transactions, db.customers], async () => {
    await db.sales.add(returnSale);
    const qtyByProduct = aggregateQuantities(returnItems);
    for (const [productId, qty] of qtyByProduct.entries()) {
      const p = await db.products.get(productId);
      if (p) await db.products.update(productId, { currentStock: roundQty(p.currentStock + qty, p.unit) });
    }
    await db.movements.bulkAdd(returnMovements);
    if (refundTransactions.length > 0) await db.transactions.bulkAdd(refundTransactions);
    if (updatedCustomer) await db.customers.put(updatedCustomer);
  });
}
