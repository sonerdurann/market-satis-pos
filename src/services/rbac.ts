/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { UserRole } from "../types";

export function canReturnSales(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.CASHIER;
}

export function canPerformSale(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.CASHIER;
}

export function canManageProducts(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.WAREHOUSE;
}

export function canManageInventory(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.WAREHOUSE;
}

export function canManageCustomers(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.CASHIER || role === UserRole.ACCOUNTANT;
}

export function canManageSuppliers(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.ACCOUNTANT;
}

export function canManageCash(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.ACCOUNTANT;
}

export function canManageBranches(role: UserRole): boolean {
  return role === UserRole.ADMIN || role === UserRole.ACCOUNTANT;
}

export function canDeleteRecords(role: UserRole): boolean {
  return role === UserRole.ADMIN;
}

export function canManageUsers(role: UserRole): boolean {
  return role === UserRole.ADMIN;
}

export function canManageSettings(role: UserRole): boolean {
  return role === UserRole.ADMIN;
}

export function getRoleBasedLinks(role: UserRole): string[] {
  switch (role) {
    case UserRole.CASHIER:
      return ["pos", "sales-history", "customers"];
    case UserRole.WAREHOUSE:
      return ["products", "stock", "purchasing"]; // Depo görevlisi alış faturası girebilir
    case UserRole.ACCOUNTANT:
      return ["dashboard", "sales-history", "customers", "suppliers", "cash", "branches", "reports"];
    case UserRole.ADMIN:
      return [
        "dashboard",
        "pos",
        "sales-history",
        "products",
        "stock",
        "purchasing",
        "suppliers",
        "customers",
        "cash",
        "branches",
        "reports",
        "users",
        "settings",
        "system-logs"
      ];
    default:
      return []; // Fail-closed: unknown roles get no access
  }
}
