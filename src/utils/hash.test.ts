import { describe, expect, it } from "vitest";
import { hashPin, hashPinSecure, isLegacyDjb2, isPbkdf2, verifyPin } from "./hash";

describe("PIN hash migration", () => {
  it("hashPinSecure writes PBKDF2 only", async () => {
    const hashed = await hashPinSecure("1234");
    expect(isPbkdf2(hashed)).toBe(true);
    expect(isLegacyDjb2(hashed)).toBe(false);
    expect(await verifyPin("1234", hashed)).toBe(true);
    expect(await verifyPin("9999", hashed)).toBe(false);
  });

  it("verifyPin still accepts legacy djb2 until upgrade", async () => {
    const legacy = hashPin("1234");
    expect(isLegacyDjb2(legacy)).toBe(true);
    expect(await verifyPin("1234", legacy)).toBe(true);
    expect(await verifyPin("0000", legacy)).toBe(false);
  });
});
