import { describe, expect, it } from "vitest";
import { planPayDebt, planPaySupplier, planPurchase, planStockMovement } from "./inventoryOps";
import type { Customer, Product, Purchase, StockMovement, Supplier } from "../types";

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: "p1",
  barcode: "123",
  name: "Elma",
  category: "Manav",
  brand: "",
  purchasePrice: 10,
  salePrice: 20,
  vatRate: 1,
  isVatIncluded: true,
  unit: "Kg",
  minStock: 1,
  currentStock: 10,
  reservedStock: 0,
  ...overrides,
});

const makeSupplier = (overrides: Partial<Supplier> = {}): Supplier => ({
  id: "sup1",
  companyName: "Toptancı A",
  authorizedPerson: "Veli",
  phone: "0555",
  email: "",
  address: "",
  balance: 100,
  ...overrides,
});

const makeCustomer = (overrides: Partial<Customer> = {}): Customer => ({
  id: "c1",
  fullName: "Ahmet",
  phone: "0555",
  email: "",
  address: "",
  balance: 50,
  loyaltyPoints: 0,
  registeredDate: "2026-07-01T00:00:00.000Z",
  ...overrides,
});

const makeMovement = (overrides: Partial<StockMovement> = {}): StockMovement => ({
  id: "m1",
  productId: "p1",
  productName: "Elma",
  type: "Çıkış",
  quantity: 0.1,
  price: 10,
  date: "2026-07-28T10:00:00.000Z",
  description: "Test",
  user: "Ali",
  ...overrides,
});

describe("inventoryOps", () => {
  it("rejects zero, negative price, and negative-stock movements", () => {
    expect(planStockMovement({
      mov: makeMovement({ quantity: 0 }),
      products: [makeProduct()],
      movements: [],
    }).ok).toBe(false);

    expect(planStockMovement({
      mov: makeMovement({ price: -5 }),
      products: [makeProduct()],
      movements: [],
    }).ok).toBe(false);

    expect(planStockMovement({
      mov: makeMovement({ type: "Çıkış", quantity: 20 }),
      products: [makeProduct({ currentStock: 5 })],
      movements: [],
    }).ok).toBe(false);
  });

  it("rounds decimal stock movement cleanly", () => {
    const plan = planStockMovement({
      mov: makeMovement({ type: "Çıkış", quantity: 0.1 }),
      products: [makeProduct({ currentStock: 0.3 })],
      movements: [],
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.updatedProduct.currentStock).toBe(0.2);
  });

  it("aggregates duplicate product lines and computes weighted average cost on purchase", () => {
    const pur: Purchase = {
      id: "pur1",
      invoiceNo: "ALM-1",
      date: "2026-07-28T12:00:00.000Z",
      supplierId: "sup1",
      supplierName: "Toptancı A",
      details: [
        { productId: "p1", productName: "Elma", barcode: "123", quantity: 5, purchasePrice: 12, vatRate: 1, totalPrice: 60 },
        { productId: "p1", productName: "Elma", barcode: "123", quantity: 5, purchasePrice: 14, vatRate: 1, totalPrice: 70 },
      ],
      subTotal: 130,
      vatTotal: 1.3,
      discountTotal: 0,
      grandTotal: 131.3,
    };
    const plan = planPurchase({
      purchase: pur,
      products: [makeProduct({ currentStock: 10, purchasePrice: 10 })],
      purchases: [],
      suppliers: [makeSupplier({ balance: 0.1 })],
      movements: [],
      userName: "Ali",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    // (10*10 + 5*12 + 5*14) / 20 = 230 / 20 = 11.5
    expect(plan.nextProducts[0].currentStock).toBe(20);
    expect(plan.nextProducts[0].purchasePrice).toBe(11.5);
    expect(plan.nextSuppliers[0].balance).toBe(131.4);
    expect(new Set(plan.newMovements.map(m => m.id)).size).toBe(2);
  });

  it("rejects duplicate invoice numbers and missing suppliers", () => {
    const pur: Purchase = {
      id: "pur1",
      invoiceNo: "ALM-1",
      date: "2026-07-28T12:00:00.000Z",
      supplierId: "sup1",
      supplierName: "Toptancı A",
      details: [{ productId: "p1", productName: "Elma", barcode: "123", quantity: 1, purchasePrice: 10, vatRate: 1, totalPrice: 10 }],
      subTotal: 10,
      vatTotal: 0.1,
      discountTotal: 0,
      grandTotal: 10.1,
    };
    expect(planPurchase({
      purchase: pur,
      products: [makeProduct()],
      purchases: [pur],
      suppliers: [makeSupplier()],
      movements: [],
      userName: "Ali",
    }).ok).toBe(false);

    expect(planPurchase({
      purchase: { ...pur, supplierId: "missing" },
      products: [makeProduct()],
      purchases: [],
      suppliers: [makeSupplier()],
      movements: [],
      userName: "Ali",
    }).ok).toBe(false);
  });

  it("caps customer overpayment and returns notice", () => {
    const plan = planPayDebt({
      id: "c1",
      amount: 80,
      customers: [makeCustomer({ balance: 50 })],
      transactions: [],
      userName: "Ali",
      currency: "₺",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.updatedCustomer.balance).toBe(0);
    expect(plan.newTx.amount).toBe(50);
    expect(plan.notice).toBeTruthy();
  });

  it("records supplier payment and reduces balance cleanly", () => {
    const plan = planPaySupplier({
      id: "sup1",
      amount: 40.25,
      suppliers: [makeSupplier({ balance: 100.5 })],
      transactions: [],
      userName: "Ali",
    });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.updatedSupplier.balance).toBe(60.25);
    expect(plan.newTx.type).toBe("Para Çıkış");
    expect(plan.newTx.amount).toBe(40.25);
  });
});
