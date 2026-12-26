/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Search,
  ShoppingCart,
  Trash2,
  Tag,
  CreditCard,
  Coins,
  Receipt,
  RotateCcw,
  Plus,
  Minus,
  Bookmark,
  Sparkles,
  Barcode,
  Keyboard,
  Printer,
  Mail,
  CornerDownLeft,
  X,
  LayoutGrid,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  User as UserIcon,
  Award
} from "lucide-react";
import { Product, Customer, Sale, SaleDetail, PaymentMethod, KarmaPaymentItem, UserRole, UserPermissions, QuickProductTab } from "../types";
import { trIncludes, trEquals } from "../utils/turkish";
import { addAuditLog } from "../db";
import { businessDate, businessHour } from "../utils/date";
import { newDocumentNo, newId } from "../utils/id";
import { roundMoney, sumMoney } from "../utils/money";
import { isDecimalUnit, parseQuantity, roundQty } from "../utils/quantity";
import {
  type HeldCart,
  computeReservedStock,
  createHeldCart,
  loadHeldCarts,
  saveHeldCarts,
} from "../services/heldCarts";
import { appAlert, appConfirm } from "../ui/dialogs";

let _audioCtx: AudioContext | null = null;
const playBeep = () => {
  try {
    if (!_audioCtx) _audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = _audioCtx.createOscillator();
    const gainNode = _audioCtx.createGain();

    oscillator.connect(gainNode);
    gainNode.connect(_audioCtx.destination);

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(3200, _audioCtx.currentTime);
    gainNode.gain.setValueAtTime(0.1, _audioCtx.currentTime);

    oscillator.start();
    oscillator.stop(_audioCtx.currentTime + 0.08);
  } catch {
    _audioCtx = null;
  }
};

interface POSProps {
  products: Product[];
  customers: Customer[];
  sales: Sale[];
  activeUser: { fullName: string; role: UserRole; id: string; permissions: UserPermissions };
  currency: string;
  storeName: string;
  storeAddress: string;
  storePhone: string;
  receiptHeader: string;
  receiptFooter: string;
  quickProductTabs: QuickProductTab[];
  onUpdateQuickTabs: (tabs: QuickProductTab[]) => void;
  yemekCategories: string[];
  posKomisyonKrediKarti: number;
  posKomisyonBankaKarti: number;
  posKomisyonHavale: number;
  onAddSale: (sale: Sale) => Promise<boolean>;
  onReturnSale?: (saleId: string) => void;
  onNavigate: (view: string) => void;
  onSyncReservedStock: (reservedByProductId: Record<string, number>) => void;
  posLayout?: "classic" | "mirrored";
  isPosFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export default function POS({
  products,
  customers,
  sales,
  activeUser,
  currency,
  storeName,
  storeAddress,
  storePhone,
  receiptHeader,
  receiptFooter,
  quickProductTabs,
  onUpdateQuickTabs,
  yemekCategories,
  posKomisyonKrediKarti,
  posKomisyonBankaKarti,
  posKomisyonHavale,
  onAddSale,
  onReturnSale,
  onNavigate: _onNavigate,
  onSyncReservedStock,
  posLayout = "classic",
  isPosFullscreen = false,
  onToggleFullscreen,
}: POSProps) {
  // POS States
  const [cart, setCart] = useState<SaleDetail[]>([]);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [pendingQty, setPendingQty] = useState("1");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Tümü");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [saleChannel, setSaleChannel] = useState<"Market" | "Yemek">("Market");
  const [generalDiscountRate, setGeneralDiscountRate] = useState<number>(0);
  const [generalDiscountAmount, setGeneralDiscountAmount] = useState<number>(0);
  const [cartNote, setCartNote] = useState("");

  // Pending Carts (Hold and Restore) — tek kaynak IndexedDB KV
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>([]);
  const heldCartsLoaded = useRef(false);

  useEffect(() => {
    let cancelled = false;
    loadHeldCarts().then((loaded) => {
      if (cancelled) return;
      setHeldCarts(loaded);
      onSyncReservedStock(computeReservedStock(loaded));
      heldCartsLoaded.current = true;
    }).catch(() => {
      if (cancelled) return;
      onSyncReservedStock({});
      heldCartsLoaded.current = true;
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!heldCartsLoaded.current) return;
    saveHeldCarts(heldCarts).catch(() => {});
    onSyncReservedStock(computeReservedStock(heldCarts));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- parent sync callback is stable enough; avoid re-save loops
  }, [heldCarts]);

  // Payment UI States
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Nakit");
  const [cashReceived, setCashReceived] = useState<string>("");
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [lastCompletedSale, setLastCompletedSale] = useState<Sale | null>(null);

  // #18: Karma ödeme — dinamik N yöntem desteği (önceki 2 sabit yöntemin yerini aldı)
  type KarmaSplit = { method: Exclude<PaymentMethod, "Karma">; amount: string };
  const KARMA_METHODS: Exclude<PaymentMethod, "Karma">[] = ["Nakit", "Kredi Kartı", "Banka Kartı", "Havale", "Veresiye"];
  const [karmaSplits, setKarmaSplits] = useState<KarmaSplit[]>([
    { method: "Nakit", amount: "" },
    { method: "Kredi Kartı", amount: "" }
  ]);

  // Return (İade) modal
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnSearch, setReturnSearch] = useState("");

  // Loyalty point redemption
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);
  const [loyaltyPointsToUse, setLoyaltyPointsToUse] = useState<number>(0);

  // Right panel mode & quick buttons
  const [rightMode, setRightMode] = useState<"quick" | "browse">("quick");
  const [activeQuickTab, setActiveQuickTab] = useState(0);
  const [showQuickConfig, setShowQuickConfig] = useState(false);
  const [configTabs, setConfigTabs] = useState<QuickProductTab[]>([]);
  const [configActiveTab, setConfigActiveTab] = useState(0);
  const [editingSlotIdx, setEditingSlotIdx] = useState<number | null>(null);
  const [slotSearchQuery, setSlotSearchQuery] = useState("");

  // Elements refs
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  // Stale closure fix: track any-modal-open in a ref so the onBlur setTimeout
  // reads the current value, not the captured value from when the handler was created.
  const anyModalOpenRef = useRef(false);
  useEffect(() => {
    anyModalOpenRef.current = showPaymentModal || showQuickConfig || showInvoiceModal || showReturnModal;
  }, [showPaymentModal, showQuickConfig, showInvoiceModal, showReturnModal]);

  // Focus barcode input only on mount
  useEffect(() => {
    barcodeInputRef.current?.focus();
  }, []);

