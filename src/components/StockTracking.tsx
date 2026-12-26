/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState } from "react";
import {
  Package,
  ArrowUpRight,
  AlertTriangle,
  History,
  TrendingDown,
  DollarSign,
  PlusCircle,
  X,
  Calendar,
  Search
} from "lucide-react";
import { Product, StockMovement, StockMovementType } from "../types";
import { trIncludes } from "../utils/turkish";
import { businessDate } from "../utils/date";
import { newId } from "../utils/id";
import { parseQuantity, quantityStep } from "../utils/quantity";
import { isParseError, parseNonNegative, parseTrNumber } from "../utils/forms";
import { appAlert } from "../ui/dialogs";

interface StockTrackingProps {
  products: Product[];
  movements: StockMovement[];
  currency: string;
  activeUserFullName: string;
  onAddMovement: (mov: StockMovement) => boolean | Promise<boolean>;
}

export default function StockTracking({
  products,
  movements,
  currency,
  activeUserFullName,
  onAddMovement
}: StockTrackingProps) {
  // Movement form modal
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [movementType, setMovementType] = useState<StockMovementType>("Giriş");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");

  // Search & Filters for stock movements log
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<string>("Tümü");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterUser, setFilterUser] = useState("Tümü");
  const [listPage, setListPage] = useState(1);
  const LIST_PAGE_SIZE = 50;

  const uniqueUsers = Array.from(new Set(movements.map(m => m.user).filter(Boolean)));

  // Calculations
  const totalStockItems = products.reduce((acc, p) => acc + p.currentStock, 0);
  const totalStockValueCost = products.reduce((acc, p) => acc + p.currentStock * p.purchasePrice, 0);
  const totalStockValueSale = products.reduce((acc, p) => acc + p.currentStock * p.salePrice, 0);
  const potentialProfit = totalStockValueSale - totalStockValueCost;

  const criticalStockItems = products.filter((p) => p.currentStock <= p.minStock);

  // Filtered movements log
  const filteredMovements = movements.filter((m) => {
    const matchesSearch = trIncludes(m.productName, searchQuery) || m.productId.includes(searchQuery);
    const matchesType = filterType === "Tümü" || m.type === filterType;
    const movDate = businessDate(m.date);
    const matchesDateFrom = !filterDateFrom || movDate >= filterDateFrom;
    const matchesDateTo = !filterDateTo || movDate <= filterDateTo;
    const matchesUser = filterUser === "Tümü" || m.user === filterUser;
    return matchesSearch && matchesType && matchesDateFrom && matchesDateTo && matchesUser;
  });

  const listPageCount = Math.max(1, Math.ceil(filteredMovements.length / LIST_PAGE_SIZE));
  const safeListPage = Math.min(listPage, listPageCount);
  const pagedMovements = filteredMovements.slice((safeListPage - 1) * LIST_PAGE_SIZE, safeListPage * LIST_PAGE_SIZE);

  // Handle Add Stock Movement Form
  const handleAddMovementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId || !quantity || !price) {
      void appAlert("Lütfen zorunlu alanları doldurun!");
      return;
    }

    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) return;

    const priceParsed = parseNonNegative(price, "Birim fiyat");
    if (isParseError(priceParsed)) {
      void appAlert(priceParsed.error);
      return;
    }
    const priceVal = priceParsed.value;

    let qtyVal: number;
    if (movementType === "Sayım Farkı") {
      const diff = parseTrNumber(quantity, "Sayım farkı");
      if (isParseError(diff)) {
        void appAlert(diff.error);
        return;
      }
      qtyVal = diff.value;
    } else {
      qtyVal = parseQuantity(quantity, prod.unit);
    }

    if (movementType !== "Sayım Farkı" && qtyVal <= 0) {
      void appAlert("Miktar pozitif bir sayı olmalıdır!");
      return;
    }
    if (movementType === "Sayım Farkı" && qtyVal === 0) {
      void appAlert("Sayım farkı sıfır olamaz!");
      return;
    }

    // A movement ledger must not claim an output that the stock card cannot
    // represent. Negative stock requires a separately modelled backorder flow.
    if ((movementType === "Çıkış" || movementType === "Fire") && prod.currentStock < qtyVal) {
      void appAlert(`Mevcut stok (${prod.currentStock} ${prod.unit}), çıkış miktarından (${qtyVal} ${prod.unit}) daha azdır.`);
      return;
    }

    const newMov: StockMovement = {
      id: newId("mov"),
      productId: prod.id,
      productName: prod.name,
      type: movementType,
      quantity: qtyVal,
      price: priceVal,
      date: new Date().toISOString(),
      description: description.trim() || `${movementType} hareketi el ile girildi.`,
      user: activeUserFullName
    };

    if (!(await onAddMovement(newMov))) return;
    setShowMoveModal(false);

    // Clear form
    setSelectedProductId("");
    setQuantity("");
    setPrice("");
    setDescription("");
  };

  return (
    <div className="space-y-6" id="stock-tracking-wrapper">
      {/* Top Welcome Title */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-5.5 h-5.5 text-indigo-600" />
            Stok Hareketleri ve Ambar Defteri
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Ürün giriş-çıkışlarını, iadeleri, fireleri kaydedin ve marketinizin güncel maliyet bilançosunu izleyin.
          </p>
        </div>

        <button
          id="new-stock-movement-btn"
          onClick={() => setShowMoveModal(true)}
          className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition cursor-pointer self-start md:self-auto"
        >
          <PlusCircle className="w-4.5 h-4.5" />
          Stok Hareketi Ekle (Giriş/Çıkış)
        </button>
      </div>

      {/* Stock Cards Bento Grid Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5" id="stock-stats-grid">
        {/* Card 1: Total stock units */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <div className="flex justify-between items-center text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Toplam Stok</span>
            <span className="p-2 bg-blue-50 dark:bg-blue-950/20 text-blue-600 rounded-xl">
              <Package className="w-4.5 h-4.5" />
            </span>
          </div>
          <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">
            {totalStockItems.toLocaleString("tr-TR")} <span className="text-xs font-normal text-slate-500">Birim</span>
          </h3>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2">Kasadaki tüm aktif ambalajlı mal adedi</p>
        </div>

        {/* Card 2: Total Stock Value Cost */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <div className="flex justify-between items-center text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Toplam Stok Mali Değeri</span>
            <span className="p-2 bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 rounded-xl">
              <DollarSign className="w-4.5 h-4.5" />
            </span>
          </div>
          <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">
            {totalStockValueCost.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2">Maliyet bazlı satın alma değeri</p>
        </div>

        {/* Card 3: Potential Turnover / Sale value */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <div className="flex justify-between items-center text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Potansiyel Satış Değeri</span>
            <span className="p-2 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-600 rounded-xl">
              <ArrowUpRight className="w-4.5 h-4.5" />
            </span>
          </div>
          <h3 className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-2 break-all">
            {totalStockValueSale.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2">Tamamı satıldığında elde edilecek ciro</p>
        </div>

        {/* Card 4: Potential Gross profit */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <div className="flex justify-between items-center text-slate-500">
            <span className="text-xs font-bold uppercase tracking-wider">Beklenen Brüt Kar</span>
            <span className="p-2 bg-amber-50 dark:bg-amber-950/20 text-amber-600 rounded-xl">
              <TrendingDown className="w-4.5 h-4.5" />
            </span>
          </div>
          <h3 className="text-xl font-black text-amber-600 dark:text-amber-400 mt-2 break-all">
            {potentialProfit.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-2">
            Stoktaki malların tahmini toplam brüt karı (%{totalStockValueSale > 0 ? ((potentialProfit / totalStockValueSale) * 100).toFixed(0) : 0})
          </p>
        </div>
      </div>

      {/* Main Stock layout: Cards grid & Movements lists */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" id="stock-movements-layout">
        
        {/* LEFT: CRITICAL STOCK ALERT PANEL (4 cols) */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs p-4 flex flex-col h-[calc(100vh-270px)] min-h-[450px]">
          <h3 className="font-bold text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mb-3">
            <AlertTriangle className="w-4 h-4 text-amber-500 animate-pulse" />
            Kritik Seviyeli Ürünler ({criticalStockItems.length})
          </h3>

          <div className="flex-1 overflow-y-auto space-y-3 pr-1">
            {criticalStockItems.length > 0 ? (
              criticalStockItems.map((p) => (
                <div
                  key={p.id}
                  className="p-3 bg-red-50/40 dark:bg-red-950/10 border border-red-100 dark:border-red-900/30 rounded-xl space-y-2 flex justify-between items-center"
                >
                  <div className="min-w-0 pr-2">
                    <p className="font-bold text-xs text-slate-800 dark:text-slate-200 truncate">{p.name}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Raf: {p.rackCode || "Kodsuz"} | Marka: {p.brand}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-black text-rose-600 dark:text-rose-400">{p.currentStock} {p.unit}</p>
                    <p className="text-[9px] text-slate-400">Min: {p.minStock} {p.unit}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center text-slate-400 dark:text-slate-500 text-xs py-10">
                ✓ Harika! Kritik seviyede stok uyarısı veren ürün yok.
              </div>
            )}
          </div>
          {criticalStockItems.length > 6 && (
            <p className="text-[9px] text-slate-400 text-center pt-2 shrink-0">▼ Tümünü görmek için listeyi kaydırın</p>
          )}
        </div>

        {/* RIGHT: MOVEMENTS LOG LIST (8 cols) */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs p-4 flex flex-col h-[calc(100vh-270px)] min-h-[450px]">
          {/* Header search & filter log */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 shrink-0">
            <h3 className="font-bold text-slate-900 dark:text-white text-base">Ambar Stok Kayıt Günlüğü</h3>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
                <input
                  id="movement-search"
                  type="text"
                  placeholder="Ürün adı veya kod ara..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setListPage(1); }}
                  className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 rounded-lg pl-8 pr-2 py-1.5 border border-slate-200 focus:outline-hidden"
                />
              </div>

              <select
                id="movement-type-filter"
                value={filterType}
                onChange={(e) => { setFilterType(e.target.value); setListPage(1); }}
                className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 p-1.5 rounded-lg border border-slate-200"
              >
                <option value="Tümü">Tüm Hareketler</option>
                <option value="Giriş">Stok Girişleri</option>
                <option value="Çıkış">Stok Çıkışları</option>
                <option value="İade">Müşteri İadeleri</option>
                <option value="Fire">Fire / İmha</option>
                <option value="Sayım Farkı">Sayım Farkı</option>
              </select>

              {uniqueUsers.length > 0 && (
                <select
                  value={filterUser}
                  onChange={(e) => { setFilterUser(e.target.value); setListPage(1); }}
                  className="bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 p-1.5 rounded-lg border border-slate-200"
                >
                  <option value="Tümü">Tüm Kullanıcılar</option>
                  {uniqueUsers.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              )}

              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 rounded-lg px-2 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="date"
                  value={filterDateFrom}
                  max={filterDateTo || undefined}
                  onChange={(e) => { setFilterDateFrom(e.target.value); setListPage(1); }}
                  className="bg-transparent text-xs text-slate-700 dark:text-slate-300 outline-none w-28"
                  title="Başlangıç tarihi"
                />
                <span className="text-slate-400 text-xs">—</span>
                <input
                  type="date"
                  value={filterDateTo}
                  min={filterDateFrom || undefined}
                  onChange={(e) => { setFilterDateTo(e.target.value); setListPage(1); }}
                  className="bg-transparent text-xs text-slate-700 dark:text-slate-300 outline-none w-28"
                  title="Bitiş tarihi"
                />
                {(filterDateFrom || filterDateTo) && (
                  <button onClick={() => { setFilterDateFrom(""); setFilterDateTo(""); setListPage(1); }} className="text-rose-500 text-[10px] font-bold ml-1">✕</button>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-auto pr-1">
            <table className="w-full min-w-[520px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-bold uppercase">
                  <th className="py-2.5 font-medium">Tarih & Saat</th>
                  <th className="py-2.5 font-medium">Tür</th>
                  <th className="py-2.5 font-medium">Ürün Adı</th>
                  <th className="py-2.5 text-center font-medium">Miktar</th>
                  <th className="py-2.5 text-right font-medium">Birim Fiyat</th>
                  <th className="py-2.5 text-right font-medium">İşlem Yapan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 dark:divide-slate-850">
                {filteredMovements.length > 0 ? (
                  pagedMovements.map((m) => {
                    // color mapping for types
                    let typeBadge = "";
                    if (m.type === "Giriş") typeBadge = "text-emerald-700 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/20 border border-emerald-100/50";
                    else if (m.type === "Çıkış") typeBadge = "text-blue-700 bg-blue-50 dark:text-blue-400 dark:bg-blue-950/20 border border-blue-100/50";
                    else if (m.type === "İade") typeBadge = "text-teal-700 bg-teal-50 dark:text-teal-400 dark:bg-teal-950/20 border border-teal-100/50";
                    else if (m.type === "Fire") typeBadge = "text-rose-700 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/20 border border-rose-100/50";
                    else typeBadge = "text-amber-700 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/20 border border-amber-100/50";

                    return (
                      <tr key={m.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/10 transition">
                        <td className="py-3">
                          <p className="font-semibold text-slate-700 dark:text-slate-300">
                            {new Date(m.date).toLocaleDateString("tr-TR")}
                          </p>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {new Date(m.date).toLocaleTimeString("tr-TR")}
                          </p>
                        </td>
                        <td className="py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${typeBadge}`}>
                            {m.type}
                          </span>
                        </td>
                        <td className="py-3">
                          <div>
                            <p className="font-semibold text-slate-850 dark:text-slate-200">{m.productName}</p>
                            <p className="text-[10px] text-slate-400 truncate max-w-xs">{m.description}</p>
                          </div>
                        </td>
                        <td className={`py-3 text-center font-bold text-sm ${
                          m.type === "Giriş" || m.type === "İade" || (m.type === "Sayım Farkı" && m.quantity > 0)
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                        }`}>
                          {m.type === "Sayım Farkı"
                            ? (m.quantity > 0 ? `+${m.quantity}` : m.quantity)
                            : (m.type === "Giriş" || m.type === "İade" ? `+${m.quantity}` : `-${m.quantity}`)
                          }
                        </td>
                        <td className="py-3 text-right font-bold text-slate-700 dark:text-slate-300">
                          {m.price.toFixed(2)} {currency}
                        </td>
                        <td className="py-3 text-right text-slate-500 dark:text-slate-400 text-[10px]">
                          {m.user}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      Hiç kayıt bulunamadı.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {filteredMovements.length > LIST_PAGE_SIZE && (
            <div className="flex items-center justify-between pt-3 text-xs">
              <span className="text-slate-400 font-semibold">
                {(safeListPage - 1) * LIST_PAGE_SIZE + 1}–{Math.min(safeListPage * LIST_PAGE_SIZE, filteredMovements.length)} / {filteredMovements.length}
              </span>
              <div className="flex gap-2">
                <button type="button" disabled={safeListPage <= 1} onClick={() => setListPage(p => Math.max(1, p - 1))} className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold disabled:opacity-40 cursor-pointer">Önceki</button>
                <span className="px-2 py-1.5 font-bold text-slate-500">{safeListPage} / {listPageCount}</span>
                <button type="button" disabled={safeListPage >= listPageCount} onClick={() => setListPage(p => Math.min(listPageCount, p + 1))} className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold disabled:opacity-40 cursor-pointer">Sonraki</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* NEW STOCK MOVEMENT MODAL */}
      {showMoveModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-md w-full overflow-hidden" id="add-movement-modal">
            <div className="bg-indigo-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <History className="w-5 h-5" />
                Stok Hareketi Giriş Formu
              </h3>
              <button
                onClick={() => setShowMoveModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddMovementSubmit} className="p-5 space-y-4">
              {/* Product selector */}
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                  İşlem Yapılacak Ürün *
                </label>
                <select
                  id="move-product-select"
                  required
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    const prod = products.find((p) => p.id === e.target.value);
                    if (prod) {
                      setPrice(prod.purchasePrice.toString()); // default to purchase price
                    }
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700 focus:outline-hidden"
                >
                  <option value="">[Ürün Seçin]</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Kalan: {p.currentStock} {p.unit})
                    </option>
                  ))}
                </select>
              </div>

              {/* Movement type selector */}
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
                  Hareket Türü *
                </label>
                <select
                  id="move-type-select"
                  value={movementType}
                  onChange={(e) => setMovementType(e.target.value as StockMovementType)}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                >
                  <option value="Giriş">Giriş (Stok Ekle +)</option>
                  <option value="Çıkış">Çıkış (Stok Eksilt -)</option>
                  <option value="İade">İade (Stok Ekle +)</option>
                  <option value="Fire">Fire / Hasarlı Mal (Stok Eksilt -)</option>
                  <option value="Sayım Farkı">Sayım Farkı (Dengeleme)</option>
                </select>
              </div>

              {/* Quantity and unit price */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">
                    Miktar * {movementType === "Sayım Farkı" && <span className="text-amber-600 font-normal">(negatif olabilir)</span>}
                  </label>
                  <input
                    id="move-qty"
                    type="number"
                    step={quantityStep(products.find(p => p.id === selectedProductId)?.unit)}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder={movementType === "Sayım Farkı" ? "Örn: -5 veya +10" : "Örn: 20"}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2 text-xs font-semibold rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Birim Alış/Maliyet ({currency}) *</label>
                  <input
                    id="move-price"
                    type="number"
                    step="0.01"
                    required
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2 text-xs font-semibold rounded-lg border border-slate-200"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Açıklama / Sebebi</label>
                <textarea
                  id="move-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Örn: Yıl sonu sayım farkı düzeltmesi, depo giriş vb."
                  rows={2}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200"
                />
              </div>

              {/* Submit buttons */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMoveModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  Kapat
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs transition cursor-pointer"
                >
                  Hareketi Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
