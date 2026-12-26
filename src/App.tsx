/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  History,
  FileSpreadsheet,
  Truck,
  Users,
  BarChart3,
  UserCheck,
  Settings as SettingsIcon,
  Wallet,
  Menu,
  Sun,
  Moon,
  LogOut,
  Receipt,
  ScrollText,
  Building2
} from "lucide-react";

import {
  Product,
  Customer,
  Supplier,
  Sale,
  SaleDetail,
  Purchase,
  StockMovement,
  CashFlow,
  User,
  UserRole,
  QuickProductTab,
  Branch,
  BranchTransaction,
} from "./types";

import { hashPinSecure, isHashed, isLegacyDjb2 } from "./utils/hash";
import { db, kvGet, kvSet, saveTable, primeTableState, cancelPendingSaves, migrateFromLocalStorage, resetDatabase, addAuditLog, onSaveTableError } from "./db";
import { newId } from "./utils/id";
import { normalizeUnit } from "./utils/quantity";
import { isEncryptedBackup, promptBackupPassphrase } from "./utils/backupCrypto";
import { THEMES, applyTheme, ThemeConfig } from "./utils/themes";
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
} from "./services/rbac";
import {
  planCompleteSale,
  planFullReturn,
  planPartialReturn,
  persistCompleteSale,
  persistFullReturn,
  persistPartialReturn,
} from "./services/saleOps";
import {
  planStockMovement,
  planPurchase,
  planPaySupplier,
  planPayDebt,
  persistStockMovement,
  persistPurchase,
  persistPaySupplier,
  persistPayDebt,
} from "./services/inventoryOps";
import { attemptPinLogin } from "./services/authOps";
import {
  buildBackupPayload,
  encryptAndDownloadBackup,
  validateBackupShape,
  decryptBackupPlain,
  restoreBackupToDb,
} from "./services/backupOps";
import {
  planUpdateProduct,
  productDeleteWarnings,
  planBulkUpdatePrices,
  planBulkUpdateStock,
  persistProductUpdate,
  persistBulkProducts,
  persistBulkStock,
  persistDeleteProduct,
  persistBulkDeleteProducts,
  persistBulkAddProducts,
} from "./services/productOps";
import { persistZReport, planZReport } from "./services/cashOps";
import { appAlert, appConfirm } from "./ui/dialogs";

// Components imports
const Dashboard = lazy(() => import("./components/Dashboard"));
const POS = lazy(() => import("./components/POS"));
const ProductManagement = lazy(() => import("./components/ProductManagement"));
const StockTracking = lazy(() => import("./components/StockTracking"));
const Purchasing = lazy(() => import("./components/Purchasing"));
const SupplierManagement = lazy(() => import("./components/SupplierManagement"));
const CustomerManagement = lazy(() => import("./components/CustomerManagement"));
const CashRegister = lazy(() => import("./components/CashRegister"));
const Reports = lazy(() => import("./components/Reports"));
const UserManagement = lazy(() => import("./components/UserManagement"));
const Settings = lazy(() => import("./components/Settings"));
const SalesHistory = lazy(() => import("./components/SalesHistory"));
const SystemLogs = lazy(() => import("./components/SystemLogs"));
const BranchManagement = lazy(() => import("./components/BranchManagement"));
import LoginScreen from "./components/LoginScreen";
import SetupScreen from "./components/SetupScreen";
import OnboardingTutorial from "./components/OnboardingTutorial";


const STORE_SETTINGS_DEFAULTS = {
  storeName: "Market Adı",
  storeAddress: "",
  storePhone: "",
  currency: "₺",
  defaultVat: 10,
  receiptHeader: "",
  receiptFooter: "Bizi Tercih Ettiğiniz İçin Teşekkür Ederiz!",
  posKomisyonKrediKarti: 1.5,
  posKomisyonBankaKarti: 0.5,
  posKomisyonHavale: 0,
  lastZReportTimestamp: 0,
  yemekCategories: [] as string[],
  storeLogo: "",
};

