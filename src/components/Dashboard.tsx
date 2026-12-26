/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import {
  TrendingUp,
  Package,
  AlertTriangle,
  ShoppingBag,
  ArrowRight,
  ArrowUpRight,
  DollarSign,
  Layers,
  Award,
  PlusCircle,
  Truck
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Product, Sale, Supplier, Customer } from "../types";
import { businessDate } from "../utils/date";
import { isPartialReturn, netRevenue, saleCostContribution, saleExVatRevenueContribution } from "../utils/salesNet";
import { getPosKomisyon } from "../utils/payments";

interface DashboardProps {
  products: Product[];
  sales: Sale[];
  suppliers: Supplier[];
  customers: Customer[];
  currency: string;
  posKomisyonKrediKarti: number;
  posKomisyonBankaKarti: number;
  posKomisyonHavale: number;
  onNavigate: (view: string) => void;
}

export default function Dashboard({
  products,
  sales,
  suppliers,
  customers,
  currency,
  posKomisyonKrediKarti,
  posKomisyonBankaKarti,
  posKomisyonHavale,
  onNavigate
}: DashboardProps) {
  const komisyonRates = { krediKarti: posKomisyonKrediKarti, bankaKarti: posKomisyonBankaKarti, havale: posKomisyonHavale };

  // Compute Stats
  const today = businessDate();

  // s.date UTC ISO'dur; gün karşılaştırması İstanbul iş gününe çevrilerek yapılır
  // (aksi halde 00:00–03:00 arası satışlar bir önceki güne düşer)
  const todayDocs = sales.filter((s) =>
    businessDate(s.date) === today && (!s.isReturned || isPartialReturn(s))
  );
  const todayCiro = netRevenue(todayDocs);

  // Bugünkü kar: KDV hariç hasılat - maliyet - POS komisyonu
  const profitOf = (docs: Sale[]) => docs.reduce((acc, s) => {
    const sign = isPartialReturn(s) ? -1 : 1;
    return acc + saleExVatRevenueContribution(s) - saleCostContribution(s) - sign * getPosKomisyon(s, komisyonRates);
  }, 0);
  const todayProfit = profitOf(todayDocs);

  // Monthly stats (current month)

  // Stock items stats
  const totalStockItems = products.reduce((acc, p) => acc + p.currentStock, 0);
  const totalStockValue = products.reduce(
    (acc, p) => acc + p.currentStock * p.purchasePrice,
    0
  );
  const criticalStockItems = products.filter((p) => p.currentStock <= p.minStock);

  const todayStr = businessDate();
  const warnDate = new Date();
  warnDate.setDate(warnDate.getDate() + 30);
  const warnDateStr = businessDate(warnDate);
  const sktExpiredItems = products.filter((p) => p.expiryDate && p.expiryDate < todayStr);
  const sktSoonItems = products.filter((p) => p.expiryDate && p.expiryDate >= todayStr && p.expiryDate <= warnDateStr);

  type AlertItem = (typeof products)[0] & { alertType: "stock" | "skt_expired" | "skt_soon" };
  const seenIds = new Set<string>();
  const allAlerts: AlertItem[] = [
    ...criticalStockItems.map((p) => ({ ...p, alertType: "stock" as const })),
    ...sktExpiredItems.map((p) => ({ ...p, alertType: "skt_expired" as const })),
    ...sktSoonItems.map((p) => ({ ...p, alertType: "skt_soon" as const }))
  ].filter((p) => { if (seenIds.has(p.id)) return false; seenIds.add(p.id); return true; });

  // 1. Chart Data: Weekly Sales Trend (Last 7 Days)
  const daysOfWeek = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const last7DaysData = Array.from({ length: 7 })
    .map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const dateStr = businessDate(d);
      const dayName = daysOfWeek[d.getDay()];

      const dayDocs = sales.filter((s) =>
        businessDate(s.date) === dateStr && (!s.isReturned || isPartialReturn(s))
      );
      const revenue = netRevenue(dayDocs);
      const profit = profitOf(dayDocs);

      return {
        name: dayName,
        Ciro: parseFloat(revenue.toFixed(2)),
        Kar: parseFloat(profit.toFixed(2))
      };
    });

  // 2. Chart Data: Category Breakdown (genel indirim ölçekli, kısmi iadeler düşülür)
  const categorySalesMap: Record<string, number> = {};
  sales
    .filter((s) => !s.isReturned || isPartialReturn(s))
    .forEach((s) => {
      const sign = isPartialReturn(s) ? -1 : 1;
      const lineSum = s.details.reduce((a, d) => a + d.totalPrice, 0);
      const scale = lineSum > 0 ? s.grandTotal / lineSum : 1;
      s.details.forEach((d) => {
        const prod = products.find((p) => p.id === d.productId);
        const cat = d.category || prod?.category || "Diğer";
        categorySalesMap[cat] = (categorySalesMap[cat] || 0) + sign * d.totalPrice * scale;
      });
    });

  const categoryChartData = Object.entries(categorySalesMap)
    .map(([name, value]) => ({
      name,
      value: parseFloat(value.toFixed(2))
    }))
    .filter((item) => item.value > 0);
  const categoryChartTotal = categoryChartData.reduce((a, c) => a + c.value, 0);

  const COLORS = ["#1D1D1F", "#3A3A3C", "#636366", "#8E8E93", "#AEAEB2", "#C7C7CC", "#E5E5EA"];

  // 3. Best Sellers calculation
  const productSalesMap: Record<string, { name: string; qty: number; total: number; unit: string }> = {};
  sales
    .filter((s) => !s.isReturned || isPartialReturn(s))
    .forEach((s) => {
      const sign = isPartialReturn(s) ? -1 : 1;
      const lineSum = s.details.reduce((a, d) => a + d.totalPrice, 0);
      const scale = lineSum > 0 ? s.grandTotal / lineSum : 1;
      s.details.forEach((d) => {
        if (!productSalesMap[d.productId]) {
          productSalesMap[d.productId] = { name: d.productName, qty: 0, total: 0, unit: d.unit || "Adet" };
        }
        productSalesMap[d.productId].qty += sign * d.quantity;
        productSalesMap[d.productId].total += sign * d.totalPrice * scale;
      });
    });

  const bestSellers = Object.entries(productSalesMap)
    .map(([id, info]) => ({ id, ...info }))
    .filter((item) => item.qty > 0)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  return (
    <div className="space-y-6" id="dashboard-container">
      {/* Top Welcome Alert Banner */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-black dark:text-white">
            Market Yönetim Paneli
          </h1>
          <p className="text-gray-500 dark:text-slate-400 text-xs mt-1">
            Marketinizin günlük satış durumunu, güncel stok seviyelerini ve finansal özetinizi buradan izleyin.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            id="quick-pos-btn"
            onClick={() => onNavigate("pos")}
            className="flex items-center gap-2 bg-brand-black hover:bg-slate-800 dark:bg-white dark:text-brand-black dark:hover:bg-slate-100 text-white px-4 py-2.5 rounded-lg font-semibold transition text-xs cursor-pointer shadow-xs"
          >
            <ShoppingBag className="w-4 h-4" />
            Yeni Satış (POS)
          </button>
          <button
            id="quick-product-btn"
            onClick={() => onNavigate("products")}
            className="flex items-center gap-2 bg-brand-gray dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-brand-black dark:text-slate-200 px-4 py-2.5 rounded-lg font-semibold transition text-xs border border-brand-border dark:border-slate-700 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            Ürün Ekle
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6" id="stats-grid">
        {/* Stat 1: Today's Revenue */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs hover:shadow-sm transition-all duration-150">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest">
                Bugünkü Ciro
              </p>
              <h3 className="text-2xl font-bold tracking-tight text-brand-black dark:text-white mt-2">
                {todayCiro.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
              </h3>
            </div>
            <span className="p-2 bg-brand-gray dark:bg-slate-800 text-brand-black dark:text-white rounded-lg">
              <TrendingUp className="w-4.5 h-4.5" />
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-5 text-[11px]">
            <span className="text-brand-black dark:text-white font-semibold flex items-center gap-0.5">
              <ArrowUpRight className="w-3 h-3" />
              {todayDocs.filter(s => !isPartialReturn(s)).length} Fiş
            </span>
            <span className="text-gray-400 dark:text-slate-500">Bugünkü toplam satış</span>
          </div>
        </div>

        {/* Stat 2: Today's Profit */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs hover:shadow-sm transition-all duration-150">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest">
                Bugünkü Brüt Kar
              </p>
              <h3 className="text-2xl font-bold tracking-tight text-brand-black dark:text-emerald-400 mt-2">
                {todayProfit.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
              </h3>
            </div>
            <span className="p-2 bg-brand-gray dark:bg-slate-800 text-brand-black dark:text-white rounded-lg">
              <DollarSign className="w-4.5 h-4.5" />
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-5 text-[11px]">
            <span className="font-semibold text-gray-600 dark:text-slate-300">
              %{todayCiro > 0 ? ((todayProfit / todayCiro) * 100).toFixed(0) : 0} Marj
            </span>
            <span className="text-gray-400 dark:text-slate-500">Alış/Satış arası brüt kar</span>
          </div>
        </div>

        {/* Stat 3: Total Stock Items */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs hover:shadow-sm transition-all duration-150">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest">
                Toplam Stok Adedi
              </p>
              <h3 className="text-2xl font-bold tracking-tight text-brand-black dark:text-white mt-2">
                {totalStockItems.toLocaleString("tr-TR")} <span className="text-xs font-normal text-gray-400">Birim</span>
              </h3>
            </div>
            <span className="p-2 bg-brand-gray dark:bg-slate-800 text-brand-black dark:text-white rounded-lg">
              <Package className="w-4.5 h-4.5" />
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-5 text-[11px]">
            <span className="text-gray-600 dark:text-slate-300 font-semibold">
              {totalStockValue.toLocaleString("tr-TR", { minimumFractionDigits: 0 })} {currency}
            </span>
            <span className="text-gray-400 dark:text-slate-500">Mali Değer (Maliyet Bazlı)</span>
          </div>
        </div>

        {/* Stat 4: Critical Stock Items */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs hover:shadow-sm transition-all duration-150">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-[10px] font-bold text-gray-400 dark:text-slate-500 uppercase tracking-widest">
                Kritik Stok Uyarıları
              </p>
              <h3 className={`text-2xl font-bold tracking-tight mt-2 ${allAlerts.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-brand-black dark:text-white'}`}>
                {allAlerts.length} Ürün
              </h3>
            </div>
            <span className={`p-2 rounded-lg ${allAlerts.length > 0 ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400' : 'bg-brand-gray dark:bg-slate-800 text-brand-black dark:text-white'}`}>
              <AlertTriangle className="w-4.5 h-4.5" />
            </span>
          </div>
          <div className="flex items-center justify-between mt-5 text-[11px]">
            <span className="text-gray-400 dark:text-slate-500">Acil alım bekleyenler</span>
            {allAlerts.length > 0 && (
              <button
                id="view-critical-stock-link"
                onClick={() => onNavigate("stock")}
                className="text-brand-black dark:text-white font-semibold flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                İncele
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6" id="charts-container">
        {/* Weekly Trend (Large) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h4 className="font-bold text-brand-black dark:text-white text-base">Haftalık Satış ve Kar Analizi</h4>
              <p className="text-gray-400 dark:text-slate-500 text-xs mt-0.5">Son 7 günlük ciro ve kar grafiği</p>
            </div>
            <span className="text-[10px] font-bold text-brand-black dark:text-white bg-brand-gray dark:bg-slate-800 px-2.5 py-1 rounded-md uppercase tracking-wider">{currency}</span>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={last7DaysData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCiro" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D1D1F" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#1D1D1F" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorKar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8E8E93" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#8E8E93" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="name" stroke="#AEAEB2" fontSize={10} tickLine={false} />
                <YAxis stroke="#AEAEB2" fontSize={10} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1D1D1F",
                    borderRadius: "8px",
                    color: "#fff",
                    border: "none",
                    fontSize: "11px"
                  }}
                />
                <Area type="monotone" dataKey="Ciro" stroke="#1D1D1F" strokeWidth={2} fillOpacity={1} fill="url(#colorCiro)" />
                <Area type="monotone" dataKey="Kar" stroke="#8E8E93" strokeWidth={2} fillOpacity={1} fill="url(#colorKar)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Category breakdown Pie Chart */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <div>
            <h4 className="font-bold text-brand-black dark:text-white text-base">Kategori Dağılımı</h4>
            <p className="text-gray-400 dark:text-slate-500 text-xs mt-0.5">Satışların kategorilere göre payı</p>
          </div>
          <div className="h-56 relative flex items-center justify-center my-3">
            {categoryChartData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={80}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {categoryChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => [
                        `${value} ${currency} (%${categoryChartTotal > 0 ? ((Number(value) / categoryChartTotal) * 100).toFixed(1) : "0"})`,
                        "Ciro"
                      ]}
                      contentStyle={{
                        backgroundColor: "#1e293b",
                        borderRadius: "8px",
                        color: "#fff",
                        border: "none",
                        fontSize: "11px"
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                {/* Pastanın merkezinde pastayla aynı veri (tüm kategori cirosu) gösterilir */}
                <div className="absolute flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">Toplam</span>
                  <span className="text-lg font-bold text-slate-800 dark:text-slate-100">
                    {categoryChartTotal.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} {currency}
                  </span>
                </div>
              </>
            ) : (
              <div className="text-slate-400 dark:text-slate-500 text-xs">Henüz satış yapılmadı.</div>
            )}
          </div>
          {/* Custom legends with scroll/flex */}
          <div className="grid grid-cols-2 gap-2 text-xs overflow-y-auto max-h-24 pr-1">
            {categoryChartData.slice(0, 6).map((item, index) => (
              <div key={item.name} className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: COLORS[index % COLORS.length] }}
                />
                <span className="text-slate-600 dark:text-slate-300 truncate font-medium">
                  {item.name}: <span className="font-bold text-slate-900 dark:text-white">{item.value.toFixed(0)} {currency}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Best Sellers & Critical Stocks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" id="bottom-grid">
        {/* Top Products */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Award className="w-4.5 h-4.5 text-brand-black dark:text-white" />
              <h4 className="font-bold text-brand-black dark:text-white text-base">En Çok Satan Ürünler</h4>
            </div>
            <button
              id="view-all-reports-1"
              onClick={() => onNavigate("reports")}
              className="text-xs font-semibold text-brand-black dark:text-white hover:underline cursor-pointer flex items-center gap-0.5"
            >
              Tümünü Gör <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-brand-border dark:border-slate-800 text-gray-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 pb-2 font-medium">Ürün Adı</th>
                  <th className="py-2.5 pb-2 text-center font-medium">Satılan Miktar</th>
                  <th className="py-2.5 pb-2 text-right font-medium">Kazanılan Ciro</th>
                </tr>
              </thead>
              <tbody>
                {bestSellers.length > 0 ? (
                  bestSellers.map((item, index) => (
                    <tr
                      key={item.id}
                      className="border-b last:border-0 border-brand-gray dark:border-slate-800/50 hover:bg-brand-gray/50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2.5 flex items-center gap-2">
                        <span className="flex items-center justify-center w-5 h-5 rounded bg-brand-gray dark:bg-slate-800 text-[10px] font-bold text-brand-black dark:text-slate-300">
                          {index + 1}
                        </span>
                        <span className="font-semibold text-brand-black dark:text-slate-200">{item.name}</span>
                      </td>
                      <td className="py-2.5 text-center font-semibold text-gray-600 dark:text-slate-300">
                        {item.qty} {item.unit}
                      </td>
                      <td className="py-2.5 text-right font-bold text-brand-black dark:text-white">
                        {item.total.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-gray-400">
                      Henüz satış kaydı bulunmamaktadır.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Critical Stocks & Expiry Watch */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4.5 h-4.5 text-rose-500" />
              <h4 className="font-bold text-brand-black dark:text-white text-base">Kritik Stok & SKT Takibi</h4>
            </div>
            <button
              id="view-all-stock-1"
              onClick={() => onNavigate("stock")}
              className="text-xs font-semibold text-brand-black dark:text-white hover:underline cursor-pointer flex items-center gap-0.5"
            >
              Stok Yönetimi <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-brand-border dark:border-slate-800 text-gray-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 pb-2 font-medium">Ürün Adı</th>
                  <th className="py-2.5 pb-2 text-center font-medium">Mevcut Stok</th>
                  <th className="py-2.5 pb-2 text-center font-medium">Min Stok</th>
                  <th className="py-2.5 pb-2 text-right font-medium">Durum</th>
                </tr>
              </thead>
              <tbody>
                {allAlerts.length > 0 ? (
                  allAlerts.slice(0, 8).map((p) => (
                    <tr
                      key={p.id + p.alertType}
                      className="border-b last:border-0 border-brand-gray dark:border-slate-800/50 hover:bg-brand-gray/50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-2.5">
                        <div>
                          <p className="font-semibold text-brand-black dark:text-slate-200">{p.name}</p>
                          <p className="text-[10px] text-gray-400 font-mono">
                            {p.barcode} {p.expiryDate ? `| SKT: ${p.expiryDate}` : ""}
                          </p>
                        </div>
                      </td>
                      <td className="py-2.5 text-center font-bold text-rose-600 dark:text-rose-400">
                        {p.currentStock} {p.unit}
                      </td>
                      <td className="py-2.5 text-center text-gray-500 dark:text-slate-400">
                        {p.minStock} {p.unit}
                      </td>
                      <td className="py-2.5 text-right">
                        {p.alertType === "skt_expired" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-red-100 dark:bg-red-950/30 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900/30">
                            SKT Geçmiş!
                          </span>
                        ) : p.alertType === "skt_soon" ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-900/30">
                            SKT Yakın
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 border border-rose-100 dark:border-rose-900/30">
                            Kritik Seviye
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-emerald-600 font-medium">
                      ✓ Tüm ürünlerin stokları yeterli ve SKT sorunsuz.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Supplier & Customer Summary Widgets */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6" id="parties-summary">
        {/* Tedarikçiler Kısa Tablo */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Truck className="w-4.5 h-4.5 text-brand-black dark:text-white" />
              <h4 className="font-bold text-brand-black dark:text-white text-base">Borçlu Tedarikçi Bakiyeleri</h4>
            </div>
            <button
              id="view-all-suppliers"
              onClick={() => onNavigate("suppliers")}
              className="text-xs font-semibold text-brand-black dark:text-white hover:underline cursor-pointer flex items-center gap-0.5"
            >
              Yönet <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-3">
            {suppliers.filter((s) => s.balance > 0).length > 0 ? (
              suppliers
                .filter((s) => s.balance > 0)
                .sort((a, b) => b.balance - a.balance)
                .slice(0, 5)
                .map((s) => (
                  <div key={s.id} className="flex items-center justify-between p-3.5 rounded-lg bg-brand-gray dark:bg-slate-800/40 border border-brand-border dark:border-slate-800">
                    <div>
                      <p className="font-bold text-brand-black dark:text-slate-200 text-xs">{s.companyName}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">Yetkili: {s.authorizedPerson}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-rose-600 dark:text-rose-400 text-xs">
                        {s.balance.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                      </p>
                      <span className="text-[9px] text-gray-400 font-bold uppercase tracking-wider">Borç Durumu</span>
                    </div>
                  </div>
                ))
            ) : (
              <p className="text-center text-xs text-emerald-600 dark:text-emerald-400 py-4 font-medium">✓ Tüm tedarikçi borçları ödenmiş.</p>
            )}
          </div>
        </div>

        {/* Müşteri Borçları / Veresiye Takibi Kısa Tablo */}
        <div className="bg-white dark:bg-slate-900 p-6 rounded-xl border border-brand-border dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-4.5 h-4.5 text-brand-black dark:text-white" />
              <h4 className="font-bold text-brand-black dark:text-white text-base">Veresiye Limitleri & Borçlular</h4>
            </div>
            <button
              id="view-all-customers"
              onClick={() => onNavigate("customers")}
              className="text-xs font-semibold text-brand-black dark:text-white hover:underline cursor-pointer flex items-center gap-0.5"
            >
              Müşteriler <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="space-y-3">
            {customers.filter((c) => c.balance > 0).length > 0 ? (
              customers
                .filter((c) => c.balance > 0)
                .sort((a, b) => b.balance - a.balance)
                .slice(0, 5)
                .map((c) => (
                  <div key={c.id} className="flex items-center justify-between p-3.5 rounded-lg bg-brand-gray dark:bg-slate-800/40 border border-brand-border dark:border-slate-800">
                    <div>
                      <p className="font-bold text-brand-black dark:text-slate-200 text-xs">{c.fullName}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">Puan: {c.loyaltyPoints} PTS</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-rose-600 dark:text-rose-400 text-xs">
                        {c.balance.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                      </p>
                      <span className="text-[9px] text-rose-500 font-bold uppercase tracking-wider">Veresiye Borcu</span>
                    </div>
                  </div>
                ))
            ) : (
              <p className="text-center text-xs text-emerald-600 dark:text-emerald-400 py-4 font-medium">✓ Veresiyeli müşteri bulunmuyor.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