  // Global keyboard shortcuts: F1=Nakit direkt, F2=POS direkt, F4=Askıya Al
  // Dependency array omitted intentionally: handler closes over latest state each render.
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      // Modal açıkken kısayollar devre dışı — yanlışlıkla satış tamamlanmasın
      if (showPaymentModal || showQuickConfig || showInvoiceModal || showReturnModal) return;
      if (e.key === "F1") {
        e.preventDefault();
        if (cart.length > 0) finalizeSale("Nakit", undefined, { skipInvoice: true });
      } else if (e.key === "F2") {
        e.preventDefault();
        if (cart.length > 0) finalizeSale("Kredi Kartı", undefined, { skipInvoice: true });
      } else if (e.key === "F4") {
        e.preventDefault();
        handleHoldCart();
      } else if (e.key === "F5") {
        e.preventDefault();
        if (cart.length > 0) {
          setPaymentMethod("Karma");
          setShowPaymentModal(true);
        }
      } else if (e.key === "F6") {
        e.preventDefault();
        if (cart.length > 0 && (await appConfirm("Sepeti iptal edip temizlemek istiyor musunuz?"))) {
          clearCart();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  // Yemek kanalı için ürün filtresi: sadece yemekCategories içindeki kategoriler
  const channelProducts = saleChannel === "Yemek" && yemekCategories.length > 0
    ? products.filter(p => yemekCategories.some(c => trEquals(p.category, c)))
    : products;

  // Categories list for quick select (kanala göre)
  const categories = ["Tümü", ...Array.from(new Set(channelProducts.map((p) => p.category)))];

  // Filtered products for quick list (memoized — 1600+ üründe her keystroke'ta yeniden hesaplanmasın)
  const filteredProducts = useMemo(() => channelProducts.filter((p) => {
    const matchesCategory = selectedCategory === "Tümü" || p.category === selectedCategory;
    const matchesSearch =
      trIncludes(p.name, searchQuery) ||
      p.barcode.includes(searchQuery) ||
      (p.brand && trIncludes(p.brand, searchQuery));
    return matchesCategory && matchesSearch;
  }), [channelProducts, selectedCategory, searchQuery]);

  /** O(1) barkod araması — büyük kataloglarda her tarama O(n) olmasın */
  const barcodeIndex = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.barcode.toLowerCase(), p);
    return map;
  }, [products]);

  // Numpad adet seçici
  const handleNumpad = (key: string) => {
    if (key === "⌫") {
      setPendingQty(prev => prev.length > 1 ? prev.slice(0, -1) : "1");
    } else if (key === "C") {
      setPendingQty("1");
    } else if (key === "." || key === ",") {
      setPendingQty(prev => (prev.includes(".") || prev.includes(",")) ? prev : `${prev}.`);
    } else {
      setPendingQty(prev => {
        const next = prev === "1" && key !== "0" ? key : prev + key;
        const n = Number(next.replace(",", "."));
        return Number.isFinite(n) && n > 9999 ? prev : next;
      });
    }
  };

  // Handle barcode submission (Simulates laser scan)
  // #35: typed toast state — barkod/SKT/stok uyarılarını doğru etiketle göster
  const [posToast, setPosToast] = useState<{ kind: "not-found" | "error" | "warning"; text: string } | null>(null);
  const posToastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showPosToast = (kind: "not-found" | "error" | "warning", text: string, ms = 2500) => {
    if (posToastTimer.current) clearTimeout(posToastTimer.current);
    setPosToast({ kind, text });
    posToastTimer.current = setTimeout(() => setPosToast(null), ms);
  };

  // Müşteri seçimi araması
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  const handleBarcodeSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const barcode = barcodeInput.trim();
    if (!barcode) return;

    // Input'u ve focus'u HEMEN temizle — confirm() dialog açılmadan önce
    // Böylece dialog açıkken okuyucu bir sonraki ürünü input'a yazabilir
    setBarcodeInput("");
    barcodeInputRef.current?.focus();

    // Çarpan desteği: "3*BARKOD", "0.250*BARKOD" → miktar; yoksa numpad adedi kullan
    let qtyRaw = pendingQty;
    let code = barcode;
    const multiMatch = barcode.match(/^(\d+(?:[.,]\d+)?)\s*[*xX]\s*(.+)$/);
    if (multiMatch) {
      qtyRaw = multiMatch[1];
      code = multiMatch[2].trim();
    }

    const normalizedInput = code.toLowerCase();
    const prod = barcodeIndex.get(normalizedInput) ?? products.find((p) => p.barcode.toLowerCase() === normalizedInput);
    if (prod) {
      playBeep();
      setPosToast(null);
      setPendingQty("1");
      addToCart(prod, parseQuantity(qtyRaw, prod.unit) || 1);
    } else {
      showPosToast("not-found", barcode, 2500);
    }
  };

  // Add Product to Cart — qty ile çoklu/ondalık ekleme (Kg/Lt/Metre) desteklenir
  const addToCart = async (product: Product, qty = 1) => {
    const addQty = parseQuantity(qty, product.unit) || (isDecimalUnit(product.unit) ? 0 : 1);
    if (addQty <= 0) return;
    const finalQty = addQty;

    // Hatalı fiyat girişine karşı koruma: markette olağan dışı yüksek birim fiyat onay ister
    if (product.salePrice >= 25000) {
      if (!(await appConfirm(`⚠️ DİKKAT: "${product.name}" ürününün birim fiyatı ${product.salePrice.toLocaleString("tr-TR")} ${currency} görünüyor.\n\nBu fiyat hatalı olabilir (ürün kartını kontrol edin). Yine de sepete eklensin mi?`))) {
        return;
      }
    }
    if (product.expiryDate) {
      const todaySkt = businessDate();
      if (product.expiryDate < todaySkt) {
        addAuditLog(activeUser.fullName, activeUser.role, "SKT Aşımı", `${product.name} (${product.barcode}) — SKT geçmiş ürün satışı engellendi. SKT: ${product.expiryDate}`);
        showPosToast("error", `${product.name} — Son kullanma tarihi geçmiş (${product.expiryDate})`, 3000);
        return;
      }
    }

    const availableStock = product.currentStock - (product.reservedStock || 0);
    if (availableStock < finalQty) {
      showPosToast("warning", `${product.name} — stok yetersiz (mevcut: ${availableStock}); satışa devam ediliyor`, 2500);
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        return prev.map((item) => {
          if (item.productId !== product.id) return item;
          const nextQty = roundQty(item.quantity + finalQty, item.unit);
          const gross = item.unitPrice * nextQty;
          const discountAmt = roundMoney((gross * item.discountRate) / 100);
          return {
            ...item,
            quantity: nextQty,
            discountAmount: discountAmt,
            totalPrice: roundMoney(gross - discountAmt),
          };
        });
      } else {
        return [
          ...prev,
          {
            productId: product.id,
            productName: product.name,
            barcode: product.barcode,
            category: product.category,
            unit: product.unit,
            quantity: finalQty,
            unitPrice: product.salePrice,
            purchasePrice: product.purchasePrice,
            vatRate: product.vatRate,
            discountRate: 0,
            discountAmount: 0,
            totalPrice: roundMoney(finalQty * product.salePrice)
          }
        ];
      }
    });
  };

  // Cart modifiers
  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const nextQty = roundQty(item.quantity + delta, item.unit);
          if (nextQty <= 0) return null;
          const gross = item.unitPrice * nextQty;
          const discountAmt = roundMoney((gross * item.discountRate) / 100);
          return {
            ...item,
            quantity: nextQty,
            discountAmount: discountAmt,
            totalPrice: roundMoney(gross - discountAmt),
          };
        })
        .filter((item): item is SaleDetail => item !== null)
    );
  };

  const updateLineDiscount = (productId: string, discPercent: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.productId === productId) {
          const clamped = Math.max(0, Math.min(100, discPercent));
          const gross = item.unitPrice * item.quantity;
          const discountAmt = roundMoney((gross * clamped) / 100);
          return {
            ...item,
            discountRate: clamped,
            discountAmount: discountAmt,
            totalPrice: roundMoney(gross - discountAmt)
          };
        }
        return item;
      })
    );
  };

  const deleteRow = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setSelectedCustomer(null);
    setGeneralDiscountRate(0);
    setGeneralDiscountAmount(0);
    setCartNote("");
    setUseLoyaltyPoints(false);
    setLoyaltyPointsToUse(0);
    setCashReceived("");
  };

  // Calculations
  const subTotal = cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const rowDiscountSum = cart.reduce((acc, item) => acc + item.discountAmount, 0);

  // Apply general discount
  const beforeGeneralDiscount = subTotal - rowDiscountSum;
  // Sabit indirim sepet toplamını aşamaz — fişteki indirim toplamı şişmesin
  const computedGeneralDiscountAmount = generalDiscountRate > 0
    ? (beforeGeneralDiscount * generalDiscountRate) / 100
    : Math.min(generalDiscountAmount, Math.max(0, beforeGeneralDiscount));

  // 1 puan = 0.01 TL (100 puan = 1 TL)
  const POINT_VALUE = 0.01;
  const maxPointDiscount = selectedCustomer ? Math.min(selectedCustomer.loyaltyPoints * POINT_VALUE, Math.max(0, beforeGeneralDiscount - computedGeneralDiscountAmount)) : 0;
  const loyaltyDiscount = useLoyaltyPoints ? Math.min(loyaltyPointsToUse * POINT_VALUE, maxPointDiscount) : 0;
  const grandTotal = Math.max(0, beforeGeneralDiscount - computedGeneralDiscountAmount - loyaltyDiscount);
  const discountTotal = rowDiscountSum + computedGeneralDiscountAmount + loyaltyDiscount;

  // T28: KDV matrahını genel indirim ve puan iskontosuna orantıla
  const priceScaleFactor = beforeGeneralDiscount > 0 ? grandTotal / beforeGeneralDiscount : 1;
  const vatTotal = cart.reduce((acc, item) => {
    const scaledLine = item.totalPrice * priceScaleFactor;
    return acc + scaledLine - scaledLine / (1 + item.vatRate / 100);
  }, 0);

  // Günlük işlem sayısı (İstanbul iş günü)
  const todayStr = businessDate();
  const todaySaleCount = sales.filter(s => businessDate(s.date) === todayStr && !s.isReturned).length;

  // Quick held cart (F4)
  const handleHoldCart = () => {
    if (cart.length === 0) return;
    const newHold = createHeldCart({
      id: newId("held"),
      cart,
      customer: selectedCustomer,
      discountRate: generalDiscountRate,
      note: cartNote,
      channel: saleChannel,
    });
    setHeldCarts((prev) => [...prev, newHold]);
    clearCart();
    playBeep();
  };

  // Ödeme modalı açıldığında veya Karma seçildiğinde karma yöntemleri sıfırla
  // (önceki satıştan kalan tutarların yeni fişe taşınmasını engeller)
  useEffect(() => {
    if (showPaymentModal && paymentMethod === "Karma") {
      setKarmaSplits([
        { method: "Nakit", amount: grandTotal.toFixed(2) },
        { method: "Kredi Kartı", amount: "0.00" }
      ]);
    }
  }, [showPaymentModal, paymentMethod]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRestoreCart = async (heldId: string) => {
    const target = heldCarts.find((h) => h.id === heldId);
    if (!target) return;
    if (cart.length > 0) {
      const ok = await appConfirm("Mevcut sepette ürün var. Askıdaki fiş yüklendiğinde mevcut sepetin üzerine yazılacak. Devam edilsin mi?");
      if (!ok) return;
    }

    setCart(target.cart);
    const freshCustomer = target.customer
      ? customers.find((c) => c.id === target.customer!.id) ?? null
      : null;
    setSelectedCustomer(freshCustomer);
    setGeneralDiscountRate(target.discountRate);
    setCartNote(target.note);
    if (target.channel) setSaleChannel(target.channel);
    setUseLoyaltyPoints(false);
    setLoyaltyPointsToUse(0);
    setHeldCarts((prev) => prev.filter((h) => h.id !== heldId));
  };

  const handleDiscardHeldCart = async (heldId: string) => {
    if (!(await appConfirm("Askıdaki bu fiş silinecek ve ayrılan stok serbest bırakılacak. Emin misiniz?"))) return;
    setHeldCarts((prev) => prev.filter((h) => h.id !== heldId));
  };

  // Quick Pay (F9/F10)
  const handleQuickPay = (method: PaymentMethod) => {
    setPaymentMethod(method);
    finalizeSale(method);
  };

  // Open full payment modal
  const handlePayClick = () => {
    if (cart.length === 0) return;
    setShowPaymentModal(true);
  };

  // Finalize Sale
  const saleInProgress = useRef(false);
  const finalizeSale = async (method: PaymentMethod, karmaPaymentItems?: KarmaPaymentItem[], opts?: { skipInvoice?: boolean }) => {
    if (cart.length === 0) return;
    // F1/F2 art arda basılınca aynı sepetin iki kez satılmasını engelle
    if (saleInProgress.current) return;
    // Müşterisiz veresiye satış = borç hiçbir yere yazılamaz, tutar kaybolur
    if (method === "Veresiye" && !selectedCustomer) {
      void appAlert("Veresiye satış için önce müşteri seçmelisiniz.");
      return;
    }
    // #15: Veresiye limit kontrolü — limit aşılıyorsa kullanıcı onay vermeden geçilmez
    if (method === "Veresiye" && selectedCustomer) {
      const limit = selectedCustomer.creditLimit;
      const newDebt = selectedCustomer.balance + grandTotal;
      if (limit && limit > 0 && newDebt > limit) {
        const overBy = (newDebt - limit).toFixed(2);
        const ok = await appConfirm(
          `⚠️ VERESİYE LİMİTİ AŞILIYOR!\n\n` +
          `Müşteri: ${selectedCustomer.fullName}\n` +
          `Limit: ${limit.toFixed(2)} ${currency}\n` +
          `Mevcut Borç: ${selectedCustomer.balance.toFixed(2)} ${currency}\n` +
          `Bu Satış: ${grandTotal.toFixed(2)} ${currency}\n` +
          `Aşım Miktarı: ${overBy} ${currency}\n\n` +
          `Limiti aşarak devam etmek istiyor musunuz?`
        );
        if (!ok) return;
      }
    }

    // aynı ms'de çakışmayı önle
    const saleId = newId("sale");
    const invoiceNo = newDocumentNo("MSP");
    const now = new Date();

    const newSale: Sale = {
      id: saleId,
      invoiceNo,
      date: now.toISOString(),
      hour: businessHour(now),
      cashierId: activeUser.id,
      cashierName: activeUser.fullName,
      customerId: selectedCustomer?.id,
      customerName: selectedCustomer?.fullName,
      details: cart.map(d => ({ ...d })),
      subTotal: roundMoney(subTotal),
      vatTotal: roundMoney(vatTotal),
      discountTotal: roundMoney(discountTotal),
      generalDiscountRate,
      generalDiscountAmount: computedGeneralDiscountAmount,
      grandTotal: roundMoney(grandTotal),
      paymentMethod: method,
      karmaDetails: method === "Karma" ? karmaPaymentItems : undefined,
      note: cartNote,
      loyaltyPointsUsed: useLoyaltyPoints && loyaltyDiscount > 0 ? Math.round(loyaltyDiscount / POINT_VALUE) : undefined,
      // #6: iade anında doğru puanı geri almak için kazanılan puan fişe yazılır (yalnızca müşterili satış)
      pointsEarned: selectedCustomer ? Math.floor(grandTotal * 0.05) : undefined,
      isReturned: false,
      saleChannel
    };

    saleInProgress.current = true;
    try {
      if (!await onAddSale(newSale)) return;
      setShowPaymentModal(false);
      if (!opts?.skipInvoice) {
        setLastCompletedSale(newSale);
        setShowInvoiceModal(true);
      }
      clearCart();
    } finally {
      saleInProgress.current = false;
    }
  };

  const handleKarmaSubmit = async () => {
    const items: KarmaPaymentItem[] = karmaSplits
      .map(s => ({ method: s.method, amount: parseFloat(s.amount) || 0 }))
      .filter(s => s.amount > 0);
    // Veresiye payı müşteri olmadan hiçbir cariye yazılamaz — tutar kaybolur
    if (items.some(i => i.method === "Veresiye") && !selectedCustomer) {
      void appAlert("Karma ödemede Veresiye payı için önce müşteri seçmelisiniz.");
      return;
    }
    const veresiyeShare = items.find(i => i.method === "Veresiye")?.amount ?? 0;
    if (veresiyeShare > 0 && selectedCustomer) {
      const limit = selectedCustomer.creditLimit;
      const newDebt = selectedCustomer.balance + veresiyeShare;
      if (limit && limit > 0 && newDebt > limit) {
        const ok = await appConfirm(
          `⚠️ VERESİYE LİMİTİ AŞILIYOR!\n\n` +
          `Müşteri: ${selectedCustomer.fullName}\n` +
          `Limit: ${limit.toFixed(2)} ${currency}\n` +
          `Mevcut Borç: ${selectedCustomer.balance.toFixed(2)} ${currency}\n` +
          `Bu Satıştaki Veresiye: ${veresiyeShare.toFixed(2)} ${currency}\n\n` +
          `Limiti aşarak devam etmek istiyor musunuz?`
        );
        if (!ok) return;
      }
    }
    const sum = sumMoney(items.map(s => s.amount));
    if (Math.abs(sum - grandTotal) > 0.01) {
      void appAlert(`Hata: Parçalı ödeme toplamı (${sum.toFixed(2)} ${currency}) fiş toplamına (${grandTotal.toFixed(2)} ${currency}) eşit olmalıdır.`);
      return;
    }
    finalizeSale("Karma", items);
  };

  return (
    <div className={`grid grid-cols-1 md:grid-cols-12 gap-3 ${isPosFullscreen ? "p-3" : ""}`} id="pos-layout">
      {/* Keyboard info bar + Kanal Seçici */}
      <div className="md:col-span-12 bg-white dark:bg-slate-800/90 px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shadow-xs short:py-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
            <Keyboard className="w-3.5 h-3.5" />
          </div>
          {[
            { key: "F1", label: "Nakit", color: "text-emerald-600" },
            { key: "F2", label: "POS", color: "text-indigo-600" },
            { key: "F4", label: "Askıya Al", color: "text-amber-600" },
            { key: "F5", label: "Karma", color: "text-violet-600" },
            { key: "F6", label: "İptal", color: "text-rose-600" },
          ].map(({ key, label, color }) => (
            <span key={key} className="inline-flex items-center gap-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg text-[11px] font-mono shadow-xs">
              <b className={color}>{key}</b>
              <span className="text-slate-500 dark:text-slate-400">{label}</span>
            </span>
          ))}
        </div>
        {/* Satış Kanalı Seçici + Tam Ekran */}
        <div className="flex items-center gap-2 ml-auto">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-1">
            <button
              onClick={() => { setSaleChannel("Market"); setSearchQuery(""); setSelectedCategory("Tümü"); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${saleChannel === "Market" ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800"}`}
            >
              🛒 Market
            </button>
            <button
              onClick={() => { setSaleChannel("Yemek"); setSearchQuery(""); setSelectedCategory("Tümü"); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${saleChannel === "Yemek" ? "bg-orange-500 text-white shadow-sm" : "text-slate-600 dark:text-slate-400 hover:bg-white dark:hover:bg-slate-800"}`}
            >
              🍽️ Yemek
            </button>
          </div>
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              title={isPosFullscreen ? "Tam Ekrandan Çık" : "Tam Ekran Modu"}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 hover:border-indigo-300 transition cursor-pointer"
            >
              {isPosFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* CART AND CONTROLS (7 cols) */}
      <div className={`${posLayout === "mirrored" ? "md:col-span-7 md:order-2" : "md:col-span-7 md:order-1"} flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden min-h-[480px] ${isPosFullscreen ? "h-[calc(100vh-82px)]" : "h-[calc(100vh-146px)]"}`}>

        {/* ─── MAVİ KART — sol: tutar + günlük, sağ: numpad ─── */}
        <div className="shrink-0 mx-2.5 mt-2.5 bg-gradient-to-br from-blue-600 to-blue-700 dark:from-blue-700 dark:to-blue-900 rounded-2xl px-4 pt-4 pb-4 shadow-md short:mt-1.5 short:px-2 short:py-1.5">
          <div className="grid grid-cols-2 gap-4 items-stretch short:grid-cols-[2fr_3fr] short:gap-2">

            {/* SOL — tutar + günlük işlem */}
            <div className="flex flex-col justify-between min-w-0">
              <div className="bg-white/15 rounded-xl px-3 py-3 text-center short:py-1.5 short:h-full">
                <p className="text-[10px] font-bold text-blue-200 uppercase tracking-widest leading-none">ÖDENECEK TUTAR</p>
                <p className="text-4xl font-black text-white tracking-tight leading-tight mt-2 break-all short:text-3xl short:mt-1" id="pos-grand-total">
                  {grandTotal.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}
                  <span className="text-lg font-black text-blue-200 ml-1.5">{currency}</span>
                </p>
                <div className="flex flex-wrap justify-center gap-x-2 mt-1.5 text-[10px] text-blue-200/80">
                  <span>Ara: {subTotal.toFixed(2)}</span>
                  {vatTotal > 0 && <span>KDV: {vatTotal.toFixed(2)}</span>}
                  {discountTotal > 0 && <span className="text-yellow-300 font-semibold">İnd: -{discountTotal.toFixed(2)}</span>}
                  <span className="font-bold text-white">{cart.length} kalem</span>
                  {heldCarts.length > 0 && (
                    <span className="text-amber-900 font-bold bg-amber-400 px-1 py-0.5 rounded-full animate-pulse">⏸{heldCarts.length}</span>
                  )}
                </div>
              </div>
              {/* Günlük işlem sayısı — ortalı */}
              <div className="mt-4 bg-white/15 rounded-xl px-3 py-3 text-center short:hidden">
                <p className="text-[9px] font-bold text-blue-200 uppercase tracking-widest leading-none">Günlük İşlem</p>
                <p className="text-3xl font-black text-white leading-tight mt-1">{todaySaleCount}</p>
                <p className="text-[10px] text-blue-200 mt-0.5">müşteri</p>
              </div>
            </div>

            {/* SAĞ — numpad tam sığacak şekilde */}
            <div className="flex flex-col gap-1.5 short:gap-1">
              <div className={`short:py-0 text-center px-1 py-1 rounded-lg border-2 font-extrabold text-sm leading-tight select-none ${
                pendingQty !== "1" ? "bg-white border-white text-blue-700" : "bg-white/15 border-white/30 text-blue-200"
              }`}>
                <span className="text-[9px] opacity-70">×</span>{pendingQty}
              </div>
              <div className="grid grid-cols-3 gap-1.5 flex-1 short:grid-cols-7 short:gap-1">
                {(["1","2","3","4","5","6","7","8","9","⌫","0",".","C"] as const).map((key) => {
                  const isDelete = key === "⌫";
                  const isClear = key === "C";
                  const isDot = key === ".";
                  return (
                    <button key={key} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => handleNumpad(key)}
                      className="w-full py-2.5 rounded-lg text-sm font-bold transition cursor-pointer short:py-1.5"
                      style={{
                        backgroundColor: isDelete
                          ? "var(--theme-warning)"
                          : isClear
                          ? "var(--theme-danger)"
                          : isDot
                          ? "var(--theme-surface, #334155)"
                          : "var(--theme-primary)",
                        color: isDelete || isClear || isDot ? "#fff" : "var(--theme-primary-text)",
                        opacity: 1,
                      }}
                      onMouseEnter={e => (e.currentTarget.style.opacity = "0.85")}
                      onMouseLeave={e => (e.currentTarget.style.opacity = "1")}
                    >
                      {key}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>

        {/* ─── BEYAZ KONTROLLER — barkod, ödeme, indirim, aksiyonlar ─── */}
        <div className="shrink-0 px-2.5 pt-2 pb-1 space-y-1.5 short:pt-1.5 short:space-y-1">

          {/* Barkod */}
          <form onSubmit={handleBarcodeSubmit} className="flex gap-1.5">
            <div className="relative flex-1">
              <Barcode className="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <input
                ref={barcodeInputRef}
                id="barcode-scanner-input"
                type="text"
                placeholder="Barkod okutun veya yazın... [Enter]"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onBlur={() => {
                  setTimeout(() => {
                    if (anyModalOpenRef.current) return;
                    const focused = document.activeElement;
                    const isKeepFocus = focused?.getAttribute?.("data-keepfocus") === "true";
                    const isInteractive = focused instanceof HTMLInputElement ||
                      focused instanceof HTMLTextAreaElement ||
                      focused instanceof HTMLSelectElement;
                    if (!isKeepFocus && !isInteractive) barcodeInputRef.current?.focus();
                  }, 80);
                }}
                className={`w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 rounded-lg pl-8 pr-2 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 transition border ${posToast ? (posToast.kind === "warning" ? "border-amber-400" : "border-rose-400") : "border-slate-200 dark:border-slate-700"}`}
              />
              {posToast && (
                <div className={`absolute left-0 top-full mt-1 z-20 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-lg flex items-center gap-1.5 whitespace-nowrap ${
                  posToast.kind === "warning" ? "bg-amber-600" : "bg-rose-600"
                }`}>
                  <span>⚠</span>
                  {posToast.kind === "not-found" ? (
                    <>Bulunamadı: <span className="font-mono">{posToast.text}</span></>
                  ) : (
                    <span>{posToast.text}</span>
                  )}
                </div>
              )}
            </div>
            <button id="pos-scan-btn" type="submit"
              className="bg-blue-600 text-white hover:bg-blue-500 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 shrink-0">
              <CornerDownLeft className="w-3.5 h-3.5" /> Bul
            </button>
          </form>

          {/* Müşteri Seçici & Sadakat Puanı */}
          <div className="relative">
            {selectedCustomer ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <UserIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="font-bold text-slate-900 dark:text-white truncate">{selectedCustomer.fullName}</span>
                  <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                    Borç: {selectedCustomer.balance.toFixed(2)} {currency}
                    {selectedCustomer.creditLimit && selectedCustomer.creditLimit > 0 ? ` / ${selectedCustomer.creditLimit.toFixed(0)}` : ""}
                  </span>
                  {selectedCustomer.loyaltyPoints > 0 && (
                    <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-0.5 shrink-0">
                      <Award className="w-3 h-3" /> {selectedCustomer.loyaltyPoints} pts
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedCustomer.loyaltyPoints > 0 && maxPointDiscount > 0 && (
                    <label className="flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 cursor-pointer select-none">
                      <input
                        id="pos-use-loyalty-checkbox"
                        type="checkbox"
                        checked={useLoyaltyPoints}
                        onChange={(e) => {
                          setUseLoyaltyPoints(e.target.checked);
                          if (e.target.checked) {
                            setLoyaltyPointsToUse(Math.floor(maxPointDiscount / POINT_VALUE));
                          } else {
                            setLoyaltyPointsToUse(0);
                          }
                        }}
                        className="w-3.5 h-3.5 accent-amber-500"
                      />
                      Puan Kullan
                    </label>
                  )}
                  <button
                    type="button"
                    id="pos-clear-customer-btn"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setUseLoyaltyPoints(false);
                      setLoyaltyPointsToUse(0);
                      setCustomerSearch("");
                    }}
                    className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="Müşteri seçimini temizle"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {useLoyaltyPoints && selectedCustomer.loyaltyPoints > 0 && (
                  <div className="w-full flex items-center gap-2 pt-1 border-t border-indigo-200/60 dark:border-indigo-800/60">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">Kullanılacak Puan:</span>
                    <input
                      id="pos-loyalty-points-input"
                      data-keepfocus="true"
                      type="number"
                      min="0"
                      max={Math.floor(maxPointDiscount / POINT_VALUE)}
                      value={loyaltyPointsToUse}
                      onChange={(e) => {
                        const maxPts = Math.floor(maxPointDiscount / POINT_VALUE);
                        const v = Math.max(0, Math.min(maxPts, parseInt(e.target.value, 10) || 0));
                        setLoyaltyPointsToUse(v);
                      }}
                      className="w-20 px-2 py-0.5 text-[11px] font-bold rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center"
                    />
                    <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      -{loyaltyDiscount.toFixed(2)} {currency}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="relative">
                <UserIcon className="absolute left-2.5 top-1.5 w-3.5 h-3.5 text-slate-400" />
                <input
                  id="pos-customer-search-input"
                  data-keepfocus="true"
                  type="text"
                  placeholder="Müşteri seç (veresiye / puan için ad veya telefon)..."
                  value={customerSearch}
                  onFocus={() => setShowCustomerDropdown(true)}
                  onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 180)}
                  onChange={(e) => {
                    setCustomerSearch(e.target.value);
                    setShowCustomerDropdown(true);
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 rounded-lg pl-8 pr-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                {showCustomerDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-48 overflow-y-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg divide-y divide-slate-100 dark:divide-slate-700">
                    {customers
                      .filter(c => !customerSearch.trim() || trIncludes(c.fullName, customerSearch) || c.phone.includes(customerSearch))
                      .slice(0, 15)
                      .map(c => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSelectedCustomer(c);
                            setCustomerSearch("");
                            setShowCustomerDropdown(false);
                            setUseLoyaltyPoints(false);
                            setLoyaltyPointsToUse(0);
                          }}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-indigo-50 dark:hover:bg-indigo-950/30 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 dark:text-slate-100 truncate">{c.fullName}</p>
                            <p className="text-[10px] text-slate-400">{c.phone}</p>
                          </div>
                          <div className="text-right shrink-0">
                            {c.balance > 0 && (
                              <p className="text-[10px] font-bold text-rose-600">Borç: {c.balance.toFixed(2)} {currency}</p>
                            )}
                            {c.loyaltyPoints > 0 && (
                              <p className="text-[10px] font-semibold text-amber-600">{c.loyaltyPoints} pts</p>
                            )}
                          </div>
                        </button>
                      ))}
                    {customers.filter(c => !customerSearch.trim() || trIncludes(c.fullName, customerSearch) || c.phone.includes(customerSearch)).length === 0 && (
                      <p className="px-3 py-2.5 text-[11px] text-slate-400 text-center">Kayıtlı müşteri bulunamadı.</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Ödeme butonları */}
          <div className="grid grid-cols-3 gap-1.5">
            <button id="pos-quick-cash-btn" onClick={() => handleQuickPay("Nakit")} disabled={cart.length === 0}
              className="py-2 text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-400 rounded-xl transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1">
              <Coins className="w-3.5 h-3.5" /> Hızlı Nakit
            </button>
            <button id="pos-quick-pos-btn" onClick={() => handleQuickPay("Kredi Kartı")} disabled={cart.length === 0}
              className="py-2 text-xs font-bold text-white bg-violet-500 hover:bg-violet-400 rounded-xl transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1">
              <CreditCard className="w-3.5 h-3.5" /> Hızlı POS
            </button>
            <button id="pos-pay-modal-btn" onClick={handlePayClick} disabled={cart.length === 0}
              className="py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1">
              <Receipt className="w-3.5 h-3.5" /> Ödeme Al
            </button>
          </div>

          {/* İndirim + Fiş Notu */}
          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="block text-[9px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">İndirim (%)</label>
              <input id="pos-general-discount-rate" type="number" min="0" max="100"
                value={generalDiscountRate || ""}
                onChange={(e) => { setGeneralDiscountRate(Math.min(100, Math.max(0, parseInt(e.target.value) || 0))); setGeneralDiscountAmount(0); }}
                placeholder="%0"
                className="w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs font-semibold rounded-lg p-1.5 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-[9px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">Sabit İndirim</label>
              <input id="pos-general-discount-amount" type="number" min="0"
                value={generalDiscountAmount || ""}
                onChange={(e) => { setGeneralDiscountAmount(Math.max(0, parseFloat(e.target.value) || 0)); setGeneralDiscountRate(0); }}
                placeholder="0.00"
                className="w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs font-semibold rounded-lg p-1.5 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-[9px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">Fiş Notu</label>
              <input id="pos-cart-note" type="text"
                value={cartNote}
                onChange={(e) => setCartNote(e.target.value)}
                placeholder="Paket sipariş vb."
                className="w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 text-xs rounded-lg p-1.5 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Temizle / İade / Askıya Al */}
          <div className="flex gap-1.5">
            <button id="pos-cancel-btn" onClick={clearCart} disabled={cart.length === 0}
              className="flex-1 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1 border border-slate-200 dark:border-slate-700">
              <RotateCcw className="w-3 h-3" /> Temizle
            </button>
            {onReturnSale && (
              <button id="pos-return-btn" onClick={() => setShowReturnModal(true)}
                className="flex-1 py-1.5 text-xs font-semibold text-white bg-rose-500 hover:bg-rose-600 rounded-lg transition cursor-pointer flex items-center justify-center gap-1">
                <RotateCcw className="w-3 h-3" /> İade
              </button>
            )}
            <button id="pos-hold-btn" onClick={handleHoldCart} disabled={cart.length === 0}
              className="flex-1 py-1.5 text-xs font-semibold text-white bg-amber-500 hover:bg-amber-600 rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1">
              <Bookmark className="w-3 h-3" /> Askıya Al
            </button>
          </div>
        </div>

        {/* ─── SEPET ÜRÜNLERİ — kalan alanı doldurur, çok üründe kaydırılır ─── */}
        <div className="flex-1 min-h-[7rem] overflow-y-auto px-3 pb-3 space-y-1.5 short:pb-1.5" id="cart-items-container">
          {cart.length > 0 ? (
            <div className="space-y-1.5">
              {cart.map((item) => (
                <div key={item.productId}
                  className="flex items-center gap-2 px-3 py-2.5 short:py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-400 dark:hover:border-blue-600 hover:shadow-sm transition">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white text-sm leading-tight truncate">{item.productName}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">{item.unitPrice.toFixed(2)} {currency}/{item.unit || "Adet"}</span>
                      {item.vatRate > 0 && <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">%{item.vatRate}</span>}
                    </div>
                  </div>
                  <div className="flex items-center border-2 border-blue-200 dark:border-blue-800 rounded-xl overflow-hidden bg-blue-50 dark:bg-blue-950/20 shrink-0">
                    <button onClick={() => updateQuantity(item.productId, isDecimalUnit(item.unit) ? -0.1 : -1)} className="p-1.5 px-2 hover:bg-blue-100 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-400 transition"><Minus className="w-3.5 h-3.5" /></button>
                    <span className="px-2 text-sm font-black text-blue-900 dark:text-blue-100 min-w-[2.5rem] text-center">{item.quantity}</span>
                    <button onClick={() => updateQuantity(item.productId, isDecimalUnit(item.unit) ? 0.1 : 1)} className="p-1.5 px-2 hover:bg-blue-100 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-400 transition"><Plus className="w-3.5 h-3.5" /></button>
                  </div>
                  <div className="relative w-14 shrink-0">
                    <input type="number" min="0" max="100" placeholder="%"
                      value={item.discountRate || ""}
                      onChange={(e) => updateLineDiscount(item.productId, parseInt(e.target.value) || 0)}
                      className="w-full text-center bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-lg p-2 text-xs font-bold border border-slate-200 dark:border-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <Tag className="w-3 h-3 text-amber-500 absolute right-1 top-2.5 pointer-events-none" />
                  </div>
                  <div className="text-right shrink-0 min-w-[64px]">
                    <p className="font-black text-slate-900 dark:text-white text-sm leading-tight">{item.totalPrice.toFixed(2)}</p>
                    <p className="text-[10px] font-semibold text-slate-400">{currency}</p>
                    {item.discountRate > 0 && <p className="text-[10px] text-amber-500 line-through">{(item.unitPrice * item.quantity).toFixed(2)}</p>}
                  </div>
                  <button onClick={() => deleteRow(item.productId)} className="p-1.5 text-rose-400 hover:text-white hover:bg-rose-500 rounded-lg transition cursor-pointer shrink-0">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 py-6 space-y-3">
              <ShoppingCart className="w-10 h-10 text-slate-300 dark:text-slate-600" />
              <div className="text-center">
                <p className="text-sm font-bold text-slate-500 dark:text-slate-400">Sepet Boş</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Barkod okutun veya sağ panelden ürün seçin</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* QUICK PRODUCTS & BROWSER (5 cols) */}
      <div className={`${posLayout === "mirrored" ? "md:col-span-5 md:order-1" : "md:col-span-5 md:order-2"} flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden min-h-[480px] shadow-sm ${isPosFullscreen ? "h-[calc(100vh-82px)]" : "h-[calc(100vh-146px)]"}`}>

        {/* Mode toggle bar */}
        <div className="flex items-center gap-2 p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 shrink-0">
          <div className="flex flex-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-1 gap-1">
            <button
              onClick={() => setRightMode("quick")}
              className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-bold py-2 rounded-lg transition cursor-pointer ${rightMode === "quick" ? "bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"}`}
            >
              <LayoutGrid className="w-4 h-4" /> Hızlı Butonlar
            </button>
            <button
              onClick={() => setRightMode("browse")}
              className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-bold py-2 rounded-lg transition cursor-pointer ${rightMode === "browse" ? "bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"}`}
            >
              <Search className="w-4 h-4" /> Ürün Ara
            </button>
          </div>
          <button
            onClick={() => {
              setConfigTabs(quickProductTabs.map(t => ({
                ...t,
                slots: Array.from({ length: 15 }, (_, i) => t.slots[i] ?? null)
              })));
              setConfigActiveTab(0);
              setEditingSlotIdx(null);
              setSlotSearchQuery("");
              setShowQuickConfig(true);
            }}
            className="p-2.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-xl transition cursor-pointer shrink-0"
            title="Hızlı Butonları Yapılandır"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {rightMode === "quick" ? (
          /* ─── HIZLI BUTON MODU ─── */
          (() => {
            // Aktif kanala göre görünecek sekmeler
            const visibleTabs = quickProductTabs.filter(t => !t.channel || t.channel === saleChannel);
            const safeActiveIdx = Math.min(activeQuickTab, Math.max(0, visibleTabs.length - 1));
            const activeTab = visibleTabs[safeActiveIdx];
            if (visibleTabs.length === 0) return (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-400 p-6">
                <LayoutGrid className="w-12 h-12 text-slate-200 dark:text-slate-700" />
                <p className="text-xs font-semibold text-center">
                  {saleChannel === "Yemek" ? "🍽️ Yemek kanalına atanmış hızlı sekme yok." : "🛒 Market kanalına atanmış hızlı sekme yok."}
                </p>
                <p className="text-[10px] text-slate-400 text-center">⚙️ butonundan sekme ekleyip kanal seçin.</p>
              </div>
            );
            return (
              <>
                <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-1 overflow-x-auto scrollbar-none shrink-0">
                  {visibleTabs.map((tab, idx) => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveQuickTab(idx)}
                      className={`text-[11px] font-bold px-3 py-1.5 rounded-full shrink-0 cursor-pointer transition ${safeActiveIdx === idx ? (saleChannel === "Yemek" ? "bg-orange-500 text-white shadow-xs" : "bg-blue-600 text-white shadow-xs") : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"}`}
                    >
                      {tab.name}
                    </button>
                  ))}
                </div>
                <div className="flex-1 overflow-y-auto p-3">
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 15 }, (_, i) => {
                      const productId = activeTab?.slots[i] ?? null;
                      const product = productId ? products.find(p => p.id === productId) : null;
                      const isCritical = product && product.currentStock <= product.minStock;
                      return (
                        <button
                          key={i}
                          onClick={() => { if (product) { addToCart(product, parseQuantity(pendingQty, product.unit) || 1); setPendingQty("1"); } }}
                          disabled={!product}
                          className={`relative flex flex-col rounded-xl border text-left transition overflow-hidden ${
                            product
                              ? "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-blue-400 cursor-pointer group shadow-xs hover:shadow-md"
                              : "bg-slate-50 dark:bg-slate-800/40 border-dashed border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-50 min-h-[80px]"
                          }`}
                        >
                          {product ? (
                            <>
                              {isCritical && (
                                <span className="absolute top-1.5 right-1.5 z-10 w-2 h-2 bg-rose-500 rounded-full animate-ping" />
                              )}
                              {/* Resim alanı — sadece resim varsa göster */}
                              {product.imageUrl && (
                                <div className="w-full h-16 bg-slate-50 dark:bg-slate-700/60 flex items-center justify-center overflow-hidden shrink-0">
                                  <img
                                    src={product.imageUrl}
                                    alt={product.name}
                                    className="max-w-full max-h-full object-contain group-hover:scale-105 transition-transform duration-200"
                                  />
                                </div>
                              )}
                              {/* İsim + fiyat */}
                              <div className="p-2 flex flex-col gap-1">
                                <p className="text-[10px] font-bold text-slate-800 dark:text-slate-100 line-clamp-2 leading-tight">
                                  {product.name}
                                </p>
                                <div className="flex items-center justify-between gap-1 mt-0.5">
                                  <span className="text-[9px] text-slate-400 dark:text-slate-500 truncate">{product.currentStock} {product.unit}</span>
                                  <span className="text-[10px] font-extrabold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition shrink-0">
                                    {product.salePrice.toFixed(2)} {currency}
                                  </span>
                                </div>
                              </div>
                            </>
                          ) : (
                            <div className="flex-1 flex items-center justify-center text-slate-300 dark:text-slate-600 text-lg min-h-[80px]">
                              +
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            );
          })()
        ) : (
          /* ─── ÜRÜN ARA MODU ─── */
          <div className="flex flex-col flex-1 overflow-hidden p-3 gap-2">
            <div className="relative">
              <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
              <input
                id="pos-right-search-input"
                data-keepfocus="true"
                type="text"
                placeholder="Hızlı Ürün Ara (Ad veya Barkod)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-950 dark:text-slate-100 rounded-xl pl-10 pr-3 py-2 text-xs border border-slate-200 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none shrink-0" id="pos-category-scroll">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`text-[11px] font-bold px-3 py-1.5 rounded-full transition shrink-0 cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-blue-600 text-white shadow-xs"
                      : "bg-white hover:bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto pr-0.5" id="fast-products-grid">
              {filteredProducts.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {filteredProducts.map((p) => {
                    const isCritical = p.currentStock <= p.minStock;
                    return (
                      <button
                        key={p.id}
                        id={`fast-add-${p.id}`}
                        onClick={() => { addToCart(p, parseQuantity(pendingQty, p.unit) || 1); setPendingQty("1"); }}
                        className="flex flex-col justify-between text-left p-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-blue-50/50 dark:hover:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 hover:border-blue-300 dark:hover:border-blue-900 transition shadow-xs hover:shadow-md cursor-pointer group h-28 relative overflow-hidden"
                      >
                        {p.imageUrl && (
                          <img src={p.imageUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-10 group-hover:opacity-20 transition-opacity" />
                        )}
                        <div className="relative">
                          <div className="flex justify-between items-start gap-1">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 group-hover:text-blue-500 truncate">
                              {p.brand || p.category}
                            </span>
                            {isCritical && (
                              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping absolute right-2 top-2" title="Kritik Stok!" />
                            )}
                          </div>
                          <p className="font-bold text-slate-800 dark:text-slate-100 text-xs leading-tight mt-1 line-clamp-2">{p.name}</p>
                        </div>
                        <div className="flex items-end justify-between mt-2 relative">
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">Stok: {p.currentStock} {p.unit}</span>
                          <span className="font-extrabold text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-lg group-hover:bg-blue-600 group-hover:text-white transition">
                            {p.salePrice.toFixed(2)} {currency}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center text-slate-400 dark:text-slate-500 text-xs py-12">
                  Kriterlere uygun ürün bulunamadı.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Dokunmatik son ürün numpad — her iki modda da görünür */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 shrink-0">
          <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1 mb-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Son Ürün Miktar Düzeltici
          </p>
          <div className="grid grid-cols-4 gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
            {["+1", "+5", "+10", "+50"].map((val) => (
              <button
                key={val}
                onClick={() => {
                  if (cart.length > 0) {
                    const lastItem = cart[cart.length - 1];
                    const step = isDecimalUnit(lastItem.unit) ? Number(val) * 0.1 : parseInt(val, 10);
                    updateQuantity(lastItem.productId, step);
                    playBeep();
                  } else {
                    void appAlert("Önce sepete ürün ekleyin!");
                  }
                }}
                className="py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition text-center cursor-pointer text-[11px]"
              >
                Son {val}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ─── HIZLI BUTON YAPILANDIRMA MODALİ ─── */}
      {showQuickConfig && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">

            {/* Başlık */}
            <div className="bg-slate-900 dark:bg-slate-800 text-white p-4 rounded-t-2xl flex justify-between items-center shrink-0">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-400" />
                Hızlı Ürün Butonlarını Yapılandır
              </h3>
              <button
                onClick={() => { setShowQuickConfig(false); setEditingSlotIdx(null); setSlotSearchQuery(""); }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sekme yönetimi */}
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 flex-wrap shrink-0">
              {configTabs.map((tab, idx) => (
                <button
                  key={tab.id}
                  onClick={() => { setConfigActiveTab(idx); setEditingSlotIdx(null); setSlotSearchQuery(""); }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer transition ${configActiveTab === idx ? "bg-blue-600 text-white shadow-xs" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"}`}
                >
                  {tab.name}
                </button>
              ))}
              {configTabs.length < 10 && (
                <button
                  onClick={() => {
                    const newTab: QuickProductTab = {
                      id: newId("tab"),
                      name: `Sekme ${configTabs.length + 1}`,
                      slots: Array(15).fill(null) as (string | null)[]
                    };
                    setConfigTabs(prev => [...prev, newTab]);
                    setConfigActiveTab(configTabs.length);
                    setEditingSlotIdx(null);
                    setSlotSearchQuery("");
                  }}
                  className="text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-200 transition flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Sekme Ekle
                </button>
              )}
              <span className="text-[10px] text-slate-400 ml-auto">{configTabs.length}/10 sekme</span>
            </div>

            {/* Aktif sekme içeriği */}
            {configTabs.length > 0 && configTabs[configActiveTab] ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Sekme adı + sil butonu */}
                <div className="flex items-end gap-2">
                  <div className="flex-1 space-y-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">Sekme Adı</label>
                      <input
                        value={configTabs[configActiveTab].name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfigTabs(prev => prev.map((t, i) => i === configActiveTab ? { ...t, name: val } : t));
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400"
                        placeholder="Örn: Meşrubat, Atıştırmalık, Özel"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-1">Satış Kanalı</label>
                      <div className="flex gap-1">
                        {(["Her İkisi", "Market", "Yemek"] as const).map(ch => {
                          const val = ch === "Her İkisi" ? undefined : ch;
                          const isActive = configTabs[configActiveTab].channel === val;
                          return (
                            <button
                              key={ch}
                              type="button"
                              onClick={() => setConfigTabs(prev => prev.map((t, i) => i === configActiveTab ? { ...t, channel: val } : t))}
                              className={`flex-1 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${isActive ? (ch === "Yemek" ? "bg-orange-500 text-white" : ch === "Market" ? "bg-indigo-600 text-white" : "bg-slate-600 text-white") : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-600"}`}
                            >
                              {ch === "Market" ? "🛒 Market" : ch === "Yemek" ? "🍽️ Yemek" : "🔀 Her İkisi"}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setConfigTabs(prev => prev.filter((_, i) => i !== configActiveTab));
                      setConfigActiveTab(Math.max(0, configActiveTab - 1));
                      setEditingSlotIdx(null);
                      setSlotSearchQuery("");
                    }}
                    className="px-3 py-2 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 rounded-xl text-xs font-bold cursor-pointer transition shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* 15 slot ızgara */}
                <div>
                  <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">
                    Ürün Slotları — Boş slota tıklayarak ürün atayın (max 15)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {Array.from({ length: 15 }, (_, i) => {
                      const slotProductId = configTabs[configActiveTab]?.slots[i] ?? null;
                      const slotProduct = slotProductId ? products.find(p => p.id === slotProductId) : null;
                      const isEditing = editingSlotIdx === i;
                      return (
                        <div
                          key={i}
                          className={`relative rounded-xl border p-2.5 min-h-[76px] flex flex-col transition overflow-hidden ${isEditing ? "border-blue-400 bg-blue-50 dark:bg-blue-950/20 ring-1 ring-blue-400" : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50"}`}
                        >
                          {slotProduct?.imageUrl && (
                            <img
                              src={slotProduct.imageUrl}
                              alt=""
                              className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none"
                            />
                          )}
                          <div className="relative flex items-center justify-between mb-1">
                            <span className="text-[9px] font-bold text-slate-400 uppercase">Slot {i + 1}</span>
                            {slotProduct && (
                              <button
                                onClick={() => {
                                  setConfigTabs(prev => prev.map((t, ti) => {
                                    if (ti !== configActiveTab) return t;
                                    const ns = Array.from({ length: 15 }, (_, si) => t.slots[si] ?? null) as (string | null)[];
                                    ns[i] = null;
                                    return { ...t, slots: ns };
                                  }));
                                  if (editingSlotIdx === i) { setEditingSlotIdx(null); setSlotSearchQuery(""); }
                                }}
                                className="text-rose-400 hover:text-rose-600 cursor-pointer"
                                title="Slotu Temizle"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                          {slotProduct ? (
                            <div
                              className="flex-1 cursor-pointer relative"
                              onClick={() => { setEditingSlotIdx(i); setSlotSearchQuery(""); }}
                            >
                              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 line-clamp-2 leading-tight">{slotProduct.name}</p>
                              <p className="text-[10px] text-blue-600 dark:text-blue-400 font-bold mt-0.5">{slotProduct.salePrice.toFixed(2)} {currency}</p>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setEditingSlotIdx(i); setSlotSearchQuery(""); }}
                              className="flex-1 flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-blue-500 text-xs cursor-pointer relative"
                            >
                              + Ürün Ata
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Seçili slot için ürün arama paneli */}
                {editingSlotIdx !== null && (
                  <div className="border border-blue-200 dark:border-blue-900/40 rounded-xl p-3 bg-blue-50/50 dark:bg-blue-950/10 space-y-2">
                    <p className="text-[10px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                      Slot {editingSlotIdx + 1} için ürün seçin
                    </p>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                      <input
                        autoFocus
                        type="text"
                        value={slotSearchQuery}
                        onChange={(e) => setSlotSearchQuery(e.target.value)}
                        placeholder="Ürün adı veya barkod ile ara... (min 2 karakter)"
                        className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400"
                      />
                    </div>
                    {slotSearchQuery.length >= 2 ? (
                      <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 divide-y divide-slate-100 dark:divide-slate-700">
                        {products
                          .filter(p =>
                            trIncludes(p.name, slotSearchQuery) ||
                            p.barcode.includes(slotSearchQuery)
                          )
                          .slice(0, 20)
                          .map(p => (
                            <button
                              key={p.id}
                              onClick={() => {
                                const idx = editingSlotIdx;
                                setConfigTabs(prev => prev.map((t, ti) => {
                                  if (ti !== configActiveTab) return t;
                                  const ns = Array.from({ length: 15 }, (_, si) => t.slots[si] ?? null) as (string | null)[];
                                  ns[idx] = p.id;
                                  return { ...t, slots: ns };
                                }));
                                setEditingSlotIdx(null);
                                setSlotSearchQuery("");
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition text-xs cursor-pointer"
                            >
                              <span className="font-bold text-slate-800 dark:text-slate-100">{p.name}</span>
                              <span className="ml-2 text-blue-600 dark:text-blue-400 font-bold">{p.salePrice.toFixed(2)} {currency}</span>
                              <span className="ml-2 text-slate-400 text-[10px]">Stok: {p.currentStock}</span>
                            </button>
                          ))
                        }
                        {products.filter(p =>
                          trIncludes(p.name, slotSearchQuery) ||
                          p.barcode.includes(slotSearchQuery)
                        ).length === 0 && (
                          <p className="text-center text-slate-400 text-xs py-4">Ürün bulunamadı.</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-400 text-center py-2">En az 2 karakter girin...</p>
                    )}
                    <button
                      onClick={() => { setEditingSlotIdx(null); setSlotSearchQuery(""); }}
                      className="text-[10px] text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      ✕ Aramayı kapat
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-slate-400">
                <div className="text-center">
                  <p className="text-sm font-bold text-slate-500 dark:text-slate-400">Henüz sekme yok</p>
                  <p className="text-xs mt-1 text-slate-400">"Sekme Ekle" butonuna tıklayın.</p>
                </div>
              </div>
            )}

            {/* Modal alt çubuk */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-slate-50 dark:bg-slate-900/50 rounded-b-2xl">
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                {configTabs.reduce((acc, t) => acc + t.slots.filter(Boolean).length, 0)} ürün atanmış · {configTabs.length} sekme
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => { setShowQuickConfig(false); setEditingSlotIdx(null); setSlotSearchQuery(""); }}
                  className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-200 transition"
                >
                  İptal
                </button>
                <button
                  onClick={() => {
                    onUpdateQuickTabs(configTabs);
                    setActiveQuickTab(Math.min(activeQuickTab, Math.max(0, configTabs.length - 1)));
                    setShowQuickConfig(false);
                    setEditingSlotIdx(null);
                    setSlotSearchQuery("");
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer transition shadow-xs"
                >
                  Kaydet & Kapat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL PAYMENT MODAL */}
      {showPaymentModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-lg w-full overflow-hidden" id="payment-modal">
            <div className="bg-blue-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-2">
                <Receipt className="w-5 h-5" />
                Ödeme Detayları
              </h3>
              <button
                onClick={() => setShowPaymentModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Grand total indicator */}
              <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-xl border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">Tahsil Edilecek Tutar:</span>
                <span className="text-2xl font-black text-blue-600 dark:text-blue-400">
                  {grandTotal.toFixed(2)} {currency}
                </span>
              </div>

              {/* Müşteri seçici (modal içinde) */}
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                  Müşteri (Veresiye ve Sadakat Puanı için)
                </label>
                <select
                  id="payment-customer-select"
                  value={selectedCustomer?.id ?? ""}
                  onChange={(e) => {
                    const cust = customers.find(c => c.id === e.target.value) ?? null;
                    setSelectedCustomer(cust);
                    setUseLoyaltyPoints(false);
                    setLoyaltyPointsToUse(0);
                    if (!cust && paymentMethod === "Veresiye") {
                      setPaymentMethod("Nakit");
                    }
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                >
                  <option value="">— Müşteri Seçilmedi (Perakende) —</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.phone}){c.balance > 0 ? ` · Borç: ${c.balance.toFixed(2)} ${currency}` : ""}{c.loyaltyPoints > 0 ? ` · ${c.loyaltyPoints} pts` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Payment selection buttons */}
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-2">
                  Ödeme Yöntemi
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Nakit", "Kredi Kartı", "Banka Kartı", "Havale", "Veresiye", "Karma"] as PaymentMethod[]).map((method) => {
                    const isSelected = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        onClick={() => {
                          setPaymentMethod(method);
                          if (method === "Veresiye" && !selectedCustomer) {
                            void appAlert("Veresiye ödeme için lütfen bir müşteri seçin.");
                            setPaymentMethod("Nakit");
                          }
                        }}
                        className={`py-3 px-2 rounded-xl text-xs font-bold transition border cursor-pointer ${
                          isSelected
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700"
                        }`}
                      >
                        {method}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Dynamic context panels */}
              {paymentMethod === "Nakit" && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                      Alınan Nakit Para ({currency})
                    </label>
                    <input
                      id="payment-cash-received"
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={cashReceived}
                      onKeyDown={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const v = e.target.value.replace(",", ".");
                        if (/^\d*\.?\d*$/.test(v)) setCashReceived(v);
                      }}
                      placeholder={`0.00 ${currency}`}
                      className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-3 font-bold text-lg border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  {/* Fast change calculators */}
                  <div className="flex gap-2">
                    {[50, 100, 200, 500].map((val) => (
                      <button
                        key={val}
                        onClick={() => setCashReceived(val.toString())}
                        className="flex-1 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold rounded-lg transition cursor-pointer"
                      >
                        {val} {currency}
                      </button>
                    ))}
                  </div>

                  {parseFloat(cashReceived) > grandTotal && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-400 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/30 flex justify-between items-center text-sm font-bold">
                      <span>Para Üstü:</span>
                      <span className="text-base font-black">
                        {(parseFloat(cashReceived) - grandTotal).toFixed(2)} {currency}
                      </span>
                    </div>
                  )}
                  {cashReceived.trim() !== "" && (parseFloat(cashReceived) || 0) < grandTotal && (
                    <div className="bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300 p-3 rounded-xl border border-amber-200 dark:border-amber-800/40 flex justify-between items-center text-xs font-bold">
                      <span>Eksik Tutar:</span>
                      <span className="text-sm font-black">
                        {(grandTotal - (parseFloat(cashReceived) || 0)).toFixed(2)} {currency}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod === "Veresiye" && selectedCustomer && (() => {
                const newDebt = selectedCustomer.balance + grandTotal;
                const limit = selectedCustomer.creditLimit;
                const overLimit = limit && limit > 0 && newDebt > limit;
                return (
                  <div className={`p-3.5 border rounded-xl space-y-1 ${overLimit ? "bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800/40" : "bg-rose-50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-400 border-rose-100 dark:border-rose-900/30"}`}>
                    <p className="font-bold text-xs">Veresiye Kaydı:</p>
                    <p className="text-xs">
                      Bu satış tutarı doğrudan <strong className="font-bold">{selectedCustomer.fullName}</strong> hesabına borç olarak kaydedilecektir.
                    </p>
                    <p className="text-xs mt-1.5 font-semibold">
                      Güncel Borcu: {selectedCustomer.balance.toFixed(2)} {currency} | Yeni Borcu: {newDebt.toFixed(2)} {currency}
                      {limit && limit > 0 && <span className="ml-2">| Limit: {limit.toFixed(2)} {currency}</span>}
                    </p>
                    {overLimit && (
                      <p className="text-xs font-bold text-amber-700 dark:text-amber-400 mt-1">
                        ⚠️ Veresiye limiti aşılıyor! Limit: {limit!.toFixed(2)} {currency}, Aşım: {(newDebt - limit!).toFixed(2)} {currency}
                      </p>
                    )}
                  </div>
                );
              })()}

              {paymentMethod === "Karma" && (
                <div className="space-y-3 border border-slate-100 dark:border-slate-800 p-4 rounded-xl bg-slate-50/50 dark:bg-slate-900/50">
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Karma / Parçalı Ödeme Dağılımı</p>
                  {karmaSplits.map((split, idx) => (
                    <div key={idx} className="flex gap-2 items-end">
                      <div className="flex-1">
                        {idx === 0 && <label className="block text-[10px] font-bold text-slate-500 mb-1">Yöntem</label>}
                        <select
                          value={split.method}
                          onChange={(e) => {
                            const val = e.target.value as Exclude<PaymentMethod, "Karma">;
                            setKarmaSplits(prev => prev.map((s, i) => i === idx ? { ...s, method: val } : s));
                          }}
                          className="w-full bg-white dark:bg-slate-800 p-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700"
                        >
                          {KARMA_METHODS.filter(m => m === split.method || !karmaSplits.some((s, i) => i !== idx && s.method === m)).map(m => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex-1">
                        {idx === 0 && <label className="block text-[10px] font-bold text-slate-500 mb-1">Tutar ({currency})</label>}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={split.amount}
                          onKeyDown={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = e.target.value.replace(",", ".");
                            if (/^\d*\.?\d*$/.test(v)) {
                              setKarmaSplits(prev => prev.map((s, i) => i === idx ? { ...s, amount: v } : s));
                            }
                          }}
                          autoFocus={idx === 0}
                          className="w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 p-2 text-sm font-semibold rounded-lg border-2 border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-400"
                        />
                      </div>
                      {karmaSplits.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setKarmaSplits(prev => prev.filter((_, i) => i !== idx))}
                          className="mb-0.5 p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg transition cursor-pointer"
                          title="Kaldır"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {/* Kalan tutar göstergesi */}
                  {(() => {
                    const allocated = karmaSplits.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0);
                    const remaining = parseFloat((grandTotal - allocated).toFixed(2));
                    const done = Math.abs(remaining) < 0.01;
                    return (
                      <div className={`text-[11px] font-bold px-1 ${done ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500 dark:text-rose-400"}`}>
                        {done ? "✓ Tam dağıtıldı" : `Kalan: ${remaining.toFixed(2)} ${currency}`}
                      </div>
                    );
                  })()}
                  {karmaSplits.length < KARMA_METHODS.length && (
                    <button
                      type="button"
                      onClick={() => {
                        const used = karmaSplits.map(s => s.method);
                        const next = KARMA_METHODS.find(m => !used.includes(m));
                        if (!next) return;
                        const allocated = karmaSplits.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0);
                        const remaining = Math.max(0, grandTotal - allocated);
                        setKarmaSplits(prev => [...prev, { method: next, amount: remaining.toFixed(2) }]);
                      }}
                      className="text-[11px] text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Yöntem Ekle
                    </button>
                  )}
                  <div className="text-[10px] text-slate-400">
                    * Toplam tam olarak {grandTotal.toFixed(2)} {currency} olmalıdır.
                  </div>
                </div>
              )}

              {/* Komisyon Bilgisi */}
              {(paymentMethod === "Kredi Kartı" || paymentMethod === "Banka Kartı" || paymentMethod === "Havale") && (() => {
                const komRate = paymentMethod === "Kredi Kartı" ? posKomisyonKrediKarti : paymentMethod === "Banka Kartı" ? posKomisyonBankaKarti : posKomisyonHavale;
                const komAmount = grandTotal * komRate / 100;
                if (komRate <= 0) return null;
                return (
                  <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-400 flex justify-between items-center">
                    <span>Banka Komisyonu (%{komRate})</span>
                    <span className="font-bold">-{komAmount.toFixed(2)} {currency}</span>
                  </div>
                );
              })()}

              {/* Kanal bilgisi */}
              {saleChannel === "Yemek" && (
                <div className="bg-orange-50 dark:bg-orange-950/20 border border-orange-100 dark:border-orange-900/30 rounded-xl px-3 py-2 text-xs text-orange-700 dark:text-orange-400 font-semibold flex items-center gap-1.5">
                  <span>🍽️</span> Bu satış <strong>Yemek Kanalı</strong>'ndan kaydedilecek
                </div>
              )}

              {/* Action trigger */}
              <div className="flex gap-2.5 pt-2">
                <button
                  onClick={() => setShowPaymentModal(false)}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold rounded-xl text-xs transition cursor-pointer"
                >
                  İptal
                </button>
                {paymentMethod === "Karma" ? (
                  <button
                    onClick={handleKarmaSubmit}
                    className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition cursor-pointer"
                  >
                    Karma Ödemeyi Tamamla
                  </button>
                ) : (
                  <button
                    onClick={() => finalizeSale(paymentMethod)}
                    className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition cursor-pointer"
                  >
                    Ödemeyi Al ve Fiş Bas
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COMPLETED RECEIPT MODAL */}
      {showInvoiceModal && lastCompletedSale && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="receipt-modal">
            <div className="bg-slate-950 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Receipt className="w-4.5 h-4.5 text-emerald-400" />
                Fiş Yazdır / Bilgi Fişi
              </h3>
              <button
                onClick={() => setShowInvoiceModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Simulated thermal receipt paper */}
            <div className="p-5 overflow-y-auto max-h-[70vh]">
              <div className="bg-amber-50/40 dark:bg-slate-950 p-4 rounded-xl border border-amber-100/60 dark:border-slate-800 font-mono text-slate-850 dark:text-slate-300 text-[11px] leading-relaxed space-y-4" id="thermal-receipt-paper">
                <div className="text-center space-y-1">
                  <h4 className="font-bold text-xs uppercase tracking-wide">{receiptHeader || storeName}</h4>
                  <p className="text-[10px]">{storeAddress}</p>
                  <p className="text-[10px]">TEL: {storePhone}</p>
                </div>

                <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 space-y-0.5 text-[10px]">
                  <p>Tarih: {new Date(lastCompletedSale.date).toLocaleDateString("tr-TR")} Saat: {new Date(lastCompletedSale.date).toLocaleTimeString("tr-TR")}</p>
                  <p>Fiş No: <strong className="font-bold">{lastCompletedSale.invoiceNo}</strong></p>
                  <p>Kasiyer: {lastCompletedSale.cashierName}</p>
                  {lastCompletedSale.customerName && <p>Müşteri: {lastCompletedSale.customerName}</p>}
                </div>

                {/* Items columns */}
                <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2">
                  <div className="flex justify-between font-bold text-[10px] mb-1">
                    <span>Ürün Adı x Adet</span>
                    <span>Toplam ({currency})</span>
                  </div>
                  <div className="space-y-1.5">
                    {lastCompletedSale.details.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-[10px]">
                        <span className="truncate max-w-[180px]">
                          {item.productName} <br />
                          <span className="text-[9px] text-slate-500">
                            {item.quantity} {item.unit || "Adet"} x {item.unitPrice.toFixed(2)} %{item.vatRate}
                            {item.discountRate > 0 ? ` (S.İnd %${item.discountRate})` : ""}
                          </span>
                        </span>
                        <span>{item.totalPrice.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pricing totals */}
                <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 space-y-1">
                  <div className="flex justify-between">
                    <span>ARA TOPLAM:</span>
                    <span>{lastCompletedSale.subTotal.toFixed(2)}</span>
                  </div>
                  {lastCompletedSale.discountTotal > 0 && (
                    <div className="flex justify-between text-amber-600 font-bold">
                      <span>TOPLAM İNDİRİM:</span>
                      <span>-{lastCompletedSale.discountTotal.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>HESAPLANAN KDV:</span>
                    <span>{lastCompletedSale.vatTotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-xs font-black border-t border-double border-slate-400 pt-1">
                    <span>GENEL TOPLAM:</span>
                    <span>{lastCompletedSale.grandTotal.toFixed(2)} {currency}</span>
                  </div>
                  <div className="flex justify-between font-semibold pt-1">
                    <span>ÖDEME TÜRÜ:</span>
                    <span className="uppercase">{lastCompletedSale.paymentMethod}</span>
                  </div>
                  {lastCompletedSale.karmaDetails && (
                    <div className="pl-2 text-[9px] text-slate-400">
                      {lastCompletedSale.karmaDetails.map((k, kIdx) => (
                        <div key={kIdx}>- {k.method}: {k.amount.toFixed(2)} {currency}</div>
                      ))}
                    </div>
                  )}
                  {lastCompletedSale.loyaltyPointsUsed && lastCompletedSale.loyaltyPointsUsed > 0 && (
                    <div className="flex justify-between text-[9px] text-emerald-600 font-semibold">
                      <span>KULLANILAN PUAN:</span>
                      <span>{lastCompletedSale.loyaltyPointsUsed} Pts (-{(lastCompletedSale.loyaltyPointsUsed * 0.01).toFixed(2)} {currency})</span>
                    </div>
                  )}
                  {lastCompletedSale.customerId && (
                    <div className="flex justify-between text-[9px] text-amber-600 font-semibold">
                      <span>KAZANILAN PUAN:</span>
                      <span>+{lastCompletedSale.pointsEarned ?? Math.floor(lastCompletedSale.grandTotal * 0.05)} Pts</span>
                    </div>
                  )}
                  {lastCompletedSale.note && (
                    <p className="text-[9px] text-slate-400 italic">Not: {lastCompletedSale.note}</p>
                  )}
                </div>

                <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 text-center text-[10px] space-y-1">
                  <p className="font-bold">✓ BİLGİ FİŞİDİR - MALİ GEÇERLİLİĞİ YOKTUR</p>
                  <p>{receiptFooter || "Yine bekleriz, iyi günler dileriz."}</p>
                </div>
              </div>

              {/* Printing controls */}
              <div className="grid grid-cols-2 gap-2 mt-4">
                <button
                  onClick={() => {
                    playBeep();
                    window.print();
                  }}
                  className="py-2.5 bg-slate-900 hover:bg-slate-850 text-white font-semibold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  Yazıcıya Gönder
                </button>
                <button
                  onClick={() => {
                    // Sepet fiş gösterilmeden önce temizlendiği için müşteri fişten çözülür
                    const saleCustomer = lastCompletedSale.customerId
                      ? customers.find(c => c.id === lastCompletedSale.customerId)
                      : null;
                    const email = saleCustomer?.email;
                    if (email) {
                      void appAlert(`Fiş müşteriye gönderilecek e-posta adresi: ${email}\n\n(Bu uygulama offline çalışmaktadır. E-posta gönderimi için internet bağlantısı gerekmektedir.)`);
                    } else {
                      void appAlert("E-posta göndermek için önce müşteri seçin veya müşteri kartında e-posta adresi tanımlayın.");
                    }
                  }}
                  className="py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Mail className="w-4 h-4" />
                  E-Posta Bilgisi
                </button>
              </div>

              <button
                onClick={() => setShowInvoiceModal(false)}
                className="w-full mt-2 py-2 text-xs font-medium text-slate-400 hover:text-slate-600 text-center"
              >
                Kapat (Yeni Satışa Dön)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ASKIYA ALINAN FİŞLER — POS düzeni içinde alt çubuk */}
      {heldCarts.length > 0 && (
        <div className="md:col-span-12 bg-amber-50 dark:bg-amber-950/90 border border-amber-400 dark:border-amber-600 rounded-xl px-4 py-2 flex items-center gap-2.5 flex-wrap shadow-sm">
          <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 shrink-0">
            ⏸ Askıdaki Fişler:
          </span>
          {heldCarts.map((h) => (
            <div key={h.id} className="inline-flex items-center rounded-lg overflow-hidden shadow-xs">
              <button
                id={`restore-held-${h.id}`}
                onClick={() => void handleRestoreCart(h.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs cursor-pointer transition"
                title="Tıkla → Fişi Geri Yükle"
              >
                🧾 {h.timestamp} · {h.cart.length} ürün
              </button>
              <button
                type="button"
                id={`discard-held-${h.id}`}
                onClick={() => void handleDiscardHeldCart(h.id)}
                className="px-2 py-1.5 bg-amber-600 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer transition"
                title="Askıdaki fişi sil"
                aria-label="Askıdaki fişi sil"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* RETURN / İADE MODAL */}
      {showReturnModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="bg-rose-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <RotateCcw className="w-4.5 h-4.5" />
                Satış İadesi
              </h3>
              <button onClick={() => { setShowReturnModal(false); setReturnSearch(""); }} className="text-white/70 hover:text-white text-lg leading-none cursor-pointer">✕</button>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                placeholder="Fiş no veya ürün adı ile ara..."
                value={returnSearch}
                onChange={(e) => setReturnSearch(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5 text-xs font-semibold outline-none"
                autoFocus
              />
              <div className="overflow-y-auto max-h-96 space-y-2">
                {sales
                  .filter((s) => {
                    if (s.isReturned) return false;
                    // Kısmi iadesi olan fişler tam iade listesinde gösterilmez
                    if (sales.some(r => r.originalSaleId === s.id && r.returnKind === "Kısmi")) return false;
                    if (!returnSearch) return true;
                    return trIncludes(s.invoiceNo, returnSearch) || s.details.some((d) => trIncludes(d.productName, returnSearch));
                  })
                  .slice(0, 20)
                  .map((s) => (
                    <div key={s.id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex-1 min-w-0 pr-3">
                        <p className="font-bold text-xs text-slate-800 dark:text-slate-200">{s.invoiceNo}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(s.date).toLocaleString("tr-TR")} · {s.cashierName} · {s.paymentMethod}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate">{s.details.map((d) => d.productName).join(", ")}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-bold text-sm text-slate-800 dark:text-white">{s.grandTotal.toFixed(2)} {currency}</p>
                        <button
                          onClick={async () => {
                            if (await appConfirm(`"${s.invoiceNo}" fişini iade etmek istediğinize emin misiniz?\n\nTutar: ${s.grandTotal.toFixed(2)} ${currency}`)) {
                              // Sonuç bildirimi App tarafında verilir (hata durumunda "tamamlandı" denmesin)
                              onReturnSale?.(s.id);
                              setShowReturnModal(false);
                              setReturnSearch("");
                            }
                          }}
                          className="mt-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] rounded-lg cursor-pointer"
                        >
                          İade Et
                        </button>
                      </div>
                    </div>
                  ))}
                {sales.filter((s) =>
                  !s.isReturned &&
                  !sales.some(r => r.originalSaleId === s.id && r.returnKind === "Kısmi") &&
                  (returnSearch ? trIncludes(s.invoiceNo, returnSearch) || s.details.some(d => trIncludes(d.productName, returnSearch)) : true)
                ).length === 0 && (
                  <p className="text-center text-slate-400 text-xs py-8">İade edilecek satış bulunamadı.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
