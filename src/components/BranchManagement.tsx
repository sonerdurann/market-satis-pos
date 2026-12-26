/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState } from "react";
import {
  Building2,
  Plus,
  Edit2,
  Trash2,
  TrendingUp,
  TrendingDown,
  Wallet,
  X,
  ChevronRight,
  ArrowLeft,
  Download,
  Receipt
} from "lucide-react";
import { Branch, BranchTransaction, BranchTxType } from "../types";
import { newId } from "../utils/id";
import { roundMoney } from "../utils/money";
import { downloadCsv } from "../utils/csv";
import { isParseError, parsePositive } from "../utils/forms";
import { appAlert, appConfirm } from "../ui/dialogs";

interface BranchManagementProps {
  branches: Branch[];
  branchTransactions: BranchTransaction[];
  currency: string;
  activeUserFullName: string;
  canDelete?: boolean;
  onAddBranch: (b: Branch) => void;
  onUpdateBranch: (b: Branch) => void;
  onDeleteBranch: (id: string) => void | Promise<void>;
  onAddBranchTransaction: (tx: BranchTransaction) => void;
  onDeleteBranchTransaction: (id: string) => void;
}

export default function BranchManagement({
  branches,
  branchTransactions,
  currency,
  activeUserFullName,
  canDelete = true,
  onAddBranch,
  onUpdateBranch,
  onDeleteBranch,
  onAddBranchTransaction,
  onDeleteBranchTransaction,
}: BranchManagementProps) {
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);

  // Branch modal
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [branchName, setBranchName] = useState("");
  const [branchDesc, setBranchDesc] = useState("");

  // Transaction modal
  const [showTxModal, setShowTxModal] = useState(false);
  const [txType, setTxType] = useState<BranchTxType>("Gelir");
  const [txAmount, setTxAmount] = useState("");
  const [txDesc, setTxDesc] = useState("");

  const selectedBranch = branches.find(b => b.id === selectedBranchId) ?? null;

  // Per-branch aggregates
  const statsFor = (branchId: string) => {
    const txs = branchTransactions.filter(t => t.branchId === branchId);
    const gelir = txs.filter(t => t.type === "Gelir").reduce((s, t) => s + t.amount, 0);
    const gider = txs.filter(t => t.type === "Gider").reduce((s, t) => s + t.amount, 0);
    return { gelir, gider, net: gelir - gider, txs };
  };

  // Branch CRUD handlers
  const openAddBranch = () => {
    setEditingBranch(null);
    setBranchName("");
    setBranchDesc("");
    setShowBranchModal(true);
  };

  const openEditBranch = (b: Branch) => {
    setEditingBranch(b);
    setBranchName(b.name);
    setBranchDesc(b.description ?? "");
    setShowBranchModal(true);
  };

  const handleBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!branchName.trim()) return;
    const data: Branch = {
      id: editingBranch ? editingBranch.id : newId("branch"),
      name: branchName.trim(),
      description: branchDesc.trim() || undefined,
      createdAt: editingBranch ? editingBranch.createdAt : new Date().toISOString(),
    };
    if (editingBranch) onUpdateBranch(data);
    else onAddBranch(data);
    setShowBranchModal(false);
  };

  const handleDeleteBranch = async (b: Branch) => {
    if (!(await appConfirm(`"${b.name}" şubesini ve tüm hareketlerini silmek istediğinize emin misiniz?`))) return;
    // App.tsx atomically deletes the branch and all its transactions
    await onDeleteBranch(b.id);
    if (selectedBranchId === b.id) setSelectedBranchId(null);
  };

  // Transaction handlers
  const handleTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBranchId || !txAmount || !txDesc.trim()) return;
    const parsed = parsePositive(txAmount, "Tutar");
    if (isParseError(parsed)) { void appAlert(parsed.error); return; }
    const amt = roundMoney(parsed.value);
    const tx: BranchTransaction = {
      id: newId("btx"),
      branchId: selectedBranchId,
      type: txType,
      amount: amt,
      description: txDesc.trim(),
      date: new Date().toISOString(),
      user: activeUserFullName,
    };
    onAddBranchTransaction(tx);
    setShowTxModal(false);
    setTxAmount("");
    setTxDesc("");
    setTxType("Gelir");
  };

  // CSV export for selected branch
  const handleExportCSV = () => {
    if (!selectedBranch) return;
    const { txs } = statsFor(selectedBranch.id);
    const sorted = [...txs].sort((a, b) => b.date.localeCompare(a.date));
    const header = ["Tarih", "Tür", "Açıklama", "Tutar", "Kaydeden"];
    const rows = sorted.map(t => [
      new Date(t.date).toLocaleString("tr-TR"),
      t.type,
      t.description,
      (t.type === "Gelir" ? "+" : "-") + t.amount.toFixed(2),
      t.user,
    ]);
    downloadCsv(
      `${selectedBranch.name.replace(/\s+/g, "-")}-hareketler-${new Date().toISOString().slice(0, 10)}.csv`,
      header,
      rows
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-5.5 h-5.5 text-violet-600" />
            Şube & Dükkan Gelir/Gider Takibi
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Şubelerinizi veya farklı dükkanlarınızı ekleyin, her biri için gelir ve gider hareketlerini kaydedin.
          </p>
        </div>
        <button
          onClick={openAddBranch}
          className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs transition cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          Yeni Şube / Dükkan Ekle
        </button>
      </div>

      {branches.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-16 text-center">
          <Building2 className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-slate-500 font-semibold text-sm">Henüz şube eklenmedi</p>
          <p className="text-slate-400 text-xs mt-1">Şube veya dükkan adı girerek gelir/gider takibine başlayın.</p>
          <button
            onClick={openAddBranch}
            className="mt-5 inline-flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            İlk Şubeyi Ekle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Branch List */}
          <div className="lg:col-span-1 space-y-3">
            {branches.map(b => {
              const { gelir, gider, net } = statsFor(b.id);
              const isSelected = selectedBranchId === b.id;
              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBranchId(b.id)}
                  className={`bg-white dark:bg-slate-900 rounded-2xl border transition cursor-pointer shadow-xs hover:shadow-md ${
                    isSelected
                      ? "border-violet-500 ring-2 ring-violet-500/20"
                      : "border-slate-100 dark:border-slate-800"
                  }`}
                >
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${isSelected ? "bg-violet-600" : "bg-slate-100 dark:bg-slate-800"}`}>
                          <Building2 className={`w-4 h-4 ${isSelected ? "text-white" : "text-slate-500"}`} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-200 text-sm truncate">{b.name}</p>
                          {b.description && (
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">{b.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        <button
                          onClick={e => { e.stopPropagation(); openEditBranch(b); }}
                          className="p-1.5 text-slate-400 hover:text-violet-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                          title="Düzenle"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            onClick={e => { e.stopPropagation(); handleDeleteBranch(b); }}
                            className="p-1.5 text-rose-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg transition cursor-pointer"
                            title="Sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="bg-emerald-50 dark:bg-emerald-950/20 rounded-lg p-1.5">
                        <p className="text-[9px] text-emerald-600 dark:text-emerald-400 font-semibold">Gelir</p>
                        <p className="text-xs font-black text-emerald-700 dark:text-emerald-300 mt-0.5">{gelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</p>
                      </div>
                      <div className="bg-rose-50 dark:bg-rose-950/20 rounded-lg p-1.5">
                        <p className="text-[9px] text-rose-600 dark:text-rose-400 font-semibold">Gider</p>
                        <p className="text-xs font-black text-rose-700 dark:text-rose-300 mt-0.5">{gider.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</p>
                      </div>
                      <div className={`${net >= 0 ? "bg-blue-50 dark:bg-blue-950/20" : "bg-amber-50 dark:bg-amber-950/20"} rounded-lg p-1.5`}>
                        <p className={`text-[9px] font-semibold ${net >= 0 ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}`}>Net</p>
                        <p className={`text-xs font-black mt-0.5 ${net >= 0 ? "text-blue-700 dark:text-blue-300" : "text-amber-700 dark:text-amber-300"}`}>{net.toLocaleString("tr-TR", { minimumFractionDigits: 2 })}</p>
                      </div>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="px-4 pb-3 flex items-center gap-1 text-violet-600 text-[10px] font-semibold">
                      <ChevronRight className="w-3 h-3" />
                      Detaylar görüntüleniyor
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right: Branch Detail */}
          <div className="lg:col-span-2">
            {!selectedBranch ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-16 text-center h-full flex flex-col items-center justify-center">
                <Building2 className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-3" />
                <p className="text-slate-400 text-sm">Detayları görmek için soldan bir şube seçin</p>
              </div>
            ) : (() => {
              const { gelir, gider, net, txs } = statsFor(selectedBranch.id);
              const sorted = [...txs].sort((a, b) => b.date.localeCompare(a.date));
              return (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs overflow-hidden">
                  {/* Branch Detail Header */}
                  <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setSelectedBranchId(null)}
                        className="lg:hidden p-1.5 text-slate-400 hover:text-slate-600 rounded-lg transition cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                      <div>
                        <h3 className="font-black text-slate-900 dark:text-white text-base flex items-center gap-2">
                          <Building2 className="w-4.5 h-4.5 text-violet-600" />
                          {selectedBranch.name}
                        </h3>
                        {selectedBranch.description && (
                          <p className="text-xs text-slate-400 mt-0.5">{selectedBranch.description}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={handleExportCSV}
                        disabled={txs.length === 0}
                        className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 dark:text-slate-400 rounded-lg text-[10px] font-semibold transition cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        CSV
                      </button>
                      <button
                        onClick={() => { setShowTxModal(true); setTxType("Gelir"); setTxAmount(""); setTxDesc(""); }}
                        className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Hareket Ekle
                      </button>
                    </div>
                  </div>

                  {/* Stats Row */}
                  <div className="grid grid-cols-3 gap-4 p-5 border-b border-slate-100 dark:border-slate-800">
                    <div className="text-center">
                      <div className="flex items-center justify-center gap-1 text-emerald-600 mb-1">
                        <TrendingUp className="w-4 h-4" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Toplam Gelir</span>
                      </div>
                      <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">
                        {gelir.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                      </p>
                    </div>
                    <div className="text-center border-x border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-center gap-1 text-rose-600 mb-1">
                        <TrendingDown className="w-4 h-4" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Toplam Gider</span>
                      </div>
                      <p className="text-xl font-black text-rose-600 dark:text-rose-400">
                        {gider.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                      </p>
                    </div>
                    <div className="text-center">
                      <div className="flex items-center justify-center gap-1 text-slate-600 mb-1">
                        <Wallet className="w-4 h-4" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">Net Bakiye</span>
                      </div>
                      <p className={`text-xl font-black ${net >= 0 ? "text-blue-600 dark:text-blue-400" : "text-amber-600 dark:text-amber-400"}`}>
                        {net >= 0 ? "+" : ""}{net.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                      </p>
                    </div>
                  </div>

                  {/* Transaction List */}
                  <div className="max-h-[420px] overflow-y-auto">
                    {sorted.length === 0 ? (
                      <div className="py-14 text-center">
                        <Receipt className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
                        <p className="text-slate-400 text-xs">Henüz hareket kaydedilmedi.</p>
                        <button
                          onClick={() => setShowTxModal(true)}
                          className="mt-3 inline-flex items-center gap-1.5 text-violet-600 hover:text-violet-500 text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          İlk Hareketi Ekle
                        </button>
                      </div>
                    ) : (
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">
                          <tr>
                            <th className="text-left p-3 font-semibold text-slate-500">Tarih</th>
                            <th className="text-center p-3 font-semibold text-slate-500">Tür</th>
                            <th className="text-left p-3 font-semibold text-slate-500">Açıklama</th>
                            <th className="text-right p-3 font-semibold text-slate-500">Tutar</th>
                            <th className="text-right p-3 font-semibold text-slate-500">İşlem</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sorted.map(t => (
                            <tr key={t.id} className="border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/30">
                              <td className="p-3 text-slate-500 whitespace-nowrap">
                                {new Date(t.date).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                              </td>
                              <td className="p-3 text-center">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  t.type === "Gelir"
                                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                                    : "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400"
                                }`}>
                                  {t.type === "Gelir" ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                                  {t.type}
                                </span>
                              </td>
                              <td className="p-3 text-slate-700 dark:text-slate-300">{t.description}</td>
                              <td className={`p-3 text-right font-black ${t.type === "Gelir" ? "text-emerald-600" : "text-rose-600"}`}>
                                {t.type === "Gelir" ? "+" : "-"}{t.amount.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                              </td>
                              <td className="p-3 text-right">
                                {canDelete && (
                                  <button
                                    onClick={async () => {
                                      if (await appConfirm("Bu hareketi silmek istediğinize emin misiniz?"))
                                        onDeleteBranchTransaction(t.id);
                                    }}
                                    className="p-1 text-slate-400 hover:text-rose-500 rounded transition cursor-pointer"
                                    title="Sil"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* BRANCH MODAL */}
      {showBranchModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-sm w-full">
            <div className="bg-violet-600 text-white p-4 flex justify-between items-center rounded-t-2xl">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Building2 className="w-4.5 h-4.5" />
                {editingBranch ? "Şubeyi Düzenle" : "Yeni Şube / Dükkan Ekle"}
              </h3>
              <button onClick={() => setShowBranchModal(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBranchSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Şube / Dükkan Adı *</label>
                <input
                  autoFocus
                  required
                  type="text"
                  value={branchName}
                  onChange={e => setBranchName(e.target.value)}
                  placeholder="Örn: Merkez Şube, 2. Dükkan, Kafe..."
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Açıklama / Adres <span className="font-normal text-slate-400">(isteğe bağlı)</span></label>
                <input
                  type="text"
                  value={branchDesc}
                  onChange={e => setBranchDesc(e.target.value)}
                  placeholder="Örn: Kadıköy, İstanbul"
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setShowBranchModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer">
                  İptal
                </button>
                <button type="submit"
                  className="flex-1 py-2.5 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs rounded-xl transition cursor-pointer">
                  {editingBranch ? "Kaydet" : "Şube Oluştur"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TRANSACTION MODAL */}
      {showTxModal && selectedBranch && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl max-w-sm w-full">
            <div className={`${txType === "Gelir" ? "bg-emerald-600" : "bg-rose-600"} text-white p-4 flex justify-between items-center rounded-t-2xl`}>
              <h3 className="font-bold text-sm flex items-center gap-2">
                {txType === "Gelir" ? <TrendingUp className="w-4.5 h-4.5" /> : <TrendingDown className="w-4.5 h-4.5" />}
                {selectedBranch.name} — Hareket Ekle
              </h3>
              <button onClick={() => setShowTxModal(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleTxSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5">İşlem Türü</label>
                <div className="grid grid-cols-2 gap-2">
                  {(["Gelir", "Gider"] as BranchTxType[]).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTxType(t)}
                      className={`py-2.5 rounded-xl text-sm font-bold transition cursor-pointer border-2 ${
                        txType === t
                          ? t === "Gelir"
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-rose-600 text-white border-rose-600"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      {t === "Gelir" ? "📈 Gelir" : "📉 Gider"}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Tutar ({currency}) *</label>
                <input
                  autoFocus
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={txAmount}
                  onChange={e => setTxAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-slate-50 dark:bg-slate-800 p-3 text-lg font-black rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Açıklama *</label>
                <input
                  required
                  type="text"
                  value={txDesc}
                  onChange={e => setTxDesc(e.target.value)}
                  placeholder="Örn: Kira geliri, Elektrik faturası..."
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 focus:outline-none"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setShowTxModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer">
                  İptal
                </button>
                <button type="submit"
                  className={`flex-1 py-2.5 ${txType === "Gelir" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"} text-white font-bold text-xs rounded-xl transition cursor-pointer`}>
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
