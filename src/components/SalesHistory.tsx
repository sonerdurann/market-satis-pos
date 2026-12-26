/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState, useMemo } from "react";
import {
  Receipt,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  ShoppingBag,
  CreditCard,
  Banknote,
  RotateCcw,
  User,
  Calendar,
  Filter,
  Package,
  Tag,
  Percent,
  CheckCircle,
  AlertTriangle,
  Download
} from "lucide-react";
import { Sale, SaleDetail } from "../types";
import { trIncludes } from "../utils/turkish";
import { businessDate } from "../utils/date";
import { netRevenue } from "../utils/salesNet";
import { downloadCsv } from "../utils/csv";
import { computePartialReturnAmount } from "../services/saleOps";
import { appAlert, appConfirm } from "../ui/dialogs";

interface SalesHistoryProps {
  sales: Sale[];
  currency: string;
  onReturnSale?: (saleId: string) => void | Promise<void>;
  onPartialReturnSale?: (saleId: string, items: SaleDetail[]) => boolean | void | Promise<boolean | void>;
}

type SortKey = "date" | "grandTotal" | "invoiceNo";
type SortDir = "asc" | "desc";

const PAYMENT_COLORS: Record<string, string> = {
  "Nakit": "bg-emerald-50 text-emerald-700 border-emerald-100",
  "Kredi Kartı": "bg-indigo-50 text-indigo-700 border-indigo-100",
  "Banka Kartı": "bg-blue-50 text-blue-700 border-blue-100",
  "Havale": "bg-violet-50 text-violet-700 border-violet-100",
  "Veresiye": "bg-rose-50 text-rose-700 border-rose-100",
  "Karma": "bg-amber-50 text-amber-700 border-amber-100",
};

