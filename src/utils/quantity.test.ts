import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell, parseCsvLine, parseCsvNumber, parseCsvStock } from "./csv";
import { isDecimalUnit, normalizeUnit, parseQuantity, quantityStep, roundQty } from "./quantity";

describe("quantity", () => {
  it("normalizes uppercase and free-form units", () => {
    expect(normalizeUnit("ADET")).toBe("Adet");
    expect(normalizeUnit("kg")).toBe("Kg");
    expect(normalizeUnit("LT")).toBe("Lt");
    expect(normalizeUnit("METRE")).toBe("Metre");
    expect(normalizeUnit("PAKET")).toBe("Paket");
    expect(normalizeUnit("KOLI")).toBe("Koli");
    expect(normalizeUnit("KOLİ")).toBe("Koli");
    expect(normalizeUnit("LITRE")).toBe("Lt");
    expect(normalizeUnit("LİTRE")).toBe("Lt");
    expect(normalizeUnit("KILOGRAM")).toBe("Kg");
    expect(normalizeUnit("unknown")).toBe("Adet");
  });

  it("parses integer units as whole numbers", () => {
    expect(parseQuantity("2.9", "Adet")).toBe(2);
    expect(parseQuantity("3", "Paket")).toBe(3);
  });

  it("parses weight/volume with 3 decimals and rounds float dust", () => {
    expect(parseQuantity("0,250", "Kg")).toBe(0.25);
    expect(parseQuantity("1.5555", "Lt")).toBe(1.556);
    expect(isDecimalUnit("Metre")).toBe(true);
    expect(isDecimalUnit("KG")).toBe(true);
    expect(quantityStep("Kg")).toBe("0.001");
    expect(roundQty(0.3 - 0.1, "Kg")).toBe(0.2);
  });
});

describe("csv", () => {
  it("escapes quotes and formulas", () => {
    expect(escapeCsvCell('a"b')).toBe('"a""b"');
    expect(escapeCsvCell("=1+1")).toBe('"\'=1+1"');
  });

  it("builds semicolon CSV rows and parses quoted lines back", () => {
    const csv = buildCsv(["A", "B"], [["x", "y;z"]]);
    expect(csv).toContain('"A";"B"');
    expect(csv).toContain('"y;z"');
    const row = parseCsvLine(csv.split("\n")[1], ";");
    expect(row).toEqual(["x", "y;z"]);
  });

  it("parses dot-decimal and Turkish-locale numbers without multiplying by 100", () => {
    expect(parseCsvNumber("105.05")).toBe(105.05);
    expect(parseCsvNumber("105,05")).toBe(105.05);
    expect(parseCsvNumber("2.200,50")).toBe(2200.5);
    expect(parseCsvNumber("2,200.50")).toBe(2200.5);
    expect(parseCsvNumber("1.200.000")).toBe(1200000);
    expect(parseCsvNumber("5,449E+12")).toBe(0);
  });

  it("parses CSV stock preserving decimals for decimal units", () => {
    expect(parseCsvStock("2.5", "Kg")).toBe(2.5);
    expect(parseCsvStock("0,250", "Lt")).toBe(0.25);
    expect(parseCsvStock("2.9", "Adet")).toBe(2);
    expect(parseCsvStock("5,449E+12", "Adet")).toBe(0);
  });
});
