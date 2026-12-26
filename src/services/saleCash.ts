/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import type { CashFlow, PaymentMethod, Sale } from "../types";
import { newId } from "../utils/id";
import { roundMoney } from "../utils/money";

/** POS satış fişi için kasa hareketleri (Veresiye hariç). */
export function buildSaleCashFlows(sale: Sale, cashierName: string): CashFlow[] {
  const txsToAdd: CashFlow[] = [];
  if (sale.paymentMethod === "Nakit") {
    txsToAdd.push({
      id: "cf_sale_" + sale.id,
      type: "Para Giriş",
      amount: sale.grandTotal,
      description: `POS Satış Fişi (${sale.invoiceNo}) - Nakit tahsilatı.`,
      date: sale.date,
      user: cashierName
    });
  } else if (sale.paymentMethod === "Kredi Kartı") {
    txsToAdd.push({
      id: "cf_sale_" + sale.id,
      type: "Tahsilat",
      amount: sale.grandTotal,
      description: `POS Satış Fişi (${sale.invoiceNo}) - Kredi Kartı tahsilatı.`,
      date: sale.date,
      user: cashierName
    });
  } else if (sale.paymentMethod === "Banka Kartı") {
    txsToAdd.push({
      id: "cf_sale_" + sale.id,
      type: "Tahsilat",
      amount: sale.grandTotal,
      description: `POS Satış Fişi (${sale.invoiceNo}) - Banka Kartı (Debit) tahsilatı.`,
      date: sale.date,
      user: cashierName
    });
  } else if (sale.paymentMethod === "Havale") {
    txsToAdd.push({
      id: "cf_sale_" + sale.id,
      type: "Tahsilat",
      amount: sale.grandTotal,
      description: `POS Satış Fişi (${sale.invoiceNo}) - Havale/EFT tahsilatı.`,
      date: sale.date,
      user: cashierName
    });
  } else if (sale.paymentMethod === "Karma" && sale.karmaDetails) {
    sale.karmaDetails.forEach((k, i) => {
      // Veresiye cariye yazılır; kasa hareketi oluşturulmaz
      if (k.amount > 0 && k.method !== "Veresiye") {
        txsToAdd.push({
          id: `cf_sale_${sale.id}_k${i}`,
          type: k.method === "Nakit" ? "Para Giriş" : "Tahsilat",
          amount: k.amount,
          description: `POS Karma Fiş (${sale.invoiceNo}) - ${k.method} payı.`,
          date: sale.date,
          user: cashierName
        });
      }
    });
  }
  return txsToAdd;
}

type RefundComponent = { method: Exclude<PaymentMethod, "Karma" | "Veresiye">; amount: number };

function refundComponents(sale: Sale, ratio = 1): RefundComponent[] {
  if (sale.paymentMethod === "Karma" && sale.karmaDetails?.length) {
    return sale.karmaDetails
      .filter((k): k is { method: RefundComponent["method"]; amount: number } =>
        k.amount > 0 && k.method !== "Veresiye")
      .map(k => ({ method: k.method, amount: roundMoney(k.amount * ratio) }))
      .filter(k => k.amount > 0);
  }
  if (sale.paymentMethod === "Nakit" || sale.paymentMethod === "Kredi Kartı"
    || sale.paymentMethod === "Banka Kartı" || sale.paymentMethod === "Havale") {
    const amount = roundMoney(sale.grandTotal * ratio);
    return amount > 0 ? [{ method: sale.paymentMethod, amount }] : [];
  }
  return [];
}

/**
 * İade kasa/banka hareketleri.
 * Nakit → Para Çıkış (çekmece). Kart/Havale → negatif Tahsilat (banka neti; çekmeceye girmez).
 */
export function buildFullReturnCashFlows(sale: Sale, returnDate: string, userName: string): CashFlow[] {
  return refundComponents(sale).map((k, idx) => {
    if (k.method === "Nakit") {
      return {
        id: `cf_return_${sale.id}_${idx}`,
        type: "Para Çıkış" as const,
        amount: k.amount,
        description: `İade: Fiş ${sale.invoiceNo} — Nakit iadesi.`,
        date: returnDate,
        user: userName,
      };
    }
    return {
      id: `cf_return_${sale.id}_${idx}`,
      type: "Tahsilat" as const,
      amount: -k.amount,
      description: `İade: Fiş ${sale.invoiceNo} — ${k.method} iadesi (banka).`,
      date: returnDate,
      user: userName,
    };
  });
}

/** Kısmi iade: orantılı nakit + kart/havale iade kayıtları. */
export function buildPartialReturnCashFlows(
  originalSale: Sale,
  refundRatio: number,
  returnDate: string,
  userName: string
): CashFlow[] {
  return refundComponents(originalSale, refundRatio).map((component) => {
    if (component.method === "Nakit") {
      return {
        id: newId("cf_partial_return"),
        type: "Para Çıkış" as const,
        amount: component.amount,
        description: `Kısmi iade: Fiş ${originalSale.invoiceNo} — Nakit bileşeni.`,
        date: returnDate,
        user: userName,
      };
    }
    return {
      id: newId("cf_partial_return"),
      type: "Tahsilat" as const,
      amount: -component.amount,
      description: `Kısmi iade: Fiş ${originalSale.invoiceNo} — ${component.method} bileşeni (banka).`,
      date: returnDate,
      user: userName,
    };
  });
}

/**
 * A returned credit (veresiye) sale that was already partly or fully collected:
 * the collected part that no longer offsets any debt goes back to the customer in cash.
 */
export function buildOverpaymentRefund(
  originalSale: Sale,
  amount: number,
  returnDate: string,
  userName: string
): CashFlow[] {
  const refund = roundMoney(amount);
  if (refund <= 0) return [];
  return [{
    id: newId("cf_credit_refund"),
    type: "Para Çıkış",
    amount: refund,
    description: `İade: Fiş ${originalSale.invoiceNo} — Tahsil edilmiş veresiye tutarının nakit iadesi.`,
    date: returnDate,
    user: userName,
  }];
}
