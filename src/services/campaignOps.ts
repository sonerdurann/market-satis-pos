/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import type { Campaign, Product, SaleDetail } from "../types";
import { businessDate } from "../utils/date";
import { roundMoney } from "../utils/money";

export const CAMPAIGNS_KV_KEY = "mpos_campaigns";

export function isCampaignActive(campaign: Campaign, today = businessDate()): boolean {
  if (!campaign.isActive) return false;
  if (campaign.startDate && campaign.startDate > today) return false;
  if (campaign.endDate && campaign.endDate < today) return false;
  return true;
}

export function cartLineMatchesCampaign(item: SaleDetail, campaign: Campaign, products: Product[]): boolean {
  if (campaign.targetProductId) return item.productId === campaign.targetProductId;
  if (campaign.targetCategory) {
    const category = item.category ?? products.find(p => p.id === item.productId)?.category;
    return category === campaign.targetCategory;
  }
  return true;
}

/** Sepet ara toplamına uygulanacak en iyi yüzde/sabit kampanya indirimi (TL). */
export function pickBestCartDiscount(args: {
  campaigns: Campaign[];
  cart: SaleDetail[];
  products: Product[];
  cartSubTotalAfterRowDiscount: number;
}): { campaign: Campaign; discountAmount: number } | null {
  const { campaigns, cart, products, cartSubTotalAfterRowDiscount } = args;
  if (cart.length === 0 || cartSubTotalAfterRowDiscount <= 0) return null;

  let best: { campaign: Campaign; discountAmount: number } | null = null;

  for (const campaign of campaigns) {
    if (!isCampaignActive(campaign)) continue;
    if (campaign.type !== "Yüzde İndirim" && campaign.type !== "Sabit İndirim") continue;
    if (campaign.minAmount != null && cartSubTotalAfterRowDiscount < campaign.minAmount) continue;

    const matching = cart.filter(item => cartLineMatchesCampaign(item, campaign, products));
    if (matching.length === 0) continue;

    const matchSub = matching.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity * (1 - item.discountRate / 100),
      0
    );
    if (matchSub <= 0) continue;

    let discount = 0;
    if (campaign.type === "Yüzde İndirim") {
      discount = roundMoney(matchSub * (Math.max(0, Math.min(100, campaign.value)) / 100));
    } else {
      discount = roundMoney(Math.min(matchSub, Math.max(0, campaign.value)));
    }
    if (discount <= 0) continue;
    if (!best || discount > best.discountAmount) {
      best = { campaign, discountAmount: discount };
    }
  }

  return best;
}

/** 1 alana 1 bedava: eşleşen ürünlerde her 2 adetten 1 bedava (en ucuz birim). */
export function computeBuyOneGetOneDiscount(args: {
  campaigns: Campaign[];
  cart: SaleDetail[];
  products: Product[];
}): number {
  const { campaigns, cart, products } = args;
  let total = 0;
  for (const campaign of campaigns) {
    if (!isCampaignActive(campaign) || campaign.type !== "1 Alana 1 Bedava") continue;
    const matching = cart.filter(item => cartLineMatchesCampaign(item, campaign, products));
    for (const item of matching) {
      const freeQty = Math.floor(item.quantity / 2);
      if (freeQty <= 0) continue;
      const unitNet = item.unitPrice * (1 - item.discountRate / 100);
      total = roundMoney(total + freeQty * unitNet);
    }
  }
  return total;
}

export function sanitizeCampaign(raw: Partial<Campaign> & { name?: string }): Campaign | null {
  if (!raw || typeof raw.name !== "string" || !raw.name.trim()) return null;
  const types: Campaign["type"][] = ["Yüzde İndirim", "Sabit İndirim", "1 Alana 1 Bedava", "Puan Kampanyası"];
  const type = types.includes(raw.type as Campaign["type"]) ? (raw.type as Campaign["type"]) : "Yüzde İndirim";
  const value = Number.isFinite(raw.value) ? Number(raw.value) : 0;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `cmp_${Date.now()}`,
    name: raw.name.trim(),
    type,
    value: Math.max(0, value),
    targetCategory: raw.targetCategory?.trim() || undefined,
    targetProductId: raw.targetProductId?.trim() || undefined,
    minAmount: raw.minAmount != null && Number.isFinite(raw.minAmount) ? Math.max(0, Number(raw.minAmount)) : undefined,
    isActive: raw.isActive !== false,
    startDate: typeof raw.startDate === "string" ? raw.startDate : businessDate(),
    endDate: typeof raw.endDate === "string" ? raw.endDate : businessDate(Date.now() + 30 * 86400000),
  };
}
