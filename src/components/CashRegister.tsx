/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState } from "react";
import {
  Wallet,
  PlusCircle,
  X,
  Printer,
  AlertTriangle,
  Download
} from "lucide-react";
import { CashFlow, CashFlowType, Sale } from "../types";
import { netPaymentTotals, isPartialReturn } from "../utils/salesNet";
import { getPosKomisyon } from "../utils/payments";
import { escapeHtml } from "../utils/html";
import { printHtmlDocument } from "../utils/print";
import { newId } from "../utils/id";
import { downloadCsv } from "../utils/csv";
import { isParseError, parsePositive, requireTrimmed } from "../utils/forms";
import { appAlert, appConfirm } from "../ui/dialogs";

interface CashRegisterProps {
  transactions: CashFlow[];
  sales: Sale[];
    currency: string;
  activeUserFullName: string;
  lastZReportTimestamp: number;
  posKomisyonKrediKarti: number;
  posKomisyonBankaKarti: number;
  posKomisyonHavale: number;
  onAddTransaction: (tx: CashFlow) => void;
  onZReport: (openingCash?: number) => boolean | void | Promise<boolean | void>;
}

export default function CashRegister({
  transactions,
  sales,
  currency,
  activeUserFullName,
  lastZReportTimestamp,
  posKomisyonKrediKarti,
  posKomisyonBankaKarti,
  posKomisyonHavale,
  onAddTransaction,
  onZReport
}: CashRegisterProps) {
  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [txType, setTxType] = useState<CashFlowType>("Para Giriş");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");

  // Z Report Modal state
  const [showZModal, setShowZModal] = useState(false);
  const [listPage, setListPage] = useState(1);
  const LIST_PAGE_SIZE = 50;

  // Son Z-Raporundan bu yana olan verileri filtrele (0 = tüm zamanlar)
  const sinceTs = lastZReportTimestamp;
  const periodSales = sinceTs > 0
    ? sales.filter(s => new Date(s.date).getTime() > sinceTs)
    : sales;
  const periodTransactions = sinceTs > 0
    ? transactions.filter(t => new Date(t.date).getTime() > sinceTs)
    : transactions;
  const listPageCount = Math.max(1, Math.ceil(periodTransactions.length / LIST_PAGE_SIZE));
  const safeListPage = Math.min(listPage, listPageCount);
  const pagedTransactions = periodTransactions.slice((safeListPage - 1) * LIST_PAGE_SIZE, safeListPage * LIST_PAGE_SIZE);

  // Kanal bazlı satış ayrımı (kısmi iade belgeleri netleştirme için dahil)
  const marketSales = periodSales.filter(s =>
    s.saleChannel !== "Yemek" && (!s.isReturned || isPartialReturn(s))
  );
  const yemekSales = periodSales.filter(s =>
    s.saleChannel === "Yemek" && (!s.isReturned || isPartialReturn(s))
  );

  // Ödeme tipi bazlı (kısmi iadeler düşülmüş net)
  const paymentTotals = netPaymentTotals(periodSales);
  const cashSales = paymentTotals["Nakit"];
  const krediKartiSales = paymentTotals["Kredi Kartı"];
  const bankaKartiSales = paymentTotals["Banka Kartı"];
  const havaleSales = paymentTotals["Havale"];
  const cardSales = krediKartiSales + bankaKartiSales + havaleSales;
  const veresiyeSales = paymentTotals["Veresiye"];
  const karmaSales = periodSales
    .filter((s) => s.paymentMethod === "Karma" && (!s.isReturned || isPartialReturn(s)))
    .reduce((acc, s) => acc + (isPartialReturn(s) ? -s.grandTotal : s.grandTotal), 0);
  const totalCiro = Object.values(paymentTotals).reduce((a, b) => a + b, 0);

  // Market / Yemek kanalı net kırılım
  const channelTotals = (items: Sale[]) => netPaymentTotals(items);
  const marketPay = channelTotals(marketSales);
  const yemekPay = channelTotals(yemekSales);
  const marketNakit = marketPay["Nakit"];
  const marketPos = marketPay["Kredi Kartı"] + marketPay["Banka Kartı"] + marketPay["Havale"];
  const marketVeresiye = marketPay["Veresiye"];
  const yemekNakit = yemekPay["Nakit"];
  const yemekPos = yemekPay["Kredi Kartı"] + yemekPay["Banka Kartı"] + yemekPay["Havale"];
  const yemekVeresiye = yemekPay["Veresiye"];

  // Komisyon: aktif satışlardan al, kısmi iade oranında geri düş
  const komisyonRates = { krediKarti: posKomisyonKrediKarti, bankaKarti: posKomisyonBankaKarti, havale: posKomisyonHavale };
  const toplamKomisyon = periodSales.reduce((acc, s) => {
    if (isPartialReturn(s)) return acc - getPosKomisyon(s, komisyonRates);
    if (s.isReturned) return acc;
    return acc + getPosKomisyon(s, komisyonRates);
  }, 0);

  // #9: Fiziki nakit (çekmece) = Nakit satış + Manuel giriş + Devir − çıkışlar
  //     "Tahsilat" (kart ödemeleri) banka hesabına gider, çekmeceye girmez
  const cashInputs = periodTransactions
    .filter(t => t.type === "Para Giriş" || t.type === "Gelir" || t.type === "Devir")
    .reduce((acc, t) => acc + t.amount, 0);
  const manualOutputs = periodTransactions
    .filter(t => t.type === "Para Çıkış" || t.type === "Gider" || t.type === "Masraf" || t.type === "Avans")
    .reduce((acc, t) => acc + t.amount, 0);

  // Kasadaki fiziki nakit çekmecesi
  const totalCashInRegister = cashInputs - manualOutputs;

  // Add transaction submit
  const handleAddTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const desc = requireTrimmed(description, "Açıklama");
    const amt = parsePositive(amount, "Tutar");
    if (isParseError(desc)) { void appAlert(desc.error); return; }
    if (isParseError(amt)) { void appAlert(amt.error); return; }

    const newTx: CashFlow = {
      id: newId("tx"),
      type: txType,
      amount: amt.value,
      description: desc.value,
      date: new Date().toISOString(),
      user: activeUserFullName
    };

    onAddTransaction(newTx);
    setShowModal(false);
    setAmount("");
    setDescription("");
  };

  const handleExportCSV = () => {
    const header = ["Tarih", "İşlem Türü", "Açıklama", "Tutar", "Kasa Sorumlusu"];
    const rows = periodTransactions.map(t => {
      const isIncome = t.type === "Para Giriş" || t.type === "Gelir" || t.type === "Tahsilat" || t.type === "Devir";
      return [
        new Date(t.date).toLocaleString("tr-TR"),
        t.type,
        t.description,
        ((isIncome ? t.amount : -t.amount) >= 0 ? "+" : "-") + Math.abs(t.amount).toFixed(2),
        t.user
      ];
    });
    downloadCsv(`kasa-defteri-${new Date().toISOString().slice(0, 10)}.csv`, header, rows);
  };

  // Z-Report — dönem damgası + nakit devri App tarafında atomik yazılır
  const handlePrintZReport = () => {
    const now = new Date();
    const returnsTotal = periodSales.filter(s => s.isReturned).reduce((acc, s) => acc + s.grandTotal, 0);
    const manualIn = periodTransactions
      .filter(t => (t.type === "Para Giriş" || t.type === "Gelir" || t.type === "Devir") && !t.id.startsWith("cf_sale_") && !t.id.startsWith("cf_return_"))
      .reduce((a, t) => a + t.amount, 0);
    const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>Günlük Z Raporu</title>
    <style>
      @page { size: 80mm auto; margin: 4mm; }
      body { font-family: 'Courier New', monospace; font-size: 11px; color: #000; background: #fff; margin: 0; padding: 6px; }
      h2 { text-align: center; font-size: 14px; margin: 0 0 4px; letter-spacing: 1px; }
      .center { text-align: center; font-size: 10px; }
      .sep { border-top: 1px dashed #333; margin: 6px 0; }
      .row { display: flex; justify-content: space-between; margin: 2px 0; }
      .bold { font-weight: bold; }
    </style></head><body>
      <h2>GÜNLÜK Z RAPORU</h2>
      <div class="center">Tarih: ${escapeHtml(now.toLocaleDateString("tr-TR"))} · Saat: ${escapeHtml(now.toLocaleTimeString("tr-TR"))}</div>
      <div class="center">Kasa Sorumlusu: ${escapeHtml(activeUserFullName)}</div>
      <div class="sep"></div>
      <div class="bold">MARKET KANALI</div>
      <div class="row"><span>Market Nakit</span><span>+${marketNakit.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>Market POS</span><span>+${marketPos.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>Market Veresiye</span><span>+${marketVeresiye.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="sep"></div>
      <div class="bold">YEMEK KANALI</div>
      <div class="row"><span>Yemek Nakit</span><span>+${yemekNakit.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>Yemek POS</span><span>+${yemekPos.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>Yemek Veresiye</span><span>+${yemekVeresiye.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="sep"></div>
      <div class="row"><span>Karma Satışlar</span><span>+${karmaSales.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>Banka Komisyonu</span><span>-${toplamKomisyon.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>İadeler Toplamı</span><span>-${returnsTotal.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="sep"></div>
      <div class="row"><span>Manuel Giriş / Devir</span><span>+${manualIn.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row"><span>Manuel Çıkışlar</span><span>-${manualOutputs.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="sep"></div>
      <div class="row bold"><span>KASADAKİ NAKİT</span><span>${totalCashInRegister.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row bold"><span>GÜNLÜK NET CİRO</span><span>${totalCiro.toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="row bold"><span>KOMİSYON SONRASI</span><span>${(totalCiro - toplamKomisyon).toFixed(2)} ${escapeHtml(currency)}</span></div>
      <div class="sep"></div>
      <div class="center">BİLGİ FİŞİDİR — MALİ GEÇERLİLİĞİ YOKTUR</div>
    </body></html>`;
    if (!printHtmlDocument(html)) {
      void appAlert("Z Raporu yazdırma penceresi başlatılamadı.");
    }
  };

  const handleResetZReport = async () => {
    if (await appConfirm("GÜNLÜK Z RAPORU ALINACAK!\n\nBu işlem dönem damgasını günceller. Geçmiş kasa hareketleri silinmez.\nNakit çekmece bakiyesi bir sonraki döneme devredilir.\n\nOnaylıyor musunuz?")) {
      const cashBalance = cashInputs - manualOutputs;
      const result = await onZReport(cashBalance > 0 ? parseFloat(cashBalance.toFixed(2)) : 0);
      if (result === false) return;
      setShowZModal(false);
      void appAlert("Z Raporu kesildi. Yeni dönem başladı — geçmiş hareketler arşivde korunuyor.");
    }
  };

  return (
    <div className="space-y-6" id="cash-register-wrapper">
      {/* Top action header panel */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-5.5 h-5.5 text-emerald-600" />
            Kasa Takibi ve Nakit Akış Defteri
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Giriş-çıkışları, veresiye tahsilatlarını, dükkan giderlerini kaydedin ve günlük mali raporları çıkarın.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            id="z-report-btn"
            onClick={() => setShowZModal(true)}
            className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Günlük Z Raporu Al
          </button>

          <button
            id="add-cash-tx-btn"
            onClick={() => setShowModal(true)}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            Kasaya Para Ekle/Çıkar
          </button>
        </div>
      </div>

      {/* Cash breakdown grid cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5" id="cash-register-breakdown">
        {/* Card 1: Cash in Register */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Kasadaki Net Nakit</span>
          <h3 className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-2 break-all">
            {totalCashInRegister.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <p className="text-[10px] text-slate-400 mt-1.5">Sadece dükkandaki fiziki nakit çekmecesi</p>
        </div>

        {/* Card 2: Credit card + Havale Sales — T3-11 ayrıntılı gösterim */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Kart & Havale Ciro</span>
          <h3 className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-2 break-all">
            {cardSales.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <div className="mt-1.5 space-y-0.5">
            <p className="text-[10px] text-slate-400">Kredi K.: {krediKartiSales.toFixed(2)} {currency}</p>
            <p className="text-[10px] text-slate-400">Banka K.: {bankaKartiSales.toFixed(2)} {currency}</p>
            <p className="text-[10px] text-slate-400">Havale/EFT: {havaleSales.toFixed(2)} {currency}</p>
          </div>
        </div>

        {/* Card 3: Veresiye credits issued */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Veresiye Borç Defteri</span>
          <h3 className="text-xl font-black text-rose-600 dark:text-rose-400 mt-2 break-all">
            {veresiyeSales.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <p className="text-[10px] text-slate-400 mt-1.5">Müşterilere açılan toplam açık hesap</p>
        </div>

        {/* Card 4: Aggregate cumulative receipts */}
        <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Günlük Toplam Brüt Ciro</span>
          <h3 className="text-xl font-black text-slate-900 dark:text-white mt-2 break-all">
            {totalCiro.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
          </h3>
          <p className="text-[10px] text-slate-400 mt-1.5">
            Nakit {cashSales.toFixed(0)} · Kart {cardSales.toFixed(0)} · Karma {karmaSales.toFixed(0)} · Veresiye {veresiyeSales.toFixed(0)} {currency}
          </p>
        </div>
      </div>

      {/* Kanal Bazlı Satış Özeti */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Market Kanalı */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs p-5">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-lg">🛒</span>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">Market Kanalı</h3>
            <span className="ml-auto text-xs font-black text-indigo-600">{(marketNakit + marketPos + marketVeresiye).toFixed(2)} {currency}</span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-700 dark:text-slate-300">
              <span>Nakit Satış</span>
              <span className="font-semibold text-emerald-600">+{marketNakit.toFixed(2)} {currency}</span>
            </div>
            <div className="flex justify-between text-slate-700 dark:text-slate-300">
              <span>POS (Kart/Havale)</span>
              <span className="font-semibold text-blue-600">+{marketPos.toFixed(2)} {currency}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Veresiye</span>
              <span className="font-semibold text-rose-500">+{marketVeresiye.toFixed(2)} {currency}</span>
            </div>
          </div>
        </div>

        {/* Yemek Kanalı */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-orange-100 dark:border-orange-900/30 shadow-xs p-5">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-lg">🍽️</span>
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">Yemek Kanalı</h3>
            <span className="ml-auto text-xs font-black text-orange-600">{(yemekNakit + yemekPos + yemekVeresiye).toFixed(2)} {currency}</span>
          </div>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-700 dark:text-slate-300">
              <span>Nakit Satış</span>
              <span className="font-semibold text-emerald-600">+{yemekNakit.toFixed(2)} {currency}</span>
            </div>
            <div className="flex justify-between text-slate-700 dark:text-slate-300">
              <span>POS (Kart/Havale)</span>
              <span className="font-semibold text-blue-600">+{yemekPos.toFixed(2)} {currency}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Veresiye</span>
              <span className="font-semibold text-rose-500">+{yemekVeresiye.toFixed(2)} {currency}</span>
            </div>
          </div>
          {yemekNakit + yemekPos + yemekVeresiye === 0 && (
            <p className="text-[10px] text-slate-400 mt-2 italic">Bugün yemek kanalında satış yapılmadı.</p>
          )}
        </div>
      </div>

      {/* Komisyon Özeti */}
      {toplamKomisyon > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-amber-800 dark:text-amber-400">Banka/POS Komisyon Kesintisi</p>
            <p className="text-[10px] text-amber-600 dark:text-amber-500 mt-0.5">Kredi Kartı %{posKomisyonKrediKarti} · Banka Kartı %{posKomisyonBankaKarti} · Havale %{posKomisyonHavale}</p>
          </div>
          <div className="text-right">
            <p className="text-base font-black text-amber-700 dark:text-amber-400">-{toplamKomisyon.toFixed(2)} {currency}</p>
            <p className="text-[10px] text-amber-600 dark:text-amber-500">Net Ciro: {(totalCiro - toplamKomisyon).toFixed(2)} {currency}</p>
          </div>
        </div>
      )}

      {/* List of cash movements & ledger log */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-slate-900 dark:text-white text-base">Kasa Defteri Detay Listesi</h3>
          <div className="flex items-center gap-2">
            {sinceTs > 0 && (
              <span className="text-[10px] text-slate-400 bg-slate-50 dark:bg-slate-800 px-2 py-1 rounded-lg border">
                Son Z-Raporundan Bu Yana: {new Date(sinceTs).toLocaleDateString("tr-TR")}
              </span>
            )}
            <button
              onClick={handleExportCSV}
              disabled={periodTransactions.length === 0}
              className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-slate-400 rounded-lg text-[10px] font-semibold transition cursor-pointer"
              title="Kasa hareketlerini CSV olarak indir"
            >
              <Download className="w-3 h-3" />
              CSV İndir
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[400px] overflow-y-auto pr-1">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-slate-400 font-bold uppercase">
                <th className="py-2.5">Saat & Tarih</th>
                <th className="py-2.5">İşlem Türü</th>
                <th className="py-2.5">Açıklama</th>
                <th className="py-2.5 text-right">Tutar ({currency})</th>
                <th className="py-2.5 text-right">Kasa Sorumlusu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-850">
              {periodTransactions.length > 0 ? (
                pagedTransactions.map((t) => {
                  const isIncome = t.type === "Para Giriş" || t.type === "Gelir" || t.type === "Tahsilat" || t.type === "Devir";
                  const isPositive = (isIncome ? t.amount : -t.amount) >= 0;
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/50">
                      <td className="py-3 text-slate-500 font-medium">
                        {new Date(t.date).toLocaleString("tr-TR")}
                      </td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isIncome
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                            : "bg-rose-50 text-rose-700 border border-rose-100"
                        }`}>
                          {t.type}
                        </span>
                      </td>
                      <td className="py-3 font-semibold text-slate-800 dark:text-slate-200">
                        {t.description}
                      </td>
                      <td className={`py-3 text-right font-black text-sm ${isPositive ? "text-emerald-600" : "text-rose-600"}`}>
                        {isPositive ? "+" : "-"}
                        {Math.abs(t.amount).toFixed(2)}
                      </td>
                      <td className="py-3 text-right text-slate-500 text-[10px]">{t.user}</td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    {sinceTs > 0 ? "Son Z-Raporundan bu yana kasa hareketi kaydedilmedi." : "Kasada henüz para hareketi kaydedilmedi."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {periodTransactions.length > LIST_PAGE_SIZE && (
            <div className="flex items-center justify-between pt-3 text-xs">
              <span className="text-slate-400 font-semibold">
                {(safeListPage - 1) * LIST_PAGE_SIZE + 1}–{Math.min(safeListPage * LIST_PAGE_SIZE, periodTransactions.length)} / {periodTransactions.length}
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

      {/* CREATE MANUAL INFLOW/OUTFLOW MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="cash-tx-modal">
            <div className="bg-emerald-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Wallet className="w-5 h-5" />
                Manuel Para Giriş/Çıkış Girişi
              </h3>
              <button onClick={() => setShowModal(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddTxSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">İşlem Tipi *</label>
                <select
                  id="cash-tx-type"
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as CashFlowType)}
                  className="w-full bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5 text-xs font-semibold border border-slate-200"
                >
                  <option value="Para Giriş">Para Giriş (Kasaya Nakit Ekle +)</option>
                  <option value="Para Çıkış">Para Çıkış (Kasadaki Nakti Al -)</option>
                  <option value="Gelir">Ekstra Gelir (Ortaklar Katkısı vb. +)</option>
                  <option value="Gider">Dükkan Gideri (Kira, Fatura, Maaş vb. -)</option>
                  <option value="Masraf">Masraf (Kurye, Çay-Çorba ödemeleri vb. -)</option>
                  <option value="Avans">Avans Ödemesi (-)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">İşlem Tutarı ({currency}) *</label>
                <input
                  id="cash-tx-amount"
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 font-bold text-base border border-slate-200 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Açıklama / Sebebi *</label>
                <input
                  id="cash-tx-description"
                  type="text"
                  required
                  placeholder="Örn: Elektrik faturası ödemesi, Avans vb."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Hareketi İşle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DAILY Z-REPORT MODAL (PRINT PREVIEW) */}
      {showZModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border max-w-sm w-full overflow-hidden text-slate-900 font-sans shadow-2xl" id="z-report-preview-modal">
            <div className="bg-rose-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Printer className="w-4.5 h-4.5" />
                Resmi Günlük Z Raporu Fişi
              </h3>
              <button onClick={() => setShowZModal(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 font-mono text-xs space-y-4" id="z-receipt-print">
              <div className="text-center space-y-1.5 border-b border-dashed border-slate-300 pb-3">
                <h4 className="font-bold text-sm tracking-widest uppercase">GÜNLÜK Z RAPORU</h4>
                <p className="text-[10px] text-slate-500">Tarih: {new Date().toLocaleDateString("tr-TR")}</p>
                <p className="text-[10px] text-slate-500">Saat: {new Date().toLocaleTimeString("tr-TR")}</p>
                <p className="text-[10px] text-slate-500">Kasa Sorumlusu: {activeUserFullName}</p>
              </div>

              {/* Market Kanalı */}
              <div className="space-y-1 pb-3 border-b border-dashed border-slate-300">
                <p className="font-bold text-[10px] uppercase tracking-widest text-slate-400 mb-1">🛒 MARKET KANALI</p>
                <div className="flex justify-between">
                  <span>Market Nakit:</span>
                  <span className="font-bold">+{marketNakit.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Market POS (Kart/Havale):</span>
                  <span className="font-bold">+{marketPos.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Market Veresiye:</span>
                  <span>+{marketVeresiye.toFixed(2)} {currency}</span>
                </div>
              </div>

              {/* Yemek Kanalı */}
              <div className="space-y-1 pb-3 border-b border-dashed border-slate-300">
                <p className="font-bold text-[10px] uppercase tracking-widest text-orange-500 mb-1">🍽️ YEMEK KANALI</p>
                <div className="flex justify-between">
                  <span>Yemek Nakit:</span>
                  <span className="font-bold">+{yemekNakit.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Yemek POS (Kart/Havale):</span>
                  <span className="font-bold">+{yemekPos.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Yemek Veresiye:</span>
                  <span>+{yemekVeresiye.toFixed(2)} {currency}</span>
                </div>
              </div>

              {/* Komisyon ve İadeler */}
              <div className="space-y-1 pb-3 border-b border-dashed border-slate-300">
                <div className="flex justify-between text-slate-500">
                  <span>KARMA ÖDEMELİ SATIŞLAR:</span>
                  <span>+{karmaSales.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between text-amber-600">
                  <span>BANKA KOMİSYONU KESİNTİSİ:</span>
                  <span>-{toplamKomisyon.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between text-rose-500">
                  <span>İADELER TOPLAMI:</span>
                  <span>-{periodSales.filter(s => s.isReturned).reduce((acc, s) => acc + s.grandTotal, 0).toFixed(2)} {currency}</span>
                </div>
              </div>

              <div className="space-y-1 pb-3 border-b border-dashed border-slate-300">
                <div className="flex justify-between text-slate-500">
                  <span>MANUEL KASA GİRİŞLERİ:</span>
                  <span>+{periodTransactions.filter(t => (t.type === "Para Giriş" || t.type === "Gelir") && !t.id.startsWith("cf_sale_") && !t.id.startsWith("cf_return_")).reduce((a, t) => a + t.amount, 0).toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between">
                  <span>MANUEL KASA ÇIKIŞLARI:</span>
                  <span>-{manualOutputs.toFixed(2)} {currency}</span>
                </div>
              </div>

              <div className="space-y-1 border-b border-dashed border-slate-300 pb-3">
                <div className="flex justify-between font-bold text-sm">
                  <span>KASADAKİ TOPLAM NAKİT:</span>
                  <span>{totalCashInRegister.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between font-bold text-sm text-indigo-600">
                  <span>GÜNLÜK NET TOPLAM CİRO:</span>
                  <span>{totalCiro.toFixed(2)} {currency}</span>
                </div>
                <div className="flex justify-between font-semibold text-xs text-emerald-600">
                  <span>KOMİSYON SONRASI NET:</span>
                  <span>{(totalCiro - toplamKomisyon).toFixed(2)} {currency}</span>
                </div>
              </div>

              <div className="text-center text-[10px] text-amber-600 flex items-center justify-center gap-1 bg-amber-50 p-2 rounded-lg border border-amber-100">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Dönem kapatılır. Geçmiş hareketler arşivde korunur, silinmez.
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowZModal(false)}
                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handlePrintZReport}
                  className="py-2 px-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg text-xs cursor-pointer flex items-center justify-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Yazdır
                </button>
                <button
                  type="button"
                  onClick={handleResetZReport}
                  className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs cursor-pointer"
                >
                  Z Raporu Al & Sıfırla
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
