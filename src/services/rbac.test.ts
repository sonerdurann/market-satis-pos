import { describe, expect, it } from "vitest";
import { UserRole } from "../types";
import {
  canDeleteRecords,
  canManageBranches,
  canManageCash,
  canManageCustomers,
  canManageInventory,
  canManageProducts,
  canManageSettings,
  canManageSuppliers,
  canManageUsers,
  canPerformSale,
  canReturnSales,
  getRoleBasedLinks,
} from "./rbac";

describe("rbac", () => {
  it("fails closed for unknown roles", () => {
    expect(getRoleBasedLinks("Bilinmeyen" as UserRole)).toEqual([]);
  });

  it("grants expected routes per role", () => {
    expect(getRoleBasedLinks(UserRole.CASHIER)).toEqual(["pos", "sales-history", "customers"]);
    expect(getRoleBasedLinks(UserRole.WAREHOUSE)).toEqual(["products", "stock", "purchasing"]);
    expect(getRoleBasedLinks(UserRole.ACCOUNTANT)).toContain("reports");
    expect(getRoleBasedLinks(UserRole.ACCOUNTANT)).not.toContain("settings");
    expect(getRoleBasedLinks(UserRole.ADMIN)).toContain("settings");
    expect(getRoleBasedLinks(UserRole.ADMIN)).toContain("system-logs");
  });

  it("enforces action-level permissions strictly", () => {
    expect(canPerformSale(UserRole.CASHIER)).toBe(true);
    expect(canPerformSale(UserRole.WAREHOUSE)).toBe(false);
    expect(canReturnSales(UserRole.ACCOUNTANT)).toBe(false);
    expect(canManageProducts(UserRole.WAREHOUSE)).toBe(true);
    expect(canManageProducts(UserRole.CASHIER)).toBe(false);
    expect(canManageInventory(UserRole.WAREHOUSE)).toBe(true);
    expect(canManageInventory(UserRole.ACCOUNTANT)).toBe(false);
    expect(canManageCustomers(UserRole.CASHIER)).toBe(true);
    expect(canManageCustomers(UserRole.WAREHOUSE)).toBe(false);
    expect(canManageSuppliers(UserRole.ACCOUNTANT)).toBe(true);
    expect(canManageSuppliers(UserRole.CASHIER)).toBe(false);
    expect(canManageCash(UserRole.ACCOUNTANT)).toBe(true);
    expect(canManageCash(UserRole.CASHIER)).toBe(false);
    expect(canManageBranches(UserRole.ACCOUNTANT)).toBe(true);
    expect(canManageBranches(UserRole.WAREHOUSE)).toBe(false);
    expect(canDeleteRecords(UserRole.ADMIN)).toBe(true);
    expect(canDeleteRecords(UserRole.CASHIER)).toBe(false);
    expect(canManageUsers(UserRole.ADMIN)).toBe(true);
    expect(canManageUsers(UserRole.ACCOUNTANT)).toBe(false);
    expect(canManageSettings(UserRole.ADMIN)).toBe(true);
    expect(canManageSettings(UserRole.ACCOUNTANT)).toBe(false);
  });
});
