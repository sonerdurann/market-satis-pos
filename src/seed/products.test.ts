import { describe, expect, it } from "vitest";
import seed from "./products.json";

describe("seed catalog", () => {
  it("ships without stock quantities", () => {
    expect(seed.filter(p => p.currentStock !== 0 || p.reservedStock !== 0)).toEqual([]);
  });

  it("has no implausible prices (e.g. a barcode typed into the price field)", () => {
    expect(seed.filter(p => p.salePrice <= 0 || p.salePrice > 100_000 || p.purchasePrice > 100_000)).toEqual([]);
  });
});
