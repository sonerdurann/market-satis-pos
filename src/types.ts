/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

// User Roles
export enum UserRole {
  ADMIN = "Yönetici",
  CASHIER = "Kasiyer",
  ACCOUNTANT = "Muhasebe",
  WAREHOUSE = "Depo"
}

// User Permissions
export interface UserPermissions {
  canDelete: boolean;
  canUpdate: boolean;
  canViewPrices: boolean;
  canViewProfits: boolean;
  canViewReports: boolean;
  canManageStock: boolean;
  canManageUsers: boolean;
}

// User Structure
export interface User {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  pin: string; // PIN code for fast cash-register logins
  status: "Aktif" | "Pasif";
}

// Product Unit
export type ProductUnit = "Adet" | "Kg" | "Lt" | "Metre" | "Paket" | "Koli";

// Product Structure
export interface Product {
  id: string; // barcode or custom unique id
  barcode: string;
  name: string;
  category: string;
  brand: string;
  subCategory?: string;
  purchasePrice: number;
  salePrice: number;
  vatRate: number; // e.g. 1, 10, 20
  isVatIncluded: boolean;
  unit: ProductUnit;
  rackCode?: string;
  minStock: number;
  currentStock: number;
  reservedStock: number;
  supplierId?: string;
  lastPurchaseDate?: string;
  lastSaleDate?: string;
  imageUrl?: string;
  description?: string;
  expiryDate?: string; // Son Kullanma Tarihi (SKT)
  batchNumber?: string; // Parti/Lot numarası
}

// Stock Movement Type
export type StockMovementType = "Giriş" | "Çıkış" | "İade" | "Fire" | "Sayım Farkı";

// Stock Movement History
export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  quantity: number;
  price: number; // Unit price at the time of movement
  date: string;
  description: string;
  user: string;
}

// Payment Methods
export type PaymentMethod = "Nakit" | "Kredi Kartı" | "Banka Kartı" | "Havale" | "Veresiye" | "Karma";

// Splitted Payment Item (for Karma payments)
export interface KarmaPaymentItem {
  method: Exclude<PaymentMethod, "Karma">;
  amount: number;
}

// Sale Detail (Line items of Sale)
export interface SaleDetail {
  productId: string;
  productName: string;
  barcode: string;
  /** Immutable product data used by historical reports after the product card changes. */
  category?: string;
  unit?: ProductUnit;
  quantity: number;
  unitPrice: number;
  purchasePrice: number; // Store purchase price at sale time to compute absolute profit
  vatRate: number;
  discountRate: number; // Percentage discount for this row
  discountAmount: number; // Amount discounted
  totalPrice: number; // After discount, including VAT
}

// Sale Structure
export interface Sale {
  id: string;
  invoiceNo: string;
  date: string; // ISO String
  hour: number; // Hour of day (0-23) for hourly stats
  cashierName: string;
  cashierId: string;
  customerId?: string;
  customerName?: string;
  details: SaleDetail[];
  subTotal: number; // Before tax and general discount
  vatTotal: number;
  discountTotal: number; // Sum of row discounts + general discount
  generalDiscountRate: number; // Percentage general discount
  generalDiscountAmount: number; // General discount amount
  grandTotal: number; // Final payable amount
  paymentMethod: PaymentMethod;
  karmaDetails?: KarmaPaymentItem[];
  note?: string;
  loyaltyPointsUsed?: number;
  pointsEarned?: number;
  isReturned: boolean;
  returnedDate?: string;
  /** Links a partial-return document to its original sale. */
  originalSaleId?: string;
  returnKind?: "Tam" | "Kısmi";
  saleChannel?: "Market" | "Yemek"; // Satış kanalı: market rafı veya yemek tezgahı
}

// Purchase Detail (Supplier purchasing)
export interface PurchaseDetail {
  productId: string;
  productName: string;
  barcode: string;
  quantity: number;
  purchasePrice: number;
  vatRate: number;
  totalPrice: number;
}

// Purchase (Stock Inflow from Suppliers)
export interface Purchase {
  id: string;
  invoiceNo: string;
  date: string;
  supplierId: string;
  supplierName: string;
  details: PurchaseDetail[];
  subTotal: number;
  vatTotal: number;
  discountTotal: number;
  grandTotal: number;
  note?: string;
}

// Supplier Structure
export interface Supplier {
  id: string;
  companyName: string;
  authorizedPerson: string;
  phone: string;
  email: string;
  address: string;
  taxOffice?: string;
  taxNumber?: string;
  balance: number; // positive = we owe them, negative = prepayed
  lastPurchaseDate?: string;
}

// Customer Structure
export interface Customer {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  taxOffice?: string;
  taxNumber?: string;
  balance: number; // debt level (Veresiye limit / current debt). Positive = customer owes us
  creditLimit?: number; // Maksimum veresiye limiti (0 veya undefined = sınırsız)
  loyaltyPoints: number; // Sadakat puanları
  registeredDate: string;
}

// Cash Flow Type
export type CashFlowType = "Para Giriş" | "Para Çıkış" | "Masraf" | "Gelir" | "Avans" | "Devir" | "Gider" | "Tahsilat";

// Cash Flow Structure
export interface CashFlow {
  id: string;
  type: CashFlowType;
  amount: number;
  date: string;
  description: string;
  user: string;
}

// App Settings Structure
export interface AppSettings {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyTaxOffice: string;
  companyTaxNumber: string;
  logoUrl?: string;
  currency: string; // e.g. "₺", "$", "€"
  defaultVatRate: number;
  receiptHeader: string;
  receiptFooter: string;
  theme: "light" | "dark";
  language: "tr" | "en";
  lowStockAlertLimit: number;
}

// System Log Structure
export interface SystemLog {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  details: string;
}

// Promotions & Campaigns
export interface Campaign {
  id: string;
  name: string;
  type: "Yüzde İndirim" | "Sabit İndirim" | "1 Alana 1 Bedava" | "Puan Kampanyası";
  value: number; // Discount rate or points mult
  targetCategory?: string;
  targetProductId?: string;
  minAmount?: number;
  isActive: boolean;
  startDate: string;
  endDate: string;
}

// Şube / Dükkan yönetimi
export interface Branch {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
}

export type BranchTxType = "Gelir" | "Gider";

export interface BranchTransaction {
  id: string;
  branchId: string;
  type: BranchTxType;
  amount: number;
  description: string;
  date: string;
  user: string;
}

// Hızlı Ürün Buton Sekmeleri (POS sağ panel yapılandırması)
export interface QuickProductTab {
  id: string;
  name: string;
  channel?: "Market" | "Yemek"; // hangi satış kanalında görünür; undefined = her ikisinde
  slots: (string | null)[]; // productId veya null, max 15 öğe
}
