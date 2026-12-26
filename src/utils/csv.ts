import { isDecimalUnit } from "./quantity";

/**
 * RFC 4180-ish CSV helpers (Excel TR: semicolon separator + BOM).
 */

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

export function buildCsv(headers: string[], rows: unknown[][], separator = ";"): string {
  const lines = [
    headers.map(escapeCsvCell).join(separator),
    ...rows.map(row => row.map(escapeCsvCell).join(separator)),
  ];
  return lines.join("\n");
}

/** Parse a single CSV line respecting quoted fields and escaped quotes (""). */
export function parseCsvLine(line: string, separator = ";"): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === separator && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result.map(cell => cell.replace(/\r$/, ""));
}

/**
 * Parse numbers from CSV accepting both JS dot-decimal ("105.05")
 * and Turkish locale format ("105,05", "2.200,50").
 */
export function parseCsvNumber(raw: string): number {
  if (!raw || !raw.trim()) return 0;
  let cleaned = raw.trim().replace(/^'+/, "").replace(/\s/g, "");
  // Reject scientific notation for prices
  if (/[eE][+-]?\d+$/.test(cleaned.replace(",", "."))) return 0;

  const hasDot = cleaned.includes(".");
  const hasComma = cleaned.includes(",");

  if (hasDot && hasComma) {
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      // Turkish thousands "." + decimal "," (e.g. "2.200,50")
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // US/EN thousands "," + decimal "." (e.g. "2,200.50")
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (hasComma) {
    cleaned = cleaned.replace(",", ".");
  } else if (hasDot) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      // Multiple dots represent thousands separators (e.g. "1.200.000")
      cleaned = cleaned.replace(/\./g, "");
    }
    // Single dot is treated as decimal point to preserve JS CSV exports ("105.05")
  }

  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Parse stock quantities from CSV, preserving decimal values for Kg/Lt/Metre. */
export function parseCsvStock(raw: string, unit?: string | null): number {
  if (!raw || !raw.trim()) return 0;
  const cleaned = raw.trim().replace(/^'+/, "").replace(/\s/g, "");
  if (/[eE][+-]?\d+/.test(cleaned.replace(",", "."))) return 0;

  const val = parseCsvNumber(cleaned);
  if (!Number.isFinite(val) || val < 0 || val > 999999) return 0;
  return isDecimalUnit(unit) ? Number(val.toFixed(3)) : Math.floor(val);
}

/** Download CSV with UTF-8 BOM via Blob (avoids encodeURI breakage). */
export function downloadCsv(filename: string, headers: string[], rows: unknown[][], separator = ";"): void {
  const bom = "\uFEFF";
  const blob = new Blob([bom + buildCsv(headers, rows, separator)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
