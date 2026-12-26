import { describe, expect, it } from "vitest";
import { UserRole, type User } from "../types";
import { hashPin, hashPinSecure, isPbkdf2 } from "../utils/hash";
import { attemptPinLogin, type PinLockout } from "./authOps";

describe("authOps", () => {
  it("supports 6-digit PIN login and clears lockout on success", async () => {
    const user: User = {
      id: "u1",
      username: "admin",
      fullName: "Admin",
      role: UserRole.ADMIN,
      pin: await hashPinSecure("123456"),
      status: "Aktif",
    };
    const lockouts = new Map<string, PinLockout>([["u1", { count: 2, blockedUntil: 0 }]]);
    const res = await attemptPinLogin({
      userId: "u1",
      enteredPin: "123456",
      users: [user],
      lockouts,
    });
    expect(res.result.ok).toBe(true);
    expect(res.lockouts.has("u1")).toBe(false);
  });

  it("rejects inactive users", async () => {
    const user: User = {
      id: "u1",
      username: "old",
      fullName: "Old",
      role: UserRole.CASHIER,
      pin: await hashPinSecure("1234"),
      status: "Pasif",
    };
    const res = await attemptPinLogin({
      userId: "u1",
      enteredPin: "1234",
      users: [user],
      lockouts: new Map(),
    });
    expect(res.result.ok).toBe(false);
  });

  it("locks account after 5 wrong attempts and rejects while locked", async () => {
    const user: User = {
      id: "u1",
      username: "cash",
      fullName: "Kasiyer",
      role: UserRole.CASHIER,
      pin: await hashPinSecure("9999"),
      status: "Aktif",
    };
    let lockouts = new Map<string, PinLockout>();
    let lastMsg = "";
    for (let i = 0; i < 5; i++) {
      const step = await attemptPinLogin({
        userId: "u1",
        enteredPin: "0000",
        users: [user],
        lockouts,
      });
      lockouts = step.lockouts;
      expect(step.result.ok).toBe(false);
      if (!step.result.ok) lastMsg = step.result.message;
    }
    expect(lastMsg).toContain("kilitlendi");

    const lockedStep = await attemptPinLogin({
      userId: "u1",
      enteredPin: "9999",
      users: [user],
      lockouts,
    });
    expect(lockedStep.result.ok).toBe(false);
    if (!lockedStep.result.ok) expect(lockedStep.result.message).toContain("kilitli");
  });

  it("upgrades legacy djb2 hash to PBKDF2 upon successful login", async () => {
    const user: User = {
      id: "u1",
      username: "legacy",
      fullName: "Legacy",
      role: UserRole.ADMIN,
      pin: hashPin("4321"),
      status: "Aktif",
    };
    const res = await attemptPinLogin({
      userId: "u1",
      enteredPin: "4321",
      users: [user],
      lockouts: new Map(),
    });
    expect(res.result.ok).toBe(true);
    if (!res.result.ok) return;
    expect(res.result.upgradedPin).toBeTruthy();
    expect(isPbkdf2(res.result.user.pin)).toBe(true);
  });
});
