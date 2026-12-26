import { describe, expect, it } from "vitest";
import {
  isPartialReturn,
  lineExVat,
  netCost,
  netGrossProfit,
  netRevenue,
  netRevenueExVat,
  netVatBreakdownByRate,
  netVatByRate,
  saleCostContribution,
  saleExVatRevenueContribution,
} from "./salesNet";
import { getPosKomisyon } from "./payments";
import type { Sale, SaleDetail } from "../types";

function detail(overrides: Partial<SaleDetail> = {}): SaleDetail {
  return {
    productId: "p1",
    productName: "Ürün",
    barcode: "1",
    quantity: 2,
    unitPrice: 120,
    purchasePrice: 50,
    vatRate: 20,
    discountRate: 0,
    discountAmount: 0,
    totalPrice: 240,
    ...overrides,
  };
}

function sampleSale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: "s1",
    invoiceNo: "F001",
    date: "2026-07-28T10:00:00.000Z",
    hour: 10,
    cashierName: "Test",
    cashierId: "u1",
    details: [detail()],
    subTotal: 240,
    vatTotal: 40,
    discountTotal: 0,
    generalDiscountRate: 0,
    generalDiscountAmount: 0,
    grandTotal: 240,
    paymentMethod: "Nakit",
    isReturned: false,
    ...overrides,
  };
}

describe("salesNet VAT-consistent profit", () => {
  it("lineExVat strips VAT from KDV-included line", () => {
    expect(lineExVat(120, 20)).toBeCloseTo(100, 5);
    expect(lineExVat(100, 0)).toBe(100);
  });

  it("ex-VAT revenue equals grandTotal - vatTotal", () => {
    const sale = sampleSale();
    expect(saleExVatRevenueContribution(sale)).toBe(200);
    expect(saleCostContribution(sale)).toBe(100);
  });

  it("gross profit uses ex-VAT revenue vs excl-VAT cost", () => {
    const sales = [sampleSale()];
    expect(netRevenue(sales)).toBe(240);
    expect(netRevenueExVat(sales)).toBe(200);
    expect(netCost(sales)).toBe(100);
    expect(netGrossProfit(sales)).toBe(100);
  });

  it("partial returns negate contributions", () => {
    const ret = sampleSale({
      returnKind: "Kısmi",
      isReturned: true,
      grandTotal: 120,
      vatTotal: 20,
      details: [detail({ quantity: 1, totalPrice: 120 })],
    });
    expect(isPartialReturn(ret)).toBe(true);
    expect(saleExVatRevenueContribution(ret)).toBe(-100);
    expect(saleCostContribution(ret)).toBe(-50);
  });

  it("scales netVatByRate and netVatBreakdownByRate under general discount", () => {
    const discounted = sampleSale({
      subTotal: 240,
      grandTotal: 120, // %50 genel indirim
      vatTotal: 20,
      details: [detail({ totalPrice: 240, vatRate: 20 })],
    });
    const byRate = netVatByRate([discounted]);
    expect(byRate[20]).toBe(20);
    const full = netVatBreakdownByRate([discounted]);
    expect(full[20]).toEqual({ ciro: 120, vat: 20 });
  });

  it("computes POS commission for single and Karma payments", () => {
    const rates = { krediKarti: 2, bankaKarti: 1, havale: 0.5 };
    expect(getPosKomisyon(sampleSale({ paymentMethod: "Nakit", grandTotal: 100 }), rates)).toBe(0);
    expect(getPosKomisyon(sampleSale({ paymentMethod: "Kredi Kartı", grandTotal: 100 }), rates)).toBe(2);
    expect(getPosKomisyon(sampleSale({
      paymentMethod: "Karma",
      grandTotal: 200,
      karmaDetails: [
        { method: "Nakit", amount: 50 },
        { method: "Kredi Kartı", amount: 100 },
        { method: "Banka Kartı", amount: 50 },
      ],
    }), rates)).toBe(2.5);
  });
});
