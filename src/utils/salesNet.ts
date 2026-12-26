import type { Sale } from "../types";
import { roundMoney } from "./money";
import { paymentBreakdown, type PaymentBreakdown } from "./payments";

/** Kısmi iade fişi — orijinal satış hâlâ aktif kalır, bu belge netleştirmeyi sağlar. */
export function isPartialReturn(sale: Sale): boolean {
  return sale.returnKind === "Kısmi";
}

/** Tam iade edilmiş veya kısmi iade belgesi olmayan aktif satış. */
export function isActiveSale(sale: Sale): boolean {
  return !sale.isReturned;
}

/** Belgenin net ciroya katkısı (kısmi iade negatif). */
export function saleRevenueContribution(sale: Sale): number {
  if (isPartialReturn(sale)) return -sale.grandTotal;
  if (sale.isReturned) return 0;
  return sale.grandTotal;
}

/** Belgenin net maliyet katkısı (alış fiyatı KDV hariç tutulur). */
export function saleCostContribution(sale: Sale): number {
  const cost = sale.details.reduce((sum, d) => sum + d.purchasePrice * d.quantity, 0);
  if (isPartialReturn(sale)) return -cost;
  if (sale.isReturned) return 0;
  return cost;
}

/**
 * KDV hariç net hasılat katkısı.
 * Satış fiyatı KDV dahil, alış KDV hariç olduğundan kâr hesabı bu matrah üzerinden yapılır.
 */
export function saleExVatRevenueContribution(sale: Sale): number {
  const exVat = sale.grandTotal - sale.vatTotal;
  if (isPartialReturn(sale)) return -exVat;
  if (sale.isReturned) return 0;
  return exVat;
}

/** Satır tutarından KDV hariç matrah. */
export function lineExVat(totalPrice: number, vatRate: number): number {
  if (!Number.isFinite(totalPrice) || totalPrice === 0) return 0;
  if (!Number.isFinite(vatRate) || vatRate <= 0) return totalPrice;
  return totalPrice / (1 + vatRate / 100);
}

/** Belgenin net KDV katkısı (kısmi iade negatif, tam iade sıfır). */
export function saleVatAmount(sale: Sale): number {
  if (isPartialReturn(sale)) return -sale.vatTotal;
  if (sale.isReturned) return 0;
  return sale.vatTotal;
}

export function netRevenue(sales: Sale[]): number {
  return roundMoney(sales.reduce((acc, s) => acc + saleRevenueContribution(s), 0));
}

export function netCost(sales: Sale[]): number {
  return roundMoney(sales.reduce((acc, s) => acc + saleCostContribution(s), 0));
}

/** KDV hariç net hasılat (kâr hesabı için). */
export function netRevenueExVat(sales: Sale[]): number {
  return roundMoney(sales.reduce((acc, s) => acc + saleExVatRevenueContribution(s), 0));
}

/** Brüt kâr: KDV hariç hasılat − KDV hariç maliyet (POS komisyonu hariç). */
export function netGrossProfit(sales: Sale[]): number {
  return roundMoney(netRevenueExVat(sales) - netCost(sales));
}

/**
 * KDV oranı bazında net ciro ve KDV dağılımı.
 * Genel indirim ve sadakat puanı kullanımı satır toplamlarına yansımadığından
 * her satışın satırları (grandTotal / satır toplamı) oranıyla ölçeklenir (T28 ile tutarlı).
 */
export function netVatBreakdownByRate(sales: Sale[]): Record<number, { ciro: number; vat: number }> {
  const result: Record<number, { ciro: number; vat: number }> = {};
  for (const sale of sales) {
    if (sale.isReturned && !isPartialReturn(sale)) continue;
    const sign = isPartialReturn(sale) ? -1 : 1;
    const lineSum = sale.details.reduce((sum, d) => sum + d.totalPrice, 0);
    const scale = lineSum > 0 ? sale.grandTotal / lineSum : 1;
    for (const detail of sale.details) {
      const { vatRate, totalPrice } = detail;
      const scaledLine = totalPrice * scale;
      const lineVat = vatRate > 0 ? scaledLine - scaledLine / (1 + vatRate / 100) : 0;
      if (!result[vatRate]) {
        result[vatRate] = { ciro: 0, vat: 0 };
      }
      result[vatRate].ciro = roundMoney(result[vatRate].ciro + sign * scaledLine);
      result[vatRate].vat = roundMoney(result[vatRate].vat + sign * lineVat);
    }
  }
  return result;
}

/**
 * KDV oranı bazında net KDV dağılımları.
 * Her satır kalemine ait KDV, genel indirim oranıyla ölçeklenmiş "KDV dahil fiyat" üzerinden geri hesaplanır.
 * Dönen nesne: { 1: <tutar>, 10: <tutar>, 20: <tutar> } — yalnızca mevcut oranlar yer alır.
 */
export function netVatByRate(sales: Sale[]): Record<number, number> {
  const breakdown = netVatBreakdownByRate(sales);
  const result: Record<number, number> = {};
  for (const [rate, entry] of Object.entries(breakdown)) {
    result[Number(rate)] = entry.vat;
  }
  return result;
}

/** Tüm satışların net toplam KDV tutarı. */
export function netVatTotal(sales: Sale[]): number {
  return roundMoney(sales.reduce((acc, s) => acc + saleVatAmount(s), 0));
}

/** Aktif satışlar + kısmi iade düşülmüş ödeme kırılımı. */
export function netPaymentTotals(sales: Sale[]): PaymentBreakdown {
  const empty: PaymentBreakdown = {
    Nakit: 0,
    "Kredi Kartı": 0,
    "Banka Kartı": 0,
    Havale: 0,
    Veresiye: 0,
  };
  for (const sale of sales) {
    if (sale.isReturned && !isPartialReturn(sale)) continue;
    const sign = isPartialReturn(sale) ? -1 : 1;
    const breakdown = paymentBreakdown(sale);
    (Object.keys(empty) as (keyof PaymentBreakdown)[]).forEach((method) => {
      empty[method] = roundMoney(empty[method] + sign * breakdown[method]);
    });
  }
  return empty;
}
