import { describe, expect, it } from "vitest";
import {
  computePartialReturnAmount,
  planCompleteSale,
  planFullReturn,
  planPartialReturn,
} from "../services/saleOps";
import type { Customer, Product, Sale } from "../types";

const product = (overrides: Partial<Product> = {}): Product => ({
  id: "p1",
  barcode: "1",
  name: "Ürün",
  category: "Gıda",
  brand: "",
  purchasePrice: 10,
  salePrice: 20,
  vatRate: 20,
  isVatIncluded: true,
  unit: "Adet",
  rackCode: "",
  minStock: 1,
  currentStock: 5,
  reservedStock: 0,
  supplierId: "",
  description: "",
  ...overrides,
});

const sale = (overrides: Partial<Sale> = {}): Sale => ({
  id: "s1",
  invoiceNo: "F1",
  date: "2026-07-28T10:00:00.000Z",
  hour: 10,
  cashierName: "Ali",
  cashierId: "u1",
  details: [{
    productId: "p1",
    productName: "Ürün",
    barcode: "1",
    quantity: 2,
    unitPrice: 20,
    purchasePrice: 10,
    vatRate: 20,
    discountRate: 0,
    discountAmount: 0,
    totalPrice: 40,
  }],
  subTotal: 40,
  vatTotal: 6.67,
  discountTotal: 0,
  generalDiscountRate: 0,
  generalDiscountAmount: 0,
  grandTotal: 40,
  paymentMethod: "Nakit",
  isReturned: false,
  ...overrides,
});

