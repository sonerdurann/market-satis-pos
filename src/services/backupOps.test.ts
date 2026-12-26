import { describe, expect, it } from "vitest";
import { decryptBackupJson, encryptBackupJson, isEncryptedBackup } from "../utils/backupCrypto";
import { validateBackupShape } from "./backupOps";

const validPayload = () => ({
  version: "1.3",
  timestamp: "2026-07-28T10:00:00.000Z",
  products: [{ id: "p1" }],
  sales: [{ id: "s1" }],
  movements: [{ id: "m1" }],
  suppliers: [{ id: "sup1" }],
  customers: [{ id: "c1" }],
  transactions: [{ id: "t1" }],
  purchases: [{ id: "pur1" }],
  users: [{ id: "u1" }],
  branches: [{ id: "b1" }],
  branchTransactions: [{ id: "bt1" }],
  logs: [{ id: "l1" }],
});

describe("backupOps & backupCrypto", () => {
  it("accepts valid backup shapes", () => {
    const res = validateBackupShape(validPayload());
    expect(res.ok).toBe(true);
  });

  it("rejects missing tables and rows without string id (including branches/logs)", () => {
    expect(validateBackupShape(null).ok).toBe(false);
    expect(validateBackupShape({ ...validPayload(), products: undefined }).ok).toBe(false);
    expect(validateBackupShape({ ...validPayload(), branches: [{}] }).ok).toBe(false);
    expect(validateBackupShape({ ...validPayload(), branchTransactions: [{ id: 123 }] }).ok).toBe(false);
    expect(validateBackupShape({ ...validPayload(), logs: [null] }).ok).toBe(false);
  });

  it("encrypts and decrypts backup JSON with AES-256-GCM and rejects wrong password", async () => {
    const plain = JSON.stringify(validPayload());
    const encrypted = await encryptBackupJson(plain, "StrongPass!2026");
    expect(isEncryptedBackup(encrypted)).toBe(true);
    expect(encrypted).not.toContain("sup1");

    const decrypted = await decryptBackupJson(encrypted, "StrongPass!2026");
    expect(JSON.parse(decrypted).products[0].id).toBe("p1");

    await expect(decryptBackupJson(encrypted, "WrongPassword")).rejects.toThrow();
  });
});
