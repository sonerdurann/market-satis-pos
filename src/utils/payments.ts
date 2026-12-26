import type { PaymentMethod, Sale } from "../types";
import { roundMoney } from "./money";

export type PaymentBreakdown = Record<Exclude<PaymentMethod, "Karma">, number>;

const METHODS: Exclude<PaymentMethod, "Karma">[] = ["Nakit", "Kredi Kartı", "Banka Kartı", "Havale", "Veresiye"];

export type PosCommissionRates = {
  krediKarti: number;
  bankaKarti: number;
  havale: number;
};

/** Compute POS/bank commission for a sale (supports single and Karma payments). */
export function getPosKomisyon(sale: Sale, rates: PosCommissionRates): number {
  if (sale.paymentMethod === "Kredi Kartı") {
    return roundMoney((sale.grandTotal * rates.krediKarti) / 100);
  }
  if (sale.paymentMethod === "Banka Kartı") {
    return roundMoney((sale.grandTotal * rates.bankaKarti) / 100);
  }
  if (sale.paymentMethod === "Havale") {
    return roundMoney((sale.grandTotal * rates.havale) / 100);
  }
  if (sale.paymentMethod === "Karma" && sale.karmaDetails) {
    return roundMoney(
      sale.karmaDetails.reduce((acc, k) => {
        if (k.method === "Kredi Kartı") return acc + (k.amount * rates.krediKarti) / 100;
        if (k.method === "Banka Kartı") return acc + (k.amount * rates.bankaKarti) / 100;
        if (k.method === "Havale") return acc + (k.amount * rates.havale) / 100;
        return acc;
      }, 0)
    );
  }
  return 0;
}

export function paymentBreakdown(sale: Sale): PaymentBreakdown {
  const result = Object.fromEntries(METHODS.map(method => [method, 0])) as PaymentBreakdown;
  if (sale.paymentMethod === "Karma") {
    const details = sale.karmaDetails ?? [];
    if (details.length === 0) {
      // Eski/bozuk karma fiş: tutarı nakit sayma — dağıtılamaz, sıfır bırak
      return result;
    }
    for (const item of details) {
      if (item.method in result) {
        result[item.method] = roundMoney(result[item.method] + item.amount);
      }
    }
  } else {
    result[sale.paymentMethod] = roundMoney(sale.grandTotal);
  }
  return result;
}
