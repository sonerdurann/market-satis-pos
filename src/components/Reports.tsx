/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { useState } from "react";
import {
  FileText,
  TrendingUp,
  Download,
  Printer,
  Calendar,
  Layers,
  Percent,
  TrendingDown,
  Award,
  AlertTriangle,
  Clock,
  Package
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  LineChart,
  Line
} from "recharts";
import { Product, Sale, StockMovement } from "../types";
import { businessDate } from "../utils/date";
import { isPartialReturn, lineExVat, netCost, netPaymentTotals, netRevenue, netRevenueExVat, netVatBreakdownByRate } from "../utils/salesNet";
import { getPosKomisyon } from "../utils/payments";
import { downloadCsv } from "../utils/csv";

interface ReportsProps {
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  currency: string;
  posKomisyonKrediKarti: number;
  posKomisyonBankaKarti: number;
  posKomisyonHavale: number;
}

export default function Reports({
  products,
  sales,
  movements,
  currency,
  posKomisyonKrediKarti,
  posKomisyonBankaKarti,
  posKomisyonHavale
}: ReportsProps) {
  const [activeTab, setActiveTab] = useState<"sales" | "profit" | "stock" | "tax">("sales");
  const today = businessDate();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const komisyonRates = { krediKarti: posKomisyonKrediKarti, bankaKarti: posKomisyonBankaKarti, havale: posKomisyonHavale };

  // Tarih aralığına göre filtrelenmiş satışlar — UTC değil İstanbul iş günü esas alınır
  // (aksi halde 00:00–03:00 arası kayıtlar bir önceki güne düşer)
  const filteredSales = sales.filter((s) => {
    const saleDate = businessDate(s.date);
    if (dateFrom && saleDate < dateFrom) return false;
    if (dateTo && saleDate > dateTo) return false;
    return true;
  });

  const filteredMovements = movements.filter((m) => {
    const movDate = businessDate(m.date);
    if (dateFrom && movDate < dateFrom) return false;
    if (dateTo && movDate > dateTo) return false;
    return true;
  });

  // Calculations — kısmi iadeler net ciro/maliyete yansır
  // Hasılat ekranda KDV dahil; kâr = (hasılat − KDV) − SMM − POS (alış KDV hariç)
  const totalCiro = netRevenue(filteredSales);
  const totalCiroExVat = netRevenueExVat(filteredSales);
  const totalCost = netCost(filteredSales);
  const totalPosKomisyon = filteredSales.reduce((acc, s) => {
    if (isPartialReturn(s)) return acc - getPosKomisyon(s, komisyonRates);
    if (s.isReturned) return acc;
    return acc + getPosKomisyon(s, komisyonRates);
  }, 0);
  const totalProfit = totalCiroExVat - totalCost - totalPosKomisyon;

  const totalReturnedAmount = filteredSales.filter((s) => s.isReturned).reduce((acc, s) => acc + s.grandTotal, 0);
  // T3-09: iade satışların maliyeti (stoka dönen mallar) — tam iade orijinali + kısmi iade belgeleri
  const totalReturnedCost = filteredSales.filter((s) => s.isReturned).reduce((acc, s) =>
    acc + s.details.reduce((sum, d) => sum + d.purchasePrice * d.quantity, 0), 0);
  const totalWastageCount = filteredMovements.filter((m) => m.type === "Fire").reduce((acc, m) => acc + m.quantity, 0);
  const totalWastageCost = filteredMovements.filter((m) => m.type === "Fire").reduce((acc, m) => acc + m.quantity * m.price, 0);

  // Hourly Sales chart data — satış olan en erken/en geç saate göre kesintisiz aralık (çizgi kopmasın)
  const allHourly = Array.from({ length: 24 }).map((_, hour) => {
    const hrSales = filteredSales.filter((s) => s.hour === hour && (!s.isReturned || isPartialReturn(s)));
    const total = netRevenue(hrSales);
    return { hour: `${hour}:00`, Ciro: parseFloat(total.toFixed(2)) };
  });
  const saleHours = allHourly.map((h, i) => (h.Ciro > 0 ? i : -1)).filter(i => i >= 0);
  const hourStart = Math.min(8, ...(saleHours.length ? [saleHours[0]] : []));
  const hourEnd = Math.max(22, ...(saleHours.length ? [saleHours[saleHours.length - 1]] : []));
  const hourlyData = allHourly.slice(hourStart, hourEnd + 1);

  // Category sales (kısmi iadeler düşülür; kâr KDV hariç matrah − maliyet)
  const categorySalesMap: Record<string, { ciro: number; cost: number; qty: number; kar: number }> = {};
  filteredSales.filter((s) => !s.isReturned || isPartialReturn(s)).forEach((s) => {
    const sign = isPartialReturn(s) ? -1 : 1;
    const lineSum = s.details.reduce((a, d) => a + d.totalPrice, 0);
    const scale = lineSum > 0 ? s.grandTotal / lineSum : 1;
    s.details.forEach((d) => {
      const prod = products.find((p) => p.id === d.productId);
      const cat = d.category || prod?.category || "Diğer";
      if (!categorySalesMap[cat]) {
        categorySalesMap[cat] = { ciro: 0, cost: 0, qty: 0, kar: 0 };
      }
      const scaledLine = d.totalPrice * scale;
      const exVat = lineExVat(scaledLine, d.vatRate);
      const lineCost = d.purchasePrice * d.quantity;
      categorySalesMap[cat].ciro += sign * scaledLine;
      categorySalesMap[cat].cost += sign * lineCost;
      categorySalesMap[cat].kar += sign * (exVat - lineCost);
      categorySalesMap[cat].qty += sign * d.quantity;
    });
  });

  const categoryReportData = Object.entries(categorySalesMap).map(([name, val]) => ({
    Kategori: name,
    Ciro: parseFloat(val.ciro.toFixed(2)),
    Kar: parseFloat(val.kar.toFixed(2)),
    Adet: val.qty
  }));

  // Cashier performance
  const cashierSalesMap: Record<string, { ciro: number; count: number }> = {};
  filteredSales.filter((s) => !s.isReturned || isPartialReturn(s)).forEach((s) => {
    if (!cashierSalesMap[s.cashierName]) {
      cashierSalesMap[s.cashierName] = { ciro: 0, count: 0 };
    }
    cashierSalesMap[s.cashierName].ciro += isPartialReturn(s) ? -s.grandTotal : s.grandTotal;
    if (!isPartialReturn(s)) cashierSalesMap[s.cashierName].count += 1;
  });

  const cashierReportData = Object.entries(cashierSalesMap).map(([name, val]) => ({
    name,
    ciro: parseFloat(val.ciro.toFixed(2)),
    count: val.count
  }));

  // Best & worst selling products
  const productSalesMap: Record<string, { name: string; qty: number; total: number; profit: number; unit: string }> = {};
  filteredSales.filter((s) => !s.isReturned || isPartialReturn(s)).forEach((s) => {
    const sign = isPartialReturn(s) ? -1 : 1;
    const lineSum = s.details.reduce((a, d) => a + d.totalPrice, 0);
    const scale = lineSum > 0 ? s.grandTotal / lineSum : 1;
    s.details.forEach((d) => {
      if (!productSalesMap[d.productId]) {
        productSalesMap[d.productId] = { name: d.productName, qty: 0, total: 0, profit: 0, unit: d.unit || "Adet" };
      }
      const scaledLine = d.totalPrice * scale;
      productSalesMap[d.productId].qty += sign * d.quantity;
      productSalesMap[d.productId].total += sign * scaledLine;
      productSalesMap[d.productId].profit += sign * (lineExVat(scaledLine, d.vatRate) - d.purchasePrice * d.quantity);
    });
  });

  const productPerformance = Object.entries(productSalesMap)
    .map(([id, val]) => ({
      id,
      ...val
    }))
    .filter((item) => item.qty > 0);

  // En Çok Ciro Getiren: etiketle tutarlı olması için ciro (total) bazlı sıralama
  const bestSellers = [...productPerformance].sort((a, b) => b.total - a.total).slice(0, 10);
  // En Az Satan / Atıl Ürünler: adet bazlı artan sıralama (en az satılan önce)
  const worstSellers = [...productPerformance].sort((a, b) => a.qty - b.qty).slice(0, 10);

  // KDV report — paylaşılan netVatBreakdownByRate servisi (T28 ile tutarlı)
  const vatBreakdown = netVatBreakdownByRate(filteredSales);
  const vatRates = Object.keys(vatBreakdown).map(Number).sort((a, b) => a - b);

  // Kanal bazlı satışlar (Market / Yemek) — kısmi iadeler netleştirilir
  const marketSalesFiltered = filteredSales.filter(s =>
    s.saleChannel !== "Yemek" && (!s.isReturned || isPartialReturn(s))
  );
  const yemekSalesFiltered = filteredSales.filter(s =>
    s.saleChannel === "Yemek" && (!s.isReturned || isPartialReturn(s))
  );
  const marketPay = netPaymentTotals(marketSalesFiltered);
  const yemekPay = netPaymentTotals(yemekSalesFiltered);
  const marketCiro = Object.values(marketPay).reduce((a, b) => a + b, 0);
  const yemekCiro = Object.values(yemekPay).reduce((a, b) => a + b, 0);
  const marketNakit = marketPay["Nakit"];
  const marketPos = marketPay["Kredi Kartı"] + marketPay["Banka Kartı"] + marketPay["Havale"];
  const yemekNakit = yemekPay["Nakit"];
  const yemekPos = yemekPay["Kredi Kartı"] + yemekPay["Banka Kartı"] + yemekPay["Havale"];

  // Client-side CSV exporter helper
  const handleExportCSV = (reportName: string, headers: string[], rows: any[][]) => {
    downloadCsv(`${reportName}_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6" id="reports-module-container">
      {/* Top Banner and Printing controls */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-5.5 h-5.5 text-blue-600" />
            Finansal Raporlar ve Analitik
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Marketinizin ciro, kar, vergi oranları, fire durumları ve kasiyer başarı oranlarını buradan analiz edin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Hızlı tarih aralığı butonları */}
          <div className="flex items-center gap-1">
            {([
              { label: "Bugün", days: 0 },
              { label: "Son 7 Gün", days: 6 },
              { label: "Bu Ay", days: -1 },
            ] as const).map(({ label, days }) => (
              <button
                key={label}
                onClick={() => {
                  if (days === -1) {
                    setDateFrom(today.slice(0, 7) + "-01");
                  } else {
                    const d = new Date();
                    d.setDate(d.getDate() - days);
                    setDateFrom(businessDate(d));
                  }
                  setDateTo(today);
                }}
                className="text-[10px] font-bold px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-600 dark:bg-slate-800 dark:hover:bg-blue-950/30 text-slate-600 dark:text-slate-300 transition cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
          {/* Tarih Aralığı Filtresi */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              max={dateTo || today}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-transparent text-slate-700 dark:text-slate-300 text-xs font-semibold outline-none w-32"
              title="Başlangıç tarihi"
            />
            <span className="text-slate-400 text-xs">—</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom}
              max={today}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-transparent text-slate-700 dark:text-slate-300 text-xs font-semibold outline-none w-32"
              title="Bitiş tarihi"
            />
            {(dateFrom || dateTo) && (
              <button
                onClick={() => { setDateFrom(""); setDateTo(""); }}
                className="text-[10px] font-bold text-rose-500 hover:text-rose-700 ml-1"
                title="Filtreyi temizle"
              >
                ✕
              </button>
            )}
          </div>
          {(dateFrom || dateTo) && (
            <span className="text-[10px] font-bold text-blue-600 bg-blue-50 dark:bg-blue-950/30 px-2 py-1 rounded-lg">
              {filteredSales.length} fiş · {dateFrom || "…"} – {dateTo || "…"}
            </span>
          )}
          <button
            id="print-report-btn"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Yazdır / PDF Kaydet
          </button>
        </div>
      </div>

      {/* Sub tabs navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b pb-3 border-slate-100 shrink-0" id="reports-tab-bar">
        {[
          { id: "sales", label: "Ciro & Kasiyer Satışları", icon: TrendingUp },
          { id: "profit", label: "Kar-Zarar Tablosu", icon: TrendingDown },
          { id: "stock", label: "Stok Değeri & Fireler", icon: Package },
          { id: "tax", label: "KDV Vergi Analizi", icon: Percent }
        ].map((tab) => {
          const IconComp = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`text-xs font-bold px-4 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 ${
                isSelected
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-white hover:bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200"
              }`}
            >
              <IconComp className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB CONTENTS 1: SALES */}
      {activeTab === "sales" && (
        <div className="space-y-6" id="tab-sales-reports">
          {/* Charts: Hourly & Cashier bar */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Hourly sales distribution */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 shadow-xs">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Gün İçi Saatlik Satış Yoğunluğu</h4>
                  <p className="text-[10px] text-slate-400">Saat bazlı müşteri yoğunluğu ve işlem hacmi</p>
                </div>
                <Clock className="w-4 h-4 text-slate-400" />
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={hourlyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <XAxis dataKey="hour" stroke="#94a3b8" fontSize={10} />
                    <YAxis stroke="#94a3b8" fontSize={10} />
                    <Tooltip contentStyle={{ backgroundColor: "#1e293b", color: "#fff", border: "none", fontSize: "11px" }} />
                    <Line type="monotone" dataKey="Ciro" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Cashier performance bar chart */}
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 shadow-xs">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Kasiyer Satış Dağılımı</h4>
                  <p className="text-[10px] text-slate-400">Kasiyerlerin toplam ciro ve fiş katkısı</p>
                </div>
                <Award className="w-4 h-4 text-slate-400" />
              </div>
              <div className="h-60">
                {cashierReportData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                    Bu dönemde satış verisi bulunamadı.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cashierReportData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={9} />
                      <YAxis stroke="#94a3b8" fontSize={10} />
                      <Tooltip contentStyle={{ backgroundColor: "#1e293b", color: "#fff", border: "none", fontSize: "11px" }} />
                      <Bar dataKey="ciro" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Kanal Bazlı Satış Özeti */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 shadow-xs">
              <h4 className="font-bold text-slate-800 dark:text-white text-sm mb-4 flex items-center gap-2">
                🛒 Market Kanalı
                <span className="ml-auto text-xs font-black text-indigo-600">{marketCiro.toFixed(2)} {currency}</span>
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Nakit Satış</span>
                  <span className="font-bold text-emerald-600">{marketNakit.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">POS / Kart</span>
                  <span className="font-bold text-blue-600">{marketPos.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between items-center border-t pt-2 mt-2">
                  <span className="text-slate-400">Fiş Adedi</span>
                  <span className="font-bold text-slate-700 dark:text-slate-200">{marketSalesFiltered.filter(s => !isPartialReturn(s)).length}</span>
                </div>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-orange-100 dark:border-orange-900/30 shadow-xs">
              <h4 className="font-bold text-slate-800 dark:text-white text-sm mb-4 flex items-center gap-2">
                🍽️ Yemek Kanalı
                <span className="ml-auto text-xs font-black text-orange-600">{yemekCiro.toFixed(2)} {currency}</span>
              </h4>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Nakit Satış</span>
                  <span className="font-bold text-emerald-600">{yemekNakit.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">POS / Kart</span>
                  <span className="font-bold text-blue-600">{yemekPos.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between items-center border-t pt-2 mt-2">
                  <span className="text-slate-400">Fiş Adedi</span>
                  <span className="font-bold text-slate-700 dark:text-slate-200">{yemekSalesFiltered.filter(s => !isPartialReturn(s)).length}</span>
                </div>
              </div>
              {yemekSalesFiltered.length === 0 && (
                <p className="text-[10px] text-orange-400 italic mt-2">Bu dönemde yemek kanalında satış yok.</p>
              )}
            </div>
          </div>

          {/* Kategori Satış Dağılımı Bar Chart */}
          {categoryReportData.length > 0 && (
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 shadow-xs">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h4 className="font-bold text-slate-800 dark:text-white text-sm">Kategori Bazlı Ciro Dağılımı</h4>
                  <p className="text-[10px] text-slate-400">Kategorilerin toplam ciro içindeki payı</p>
                </div>
                <Layers className="w-4 h-4 text-slate-400" />
              </div>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryReportData} layout="vertical" margin={{ top: 0, right: 20, left: 60, bottom: 0 }}>
                    <XAxis type="number" stroke="#94a3b8" fontSize={10} />
                    <YAxis type="category" dataKey="Kategori" stroke="#94a3b8" fontSize={9} width={55} />
                    <Tooltip contentStyle={{ backgroundColor: "#1e293b", color: "#fff", border: "none", fontSize: "11px" }} formatter={(v) => `${Number(v).toFixed(2)} ${currency}`} />
                    <Legend wrapperStyle={{ fontSize: "10px" }} />
                    <Bar dataKey="Ciro" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="Kar" fill="#10b981" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Tables: Best & Worst sellers */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Top 10 Best Sellers */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 overflow-hidden">
              <div className="p-4 border-b bg-slate-50 flex justify-between items-center">
                <span className="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1">
                  <Award className="w-4 h-4 text-amber-500" /> En Çok Ciro Getiren 10 Ürün
                </span>
                <button
                  onClick={() => handleExportCSV("En_Cok_Satanlar", ["Urun Adi", "Miktar", "Toplam Ciro"], bestSellers.map(b => [b.name, b.qty, b.total]))}
                  className="text-[10px] text-blue-600 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Excel İndir
                </button>
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b bg-slate-50 text-slate-400 font-bold">
                      <th className="p-3">Sıra</th>
                      <th className="p-3">Ürün Adı</th>
                      <th className="p-3 text-center">Birim Satış</th>
                      <th className="p-3 text-right">Kazanılan Ciro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {bestSellers.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50/50">
                        <td className="p-3 font-bold text-slate-400 text-center w-12">{index + 1}</td>
                        <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">{item.name}</td>
                        <td className="p-3 text-center font-bold text-slate-600 dark:text-slate-300">{item.qty} {item.unit}</td>
                        <td className="p-3 text-right font-black text-emerald-600">{item.total.toFixed(2)} {currency}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Top 10 Worst Sellers */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 overflow-hidden">
              <div className="p-4 border-b bg-slate-50 flex justify-between items-center">
                <span className="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1">
                  <TrendingDown className="w-4 h-4 text-rose-500" /> En Az Satan / Atıl Ürünler (10 Ürün)
                </span>
                <button
                  onClick={() => handleExportCSV("Atil_Urunler", ["Urun Adi", "Miktar", "Toplam Ciro"], worstSellers.map(b => [b.name, b.qty, b.total]))}
                  className="text-[10px] text-rose-600 font-bold hover:underline cursor-pointer flex items-center gap-1"
                >
                  <Download className="w-3 h-3" /> Excel İndir
                </button>
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b bg-slate-50 text-slate-400 font-bold">
                      <th className="p-3">Sıra</th>
                      <th className="p-3">Ürün Adı</th>
                      <th className="p-3 text-center">Birim Satış</th>
                      <th className="p-3 text-right">Kazanılan Ciro</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {worstSellers.map((item, index) => (
                      <tr key={index} className="hover:bg-slate-50/50">
                        <td className="p-3 font-bold text-slate-400 text-center w-12">{index + 1}</td>
                        <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">{item.name}</td>
                        <td className="p-3 text-center font-semibold text-slate-500 dark:text-slate-400">{item.qty} {item.unit}</td>
                        <td className="p-3 text-right font-semibold text-slate-600 dark:text-slate-300">{item.total.toFixed(2)} {currency}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENTS 2: PROFIT / LOSS */}
      {activeTab === "profit" && (
        <div className="space-y-6" id="tab-profit-reports">
          {/* Big overall financial ledgers */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between">
              <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Hasılat (KDV Dahil)</p>
              <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">{totalCiro.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}</h3>
              <span className="text-[10px] text-slate-500 font-semibold mt-2">
                KDV hariç matrah: {totalCiroExVat.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
              </span>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between">
              <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Satılan Malların Maliyeti (SMM)</p>
              <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">{totalCost.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}</h3>
              <p className="text-[10px] text-slate-400 mt-2">Alış fiyatı KDV hariç maliyet</p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-rose-100 flex flex-col justify-between">
              <p className="text-xs text-rose-400 font-bold uppercase tracking-wider">POS Terminal Komisyonları</p>
              <h3 className="text-xl font-black text-rose-600 dark:text-rose-400 mt-2 break-all">-{totalPosKomisyon.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}</h3>
              <p className="text-[10px] text-slate-400 mt-2">
                K.K: %{posKomisyonKrediKarti} · B.K: %{posKomisyonBankaKarti} · Hav: %{posKomisyonHavale}
              </p>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between">
              <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Net Brüt Kar</p>
              <h3 className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-2 break-all">{totalProfit.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}</h3>
              <p className="text-[10px] text-emerald-600 font-medium mt-2">
                Kar Marjı: %{totalCiroExVat > 0 ? ((totalProfit / totalCiroExVat) * 100).toFixed(1) : 0} (matrah − SMM − POS)
              </p>
            </div>
          </div>

          {/* Table: Category sales ciro, cost, profit margins */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 overflow-hidden">
            <div className="p-4 border-b bg-slate-50 flex justify-between items-center">
              <span className="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1">
                <Layers className="w-4.5 h-4.5" /> Kategori Bazlı Kar-Zarar Dağılım Listesi
              </span>
              <button
                onClick={() => handleExportCSV("Kategori_Kar_Zarar", ["Kategori", "Ciro", "Kar", "Adet"], categoryReportData.map(c => [c.Kategori, c.Ciro, c.Kar, c.Adet]))}
                className="text-[10px] text-blue-600 font-bold hover:underline cursor-pointer flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Excel İndir
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b bg-slate-50 text-slate-400 font-bold uppercase">
                    <th className="p-4 font-semibold">Kategori Adı</th>
                    <th className="p-4 font-semibold text-center">Satılan Adet/Kg</th>
                    <th className="p-4 font-semibold text-right">Elde Edilen Ciro</th>
                    <th className="p-4 font-semibold text-right">Hesaplanan Net Kar</th>
                    <th className="p-4 font-semibold text-center">Kar Marjı (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categoryReportData.map((c, index) => {
                    const margin = c.Ciro > 0 ? ((c.Kar / c.Ciro) * 100).toFixed(1) : "0";
                    return (
                      <tr key={index} className="hover:bg-slate-50/50">
                        <td className="p-4 font-bold text-slate-800">{c.Kategori}</td>
                        <td className="p-4 text-center font-bold text-slate-600">{c.Adet}</td>
                        <td className="p-4 text-right font-semibold text-slate-700">{c.Ciro.toFixed(2)} {currency}</td>
                        <td className="p-4 text-right font-extrabold text-emerald-600">{c.Kar.toFixed(2)} {currency}</td>
                        <td className="p-4 text-center">
                          <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                            %{margin}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENTS 3: STOCK */}
      {activeTab === "stock" && (
        <div className="space-y-6" id="tab-stock-reports">
          {/* Stock wastage, returns, value statement */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-rose-50/40 p-5 rounded-2xl border border-rose-100 flex flex-col justify-between">
              <p className="text-xs text-rose-700 font-bold uppercase tracking-wider flex items-center gap-1">
                <AlertTriangle className="w-4 h-4 text-rose-500 animate-pulse" /> Fire & Zayiat Raporu
              </p>
              <h3 className="text-xl font-black text-rose-700 mt-2 break-all">
                -{totalWastageCost.toFixed(2)} {currency}
              </h3>
              <p className="text-[10px] text-rose-600 font-medium mt-1">
                Kayıtlara girilen toplam zayiat: {totalWastageCount} birim fire ürünü
              </p>
            </div>

            {/* T3-09: iade satış maliyet göstergesi */}
            <div className="bg-amber-50/40 p-5 rounded-2xl border border-amber-100 flex flex-col justify-between">
              <p className="text-xs text-amber-700 font-bold uppercase tracking-wider flex items-center gap-1">
                <TrendingDown className="w-4 h-4 text-amber-500" /> İade Satışlar
              </p>
              <h3 className="text-xl font-black text-amber-700 mt-2 break-all">
                {filteredSales.filter(s => s.isReturned).length} Fiş
              </h3>
              <p className="text-[10px] text-amber-600 font-medium mt-1">
                Ciro iadesi: -{totalReturnedAmount.toFixed(2)} {currency} | Stoka dönen maliyet: +{totalReturnedCost.toFixed(2)} {currency}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between">
              <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">Depo Stok Değeri Bilançosu</p>
              <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">
                {products.reduce((acc, p) => acc + p.currentStock * p.purchasePrice, 0).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
              </h3>
              <p className="text-[10px] text-slate-400 mt-1">Sistemdeki tüm ürünlerin maliyet değerleri toplamı</p>
            </div>
          </div>

          {/* Understock table indicators */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 overflow-hidden">
            <div className="p-4 border-b bg-slate-50 flex justify-between items-center">
              <span className="font-bold text-slate-800 text-xs uppercase tracking-wider flex items-center gap-1.5">
                <Package className="w-4.5 h-4.5" /> Kritik Stok Seviyesindeki Ürünler
              </span>
              <button
                onClick={() => handleExportCSV(
                  "Kritik_Stok",
                  ["Barkod", "Urun Adi", "Kategori", "Min Stok", "Mevcut Stok"],
                  products.filter(p => p.currentStock <= p.minStock).map(p => [p.barcode, p.name, p.category, p.minStock, p.currentStock])
                )}
                className="text-[10px] text-blue-600 font-bold hover:underline cursor-pointer flex items-center gap-1"
              >
                <Download className="w-3 h-3" /> Excel İndir
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b bg-slate-50 text-slate-400 font-semibold">
                    <th className="p-3">Barkod</th>
                    <th className="p-3">Ürün Adı</th>
                    <th className="p-3">Kategori</th>
                    <th className="p-3 text-center">Kritik Stok Sınırı</th>
                    <th className="p-3 text-center">Mevcut Stok</th>
                    <th className="p-3 text-center">Durum</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.filter(p => p.currentStock <= p.minStock).map((p, idx) => (
                    <tr key={idx} className="hover:bg-rose-50/10">
                      <td className="p-3 font-mono">{p.barcode}</td>
                      <td className="p-3 font-bold text-slate-800">{p.name}</td>
                      <td className="p-3 text-slate-500">{p.category}</td>
                      <td className="p-3 text-center font-bold">{p.minStock} {p.unit}</td>
                      <td className="p-3 text-center font-black text-rose-600">{p.currentStock} {p.unit}</td>
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[9px] font-bold rounded-full animate-pulse">Eksik Stok</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENTS 4: TAXES */}
      {activeTab === "tax" && (
        <div className="space-y-6" id="tab-tax-reports">
          {/* Tax breakdown summary */}
          {vatRates.length === 0 ? (
            <div className="bg-slate-50 dark:bg-slate-800 rounded-2xl p-8 text-center text-slate-400 text-sm">
              Bu dönemde KDV'li satış bulunamadı.
            </div>
          ) : (
            <div className={`grid gap-5 ${vatRates.length <= 2 ? "grid-cols-1 sm:grid-cols-2" : vatRates.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4"}`}>
              {vatRates.map((rate) => {
                const data = vatBreakdown[rate] || { ciro: 0, vat: 0 };
                return (
                  <div key={rate} className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 flex flex-col justify-between shadow-xs">
                    <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">%{rate} KDV Sınıfı</p>
                    <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">
                      {data.vat.toFixed(2)} {currency}
                    </h3>
                    <div className="text-[10px] text-slate-400 mt-2 font-medium">
                      Matrah: {(data.ciro - data.vat).toFixed(2)} · Ciro: {data.ciro.toFixed(2)} {currency}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 p-5">
            <h4 className="font-bold text-slate-800 text-sm mb-4 flex items-center gap-1.5">
              <Percent className="w-5 h-5 text-blue-500" /> KDV Vergi Bildirim Matrisi
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed mb-4">
              Aşağıdaki matris, faturalardan toplanan KDV tutarlarını sınıflandırır. Muhasebe departmanı vergi beyannamelerinde bu matrisi referans alabilir.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse border border-slate-200">
                <thead>
                  <tr className="border-b bg-slate-50 text-slate-500 font-bold">
                    <th className="p-3 border">KDV Sınıfı</th>
                    <th className="p-3 border text-right">Matrah (KDV Hariç Tutar)</th>
                    <th className="p-3 border text-right">Hesaplanan KDV Tutarı</th>
                    <th className="p-3 border text-right">Genel Toplam (KDV Dahil)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-150">
                  {vatRates.map((rate) => {
                    const data = vatBreakdown[rate] || { ciro: 0, vat: 0 };
                    const matrah = data.ciro - data.vat;
                    return (
                      <tr key={rate}>
                        <td className="p-3 border font-bold text-slate-800">KDV %{rate} Sınıfı</td>
                        <td className="p-3 border text-right font-semibold text-slate-600">{matrah.toFixed(2)}</td>
                        <td className="p-3 border text-right font-bold text-blue-600">{data.vat.toFixed(2)}</td>
                        <td className="p-3 border text-right font-extrabold text-slate-900">{data.ciro.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-black text-slate-900">
                    <td className="p-3 border">TOPLAM BEYAN</td>
                    <td className="p-3 border text-right">
                      {vatRates.reduce((acc, r) => acc + ((vatBreakdown[r]?.ciro || 0) - (vatBreakdown[r]?.vat || 0)), 0).toFixed(2)}
                    </td>
                    <td className="p-3 border text-right text-blue-700">
                      {vatRates.reduce((acc, r) => acc + (vatBreakdown[r]?.vat || 0), 0).toFixed(2)}
                    </td>
                    <td className="p-3 border text-right">
                      {vatRates.reduce((acc, r) => acc + (vatBreakdown[r]?.ciro || 0), 0).toFixed(2)} {currency}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