describe("planCompleteSale", () => {
  it("allows overselling when available stock is insufficient (negative stock)", () => {
    const plan = planCompleteSale({
      sale: sale(),
      products: [product({ currentStock: 2, reservedStock: 1 })],
      customers: [],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    // 2 - 2 = 0 available was 1; stock goes to 0
    expect(plan.nextProducts[0].currentStock).toBe(0);
  });

  it("decrements stock below zero when selling more than on hand", () => {
    const plan = planCompleteSale({
      sale: sale({
        details: [{
          productId: "p1",
          productName: "Ürün",
          barcode: "1",
          quantity: 10,
          unitPrice: 20,
          purchasePrice: 10,
          vatRate: 20,
          discountRate: 0,
          discountAmount: 0,
          totalPrice: 200,
        }],
        subTotal: 200,
        vatTotal: 33.33,
        grandTotal: 200,
      }),
      products: [product({ currentStock: 0 })],
      customers: [],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.nextProducts[0].currentStock).toBe(-10);
  });

  it("decrements stock and adds cash inflow for nakit", () => {
    const plan = planCompleteSale({
      sale: sale(),
      products: [product()],
      customers: [] as Customer[],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.nextProducts[0].currentStock).toBe(3);
    expect(plan.txsToAdd).toHaveLength(1);
    expect(plan.txsToAdd[0].type).toBe("Para Giriş");
    expect(plan.nextSales[0].id).toBe("s1");
  });

  it("rejects empty sale details and non-positive quantities", () => {
    const emptyPlan = planCompleteSale({
      sale: sale({ details: [] }),
      products: [product()],
      customers: [],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(emptyPlan.ok).toBe(false);

    const zeroPlan = planCompleteSale({
      sale: sale({ details: [{ ...sale().details[0], quantity: 0 }] }),
      products: [product()],
      customers: [],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(zeroPlan.ok).toBe(false);
  });

  it("aggregates duplicate productId lines when deducting stock", () => {
    const line = sale().details[0];
    const plan = planCompleteSale({
      sale: sale({ details: [line, { ...line, quantity: 1, totalPrice: 20 }], grandTotal: 60, subTotal: 60 }),
      products: [product({ currentStock: 5 })],
      customers: [],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.nextProducts[0].currentStock).toBe(2);
  });

  it("rounds decimal unit stock cleanly (no IEEE-754 dust)", () => {
    const plan = planCompleteSale({
      sale: sale({
        details: [{ ...sale().details[0], unit: "Kg", quantity: 0.1, totalPrice: 2 }],
        grandTotal: 2,
        subTotal: 2,
      }),
      products: [product({ unit: "Kg", currentStock: 0.3 })],
      customers: [],
      sales: [],
      movements: [],
      transactions: [],
      cashierName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.nextProducts[0].currentStock).toBe(0.2);
  });
});

describe("planFullReturn & planPartialReturn", () => {
  const customer = (balance = 100, loyaltyPoints = 20): Customer => ({
    id: "c1",
    fullName: "Ayşe",
    phone: "0555",
    email: "",
    address: "",
    balance,
    loyaltyPoints,
    registeredDate: "2026-07-01T00:00:00.000Z",
  });

  it("caps Veresiye balance reversal on full return after prior payment", () => {
    const veresiyeSale = sale({
      paymentMethod: "Veresiye",
      customerId: "c1",
      customerName: "Ayşe",
      grandTotal: 100,
      subTotal: 100,
      details: [{ ...sale().details[0], quantity: 5, totalPrice: 100 }],
    });
    const plan = planFullReturn({
      saleId: veresiyeSale.id,
      sales: [veresiyeSale],
      products: [product({ currentStock: 0 })],
      customers: [customer(40, 5)],
      movements: [],
      transactions: [],
      userName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.updatedCustomer?.balance).toBe(0);
    expect(plan.nextProducts[0].currentStock).toBe(5);
    // 100 sold, 40 still owed: the 60 already collected goes back in cash
    expect(plan.cashBackToCustomer).toBe(60);
    expect(plan.returnTxs).toMatchObject([{ type: "Para Çıkış", amount: 60 }]);
  });

  it("pays nothing back when the credit sale is still fully owed", () => {
    const veresiyeSale = sale({ paymentMethod: "Veresiye", customerId: "c1", grandTotal: 100, subTotal: 100 });
    const plan = planFullReturn({
      saleId: veresiyeSale.id,
      sales: [veresiyeSale],
      products: [product()],
      customers: [customer(100, 5)],
      movements: [],
      transactions: [],
      userName: "Ali",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.cashBackToCustomer).toBe(0);
    expect(plan.returnTxs).toHaveLength(0);
  });

  it("creates unique movement IDs for duplicate product lines on full return", () => {
    const line = sale().details[0];
    const dupSale = sale({ details: [line, { ...line, quantity: 1, totalPrice: 20 }], grandTotal: 60 });
    const plan = planFullReturn({
      saleId: dupSale.id,
      sales: [dupSale],
      products: [product({ currentStock: 0 })],
      customers: [],
      movements: [],
      transactions: [],
      userName: "Ali",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(new Set(plan.returnMovements.map(m => m.id)).size).toBe(2);
    expect(plan.nextProducts[0].currentStock).toBe(3);
  });

  it("caps Veresiye balance reversal on partial return (no negative balance)", () => {
    const veresiyeSale = sale({
      paymentMethod: "Veresiye",
      customerId: "c1",
      customerName: "Ayşe",
      grandTotal: 100,
      subTotal: 100,
      details: [{ ...sale().details[0], quantity: 5, totalPrice: 100 }],
    });
    const retItem = { ...veresiyeSale.details[0], quantity: 3, totalPrice: 60 };
    const plan = planPartialReturn({
      saleId: veresiyeSale.id,
      returnItems: [retItem],
      sales: [veresiyeSale],
      products: [product({ currentStock: 0 })],
      customers: [customer(20, 5)],
      movements: [],
      transactions: [],
      activeUser: { id: "u1", fullName: "Ali" },
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.returnSale.grandTotal).toBe(computePartialReturnAmount(veresiyeSale, [retItem]));
    expect(plan.updatedCustomer?.balance).toBe(0);
    expect(plan.nextProducts[0].currentStock).toBe(3);
    // 60 returned against 20 open debt: 40 was already paid
    expect(plan.refundTransactions).toMatchObject([{ type: "Para Çıkış", amount: 40 }]);
  });

  it("supports multi-step partial returns and rejects over-return", () => {
    const orig = sale({
      grandTotal: 80,
      subTotal: 80,
      details: [{ ...sale().details[0], quantity: 4, totalPrice: 80 }],
    });
    const step1 = planPartialReturn({
      saleId: orig.id,
      returnItems: [{ ...orig.details[0], quantity: 2, totalPrice: 40 }],
      sales: [orig],
      products: [product({ currentStock: 1 })],
      customers: [],
      movements: [],
      transactions: [],
      activeUser: { id: "u1", fullName: "Ali" },
    });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;

    const over = planPartialReturn({
      saleId: orig.id,
      returnItems: [{ ...orig.details[0], quantity: 3, totalPrice: 60 }],
      sales: step1.nextSales,
      products: step1.nextProducts,
      customers: [],
      movements: step1.nextMovements,
      transactions: step1.nextTransactions,
      activeUser: { id: "u1", fullName: "Ali" },
    });
    expect(over.ok).toBe(false);

    const step2 = planPartialReturn({
      saleId: orig.id,
      returnItems: [{ ...orig.details[0], quantity: 2, totalPrice: 40 }],
      sales: step1.nextSales,
      products: step1.nextProducts,
      customers: [],
      movements: step1.nextMovements,
      transactions: step1.nextTransactions,
      activeUser: { id: "u1", fullName: "Ali" },
    });
    expect(step2.ok).toBe(true);
  });

  it("uses custom currency in partial return audit message", () => {
    const orig = sale({ grandTotal: 40, subTotal: 40 });
    const plan = planPartialReturn({
      saleId: orig.id,
      returnItems: [{ ...orig.details[0], quantity: 1, totalPrice: 20 }],
      sales: [orig],
      products: [product()],
      customers: [],
      movements: [],
      transactions: [],
      activeUser: { id: "u1", fullName: "Ali" },
      currency: "€",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.audit).toContain("€");
  });
});
