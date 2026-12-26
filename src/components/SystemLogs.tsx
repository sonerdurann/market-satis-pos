/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { useState, useEffect } from "react";
import { ScrollText, Search, Calendar, Trash2 } from "lucide-react";
import { SystemLog, UserRole } from "../types";
import { db } from "../db";
import { trIncludes } from "../utils/turkish";
import { businessDate } from "../utils/date";
import { newId } from "../utils/id";
import { appAlert, appConfirm } from "../ui/dialogs";

const ACTION_COLORS: Record<string, string> = {
  "Giriş": "text-emerald-700 bg-emerald-50 border-emerald-100",
  "Çıkış": "text-slate-600 bg-slate-50 border-slate-200",
  "İlk Kurulum": "text-emerald-700 bg-emerald-50 border-emerald-100",
  "Satış": "text-blue-700 bg-blue-50 border-blue-100",
  "İade": "text-amber-700 bg-amber-50 border-amber-100",
  "Satış İadesi": "text-amber-700 bg-amber-50 border-amber-100",
  "Kısmi İade": "text-amber-700 bg-amber-50 border-amber-100",
  "SKT Aşımı": "text-rose-700 bg-rose-50 border-rose-100",
  "Stok Hareketi": "text-indigo-700 bg-indigo-50 border-indigo-100",
  "Alış Faturası": "text-blue-700 bg-blue-50 border-blue-100",
  "Tedarikçi Ödemesi": "text-violet-700 bg-violet-50 border-violet-100",
  "Veresiye Tahsilatı": "text-emerald-700 bg-emerald-50 border-emerald-100",
  "Kasa Hareketi": "text-emerald-700 bg-emerald-50 border-emerald-100",
  "Z Raporu": "text-rose-700 bg-rose-50 border-rose-100",
  "Yedek Alındı": "text-indigo-700 bg-indigo-50 border-indigo-100",
  "Yedek Geri Yüklendi": "text-amber-700 bg-amber-50 border-amber-100",
  "Ayarlar Güncellendi": "text-slate-700 bg-slate-100 border-slate-200",
  "CSV İçe Aktarım": "text-teal-700 bg-teal-50 border-teal-100",
  "Toplu Fiyat Güncelleme": "text-purple-700 bg-purple-50 border-purple-100",
  "Toplu Stok Güncelleme": "text-indigo-700 bg-indigo-50 border-indigo-100",
  "Toplu Ürün Silme": "text-rose-700 bg-rose-50 border-rose-100",
  "Ürün Silindi": "text-rose-700 bg-rose-50 border-rose-100",
  "Müşteri Silindi": "text-rose-700 bg-rose-50 border-rose-100",
  "Tedarikçi Silindi": "text-rose-700 bg-rose-50 border-rose-100",
  "Şube Eklendi": "text-violet-700 bg-violet-50 border-violet-100",
  "Şube Güncellendi": "text-violet-700 bg-violet-50 border-violet-100",
  "Şube Silindi": "text-rose-700 bg-rose-50 border-rose-100",
  "Şube Hareketi": "text-violet-700 bg-violet-50 border-violet-100",
  "Şube Hareketi Silindi": "text-rose-700 bg-rose-50 border-rose-100",
  "Kullanıcı Eklendi": "text-teal-700 bg-teal-50 border-teal-100",
  "Kullanıcı Güncellendi": "text-teal-700 bg-teal-50 border-teal-100",
  "Kullanıcı Silindi": "text-rose-700 bg-rose-50 border-rose-100",
  "Loglar Temizlendi": "text-rose-700 bg-rose-50 border-rose-100",
  "Veritabanı Sıfırlandı": "text-rose-700 bg-rose-50 border-rose-100",
};

const PAGE_SIZE = 50;

interface SystemLogsProps {
  activeUserRole: UserRole;
}

