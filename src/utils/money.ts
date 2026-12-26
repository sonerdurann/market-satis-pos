export const MONEY_EPSILON = 0.005;

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sumMoney(values: Iterable<number>): number {
  let cents = 0;
  for (const value of values) cents += Math.round((Number.isFinite(value) ? value : 0) * 100 + Number.EPSILON);
  return cents / 100;
}

export function clampMoney(value: number, min = 0): number {
  return Math.max(min, roundMoney(value));
}

export function formatMoney(value: number, symbol = '₺'): string {
  return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value) + ' ' + symbol;
}
