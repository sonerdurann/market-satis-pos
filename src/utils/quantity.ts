import type { ProductUnit } from "../types";

const DECIMAL_UNITS: ProductUnit[] = ["Kg", "Lt", "Metre"];

const UNIT_MAP: Record<string, ProductUnit> = {
  adet: "Adet",
  ad: "Adet",
  kg: "Kg",
  kilogram: "Kg",
  lt: "Lt",
  litre: "Lt",
  l: "Lt",
  metre: "Metre",
  m: "Metre",
  mt: "Metre",
  paket: "Paket",
  pkt: "Paket",
  koli: "Koli",
};

/** Normalize free-form or uppercase unit strings (e.g. "ADET") to canonical ProductUnit. */
export function normalizeUnit(unit?: string | null): ProductUnit {
  if (!unit) return "Adet";
  // Handle both English uppercase ("KOLI", "LITRE") and Turkish uppercase ("KOLİ", "LİTRE")
  const key = unit
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i");
  return UNIT_MAP[key] ?? "Adet";
}

export function isDecimalUnit(unit?: string | null): boolean {
  if (!unit) return false;
  return DECIMAL_UNITS.includes(normalizeUnit(unit));
}

/** Round quantity cleanly to prevent IEEE-754 float dust (e.g. 0.3 - 0.1). */
export function roundQty(value: number, unit?: string | null): number {
  if (!Number.isFinite(value)) return 0;
  if (isDecimalUnit(unit)) return Number(value.toFixed(3));
  return Number(value.toFixed(3)) % 1 === 0 ? Math.round(value) : Number(value.toFixed(3));
}

/** Parse quantity respecting unit precision (Kg/Lt/Metre → 3 dp, else integer). */
export function parseQuantity(raw: string | number, unit?: string | null): number {
  const n = typeof raw === "number" ? raw : Number(String(raw).replace(",", ".").trim());
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (isDecimalUnit(unit)) return Number(n.toFixed(3));
  return Math.floor(n);
}

export function quantityStep(unit?: string | null): string {
  return isDecimalUnit(unit) ? "0.001" : "1";
}
