import { describe, expect, it } from "vitest";
import { buildFullReturnCashFlows, buildPartialReturnCashFlows } from "./saleCash";
import type { Sale } from "../types";

const baseSale = (overrides: Partial<Sale> = {}): Sale => ({
  id: "s1",
  invoiceNo: "F1",
  date: "2026-08-16T10:00:00.000Z",
  hour: 10,
  cashierName: "Ali",
  cashierId: "u1",
  details: [],
  subTotal: 100,
  vatTotal: 16.67,
  discountTotal: 0,
  generalDiscountRate: 0,
  generalDiscountAmount: 0,
  grandTotal: 100,
  paymentMethod: "Nakit",
  isReturned: false,
  ...overrides,
});

describe("return cash flows", () => {
  it("creates Para Çıkış for nakit full return", () => {
    const txs = buildFullReturnCashFlows(baseSale(), "2026-08-16T12:00:00.000Z", "Ali");
    expect(txs).toHaveLength(1);
    expect(txs[0].type).toBe("Para Çıkış");
    expect(txs[0].amount).toBe(100);
  });

  it("creates negative Tahsilat for card full return (bank ledger)", () => {
    const txs = buildFullReturnCashFlows(
      baseSale({ paymentMethod: "Kredi Kartı" }),
      "2026-08-16T12:00:00.000Z",
      "Ali"
    );
    expect(txs).toHaveLength(1);
    expect(txs[0].type).toBe("Tahsilat");
    expect(txs[0].amount).toBe(-100);
  });

  it("splits karma return into cash out + negative bank tahsilat", () => {
    const txs = buildFullReturnCashFlows(
      baseSale({
        paymentMethod: "Karma",
        karmaDetails: [
          { method: "Nakit", amount: 40 },
          { method: "Kredi Kartı", amount: 60 },
        ],
      }),
      "2026-08-16T12:00:00.000Z",
      "Ali"
    );
    expect(txs).toHaveLength(2);
    expect(txs.find(t => t.type === "Para Çıkış")?.amount).toBe(40);
    expect(txs.find(t => t.type === "Tahsilat")?.amount).toBe(-60);
  });

  it("scales partial card refund", () => {
    const txs = buildPartialReturnCashFlows(
      baseSale({ paymentMethod: "Havale" }),
      0.5,
      "2026-08-16T12:00:00.000Z",
      "Ali"
    );
    expect(txs).toHaveLength(1);
    expect(txs[0].type).toBe("Tahsilat");
    expect(txs[0].amount).toBe(-50);
  });
});