export default function SystemLogs({ activeUserRole }: SystemLogsProps) {
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterAction, setFilterAction] = useState("Tümü");
  const [filterDateFrom, setFilterDateFrom] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [page, setPage] = useState(1);

  const today = businessDate();

  useEffect(() => {
    db.logs.orderBy("timestamp").reverse().toArray().then(data => {
      setLogs(data);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const uniqueActions = Array.from(new Set(logs.map(l => l.action)));

  const filtered = logs.filter(l => {
    const matchSearch = !searchQuery ||
      trIncludes(l.user, searchQuery) ||
      trIncludes(l.details, searchQuery) ||
      trIncludes(l.action, searchQuery);
    const matchAction = filterAction === "Tümü" || l.action === filterAction;
    const logDate = businessDate(l.timestamp);
    const matchFrom = !filterDateFrom || logDate >= filterDateFrom;
    const matchTo = !filterDateTo || logDate <= filterDateTo;
    return matchSearch && matchAction && matchFrom && matchTo;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleClearLogs = async () => {
    if (activeUserRole !== UserRole.ADMIN) {
      void appAlert("Bu işlem yalnızca yönetici yetkisindedir.");
      return;
    }
    if (!(await appConfirm("Tüm sistem logları silinsin mi? Bu işlem geri alınamaz."))) return;
    const clearedCount = logs.length;
    await db.logs.clear();
    const auditEntry: SystemLog = {
      id: newId("log"),
      timestamp: new Date().toISOString(),
      user: "Yönetici",
      role: activeUserRole,
      action: "Loglar Temizlendi",
      details: `${clearedCount} adet sistem log kaydı temizlendi.`,
    };
    await db.logs.add(auditEntry);
    setLogs([auditEntry]);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <ScrollText className="w-5.5 h-5.5 text-slate-600" />
            Sistem Audit Logu
          </h2>
          <p className="text-slate-400 text-xs mt-0.5">
            Kullanıcı işlemleri, satışlar, fiyat değişiklikleri ve yönetim eylemlerinin kayıtları.
          </p>
        </div>
        {activeUserRole === UserRole.ADMIN && (
          <button
            onClick={handleClearLogs}
            className="flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-100 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer self-start md:self-auto"
          >
            <Trash2 className="w-4 h-4" />
            Logları Temizle
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Kullanıcı, işlem veya detay ara..."
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value); setPage(1); }}
            className="w-full bg-slate-50 dark:bg-slate-800 text-xs rounded-lg pl-8 pr-2 py-1.5 border border-slate-200 focus:outline-none"
          />
        </div>
        <select
          value={filterAction}
          onChange={e => { setFilterAction(e.target.value); setPage(1); }}
          className="bg-slate-50 dark:bg-slate-800 text-xs p-1.5 rounded-lg border border-slate-200"
        >
          <option value="Tümü">Tüm İşlemler</option>
          {uniqueActions.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 rounded-lg px-2 py-1.5">
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="date"
            value={filterDateFrom}
            max={filterDateTo || today}
            onChange={e => { setFilterDateFrom(e.target.value); setPage(1); }}
            className="bg-transparent text-xs outline-none w-28"
          />
          <span className="text-slate-400 text-xs">—</span>
          <input
            type="date"
            value={filterDateTo}
            min={filterDateFrom}
            max={today}
            onChange={e => { setFilterDateTo(e.target.value); setPage(1); }}
            className="bg-transparent text-xs outline-none w-28"
          />
          {(filterDateFrom || filterDateTo) && (
            <button onClick={() => { setFilterDateFrom(""); setFilterDateTo(""); }} className="text-rose-500 text-[10px] font-bold ml-1">✕</button>
          )}
        </div>
        <span className="text-xs text-slate-400 font-semibold">{filtered.length} kayıt</span>
      </div>

      {/* Log table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-bold uppercase">
                <th className="p-4 font-medium">Tarih & Saat</th>
                <th className="p-4 font-medium">Kullanıcı</th>
                <th className="p-4 font-medium">İşlem</th>
                <th className="p-4 font-medium">Detay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50 dark:divide-slate-800">
              {loading ? (
                <tr><td colSpan={4} className="py-10 text-center text-slate-400">Yükleniyor...</td></tr>
              ) : paginated.length > 0 ? paginated.map(log => (
                <tr key={log.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/10 transition">
                  <td className="p-4 shrink-0">
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      {new Date(log.timestamp).toLocaleDateString("tr-TR")}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {new Date(log.timestamp).toLocaleTimeString("tr-TR")}
                    </p>
                  </td>
                  <td className="p-4">
                    <p className="font-bold text-slate-800 dark:text-slate-200">{log.user}</p>
                    <p className="text-[10px] text-slate-400 uppercase">{log.role}</p>
                  </td>
                  <td className="p-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${ACTION_COLORS[log.action] ?? "text-slate-600 bg-slate-50 border-slate-200"}`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="p-4 text-slate-600 dark:text-slate-400 max-w-xs truncate" title={log.details}>
                    {log.details}
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={4} className="py-10 text-center text-slate-400">Kayıt bulunamadı.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between p-4 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
            >
              ← Önceki
            </button>
            <span className="text-xs text-slate-500">{page} / {totalPages}</span>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="text-xs font-bold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Sonraki →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
