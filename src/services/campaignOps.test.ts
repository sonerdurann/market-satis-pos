import { describe, expect, it } from "vitest";
import { computeBuyOneGetOneDiscount, pickBestCartDiscount, sanitizeCampaign } from "./campaignOps";
import type { Campaign, Product, SaleDetail } from "../types";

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
  minStock: 1,
  currentStock: 10,
  reservedStock: 0,
  ...overrides,
});

const line = (overrides: Partial<SaleDetail> = {}): SaleDetail => ({
  productId: "p1",
  productName: "Ürün",
  barcode: "1",
  category: "Gıda",
  quantity: 2,
  unitPrice: 20,
  purchasePrice: 10,
  vatRate: 20,
  discountRate: 0,
  discountAmount: 0,
  totalPrice: 40,
  ...overrides,
});

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: "c1",
  name: "Yaz",
  type: "Yüzde İndirim",
  value: 10,
  isActive: true,
  startDate: "2020-01-01",
  endDate: "2099-01-01",
  ...overrides,
});

describe("campaignOps", () => {
  it("picks best percent discount on matching category", () => {
    const best = pickBestCartDiscount({
      campaigns: [
        campaign({ value: 5 }),
        campaign({ id: "c2", name: "Büyük", value: 20, targetCategory: "Gıda" }),
      ],
      cart: [line()],
      products: [product()],
      cartSubTotalAfterRowDiscount: 40,
    });
    expect(best?.campaign.id).toBe("c2");
    expect(best?.discountAmount).toBe(8);
  });

  it("computes 1+1 free units", () => {
    const discount = computeBuyOneGetOneDiscount({
      campaigns: [campaign({ type: "1 Alana 1 Bedava", value: 0 })],
      cart: [line({ quantity: 3, totalPrice: 60 })],
      products: [product()],
    });
    expect(discount).toBe(20);
  });

  it("sanitizes campaign payload", () => {
    const c = sanitizeCampaign({ name: "  Test  ", type: "Sabit İndirim", value: -5 });
    expect(c?.name).toBe("Test");
    expect(c?.value).toBe(0);
  });
});
