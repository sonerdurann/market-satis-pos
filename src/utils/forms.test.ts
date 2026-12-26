import { describe, expect, it } from "vitest";
import { parsePercent, parsePositive, parseTrNumber, parseVatRate, requireTrimmed } from "./forms";

describe("forms parsers", () => {
  it("parses Turkish decimals", () => {
    expect(parseTrNumber("12,5").ok && parseTrNumber("12,5").ok && (parseTrNumber("12,5") as { value: number }).value).toBe(12.5);
  });

  it("rejects invalid / negative where required", () => {
    expect(parsePositive("0").ok).toBe(false);
    expect(parsePercent("120").ok).toBe(false);
    expect(parseVatRate("-1").ok).toBe(false);
    expect(requireTrimmed("  ", "Ad").ok).toBe(false);
  });
});