export default function SalesHistory({ sales, currency, onReturnSale, onPartialReturnSale }: SalesHistoryProps) {
  const [search, setSearch] = useState("");
  const [filterMethod, setFilterMethod] = useState<string>("Tümü");
  const [filterChannel, setFilterChannel] = useState<string>("Tümü");
  const [filterReturned, setFilterReturned] = useState<string>("Tümü");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 25;

  // #20: Kısmi iade (kalem bazlı)
  const [showPartialReturn, setShowPartialReturn] = useState(false);
  const [partialReturnQtys, setPartialReturnQtys] = useState<Record<string, number>>({});

  const returnedQtyFor = (saleId: string, productId: string): number => sales
    .filter(s => s.originalSaleId === saleId && s.returnKind === "Kısmi")
    .flatMap(s => s.details)
    .filter(detail => detail.productId === productId)
    .reduce((sum, detail) => sum + detail.quantity, 0);

  const filtered = useMemo(() => {
    let result = [...sales];

    if (search.trim()) {
      const q = search;
      result = result.filter(s =>
        trIncludes(s.invoiceNo, q) ||
        trIncludes(s.cashierName, q) ||
        trIncludes(s.customerName || "", q) ||
        s.details.some(d => trIncludes(d.productName, q))
      );
    }

    if (filterMethod !== "Tümü") result = result.filter(s => s.paymentMethod === filterMethod);
    if (filterChannel === "Market") result = result.filter(s => s.saleChannel !== "Yemek");
    if (filterChannel === "Yemek") result = result.filter(s => s.saleChannel === "Yemek");
    if (filterReturned === "Normal") result = result.filter(s => !s.isReturned);
    if (filterReturned === "Tam İade") result = result.filter(s => s.isReturned && s.returnKind !== "Kısmi");
    if (filterReturned === "Kısmi İade") result = result.filter(s => s.returnKind === "Kısmi");
    if (filterReturned === "İade") result = result.filter(s => s.isReturned);

    if (dateFrom) {
      result = result.filter(s => businessDate(s.date) >= dateFrom);
    }
    if (dateTo) {
      result = result.filter(s => businessDate(s.date) <= dateTo);
    }

    result.sort((a, b) => {
      let va: string | number = 0, vb: string | number = 0;
      if (sortKey === "date") { va = new Date(a.date).getTime(); vb = new Date(b.date).getTime(); }
      if (sortKey === "grandTotal") { va = a.grandTotal; vb = b.grandTotal; }
      if (sortKey === "invoiceNo") { va = a.invoiceNo; vb = b.invoiceNo; }
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

    return result;
  }, [sales, search, filterMethod, filterChannel, filterReturned, dateFrom, dateTo, sortKey, sortDir]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const totalFiltered = netRevenue(filtered);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("desc"); }
    setPage(1);
  };

  // Filtrelenmiş satışları CSV olarak indir (Excel uyumlu, noktalı virgül ayraçlı)
  const handleExportCSV = () => {
    const headers = ["Tarih", "Saat", "Fis No", "Kasiyer", "Musteri", "Odeme", "Kanal", "Durum", "Kalem Sayisi", "Tutar"];
    const rows = filtered.map(s => [
      new Date(s.date).toLocaleDateString("tr-TR"),
      new Date(s.date).toLocaleTimeString("tr-TR"),
      s.invoiceNo,
      s.cashierName,
      s.customerName || "",
      s.paymentMethod,
      s.saleChannel === "Yemek" ? "Yemek" : "Market",
      s.returnKind === "Kısmi" ? "Kismi Iade" : s.isReturned ? "Tam Iade" : "Tamamlandi",
      s.details.length,
      s.grandTotal.toFixed(2).replace(".", ",")
    ]);
    downloadCsv(`Satis_Gecmisi_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
  };

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ChevronDown className="w-3 h-3 opacity-30" />;
    return sortDir === "asc"
      ? <ChevronUp className="w-3 h-3 text-blue-600" />
      : <ChevronDown className="w-3 h-3 text-blue-600" />;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Receipt className="w-5.5 h-5.5 text-blue-600" />
              Satış Geçmişi
            </h2>
            <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
              Tüm satış fişleri — tıklayarak detay görüntüleyin
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <div className="text-right">
              <p className="text-[10px] text-slate-400 uppercase font-bold">Filtrelenmiş Ciro</p>
              <p className="text-lg font-black text-emerald-600">
                {totalFiltered.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] text-slate-400 uppercase font-bold">Toplam Fiş</p>
              <p className="text-lg font-black text-slate-900 dark:text-white">{filtered.length}</p>
            </div>
            <button
              onClick={handleExportCSV}
              disabled={filtered.length === 0}
              className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-900/40 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="Filtrelenmiş satışları CSV olarak indir"
            >
              <Download className="w-4 h-4" />
              CSV İndir
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search */}
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Fiş no, kasiyer, müşteri veya ürün ara..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Date from */}
          <div className="flex items-center gap-2">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setPage(1); }}
              className="flex-1 py-2 px-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>

          {/* Date to */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-400 shrink-0">–</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => { setDateTo(e.target.value); setPage(1); }}
              className="flex-1 py-2 px-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
            />
          </div>

          {/* Payment method filter */}
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={filterMethod}
              onChange={e => { setFilterMethod(e.target.value); setPage(1); }}
              className="flex-1 py-2 px-2 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
            >
              <option value="Tümü">Tüm Ödeme Yöntemleri</option>
              <option value="Nakit">Nakit</option>
              <option value="Kredi Kartı">Kredi Kartı</option>
              <option value="Banka Kartı">Banka Kartı</option>
              <option value="Havale">Havale / EFT</option>
              <option value="Veresiye">Veresiye</option>
              <option value="Karma">Karma</option>
            </select>
          </div>

          {/* Channel filter */}
          <select
            value={filterChannel}
            onChange={e => { setFilterChannel(e.target.value); setPage(1); }}
            className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="Tümü">Tüm Kanallar</option>
            <option value="Market">🛒 Market</option>
            <option value="Yemek">🍽️ Yemek</option>
          </select>

          {/* Returned filter */}
          <select
            value={filterReturned}
            onChange={e => { setFilterReturned(e.target.value); setPage(1); }}
            className="py-2 px-3 text-xs bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="Tümü">Tümü (İadeli + Normal)</option>
            <option value="Normal">Yalnızca Normal Satışlar</option>
            <option value="Tam İade">Tam İade Edilenler</option>
            <option value="Kısmi İade">Kısmi İade Belgeleri</option>
            <option value="İade">Tüm İadeler</option>
          </select>

          {/* Reset */}
          {(search || filterMethod !== "Tümü" || filterChannel !== "Tümü" || filterReturned !== "Tümü" || dateFrom || dateTo) && (
            <button
              onClick={() => { setSearch(""); setFilterMethod("Tümü"); setFilterChannel("Tümü"); setFilterReturned("Tümü"); setDateFrom(""); setDateTo(""); setPage(1); }}
              className="py-2 px-3 text-xs bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold rounded-xl border border-rose-100 flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Filtreleri Temizle
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">
              <tr>
                <th
                  className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider cursor-pointer select-none hover:text-slate-800"
                  onClick={() => toggleSort("date")}
                >
                  <span className="flex items-center gap-1">Tarih & Saat <SortIcon col="date" /></span>
                </th>
                <th
                  className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider cursor-pointer select-none hover:text-slate-800"
                  onClick={() => toggleSort("invoiceNo")}
                >
                  <span className="flex items-center gap-1">Fiş No <SortIcon col="invoiceNo" /></span>
                </th>
                <th className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider">Kasiyer / Müşteri</th>
                <th className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider">Ödeme</th>
                <th className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider">Kanal</th>
                <th
                  className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider text-right cursor-pointer select-none hover:text-slate-800"
                  onClick={() => toggleSort("grandTotal")}
                >
                  <span className="flex items-center justify-end gap-1">Tutar <SortIcon col="grandTotal" /></span>
                </th>
                <th className="px-4 py-3 font-bold text-slate-500 uppercase tracking-wider text-center">Durum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
              {paginated.length > 0 ? paginated.map(sale => (
                <tr
                  key={sale.id}
                  className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors ${sale.isReturned ? "opacity-60 bg-rose-50/20 dark:bg-rose-950/10" : ""}`}
                  onClick={() => setSelectedSale(sale)}
                >
                  <td className="px-4 py-3.5 text-slate-600 dark:text-slate-400 font-medium whitespace-nowrap">
                    <div>{new Date(sale.date).toLocaleDateString("tr-TR")}</div>
                    <div className="text-[10px] text-slate-400">{new Date(sale.date).toLocaleTimeString("tr-TR")}</div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="font-mono text-[10px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-400">
                      {sale.invoiceNo}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{sale.cashierName}</div>
                    {sale.customerName && (
                      <div className="text-[10px] text-slate-400 flex items-center gap-0.5">
                        <User className="w-2.5 h-2.5" />{sale.customerName}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${PAYMENT_COLORS[sale.paymentMethod] || "bg-slate-50 text-slate-600 border-slate-100"}`}>
                      {sale.paymentMethod}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-slate-500">
                    {sale.saleChannel === "Yemek" ? "🍽️ Yemek" : "🛒 Market"}
                  </td>
                  <td className="px-4 py-3.5 text-right font-black text-slate-900 dark:text-white whitespace-nowrap">
                    {sale.grandTotal.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                    <div className="text-[10px] text-slate-400 font-normal">{sale.details.length} kalem</div>
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    {sale.returnKind === "Kısmi" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100 text-[10px] font-bold">
                        <RotateCcw className="w-2.5 h-2.5" /> Kısmi İade
                      </span>
                    ) : sale.isReturned ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-100 text-[10px] font-bold">
                        <RotateCcw className="w-2.5 h-2.5" /> Tam İade
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-100 text-[10px] font-bold">
                        <CheckCircle className="w-2.5 h-2.5" /> Tamamlandı
                      </span>
                    )}
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-slate-400">
                    <ShoppingBag className="w-10 h-10 mx-auto mb-3 opacity-20" />
                    <p className="font-semibold">Satış kaydı bulunamadı</p>
                    <p className="text-[10px] mt-1">Filtre kriterlerinizi değiştirmeyi deneyin</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900">
            <span className="text-[10px] text-slate-400">
              {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} / {filtered.length} kayıt
            </span>
            <div className="flex gap-1">
              <button
                disabled={page === 1}
                onClick={() => setPage(p => p - 1)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed"
              >
                ‹ Önceki
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const pg = Math.max(1, Math.min(page - 2, totalPages - 4)) + i;
                return (
                  <button
                    key={pg}
                    onClick={() => setPage(pg)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${pg === page ? "bg-blue-600 text-white border-blue-600" : "border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
                  >
                    {pg}
                  </button>
                );
              })}
              <button
                disabled={page === totalPages}
                onClick={() => setPage(p => p + 1)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:cursor-not-allowed"
              >
                Sonraki ›
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sale Detail Modal */}
      {selectedSale && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal header */}
            <div className={`px-5 py-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 ${selectedSale.isReturned ? "bg-rose-50 dark:bg-rose-950/20" : "bg-blue-50 dark:bg-blue-950/20"}`}>
              <div>
                <h3 className="font-black text-slate-900 dark:text-white flex items-center gap-2 text-sm">
                  <Receipt className="w-4.5 h-4.5 text-blue-600" />
                  Satış Detayı — {selectedSale.invoiceNo}
                </h3>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {new Date(selectedSale.date).toLocaleDateString("tr-TR", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
                  {" · "}
                  {new Date(selectedSale.date).toLocaleTimeString("tr-TR")}
                </p>
              </div>
              <button
                onClick={() => setSelectedSale(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-5 space-y-5">
              {/* İade uyarısı */}
              {selectedSale.isReturned && (
                <div className="flex items-center gap-2 bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl p-3 text-xs text-rose-700 dark:text-rose-400 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Bu satış {selectedSale.returnedDate ? new Date(selectedSale.returnedDate).toLocaleDateString("tr-TR") + " tarihinde " : ""}iade edildi.
                </div>
              )}

              {/* Meta bilgiler */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <User className="w-3 h-3" /> Kasiyer
                  </p>
                  <p className="font-semibold text-xs text-slate-800 dark:text-slate-200">{selectedSale.cashierName}</p>
                </div>
                {selectedSale.customerName && (
                  <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">Müşteri</p>
                    <p className="font-semibold text-xs text-slate-800 dark:text-slate-200">{selectedSale.customerName}</p>
                  </div>
                )}
                <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <CreditCard className="w-3 h-3" /> Ödeme Yöntemi
                  </p>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${PAYMENT_COLORS[selectedSale.paymentMethod] || "bg-slate-50 text-slate-600 border-slate-100"}`}>
                    {selectedSale.paymentMethod}
                  </span>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3">
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">Kanal</p>
                  <p className="font-semibold text-xs text-slate-800 dark:text-slate-200">
                    {selectedSale.saleChannel === "Yemek" ? "🍽️ Yemek" : "🛒 Market"}
                  </p>
                </div>
                {selectedSale.note && (
                  <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3 sm:col-span-2">
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1">Not</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{selectedSale.note}</p>
                  </div>
                )}
              </div>

              {/* Karma ödeme detayı */}
              {selectedSale.paymentMethod === "Karma" && selectedSale.karmaDetails && (
                <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl p-4">
                  <p className="text-[10px] font-bold text-amber-700 dark:text-amber-400 uppercase mb-2">Karma Ödeme Dağılımı</p>
                  {selectedSale.karmaDetails.map((k, i) => (
                    <div key={i} className="flex justify-between text-xs text-amber-800 dark:text-amber-400 py-0.5">
                      <span className="flex items-center gap-1">
                        {k.method === "Nakit" ? <Banknote className="w-3.5 h-3.5" /> : <CreditCard className="w-3.5 h-3.5" />}
                        {k.method}
                      </span>
                      <span className="font-bold">{k.amount.toFixed(2)} {currency}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Ürün kalemleri / Kısmi iade seçimi */}
              {showPartialReturn ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-400">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    İade etmek istediğiniz ürün miktarlarını girin. 0 bıraktığınız ürünler iade edilmez.
                  </div>
                  {selectedSale.details.map((d) => {
                    const remainingQty = Math.max(0, d.quantity - returnedQtyFor(selectedSale.id, d.productId));
                    const retQty = partialReturnQtys[d.productId] ?? 0;
                    return (
                      <div key={d.productId} className="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-800 rounded-xl">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-xs text-slate-800 dark:text-slate-200 truncate">{d.productName}</p>
                          <p className="text-[10px] text-slate-400">Satılan: {d.quantity} {d.unit || "Adet"} · İade edilebilir: {remainingQty} · {d.unitPrice.toFixed(2)} {currency}/{d.unit || "Adet"}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <label className="text-[10px] text-slate-500 font-bold whitespace-nowrap">İade:</label>
                          <input
                            type="number"
                            min="0"
                            max={remainingQty}
                            step={d.unit === "Kg" || d.unit === "Lt" || d.unit === "Metre" ? "0.001" : "1"}
                            value={retQty}
                            onChange={(e) => {
                              const parsed = Number(e.target.value.replace(",", "."));
                              const precision = d.unit === "Kg" || d.unit === "Lt" || d.unit === "Metre" ? 3 : 0;
                              const val = Math.min(remainingQty, Math.max(0, Number.isFinite(parsed) ? Number(parsed.toFixed(precision)) : 0));
                              setPartialReturnQtys(prev => ({ ...prev, [d.productId]: val }));
                            }}
                            className="w-16 p-1.5 text-xs font-semibold bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-center"
                          />
                          <span className="text-[10px] text-slate-400">/ {remainingQty}</span>
                        </div>
                      </div>
                    );
                  })}
                  {(() => {
                    const previewItems: SaleDetail[] = selectedSale.details
                      .filter(d => (partialReturnQtys[d.productId] || 0) > 0)
                      .map(d => {
                        const retQty = partialReturnQtys[d.productId] || 0;
                        const unitTotal = d.totalPrice / d.quantity;
                        const retTotal = parseFloat((unitTotal * retQty).toFixed(2));
                        const retDiscount = parseFloat(((d.discountAmount / d.quantity) * retQty).toFixed(2));
                        return { ...d, quantity: retQty, totalPrice: retTotal, discountAmount: retDiscount };
                      });
                    const returnTotal = computePartialReturnAmount(selectedSale, previewItems);
                    return returnTotal > 0 ? (
                      <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl p-3 flex justify-between items-center">
                        <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase">İade Tutarı</span>
                        <span className="text-lg font-black text-rose-600 dark:text-rose-400">{returnTotal.toFixed(2)} {currency}</span>
                      </div>
                    ) : null;
                  })()}
                </div>
              ) : (
                <div>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Package className="w-3.5 h-3.5" /> Satılan Ürünler ({selectedSale.details.length} kalem)
                  </p>
                  <div className="rounded-xl border border-slate-100 dark:border-slate-800 overflow-hidden overflow-x-auto">
                    <table className="w-full min-w-[400px] text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800">
                        <tr>
                          <th className="px-3 py-2.5 text-left text-slate-400 font-bold uppercase">Ürün</th>
                          <th className="px-3 py-2.5 text-right text-slate-400 font-bold uppercase">Adet</th>
                          <th className="px-3 py-2.5 text-right text-slate-400 font-bold uppercase">Birim</th>
                          <th className="px-3 py-2.5 text-right text-slate-400 font-bold uppercase">İndirim</th>
                          <th className="px-3 py-2.5 text-right text-slate-400 font-bold uppercase">Toplam</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
                        {selectedSale.details.map((d, i) => (
                          <tr key={i} className="hover:bg-slate-50/50">
                            <td className="px-3 py-2.5">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">{d.productName}</div>
                              <div className="text-[9px] text-slate-400 flex items-center gap-1">
                                <Tag className="w-2.5 h-2.5" />{d.barcode}
                                {d.vatRate > 0 && (
                                  <span className="flex items-center gap-0.5 ml-1">
                                    <Percent className="w-2.5 h-2.5" />KDV {d.vatRate}%
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-slate-300">{d.quantity}</td>
                            <td className="px-3 py-2.5 text-right text-slate-600 dark:text-slate-400">{d.unitPrice.toFixed(2)}</td>
                            <td className="px-3 py-2.5 text-right text-rose-500">
                              {d.discountAmount > 0 ? `-${d.discountAmount.toFixed(2)}` : "—"}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-slate-900 dark:text-white">
                              {d.totalPrice.toFixed(2)} {currency}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Fiyat özeti */}
              <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-4 space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span>Ara Toplam</span>
                  <span>{selectedSale.subTotal.toFixed(2)} {currency}</span>
                </div>
                {selectedSale.discountTotal > 0 && (
                  <div className="flex justify-between text-xs text-rose-500">
                    <span>İndirimler</span>
                    <span>-{selectedSale.discountTotal.toFixed(2)} {currency}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-500">
                  <span>KDV</span>
                  <span>{selectedSale.vatTotal.toFixed(2)} {currency}</span>
                </div>
                {selectedSale.loyaltyPointsUsed && selectedSale.loyaltyPointsUsed > 0 ? (
                  <div className="flex justify-between text-xs text-violet-500">
                    <span>Sadakat Puanı Kullanıldı ({selectedSale.loyaltyPointsUsed} puan)</span>
                    <span>-{(selectedSale.loyaltyPointsUsed * 0.01).toFixed(2)} {currency}</span>
                  </div>
                ) : null}
                <div className="flex justify-between font-black text-sm text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-700 pt-2 mt-1">
                  <span>GENEL TOPLAM</span>
                  <span className="text-blue-600">{selectedSale.grandTotal.toFixed(2)} {currency}</span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
              {showPartialReturn ? (
                <>
                  <button
                    onClick={() => { setShowPartialReturn(false); setPartialReturnQtys({}); }}
                    className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-xl transition cursor-pointer"
                  >
                    ← Geri
                  </button>
                  <button
                    onClick={async () => {
                      const returnItems: SaleDetail[] = selectedSale.details
                        .filter(d => (partialReturnQtys[d.productId] || 0) > 0)
                        .map(d => {
                          const retQty = partialReturnQtys[d.productId] || 0;
                          // Satır tutarı = birim satır fiyatı × iade adedi (genel iskonto App'te orantılanır)
                          const unitTotal = d.totalPrice / d.quantity;
                          const retTotal = parseFloat((unitTotal * retQty).toFixed(2));
                          const retDiscount = parseFloat((d.discountAmount / d.quantity * retQty).toFixed(2));
                          return { ...d, quantity: retQty, totalPrice: retTotal, discountAmount: retDiscount };
                        });
                      if (returnItems.length === 0) {
                        void appAlert("En az bir ürünün iade miktarını girin.");
                        return;
                      }
                      const returnTotal = computePartialReturnAmount(selectedSale, returnItems);
                      if (await appConfirm(`${returnItems.length} kalem ürün için toplam ${returnTotal.toFixed(2)} ${currency} iade edilecek.\n\nOnaylıyor musunuz?`)) {
                        const result = await onPartialReturnSale?.(selectedSale.id, returnItems);
                        if (result === false) return;
                        setShowPartialReturn(false);
                        setPartialReturnQtys({});
                        setSelectedSale(null);
                      }
                    }}
                    className="ml-auto flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Kalem İadesini Onayla
                  </button>
                </>
              ) : (
                <>
                  {!selectedSale.isReturned && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {onReturnSale && !sales.some(s => s.originalSaleId === selectedSale.id && s.returnKind === "Kısmi") && (
                      <button
                          onClick={async () => {
                            if (await appConfirm(`"${selectedSale.invoiceNo}" nolu fişi tamamen iade etmek istiyor musunuz?\n\nBu işlem geri alınamaz.`)) {
                              onReturnSale(selectedSale.id);
                              setSelectedSale(null);
                            }
                          }}
                          className="flex items-center gap-1.5 px-4 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/20 dark:hover:bg-rose-900/30 text-rose-600 border border-rose-200 dark:border-rose-900/40 font-bold text-xs rounded-xl transition cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Tam İade
                      </button>
                      )}
                      {onPartialReturnSale && selectedSale.details.length > 0 && (
                        <button
                          onClick={() => {
                            const initQtys: Record<string, number> = {};
                            selectedSale.details.forEach(d => { initQtys[d.productId] = 0; });
                            setPartialReturnQtys(initQtys);
                            setShowPartialReturn(true);
                          }}
                          className="flex items-center gap-1.5 px-4 py-2 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/20 dark:hover:bg-amber-900/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/40 font-bold text-xs rounded-xl transition cursor-pointer"
                        >
                          <Package className="w-3.5 h-3.5" /> Kalem İade
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    onClick={() => setSelectedSale(null)}
                    className="ml-auto px-5 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                  >
                    Kapat
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
