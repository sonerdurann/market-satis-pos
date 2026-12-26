import { describe, expect, it } from "vitest";
import {
  computeReservedStock,
  normalizeHeldCart,
  pruneHeldCarts,
  type HeldCart,
} from "./heldCarts";

const sample = (overrides: Partial<HeldCart> = {}): HeldCart => ({
  id: "h1",
  heldAt: new Date().toISOString(),
  timestamp: "10:00:00",
  cart: [{
    productId: "p1",
    productName: "Ürün",
    barcode: "1",
    quantity: 2,
    unitPrice: 10,
    purchasePrice: 5,
    vatRate: 20,
    discountRate: 0,
    discountAmount: 0,
    totalPrice: 20,
  }],
  customer: null,
  discountRate: 0,
  note: "",
  channel: "Market",
  ...overrides,
});

describe("heldCarts", () => {
  it("normalizes and rejects empty carts", () => {
    expect(normalizeHeldCart({ id: "x", cart: [] })).toBeNull();
    expect(normalizeHeldCart(sample())?.cart).toHaveLength(1);
  });

  it("prunes carts older than max age", () => {
    const old = sample({
      id: "old",
      heldAt: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString(),
    });
    const fresh = sample({ id: "new" });
    expect(pruneHeldCarts([old, fresh]).map(c => c.id)).toEqual(["new"]);
  });

  it("computes reserved stock across holds", () => {
    const a = sample();
    const b = sample({
      id: "h2",
      cart: [{ ...a.cart[0], quantity: 3 }],
    });
    expect(computeReservedStock([a, b])).toEqual({ p1: 5 });
  });
});