export default function App() {
  // IndexedDB yüklenene kadar loading ekranı
  const [dbLoaded, setDbLoaded] = useState(false);
  const [dbLoadError, setDbLoadError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  // Öğretici (onboarding)
  const [showOnboarding, setShowOnboarding] = useState(false);


  // Theme state
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>({ themeId: "default-light" });
  const [lastLightThemeId, setLastLightThemeId] = useState("default-light");
  const [lastDarkThemeId, setLastDarkThemeId] = useState("default-dark");

  // POS fullscreen mode
  const [isPosFullscreen, setIsPosFullscreen] = useState(false);

  // Core database states — başlangıçta boş, Dexie'den yüklenir
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<CashFlow[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [activeUser, setActiveUser] = useState<User>({
    id: "pending", username: "", fullName: "",
    role: UserRole.ADMIN, pin: "", status: "Pasif"
  });
  const [storeSettings, setStoreSettings] = useState(STORE_SETTINGS_DEFAULTS);
  const [quickProductTabs, setQuickProductTabs] = useState<QuickProductTab[]>([]);
  const [lastBackupTs, setLastBackupTs] = useState<number>(0);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchTransactions, setBranchTransactions] = useState<BranchTransaction[]>([]);

  // Active View Navigation Tab
  const [activeView, setActiveView] = useState<string>("dashboard");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const failedPinAttempts = useRef(new Map<string, { count: number; blockedUntil: number }>());
  /** Çift tıklama / eşzamanlı iade ile stok şişmesini engeller */
  const returnInFlight = useRef(new Set<string>());

  // ─── Uygulama açılışında: localStorage migration → Dexie'den yükle ──────────
  useEffect(() => {
    (async () => {
      try {
        // 1. Varsa localStorage verisini IndexedDB'ye taşı (tek seferlik / retry)
        const migration = await migrateFromLocalStorage();
        if (migration.errors.length > 0) {
          setStorageWarning(`Eski veri taşıma uyarısı: ${migration.errors.slice(0, 2).join("; ")}${migration.errors.length > 2 ? "…" : ""}`);
        }

        // 2. Tüm tabloları Dexie'den yükle
        // Demo veri temizleme migrasyonu: eski sürümde "mpos_products_version" ile işaretlenen
        // demo veriler varsa DB'yi temizle (tek seferlik)
        const hadDemoData = await kvGet<string>("mpos_products_version");
        if (hadDemoData) {
          await resetDatabase();
          // resetDatabase kv'yi de temizlediği için sayfa yeniden yüklendiğinde
          // bu blok bir daha çalışmaz; temiz DB ile başlar.
          window.location.reload();
          return;
        }

        const [
          dbProducts, dbSales, dbMovements, dbSuppliers, dbCustomers,
          dbTransactions, dbPurchases, dbUsers, savedSettings, savedActiveUser,
          savedQuickTabs, savedTheme, onboardingDone, savedBackupTs,
          dbBranches, dbBranchTransactions
        ] = await Promise.all([
          db.products.toArray(),
          db.sales.toArray(),
          db.movements.toArray(),
          db.suppliers.toArray(),
          db.customers.toArray(),
          db.transactions.toArray(),
          db.purchases.toArray(),
          db.users.toArray(),
          kvGet<typeof STORE_SETTINGS_DEFAULTS>("mpos_store_settings"),
          kvGet<User>("mpos_active_user"),
          kvGet<QuickProductTab[]>("mpos_quick_buttons"),
          kvGet<ThemeConfig>("mpos_theme_config"),
          kvGet<boolean>("mpos_onboarding_done"),
          kvGet<number>("mpos_last_backup_ts"),
          db.branches.toArray(),
          db.branchTransactions.toArray(),
        ]);

        // İlk kurulumda ürün seed verisi yükle (boş DB ise)
        let finalProducts = dbProducts.map(p => {
          const normalized = normalizeUnit(p.unit);
          return p.unit === normalized ? p : { ...p, unit: normalized };
        });
        if (finalProducts.some((p, i) => p.unit !== dbProducts[i]?.unit)) {
          await db.products.bulkPut(finalProducts.filter((p, i) => p.unit !== dbProducts[i]?.unit));
        }
        const productsSeeded = await kvGet<boolean>("_products_seeded");
        if (!productsSeeded && dbProducts.length === 0) {
          try {
            const { default: seedData } = await import("./seed/products.json");
            const rawSeed = seedData as Product[];
            if (Array.isArray(rawSeed) && rawSeed.length > 0) {
              const seedProducts = rawSeed.map(p => ({ ...p, unit: normalizeUnit(p.unit) }));
              await db.products.bulkPut(seedProducts);
              finalProducts = seedProducts;
            }
          } catch {
            // Seed dosyası yoksa boş katalog ile devam et
          }
          // Tekrar denemeyi engelle (eksik seed her açılışta import hatası üretmesin)
          await kvSet("_products_seeded", true);
        }

        setProducts(finalProducts);
        setSales(dbSales);
        setMovements(dbMovements);
        setSuppliers(dbSuppliers);
        setCustomers(dbCustomers);
        setTransactions(dbTransactions);
        setPurchases(dbPurchases);

        // Old installations retain their users. Plaintext → PBKDF2 (never djb2).
        // Legacy djb2 hashes stay until the user logs in once (then upgraded).
        const loadedUsers: User[] = [];
        for (const u of dbUsers) {
          if (!isHashed(u.pin)) {
            loadedUsers.push({ ...u, pin: await hashPinSecure(u.pin) });
          } else {
            loadedUsers.push(u);
          }
        }
        if (loadedUsers.some((u, i) => u.pin !== dbUsers[i]?.pin)) {
          await db.users.bulkPut(loadedUsers);
        }
        setUsers(loadedUsers);
        const legacyPinCount = loadedUsers.filter(u => isLegacyDjb2(u.pin)).length;
        if (legacyPinCount > 0) {
          console.info(`[security] ${legacyPinCount} personel eski PIN formatında — bir sonraki girişte PBKDF2'ye yükseltilecek.`);
        }

        // Kalıcı PIN kilit durumu
        const savedLockouts = await kvGet<Record<string, { count: number; blockedUntil: number }>>("mpos_pin_lockouts");
        if (savedLockouts) {
          for (const [uid, val] of Object.entries(savedLockouts)) {
            failedPinAttempts.current.set(uid, val);
          }
        }

        if (savedSettings) {
          const migrated = { ...STORE_SETTINGS_DEFAULTS, ...savedSettings };
          if (migrated.currency === "TL") migrated.currency = "₺";
          setStoreSettings(migrated);
        }
        // T3-13: savedActiveUser may only have {id, fullName, role} — resolve full user from users list
        if (savedActiveUser) {
          const resolvedUser = loadedUsers.find(u => u.id === savedActiveUser.id);
          setActiveUser(resolvedUser ?? savedActiveUser as User);
        } else {
          if (loadedUsers[0]) setActiveUser(loadedUsers[0]);
        }
        setQuickProductTabs(savedQuickTabs || []);
        if (savedBackupTs) setLastBackupTs(savedBackupTs);
        setBranches(dbBranches);
        setBranchTransactions(dbBranchTransactions);
        // Tema kalıcılığı — kv'den yükle
        if (savedTheme && savedTheme.themeId) setThemeConfig(savedTheme);
        if (!onboardingDone && dbUsers.length === 0) setShowOnboarding(true);
        setDbLoadError(null);
        setDbLoaded(true);
      } catch (err) {
        console.error("DB yükleme hatası:", err);
        setDbLoadError(err instanceof Error ? err.message : "Veritabanı yüklenemedi.");
      }
    })();
  }, []);

  useEffect(() => {
    onSaveTableError((msg) => setStorageWarning(msg));
    return () => onSaveTableError(null);
  }, []);

  // ─── State değişince Dexie'ye kaydet (yalnızca yükleme sonrası) ─────────────
  useEffect(() => { if (dbLoaded) saveTable(db.products, products); }, [products, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.sales, sales); }, [sales, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.movements, movements); }, [movements, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.suppliers, suppliers); }, [suppliers, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.customers, customers); }, [customers, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.transactions, transactions); }, [transactions, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.purchases, purchases); }, [purchases, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.users, users); }, [users, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.branches, branches); }, [branches, dbLoaded]);
  useEffect(() => { if (dbLoaded) saveTable(db.branchTransactions, branchTransactions); }, [branchTransactions, dbLoaded]);
  useEffect(() => { if (dbLoaded) kvSet("mpos_store_settings", storeSettings); }, [storeSettings, dbLoaded]);
  // T3-13: PIN hash'i saklamak güvenlik riski — sadece id/fullName/role kaydet
  useEffect(() => {
    if (dbLoaded) kvSet("mpos_active_user", { id: activeUser.id, fullName: activeUser.fullName, role: activeUser.role });
  }, [activeUser, dbLoaded]);
  useEffect(() => { if (dbLoaded) kvSet("mpos_quick_buttons", quickProductTabs); }, [quickProductTabs, dbLoaded]);

  // Kullanıcı rolü değiştiğinde izinsiz ekranlardan çık
  useEffect(() => {
    const links = getRoleBasedLinks(activeUser.role);
    if (!links.includes(activeView)) {
      setActiveView(links[0] || "pos");
    }
  }, [activeUser.role, activeView]);

  // Theme application — CSS variables + dark class
  useEffect(() => {
    const root = window.document.documentElement;
    const selectedTheme = THEMES.find(t => t.id === themeConfig.themeId) ?? THEMES[0];
    const isDark = selectedTheme.isDark;

    applyTheme(selectedTheme, themeConfig.customColors);

    if (isDark) {
      root.classList.add("dark");
      setTheme("dark");
      setLastDarkThemeId(themeConfig.themeId);
    } else {
      root.classList.remove("dark");
      setTheme("light");
      setLastLightThemeId(themeConfig.themeId);
    }
    if (dbLoaded) kvSet("mpos_theme_config", themeConfig).catch(() => {});
  }, [themeConfig, dbLoaded]);

  // Product CRUD
  const handleAddProduct = (prod: Product) => {
    if (!canManageProducts(activeUser.role)) {
      void appAlert("Ürün ekleme için yetkiniz yok.");
      return;
    }
    const normalized: Product = { ...prod, unit: normalizeUnit(prod.unit) };
    setProducts((prev) => [normalized, ...prev]);
  };

  const handleBulkAddProducts = async (newProducts: Product[]): Promise<boolean> => {
    if (!canManageProducts(activeUser.role)) {
      void appAlert("Toplu ürün ekleme için yetkiniz yok.");
      return false;
    }
    if (newProducts.length === 0) return true;
    const normalized = newProducts.map(p => ({ ...p, unit: normalizeUnit(p.unit) }));
    const nextProducts = [...normalized, ...products];
    try {
      await persistBulkAddProducts(normalized);
    } catch (error) {
      console.error("Toplu ürün ekleme kaydedilemedi:", error);
      void appAlert("Ürünler kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.products, nextProducts);
    setProducts(nextProducts);
    addAuditLog(activeUser.fullName, activeUser.role, "CSV İçe Aktarım", `${normalized.length} ürün toplu eklendi.`);
    return true;
  };

  const handleUpdateProduct = async (prod: Product) => {
    if (!canManageProducts(activeUser.role)) {
      void appAlert("Ürün düzenleme için yetkiniz yok.");
      return;
    }
    const normalized: Product = { ...prod, unit: normalizeUnit(prod.unit) };
    const plan = planUpdateProduct({
      product: normalized,
      products,
      movements,
      userName: activeUser.fullName,
    });
    try {
      await persistProductUpdate(plan);
    } catch (error) {
      console.error("Ürün güncelleme kaydedilemedi:", error);
      void appAlert("Ürün kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return;
    }
    primeTableState(db.products, plan.nextProducts);
    if (plan.movement) primeTableState(db.movements, plan.nextMovements);
    setProducts(plan.nextProducts);
    if (plan.movement) setMovements(plan.nextMovements);
  };

  const handleDeleteProduct = async (id: string) => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Ürün silme yalnızca yönetici yetkisindedir.");
      return;
    }
    const prod = products.find(p => p.id === id);
    if (!prod) return;
    for (const warning of productDeleteWarnings({ product: prod, sales, movements })) {
      if (!(await appConfirm(`${warning}\n\nYine de silinsin mi?`))) return;
    }
    const nextProducts = products.filter(p => p.id !== id);
    try {
      await persistDeleteProduct(id);
    } catch (error) {
      console.error("Ürün silinemedi:", error);
      void appAlert("Ürün silinemedi.");
      return;
    }
    primeTableState(db.products, nextProducts);
    setProducts(nextProducts);
    addAuditLog(activeUser.fullName, activeUser.role, "Ürün Silindi", `${prod.name} (${prod.barcode}) silindi. Son stok: ${prod.currentStock}`);
  };

  const handleBulkDeleteProducts = async (ids: string[]): Promise<boolean> => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Ürün silme yalnızca yönetici yetkisindedir.");
      return false;
    }
    if (ids.length === 0) return true;
    const idSet = new Set(ids);
    const nextProducts = products.filter(p => !idSet.has(p.id));
    try {
      await persistBulkDeleteProducts(ids);
    } catch (error) {
      console.error("Toplu ürün silme başarısız:", error);
      void appAlert("Seçili ürünler silinemedi.");
      return false;
    }
    primeTableState(db.products, nextProducts);
    setProducts(nextProducts);
    addAuditLog(activeUser.fullName, activeUser.role, "Toplu Ürün Silme", `${ids.length} ürün toplu silindi.`);
    return true;
  };

  const handleBulkUpdatePrices = async (category: string, percentChange: number, isIncrease: boolean): Promise<boolean> => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Toplu fiyat güncelleme yalnızca yönetici yetkisindedir.");
      return false;
    }
    const plan = planBulkUpdatePrices({ products, category, percentChange, isIncrease });
    if (plan.floorHits > 0 && !(await appConfirm(`Uyarı: Bu indirim ${plan.floorHits} ürünün fiyatını 0,01 ${storeSettings.currency} tabanına düşürecek.\n\nYine de devam edilsin mi?`))) {
      return false;
    }
    try {
      await persistBulkProducts(plan.nextProducts, products);
    } catch (error) {
      console.error("Toplu fiyat güncelleme kaydedilemedi:", error);
      void appAlert("Toplu fiyat güncellemesi kaydedilemedi.");
      return false;
    }
    primeTableState(db.products, plan.nextProducts);
    setProducts(plan.nextProducts);
    addAuditLog(activeUser.fullName, activeUser.role, "Toplu Fiyat Güncelleme", plan.audit);
    return true;
  };

  const handleBulkUpdateStock = async (category: string, delta: number): Promise<boolean> => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Toplu stok güncelleme yalnızca yönetici yetkisindedir.");
      return false;
    }
    const plan = planBulkUpdateStock({
      products,
      movements,
      category,
      delta,
      userName: activeUser.fullName,
    });
    if (!plan) return false;
    try {
      await persistBulkStock(plan, products);
    } catch (error) {
      console.error("Toplu stok güncelleme kaydedilemedi:", error);
      void appAlert("Toplu stok güncellemesi kaydedilemedi.");
      return false;
    }
    primeTableState(db.products, plan.nextProducts);
    if (plan.newMovements.length > 0) primeTableState(db.movements, plan.nextMovements);
    setProducts(plan.nextProducts);
    if (plan.newMovements.length > 0) setMovements(plan.nextMovements);
    addAuditLog(activeUser.fullName, activeUser.role, "Toplu Stok Güncelleme", plan.audit);
    return true;
  };

  /** Atomic combined bulk update when both price and stock change together. */
  const handleBulkUpdateProducts = async (
    category: string,
    opts: { price?: { percentChange: number; isIncrease: boolean }; stockDelta?: number }
  ): Promise<boolean> => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Toplu güncelleme yalnızca yönetici yetkisindedir.");
      return false;
    }
    if (opts.price && !opts.stockDelta) {
      return handleBulkUpdatePrices(category, opts.price.percentChange, opts.price.isIncrease);
    }
    if (!opts.price && opts.stockDelta) {
      return handleBulkUpdateStock(category, opts.stockDelta);
    }
    if (!opts.price || !opts.stockDelta) return false;

    const pricePlan = planBulkUpdatePrices({
      products,
      category,
      percentChange: opts.price.percentChange,
      isIncrease: opts.price.isIncrease,
    });
    if (pricePlan.floorHits > 0 && !(await appConfirm(`Uyarı: Bu indirim ${pricePlan.floorHits} ürünün fiyatını 0,01 ${storeSettings.currency} tabanına düşürecek.\n\nYine de devam edilsin mi?`))) {
      return false;
    }
    const stockPlan = planBulkUpdateStock({
      products: pricePlan.nextProducts,
      movements,
      category,
      delta: opts.stockDelta,
      userName: activeUser.fullName,
    });
    if (!stockPlan) return false;
    try {
      await persistBulkStock(stockPlan, products);
    } catch (error) {
      console.error("Toplu güncelleme kaydedilemedi:", error);
      void appAlert("Toplu güncelleme kaydedilemedi.");
      return false;
    }
    primeTableState(db.products, stockPlan.nextProducts);
    if (stockPlan.newMovements.length > 0) primeTableState(db.movements, stockPlan.nextMovements);
    setProducts(stockPlan.nextProducts);
    if (stockPlan.newMovements.length > 0) setMovements(stockPlan.nextMovements);
    addAuditLog(activeUser.fullName, activeUser.role, "Toplu Fiyat Güncelleme", pricePlan.audit);
    addAuditLog(activeUser.fullName, activeUser.role, "Toplu Stok Güncelleme", stockPlan.audit);
    return true;
  };

  // Stock Movement Ledger additions
  const handleAddStockMovement = async (mov: StockMovement): Promise<boolean> => {
    if (!canManageInventory(activeUser.role)) {
      void appAlert("Stok hareketi eklemek için yetkiniz yok.");
      return false;
    }
    const plan = planStockMovement({
      mov,
      products,
      movements,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      return false;
    }
    try {
      await persistStockMovement(plan);
    } catch (error) {
      console.error("Stok hareketi atomik kaydedilemedi:", error);
      void appAlert("Stok hareketi kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.movements, plan.nextMovements);
    primeTableState(db.products, plan.nextProducts);
    setMovements(plan.nextMovements);
    setProducts(plan.nextProducts);
    addAuditLog(activeUser.fullName, activeUser.role, "Stok Hareketi", plan.audit);
    return true;
  };

  // Supplier invoice additions — returns false if duplicate invoice, true on success
  const handleAddPurchase = async (pur: Purchase): Promise<boolean> => {
    if (!canManageInventory(activeUser.role)) {
      void appAlert("Alış faturası girmek için yetkiniz yok.");
      return false;
    }
    const plan = planPurchase({
      purchase: pur,
      products,
      purchases,
      suppliers,
      movements,
      userName: activeUser.fullName,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      return false;
    }
    try {
      await persistPurchase(plan);
    } catch (error) {
      console.error("Alış faturası atomik kaydedilemedi:", error);
      void appAlert("Alış kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.purchases, plan.nextPurchases);
    primeTableState(db.products, plan.nextProducts);
    primeTableState(db.suppliers, plan.nextSuppliers);
    primeTableState(db.movements, plan.nextMovements);
    setPurchases(plan.nextPurchases);
    setProducts(plan.nextProducts);
    setSuppliers(plan.nextSuppliers);
    setMovements(plan.nextMovements);
    addAuditLog(activeUser.fullName, activeUser.role, "Alış Faturası", plan.audit);
    return true;
  };

  // Pay Supplier cash repayment
  const handlePaySupplier = async (id: string, amount: number): Promise<boolean> => {
    if (!canManageSuppliers(activeUser.role)) {
      void appAlert("Tedarikçi ödemesi için yetkiniz yok.");
      return false;
    }
    const plan = planPaySupplier({
      id,
      amount,
      suppliers,
      transactions,
      userName: activeUser.fullName,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      return false;
    }
    try {
      await persistPaySupplier(plan);
    } catch (error) {
      console.error("Tedarikçi ödemesi atomik kaydedilemedi:", error);
      void appAlert("Ödeme kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.suppliers, plan.nextSuppliers);
    primeTableState(db.transactions, plan.nextTransactions);
    setSuppliers(plan.nextSuppliers);
    setTransactions(plan.nextTransactions);
    addAuditLog(activeUser.fullName, activeUser.role, "Tedarikçi Ödemesi", plan.audit);
    return true;
  };

  // Customer Management
  const handleAddCustomer = (cust: Customer) => {
    if (!canManageCustomers(activeUser.role)) {
      void appAlert("Müşteri ekleme için yetkiniz yok.");
      return;
    }
    setCustomers((prev) => [cust, ...prev]);
  };

  const handleUpdateCustomer = (cust: Customer) => {
    if (!canManageCustomers(activeUser.role)) {
      void appAlert("Müşteri düzenleme için yetkiniz yok.");
      return;
    }
    setCustomers((prev) => prev.map((c) => (c.id === cust.id ? cust : c)));
  };

  const handleDeleteCustomer = async (id: string) => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Müşteri silme yalnızca yönetici yetkisindedir.");
      return;
    }
    const cust = customers.find((c) => c.id === id);
    if (!cust) return;
    if (cust.balance > 0) {
      if (!(await appConfirm(`"${cust.fullName}" adlı müşterinin ${cust.balance.toFixed(2)} ${storeSettings.currency} açık veresiye borcu var.\n\nBorcunu silip müşteriyi kaldırmak istiyor musunuz?`))) return;
    }
    const hasSales = sales.some(s => s.customerId === id);
    if (hasSales && cust.balance <= 0) {
      if (!(await appConfirm(`"${cust.fullName}" müşterisinin satış geçmişi var. Silmek müşteri bilgisini geçmiş fişlerden kaldırır.\n\nYine de silinsin mi?`))) return;
    }
    setCustomers((prev) => prev.filter((c) => c.id !== id));
    addAuditLog(activeUser.fullName, activeUser.role, "Müşteri Silindi", `${cust.fullName} silindi. Son bakiye: ${cust.balance.toFixed(2)}`);
  };

  // #22: POS heldCarts değiştiğinde reservedStock'u güncelle
  const handleSyncReservedStock = (reservedByProductId: Record<string, number>) => {
    setProducts(prev => prev.map(p => ({
      ...p,
      reservedStock: reservedByProductId[p.id] ?? 0
    })));
  };

  const handlePayDebt = async (id: string, amount: number): Promise<boolean> => {
    if (!canManageCustomers(activeUser.role)) {
      void appAlert("Tahsilat işlemi için yetkiniz yok.");
      return false;
    }
    const plan = planPayDebt({
      id,
      amount,
      customers,
      transactions,
      userName: activeUser.fullName,
      currency: storeSettings.currency,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      return false;
    }
    if (plan.notice) void appAlert(plan.notice);
    try {
      await persistPayDebt(plan);
    } catch (error) {
      console.error("Veresiye tahsilatı atomik kaydedilemedi:", error);
      void appAlert("Tahsilat kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.customers, plan.nextCustomers);
    primeTableState(db.transactions, plan.nextTransactions);
    setCustomers(plan.nextCustomers);
    setTransactions(plan.nextTransactions);
    addAuditLog(activeUser.fullName, activeUser.role, "Veresiye Tahsilatı", plan.audit);
    return true;
  };

  // Branch Management CRUD
  const handleAddBranch = (b: Branch) => {
    if (!canManageBranches(activeUser.role)) {
      void appAlert("Şube ekleme için yetkiniz yok.");
      return;
    }
    setBranches(prev => [...prev, b]);
    addAuditLog(activeUser.fullName, activeUser.role, "Şube Eklendi", `${b.name} şubesi oluşturuldu.`);
  };
  const handleUpdateBranch = (b: Branch) => {
    if (!canManageBranches(activeUser.role)) {
      void appAlert("Şube düzenleme için yetkiniz yok.");
      return;
    }
    setBranches(prev => prev.map(x => x.id === b.id ? b : x));
    addAuditLog(activeUser.fullName, activeUser.role, "Şube Güncellendi", `${b.name} şubesi güncellendi.`);
  };
  const handleDeleteBranch = async (id: string) => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Şube silme yalnızca yönetici yetkisindedir.");
      return;
    }
    const target = branches.find(b => b.id === id);
    const nextBranches = branches.filter(x => x.id !== id);
    const nextBranchTx = branchTransactions.filter(t => t.branchId !== id);
    try {
      cancelPendingSaves([db.branches, db.branchTransactions]);
      await db.transaction("rw", [db.branches, db.branchTransactions], async () => {
        const txIds = branchTransactions.filter(t => t.branchId === id).map(t => t.id);
        if (txIds.length > 0) await db.branchTransactions.bulkDelete(txIds);
        await db.branches.delete(id);
      });
    } catch (error) {
      console.error("Şube silinemedi:", error);
      void appAlert("Şube silinemedi. Hiçbir kayıt değiştirilmedi.");
      return;
    }
    primeTableState(db.branches, nextBranches);
    primeTableState(db.branchTransactions, nextBranchTx);
    setBranches(nextBranches);
    setBranchTransactions(nextBranchTx);
    if (target) addAuditLog(activeUser.fullName, activeUser.role, "Şube Silindi", `${target.name} şubesi ve bağlı hareketleri silindi.`);
  };
  const handleAddBranchTransaction = (tx: BranchTransaction) => {
    if (!canManageBranches(activeUser.role)) {
      void appAlert("Şube hareketi eklemek için yetkiniz yok.");
      return;
    }
    setBranchTransactions(prev => [tx, ...prev]);
    addAuditLog(activeUser.fullName, activeUser.role, "Şube Hareketi", `${tx.type}: ${tx.amount.toFixed(2)} ${storeSettings.currency} — ${tx.description}`);
  };
  const handleDeleteBranchTransaction = (id: string) => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Şube hareketi silme yalnızca yönetici yetkisindedir.");
      return;
    }
    const target = branchTransactions.find(t => t.id === id);
    setBranchTransactions(prev => prev.filter(t => t.id !== id));
    if (target) addAuditLog(activeUser.fullName, activeUser.role, "Şube Hareketi Silindi", `${target.type}: ${target.amount.toFixed(2)} — ${target.description}`);
  };

  // Supplier Management CRUD
  const handleAddSupplier = (sup: Supplier) => {
    if (!canManageSuppliers(activeUser.role)) {
      void appAlert("Tedarikçi ekleme için yetkiniz yok.");
      return;
    }
    setSuppliers((prev) => [sup, ...prev]);
  };

  const handleUpdateSupplier = (sup: Supplier) => {
    if (!canManageSuppliers(activeUser.role)) {
      void appAlert("Tedarikçi düzenleme için yetkiniz yok.");
      return;
    }
    setSuppliers((prev) => prev.map((s) => (s.id === sup.id ? sup : s)));
  };

  const handleDeleteSupplier = async (id: string) => {
    if (!canDeleteRecords(activeUser.role)) {
      void appAlert("Tedarikçi silme yalnızca yönetici yetkisindedir.");
      return;
    }
    const sup = suppliers.find((s) => s.id === id);
    if (!sup) return;
    if (sup.balance > 0) {
      if (!(await appConfirm(`"${sup.companyName}" tedarikçisine ${sup.balance.toFixed(2)} ${storeSettings.currency} ödenmemiş borcunuz var.\n\nTedarikçiyi yine de silmek istiyor musunuz?`))) return;
    }
    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    addAuditLog(activeUser.fullName, activeUser.role, "Tedarikçi Silindi", `${sup.companyName} silindi. Son bakiye: ${sup.balance.toFixed(2)}`);
  };

  // User Shift Switch and PIN entry
  const handleAddUser = (user: User) => {
    if (!canManageUsers(activeUser.role)) {
      void appAlert("Personel ekleme yalnızca yönetici yetkisindedir.");
      return;
    }
    // #16: username benzersizlik kontrolü
    if (users.some(u => u.username.toLowerCase() === user.username.toLowerCase())) {
      void appAlert(`"${user.username}" kullanıcı adı zaten kullanılıyor. Farklı bir kullanıcı adı seçin.`);
      return;
    }
    setUsers((prev) => [...prev, user]);
    addAuditLog(activeUser.fullName, activeUser.role, "Kullanıcı Eklendi", `${user.fullName} (@${user.username}, ${user.role}) eklendi.`);
  };

  const handleUpdateUser = (user: User) => {
    if (!canManageUsers(activeUser.role)) {
      void appAlert("Personel düzenleme yalnızca yönetici yetkisindedir.");
      return;
    }
    const existing = users.find(u => u.id === user.id);
    if (!existing) return;
    // Defense-in-depth: son aktif yönetici rolünü/durumunu kaybetmesin
    if (
      existing.role === UserRole.ADMIN &&
      existing.status === "Aktif" &&
      (user.role !== UserRole.ADMIN || user.status === "Pasif") &&
      !users.some(u => u.id !== user.id && u.role === UserRole.ADMIN && u.status === "Aktif")
    ) {
      void appAlert("Sistemdeki son aktif yöneticinin rolü veya durumu değiştirilemez.");
      return;
    }
    // Kullanıcı adı başka bir kayıtta kullanılıyorsa engelle
    if (users.some(u => u.id !== user.id && u.username.toLowerCase() === user.username.toLowerCase())) {
      void appAlert(`"${user.username}" kullanıcı adı zaten başka bir personelde kayıtlı.`);
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
    if (activeUser.id === user.id) {
      setActiveUser(user);
      // #26: React state değişimi debounce'lı — aktif kullanıcı anında kv'ye de yaz
      kvSet("mpos_active_user", { id: user.id, fullName: user.fullName, role: user.role }).catch(() => {});
    }
    addAuditLog(activeUser.fullName, activeUser.role, "Kullanıcı Güncellendi", `${user.fullName} (@${user.username}) bilgileri güncellendi. Rol: ${user.role}, Durum: ${user.status}`);
  };

  const handleDeleteUser = (id: string) => {
    if (!canManageUsers(activeUser.role)) {
      void appAlert("Personel silme yalnızca yönetici yetkisindedir.");
      return;
    }
    // bug #7: aktif kullanıcı silinemez
    if (id === activeUser.id) {
      void appAlert("Aktif oturumdaki kullanıcı silinemez. Önce başka bir kullanıcıya geçiş yapın.");
      return;
    }
    const target = users.find(u => u.id === id);
    if (!target) return;
    if (
      target.role === UserRole.ADMIN &&
      target.status === "Aktif" &&
      !users.some(u => u.id !== target.id && u.role === UserRole.ADMIN && u.status === "Aktif")
    ) {
      void appAlert("Sistemdeki son aktif yönetici silinemez.");
      return;
    }
    setUsers((prev) => prev.filter((u) => u.id !== id));
    addAuditLog(activeUser.fullName, activeUser.role, "Kullanıcı Silindi", `${target.fullName} (@${target.username}, ${target.role}) silindi.`);
  };

  const handleSwitchUser = async (userId: string, enteredPin: string): Promise<{ ok: true } | { ok: false; message: string }> => {
    const { result, lockouts } = await attemptPinLogin({
      userId,
      enteredPin,
      users,
      lockouts: failedPinAttempts.current,
    });
    failedPinAttempts.current = lockouts;
    kvSet("mpos_pin_lockouts", Object.fromEntries(lockouts)).catch(() => {});
    if (result.ok === false) return { ok: false, message: result.message };
    if (result.upgradedPin) {
      setUsers(prev => prev.map(u => u.id === userId ? result.user : u));
    }
    setActiveUser(result.user);
    return { ok: true };
  };

  const handleOnboardingComplete = () => {
    setShowOnboarding(false);
    kvSet("mpos_onboarding_done", true);
  };

  const handleLogin = async (userId: string, enteredPin: string): Promise<{ ok: true } | { ok: false; message: string }> => {
    const result = await handleSwitchUser(userId, enteredPin);
    if (result.ok) {
      setIsLoggedIn(true);
      const target = users.find(u => u.id === userId);
      if (target) {
        const home = getRoleBasedLinks(target.role)[0] || "pos";
        setActiveView(home);
        addAuditLog(target.fullName, target.role, "Giriş", `${target.fullName} sisteme giriş yaptı.`);
      }
    }
    return result;
  };

  const handleLogout = () => {
    addAuditLog(activeUser.fullName, activeUser.role, "Çıkış", `${activeUser.fullName} oturumu kapattı.`);
    setIsLoggedIn(false);
  };

  // POS Sale Complete
  const handleCompleteSale = async (sale: Sale): Promise<boolean> => {
    if (!canPerformSale(activeUser.role)) {
      void appAlert("Satış işlemi için yetkiniz yok.");
      return false;
    }
    const plan = planCompleteSale({
      sale,
      products,
      customers,
      sales,
      movements,
      transactions,
      cashierName: activeUser.fullName,
      currency: storeSettings.currency,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      return false;
    }
    try {
      await persistCompleteSale(plan, products);
    } catch (error) {
      console.error("Satış atomik olarak kaydedilemedi:", error);
      void appAlert("Satış kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.sales, plan.nextSales);
    primeTableState(db.products, plan.nextProducts);
    primeTableState(db.movements, plan.nextMovements);
    if (plan.touchedCustomerId) primeTableState(db.customers, plan.nextCustomers);
    if (plan.txsToAdd.length > 0) primeTableState(db.transactions, plan.nextTransactions);
    setSales(plan.nextSales);
    setProducts(plan.nextProducts);
    setMovements(plan.nextMovements);
    if (plan.touchedCustomerId) setCustomers(plan.nextCustomers);
    if (plan.txsToAdd.length > 0) setTransactions(plan.nextTransactions);
    addAuditLog(activeUser.fullName, activeUser.role, "Satış", plan.audit);
    return true;
  };

  const handleCreateAdministrator = async (username: string, fullName: string, pin: string): Promise<boolean> => {
    if (users.length > 0) return false;
    const administrator: User = {
      id: newId("usr"),
      username: username.toLowerCase(),
      fullName,
      role: UserRole.ADMIN,
      pin: await hashPinSecure(pin),
      status: "Aktif",
    };
    try {
      await db.users.add(administrator);
      setUsers([administrator]);
      setActiveUser(administrator);
      setIsLoggedIn(true);
      setShowOnboarding(true);
      addAuditLog(administrator.fullName, administrator.role, "İlk Kurulum", "İlk yönetici hesabı oluşturuldu.");
      return true;
    } catch {
      return false;
    }
  };

  // Sale Return (İade) — atomik Dexie transaction ile
  const handleReturnSale = async (saleId: string) => {
    if (!canReturnSales(activeUser.role)) {
      void appAlert("İade işlemi için yetkiniz yok.");
      return;
    }
    if (returnInFlight.current.has(saleId)) return;
    returnInFlight.current.add(saleId);
    const plan = planFullReturn({
      saleId,
      sales,
      products,
      customers,
      movements,
      transactions,
      userName: activeUser.fullName,
      currency: storeSettings.currency,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      returnInFlight.current.delete(saleId);
      return;
    }
    try {
      await persistFullReturn(plan, saleId);
    } catch (error) {
      console.error("İade atomik olarak kaydedilemedi:", error);
      void appAlert("İade kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return;
    } finally {
      returnInFlight.current.delete(saleId);
    }
    primeTableState(db.sales, plan.nextSales);
    primeTableState(db.products, plan.nextProducts);
    primeTableState(db.movements, plan.nextMovements);
    if (plan.returnTxs.length > 0) primeTableState(db.transactions, plan.nextTransactions);
    if (plan.updatedCustomer) primeTableState(db.customers, plan.nextCustomers);
    setSales(plan.nextSales);
    setProducts(plan.nextProducts);
    setMovements(plan.nextMovements);
    if (plan.returnTxs.length > 0) setTransactions(plan.nextTransactions);
    if (plan.updatedCustomer) setCustomers(plan.nextCustomers);
    addAuditLog(activeUser.fullName, activeUser.role, "Satış İadesi", plan.audit);
    if (plan.cashBackToCustomer > 0) {
      void appAlert(`Müşteriye ${plan.cashBackToCustomer.toFixed(2)} ${storeSettings.currency} nakit iade edin (daha önce tahsil edilmiş veresiye tutarı).`);
    }
  };

  // #20: Kısmi iade — sadece seçilen kalemleri iade eder, orijinal fiş etkilenmez (atomik)
  const handlePartialReturnSale = async (saleId: string, returnItems: SaleDetail[]): Promise<boolean> => {
    if (!canReturnSales(activeUser.role)) {
      void appAlert("İade işlemi için yetkiniz yok.");
      return false;
    }
    if (returnInFlight.current.has(saleId)) return false;
    returnInFlight.current.add(saleId);
    const plan = planPartialReturn({
      saleId,
      returnItems,
      sales,
      products,
      customers,
      movements,
      transactions,
      activeUser: { id: activeUser.id, fullName: activeUser.fullName },
      currency: storeSettings.currency,
    });
    if (plan.ok === false) {
      void appAlert(plan.error);
      returnInFlight.current.delete(saleId);
      return false;
    }
    try {
      await persistPartialReturn(plan);
    } catch (error) {
      console.error("Kısmi iade atomik olarak kaydedilemedi:", error);
      void appAlert("Kısmi iade kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    } finally {
      returnInFlight.current.delete(saleId);
    }
    primeTableState(db.sales, plan.nextSales);
    primeTableState(db.products, plan.nextProducts);
    primeTableState(db.movements, plan.nextMovements);
    if (plan.refundTransactions.length > 0) primeTableState(db.transactions, plan.nextTransactions);
    if (plan.updatedCustomer) primeTableState(db.customers, plan.nextCustomers);
    setSales(plan.nextSales);
    setProducts(plan.nextProducts);
    setMovements(plan.nextMovements);
    if (plan.refundTransactions.length > 0) setTransactions(plan.nextTransactions);
    if (plan.updatedCustomer) setCustomers(plan.nextCustomers);
    addAuditLog(activeUser.fullName, activeUser.role, "Kısmi İade", plan.audit);
    if (plan.cashBackToCustomer > 0) {
      void appAlert(`Müşteriye ${plan.cashBackToCustomer.toFixed(2)} ${storeSettings.currency} nakit iade edin (daha önce tahsil edilmiş veresiye tutarı).`);
    }
    return true;
  };

  // Add Manual Cash transaction
  const handleAddCashFlow = (cf: CashFlow) => {
    if (!canManageCash(activeUser.role)) {
      void appAlert("Kasa hareketi eklemek için yetkiniz yok.");
      return;
    }
    setTransactions((prev) => [cf, ...prev]);
    addAuditLog(activeUser.fullName, activeUser.role, "Kasa Hareketi", `${cf.type}: ${cf.amount.toFixed(2)} ${storeSettings.currency} — ${cf.description}`);
  };

  // Settings update — tüm alanları günceller (komisyon dahil); Z damgası Settings'ten gelmez
  const handleUpdateStoreSettings = (
    settings: Omit<typeof storeSettings, "lastZReportTimestamp"> & { lastZReportTimestamp?: number }
  ) => {
    if (!canManageSettings(activeUser.role)) {
      void appAlert("Sistem ayarlarını değiştirme yalnızca yönetici yetkisindedir.");
      return;
    }
    setStoreSettings(prev => ({ ...prev, ...settings }));
    addAuditLog(activeUser.fullName, activeUser.role, "Ayarlar Güncellendi", `Mağaza ayarları kaydedildi (${settings.storeName}).`);
  };

  // Veritabanı sıfırlama — tüm verileri siler, varsayılan admin ekler
  const handleResetDatabase = useCallback(async () => {
    if (!canManageSettings(activeUser.role)) {
      void appAlert("Veritabanı sıfırlama yalnızca yönetici yetkisindedir.");
      return;
    }
    if (!(await appConfirm("⚠️ DİKKAT: TÜM VERİLER KALICI OLARAK SİLİNECEK!\n\nÜrünler, satışlar, müşteriler, tedarikçiler, kasa hareketleri dahil TÜM kayıtlar silinecek.\n\nYedek almadıysanız bu işlem geri alınamaz!\n\nDevam etmek istiyor musunuz?"))) return;
    if (!(await appConfirm("Son onay: Gerçekten tüm veritabanını sıfırlamak istiyor musunuz?\n\nTamam = Evet, sıfırla"))) return;

    await resetDatabase();

    await kvSet("_ls_migrated", true);

    window.location.reload();
  }, [activeUser.role]);

  // Z-Raporu — dönem damgası + bir sonraki döneme nakit devri atomik olarak kaydedilir.
  const handleZReport = async (openingCash?: number): Promise<boolean> => {
    if (!canManageCash(activeUser.role)) {
      void appAlert("Z raporu alma için yetkiniz yok.");
      return false;
    }
    const plan = planZReport({ openingCash, userName: activeUser.fullName });
    const nextSettings = { ...storeSettings, lastZReportTimestamp: plan.nextLastZReportTimestamp };
    const nextTransactions = plan.devirTx ? [plan.devirTx, ...transactions] : transactions;
    try {
      await persistZReport(plan, nextSettings);
    } catch (error) {
      console.error("Z raporu kaydedilemedi:", error);
      void appAlert("Z raporu kaydedilemedi. Hiçbir kayıt değiştirilmedi.");
      return false;
    }
    primeTableState(db.transactions, nextTransactions);
    setStoreSettings(nextSettings);
    if (plan.devirTx) setTransactions(nextTransactions);
    addAuditLog(activeUser.fullName, activeUser.role, "Z Raporu", plan.audit);
    return true;
  };

  // BACKUP EXPORTER (şifreli AES-GCM JSON)
  const handleExportBackup = async (skipConfirmation = false): Promise<boolean> => {
    if (activeUser.role !== UserRole.ADMIN) {
      void appAlert("Yedek alma yalnızca yönetici yetkisindedir.");
      return false;
    }
    if (!skipConfirmation && !(await appConfirm("Yedek dosyası parola ile şifrelenerek indirilecek.\n\nDosya müşteri, satış ve personel verilerini içerir. Parolayı unutursanız yedek açılamaz.\n\nDevam edilsin mi?"))) return false;

    const passphrase = await promptBackupPassphrase("export");
    if (!passphrase) return false;

    try {
      const payload = await buildBackupPayload({
        products,
        sales,
        movements,
        suppliers,
        customers,
        transactions,
        purchases,
        users,
        storeSettings,
        quickProductTabs,
        themeConfig,
      });
      await encryptAndDownloadBackup(payload, passphrase);
    } catch (err) {
      void appAlert(err instanceof Error ? err.message : "Yedek şifrelenemedi.");
      return false;
    }

    const backupTs = Date.now();
    kvSet("mpos_last_backup_ts", backupTs).catch(() => {});
    setLastBackupTs(backupTs);
    addAuditLog(activeUser.fullName, activeUser.role, "Yedek Alındı", "Şifreli sistem yedeği indirildi.");
    return true;
  };

  // RESTORE IMPORTER (şifreli veya eski düz JSON)
  const handleImportBackup = async (backupString: string): Promise<boolean> => {
    if (activeUser.role !== UserRole.ADMIN) {
      void appAlert("Yedek geri yükleme yalnızca yönetici yetkisindedir.");
      return false;
    }
    try {
      let passphrase: string | null = null;
      if (isEncryptedBackup(backupString)) {
        passphrase = await promptBackupPassphrase("import");
        if (!passphrase) return false;
      } else if (!(await appConfirm("Bu dosya şifresiz (eski) yedek. Devam edilsin mi?"))) {
        return false;
      }

      const plain = await decryptBackupPlain(backupString, passphrase);
      const parsed = JSON.parse(plain);
      const validated = validateBackupShape(parsed);
      if (validated.ok === false) {
        void appAlert(validated.error);
        return false;
      }

      if (!(await appConfirm("Seçilen yedek mevcut tüm kayıtların yerine geçecek. Devam etmeden önce otomatik bir yedek indirilecek. Devam edilsin mi?"))) return false;
      const backedUp = await handleExportBackup(true);
      if (!backedUp) {
        void appAlert("Otomatik yedek alınamadığı için geri yükleme iptal edildi.");
        return false;
      }

      await restoreBackupToDb(validated.data);

      // Reload öncesi log senkron yazılmalı (fire-and-forget reload'a yetişemez)
      try {
        await db.logs.add({
          id: "log_" + Date.now() + "_restore",
          timestamp: new Date().toISOString(),
          user: activeUser.fullName,
          role: activeUser.role,
          action: "Yedek Geri Yüklendi",
          details: `Yedek dosyası geri yüklendi (${Array.isArray(validated.data.sales) ? validated.data.sales.length : 0} satış, ${Array.isArray(validated.data.products) ? validated.data.products.length : 0} ürün).`
        });
      } catch { /* log yazılamasa da geri yükleme tamam */ }
      window.location.reload();
      return true;
    } catch (err) {
      void appAlert(err instanceof Error ? err.message : "Yedek geri yüklenemedi.");
      return false;
    }
  };

  const roleCanReturn = canReturnSales(activeUser.role);
  const roleCanDeleteCustomer = activeUser.role === UserRole.ADMIN;
  const roleCanDeleteProduct = activeUser.role === UserRole.ADMIN;
  const roleCanBulkProducts = activeUser.role === UserRole.ADMIN;

  // Sidebar link items definition
  const sidebarLinks = [
    { id: "dashboard", label: "Yönetici Paneli", icon: LayoutDashboard },
    { id: "pos", label: "Hızlı POS Satış", icon: ShoppingCart },
    { id: "sales-history", label: "Satış Geçmişi", icon: Receipt },
    { id: "products", label: "Ürün Yönetimi", icon: Package },
    { id: "stock", label: "Stok & Ambar", icon: History },
    { id: "purchasing", label: "Alış Faturası Girişi", icon: FileSpreadsheet },
    { id: "suppliers", label: "Tedarikçi Cari", icon: Truck },
    { id: "customers", label: "Müşteri & Veresiye", icon: Users },
    { id: "cash", label: "Kasa Takibi", icon: Wallet },
    { id: "branches", label: "Şube & Dükkan", icon: Building2 },
    { id: "reports", label: "Mali Raporlar", icon: BarChart3 },
    { id: "users", label: "Personel Kadrosu", icon: UserCheck },
    { id: "settings", label: "Sistem Ayarları", icon: SettingsIcon },
    { id: "system-logs", label: "Sistem Log Kaydı", icon: ScrollText }
  ];

  // Render proper View component
  const renderActiveView = () => {
    const links = getRoleBasedLinks(activeUser.role);
    if (!links.includes(activeView)) {
      return (
        <div className="p-8 text-sm text-slate-500">
          Bu ekrana erişim yetkiniz yok.
        </div>
      );
    }

    switch (activeView) {
      case "dashboard":
        return (
          <Dashboard
            products={products}
            sales={sales}
            suppliers={suppliers}
            customers={customers}
            currency={storeSettings.currency}
            posKomisyonKrediKarti={storeSettings.posKomisyonKrediKarti}
            posKomisyonBankaKarti={storeSettings.posKomisyonBankaKarti}
            posKomisyonHavale={storeSettings.posKomisyonHavale}
            onNavigate={(view) => {
              if (getRoleBasedLinks(activeUser.role).includes(view)) setActiveView(view);
            }}
          />
        );
      case "pos":
        return (
          <POS
            products={products}
            customers={customers}
            activeUser={{
              id: activeUser.id,
              fullName: activeUser.fullName,
              role: activeUser.role,
              permissions: {
                canDelete: activeUser.role === UserRole.ADMIN,
                canUpdate: activeUser.role === UserRole.ADMIN || activeUser.role === UserRole.CASHIER,
                canViewPrices: true,
                canViewProfits: activeUser.role === UserRole.ADMIN,
                canViewReports: activeUser.role === UserRole.ADMIN || activeUser.role === UserRole.ACCOUNTANT,
                canManageStock: activeUser.role !== UserRole.CASHIER,
                canManageUsers: activeUser.role === UserRole.ADMIN
              }
            }}
            currency={storeSettings.currency}
            storeName={storeSettings.storeName}
            storeAddress={storeSettings.storeAddress}
            storePhone={storeSettings.storePhone}
            receiptHeader={storeSettings.receiptHeader}
            receiptFooter={storeSettings.receiptFooter}
            sales={sales}
            quickProductTabs={quickProductTabs}
            onUpdateQuickTabs={setQuickProductTabs}
            yemekCategories={storeSettings.yemekCategories}
            posKomisyonKrediKarti={storeSettings.posKomisyonKrediKarti}
            posKomisyonBankaKarti={storeSettings.posKomisyonBankaKarti}
            posKomisyonHavale={storeSettings.posKomisyonHavale}
            onAddSale={handleCompleteSale}
            onReturnSale={roleCanReturn ? handleReturnSale : undefined}
            onNavigate={(view) => {
              if (getRoleBasedLinks(activeUser.role).includes(view)) setActiveView(view);
            }}
            onSyncReservedStock={handleSyncReservedStock}
            posLayout={(THEMES.find(t => t.id === themeConfig.themeId) ?? THEMES[0]).posLayout}
            isPosFullscreen={isPosFullscreen}
            onToggleFullscreen={() => setIsPosFullscreen(v => !v)}
          />
        );
      case "sales-history":
        return (
          <SalesHistory
            sales={sales}
            currency={storeSettings.currency}
            onReturnSale={roleCanReturn ? handleReturnSale : undefined}
            onPartialReturnSale={roleCanReturn ? handlePartialReturnSale : undefined}
          />
        );
      case "products":
        return (
          <ProductManagement
            products={products}
            currency={storeSettings.currency}
            suppliers={suppliers}
            defaultVat={storeSettings.defaultVat}
            canDelete={roleCanDeleteProduct}
            canBulkUpdate={roleCanBulkProducts}
            onAddProduct={handleAddProduct}
            onBulkAddProducts={handleBulkAddProducts}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            onBulkDeleteProducts={handleBulkDeleteProducts}
            onBulkUpdateProducts={handleBulkUpdateProducts}
            onBulkUpdatePrices={handleBulkUpdatePrices}
            onBulkUpdateStock={handleBulkUpdateStock}
          />
        );
      case "stock":
        return (
          <StockTracking
            products={products}
            movements={movements}
            currency={storeSettings.currency}
            activeUserFullName={activeUser.fullName}
            onAddMovement={handleAddStockMovement}
          />
        );
      case "purchasing":
        return (
          <Purchasing
            products={products}
            suppliers={suppliers}
            currency={storeSettings.currency}
            onAddPurchase={handleAddPurchase}
            onNavigate={(view) => {
              if (getRoleBasedLinks(activeUser.role).includes(view)) setActiveView(view);
            }}
          />
        );
      case "suppliers":
        return (
          <SupplierManagement
            suppliers={suppliers}
            purchases={purchases}
            currency={storeSettings.currency}
            canDelete={activeUser.role === UserRole.ADMIN}
            onAddSupplier={handleAddSupplier}
            onUpdateSupplier={handleUpdateSupplier}
            onDeleteSupplier={handleDeleteSupplier}
            onPaySupplier={handlePaySupplier}
          />
        );
      case "customers":
        return (
          <CustomerManagement
            customers={customers}
            sales={sales}
            currency={storeSettings.currency}
            canDelete={roleCanDeleteCustomer}
            onAddCustomer={handleAddCustomer}
            onUpdateCustomer={handleUpdateCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onPayDebt={handlePayDebt}
          />
        );
      case "cash":
        return (
          <CashRegister
            transactions={transactions}
            sales={sales}
                  currency={storeSettings.currency}
            activeUserFullName={activeUser.fullName}
            lastZReportTimestamp={storeSettings.lastZReportTimestamp}
            posKomisyonKrediKarti={storeSettings.posKomisyonKrediKarti}
            posKomisyonBankaKarti={storeSettings.posKomisyonBankaKarti}
            posKomisyonHavale={storeSettings.posKomisyonHavale}
            onAddTransaction={handleAddCashFlow}
            onZReport={handleZReport}
          />
        );
      case "reports":
        return (
          <Reports
            products={products}
            sales={sales}
            movements={movements}
            currency={storeSettings.currency}
            posKomisyonKrediKarti={storeSettings.posKomisyonKrediKarti}
            posKomisyonBankaKarti={storeSettings.posKomisyonBankaKarti}
            posKomisyonHavale={storeSettings.posKomisyonHavale}
          />
        );
      case "users":
        return (
          <UserManagement
            users={users}
            activeUser={activeUser}
            onAddUser={handleAddUser}
            onUpdateUser={handleUpdateUser}
            onDeleteUser={handleDeleteUser}
            onSwitchUser={handleSwitchUser}
          />
        );
      case "branches":
        return (
          <BranchManagement
            branches={branches}
            branchTransactions={branchTransactions}
            currency={storeSettings.currency}
            activeUserFullName={activeUser.fullName}
            canDelete={activeUser.role === UserRole.ADMIN}
            onAddBranch={handleAddBranch}
            onUpdateBranch={handleUpdateBranch}
            onDeleteBranch={handleDeleteBranch}
            onAddBranchTransaction={handleAddBranchTransaction}
            onDeleteBranchTransaction={handleDeleteBranchTransaction}
          />
        );
      case "settings":
        return (
          <Settings
            storeName={storeSettings.storeName}
            storeAddress={storeSettings.storeAddress}
            storePhone={storeSettings.storePhone}
            currency={storeSettings.currency}
            defaultVat={storeSettings.defaultVat}
            receiptHeader={storeSettings.receiptHeader}
            receiptFooter={storeSettings.receiptFooter}
            posKomisyonKrediKarti={storeSettings.posKomisyonKrediKarti}
            posKomisyonBankaKarti={storeSettings.posKomisyonBankaKarti}
            posKomisyonHavale={storeSettings.posKomisyonHavale}
            yemekCategories={storeSettings.yemekCategories}
            storeLogo={storeSettings.storeLogo}
            onUpdateStoreSettings={handleUpdateStoreSettings}
            lastBackupTs={lastBackupTs}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetDatabase={handleResetDatabase}
            onAddProduct={handleAddProduct}
            onShowTutorial={() => setShowOnboarding(true)}
            themeConfig={themeConfig}
            onChangeTheme={setThemeConfig}
          />
        );
      case "system-logs":
        return <SystemLogs activeUserRole={activeUser.role} />;
      default:
        return <div className="p-8">Sayfa bulunamadı</div>;
    }
  };

  const allowedLinks = getRoleBasedLinks(activeUser.role);

  // IndexedDB yüklenene kadar yükleme / hata ekranı
  if (!dbLoaded) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-900 flex-col gap-4 p-6">
        {dbLoadError ? (
          <>
            <p className="text-sm font-bold text-rose-400 text-center max-w-md">Veritabanı yüklenemedi</p>
            <p className="text-xs text-slate-400 text-center max-w-md">{dbLoadError}</p>
            <p className="text-[11px] text-slate-500 text-center max-w-md">
              Veri kaybını önlemek için uygulama boş veriyle açılmadı. Yeniden deneyin veya bir yedekten geri yükleyin.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold cursor-pointer"
            >
              Yeniden Dene
            </button>
          </>
        ) : (
          <>
            <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm font-semibold text-slate-400">Yükleniyor...</p>
          </>
        )}
      </div>
    );
  }

  if (users.length === 0) {
    return <SetupScreen onCreateAdministrator={handleCreateAdministrator} />;
  }

  // Login ekranı
  if (!isLoggedIn) {
    return (
      <LoginScreen
        users={users}
        storeName={storeSettings.storeName}
        onLogin={handleLogin}
      />
    );
  }

  // İlk kurulum öğreticisi
  if (showOnboarding) {
    return (
      <OnboardingTutorial
        storeName={storeSettings.storeName}
        onComplete={handleOnboardingComplete}
      />
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden font-sans antialiased" id="main-layout-app-wrapper" style={{ backgroundColor: "var(--theme-body-bg)", color: "var(--theme-text)" }}>
      {storageWarning && (
        <div className="shrink-0 z-[100] bg-amber-500 text-amber-950 text-xs font-bold px-4 py-2 flex items-center justify-between gap-3 shadow-sm">
          <span className="truncate">{storageWarning}</span>
          <button type="button" className="shrink-0 underline cursor-pointer" onClick={() => setStorageWarning(null)}>Kapat</button>
        </div>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* SIDEBAR NAVIGATION PANEL */}
      <aside
        id="app-sidebar"
        className={`h-full flex flex-col justify-between transition-all shrink-0 z-40 ${
          isPosFullscreen ? "w-0 overflow-hidden" :
          isSidebarOpen ? "w-64" : "w-0 md:w-20 overflow-hidden"
        }`}
        style={{ backgroundColor: "var(--theme-sidebar-bg)", borderRight: "1px solid var(--theme-border)" }}
      >
        <div className="flex flex-col flex-1 overflow-hidden">
          {/* Header branding logo */}
          <div className="p-6 flex items-center gap-3 shrink-0" style={{ borderBottom: "1px solid var(--theme-border)" }}>
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 shadow-xs flex items-center justify-center" style={{ backgroundColor: "var(--theme-primary)" }}>
              {storeSettings.storeLogo ? (
                <img src={storeSettings.storeLogo} alt="Logo" className="w-full h-full object-contain" />
              ) : (
                <span className="font-black text-lg" style={{ color: "var(--theme-primary-text)" }}>M</span>
              )}
            </div>
            {isSidebarOpen && (
              <div className="min-w-0">
                <h1 className="font-bold tracking-tight text-base truncate leading-none uppercase" style={{ color: "var(--theme-sidebar-active)" }}>
                  {storeSettings.storeName}
                </h1>
                <span className="text-[9px] font-bold block mt-1 tracking-widest uppercase leading-none" style={{ color: "var(--theme-text-muted)" }}>Market POS v1.2.0</span>
              </div>
            )}
          </div>

          {/* Links list */}
          <nav className="flex-1 overflow-y-auto p-4 space-y-1" id="sidebar-nav-links">
            {sidebarLinks.map((link) => {
              const IconComp = link.icon;
              const isAllowed = allowedLinks.includes(link.id);
              const isSelected = activeView === link.id;

              if (!isAllowed) return null;

              return (
                <button
                  key={link.id}
                  id={`nav-link-${link.id}`}
                  onClick={() => setActiveView(link.id)}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer"
                  style={isSelected
                    ? { backgroundColor: "var(--theme-sidebar-active)", color: "var(--theme-sidebar-active-text)", fontWeight: 700 }
                    : { color: "var(--theme-sidebar-text)" }
                  }
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.backgroundColor = "var(--theme-secondary)"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.backgroundColor = "transparent"; }}
                >
                  <IconComp className="w-4 h-4 shrink-0" />
                  {isSidebarOpen && <span className="truncate">{link.label}</span>}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom session cashier info and theme switch */}
        <div className="p-4 space-y-3 shrink-0" style={{ borderTop: "1px solid var(--theme-border)" }}>
          <div className="flex items-center justify-between">
            {isSidebarOpen && (
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs uppercase" style={{ backgroundColor: "var(--theme-secondary)", color: "var(--theme-text)" }}>
                  {activeUser.fullName.substring(0, 2)}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate w-32" style={{ color: "var(--theme-sidebar-active)" }}>
                    {activeUser.fullName}
                  </p>
                  <p className="text-[9px] font-semibold uppercase" style={{ color: "var(--theme-text-muted)" }}>{activeUser.role}</p>
                </div>
              </div>
            )}

            <button
              id="theme-toggle-btn"
              onClick={() => {
                const currentTheme = THEMES.find(t => t.id === themeConfig.themeId);
                const isDark = currentTheme?.isDark ?? false;
                const nextId = isDark ? lastLightThemeId : lastDarkThemeId;
                setThemeConfig(prev => ({ themeId: nextId, customColors: prev.customColors }));
              }}
              className="p-2 rounded-lg transition-colors cursor-pointer shrink-0"
              style={{ color: "var(--theme-text-muted)" }}
              title="Karanlık/Aydınlık Tema Değiştir"
            >
              {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN VIEW CONTENTS CONTAINER */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header bar with status labels and responsive hamburger menu */}
        <header className={`flex items-center justify-between px-8 shrink-0 z-30 transition-all ${isPosFullscreen ? "h-0 overflow-hidden" : "h-16"}`} style={{ backgroundColor: "var(--theme-header-bg)", borderBottom: isPosFullscreen ? "none" : "1px solid var(--theme-border)" }}>
          <div className="flex items-center gap-4">
            <button
              id="sidebar-toggle"
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-1.5 rounded-lg cursor-pointer"
              style={{ color: "var(--theme-text-muted)" }}
            >
              <Menu className="w-5 h-5" />
            </button>

            <span className="text-xs font-semibold hidden sm:inline-block" style={{ color: "var(--theme-text-muted)" }}>
              {storeSettings.storeName} ● Çevrimdışı Mod Veritabanı
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs font-bold" style={{ color: "var(--theme-text-muted)" }}>
            <button
              id="logout-shift-btn"
              onClick={handleLogout}
              className="flex items-center gap-1.5 hover:text-rose-600 transition-colors cursor-pointer text-xs"
              title="Oturumu Güvenli Kapat"
            >
              <LogOut className="w-4 h-4" />
              {isSidebarOpen && "Güvenli Çıkış"}
            </button>
          </div>
        </header>

        {/* Content viewport area */}
        <main className={`flex-1 overflow-y-auto transition-all ${isPosFullscreen ? "p-0" : activeView === "pos" ? "p-3 overflow-hidden" : "p-8"}`} style={{ backgroundColor: "var(--theme-body-bg)" }}>
          <Suspense fallback={<div className="p-8 text-sm text-slate-500">Ekran yükleniyor…</div>}>
            {renderActiveView()}
          </Suspense>
        </main>
      </div>
      </div>
    </div>
  );
}
