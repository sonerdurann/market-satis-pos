import { describe, expect, it } from "vitest";
import { planBulkUpdatePrices, planUpdateProduct, productDeleteWarnings } from "./productOps";
import { planZReport } from "./cashOps";
import type { Product, Sale } from "../types";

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

describe("productOps", () => {
  it("creates sayım farkı movement when stock changes on update", () => {
    const plan = planUpdateProduct({
      product: product({ currentStock: 8 }),
      products: [product()],
      movements: [],
      userName: "Ali",
    });
    expect(plan.movement?.type).toBe("Sayım Farkı");
    expect(plan.movement?.quantity).toBe(3);
    expect(plan.nextProducts[0].currentStock).toBe(8);
  });

  it("flags floor hits on bulk discount", () => {
    const plan = planBulkUpdatePrices({
      products: [product({ salePrice: 0.02 })],
      category: "",
      percentChange: 90,
      isIncrease: false,
    });
    expect(plan.floorHits).toBe(1);
    expect(plan.nextProducts[0].salePrice).toBe(0.01);
  });

  it("warns when deleting product with stock", () => {
    const warnings = productDeleteWarnings({
      product: product({ currentStock: 2 }),
      sales: [] as Sale[],
      movements: [],
    });
    expect(warnings.some(w => w.includes("rafta"))).toBe(true);
  });
});

describe("cashOps", () => {
  it("plans Z report with delayed Devir tx", () => {
    const plan = planZReport({ openingCash: 150.5, userName: "Ali" });
    expect(plan.devirTx?.type).toBe("Devir");
    expect(plan.devirTx?.amount).toBe(150.5);
    const stampMs = plan.stamp;
    const txMs = new Date(plan.devirTx!.date).getTime();
    expect(txMs - stampMs).toBe(1);
  });
});
