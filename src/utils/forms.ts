/**
 * Ortak sayı / form ayrıştırma (TR virgül desteği).
 */

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function isParseError<T>(r: ParseResult<T>): r is { ok: false; error: string } {
  return r.ok === false;
}

export function parseTrNumber(raw: string | number, label = "Değer"): ParseResult<number> {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false, error: `${label} geçerli bir sayı değil.` };
    return { ok: true, value: raw };
  }
  const normalized = String(raw).trim().replace(/\s/g, "").replace(",", ".");
  if (!normalized) return { ok: false, error: `${label} boş olamaz.` };
  const n = Number(normalized);
  if (!Number.isFinite(n)) return { ok: false, error: `${label} geçerli bir sayı değil.` };
  return { ok: true, value: n };
}

export function parseNonNegative(raw: string | number, label = "Değer"): ParseResult<number> {
  const parsed = parseTrNumber(raw, label);
  if (!parsed.ok) return parsed;
  if (parsed.value < 0) return { ok: false, error: `${label} negatif olamaz.` };
  return parsed;
}

export function parsePositive(raw: string | number, label = "Değer"): ParseResult<number> {
  const parsed = parseTrNumber(raw, label);
  if (!parsed.ok) return parsed;
  if (parsed.value <= 0) return { ok: false, error: `${label} sıfırdan büyük olmalıdır.` };
  return parsed;
}

export function parsePercent(raw: string | number, label = "Oran"): ParseResult<number> {
  const parsed = parseTrNumber(raw, label);
  if (!parsed.ok) return parsed;
  if (parsed.value < 0 || parsed.value > 100) {
    return { ok: false, error: `${label} 0–100 arasında olmalıdır.` };
  }
  return parsed;
}

export function parseVatRate(raw: string | number, fallback = 10): ParseResult<number> {
  if (String(raw).trim() === "") return { ok: true, value: fallback };
  const parsed = parseTrNumber(raw, "KDV");
  if (!parsed.ok) return parsed;
  if (parsed.value < 0 || parsed.value > 100) {
    return { ok: false, error: "KDV oranı 0–100 arasında olmalıdır." };
  }
  return { ok: true, value: Math.round(parsed.value) };
}

export function requireTrimmed(raw: string, label: string): ParseResult<string> {
  const value = raw.trim();
  if (!value) return { ok: false, error: `${label} zorunludur.` };
  return { ok: true, value };
}
