/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState, useMemo } from "react";
import {
  User,
  Plus,
  Edit2,
  Trash2,
  Search,
  Phone,
  Mail,
  MapPin,
  Calendar,
  DollarSign,
  Award,
  X,
  CreditCard,
  ShoppingBag,
  RotateCcw,
  TrendingUp,
  Receipt
} from "lucide-react";
import { Customer, Sale } from "../types";
import { trIncludes } from "../utils/turkish";
import { newId } from "../utils/id";
import { netRevenue } from "../utils/salesNet";
import { isParseError, parsePositive } from "../utils/forms";
import { appAlert, appConfirm } from "../ui/dialogs";

interface CustomerManagementProps {
  customers: Customer[];
  sales: Sale[];
  currency: string;
  canDelete?: boolean;
  onAddCustomer: (cust: Customer) => void;
  onUpdateCustomer: (cust: Customer) => void;
  onDeleteCustomer: (id: string) => void;
  onPayDebt: (id: string, amount: number) => boolean | void | Promise<boolean | void>;
}

export default function CustomerManagement({
  customers,
  sales,
  currency,
  canDelete = true,
  onAddCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onPayDebt
}: CustomerManagementProps) {
  // Modal toggle states
  const [showModal, setShowModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedPayCustomer, setSelectedPayCustomer] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  const [searchQuery, setSearchQuery] = useState("");

  // Form states
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [taxOffice, setTaxOffice] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  const [creditLimit, setCreditLimit] = useState("");

  // Sales indexed by customerId for O(1) lookup per card (avoids O(n²) on large datasets)
  const salesByCustomer = useMemo(() => {
    const m = new Map<string, Sale[]>();
    sales.forEach((s) => {
      const key = s.customerId ?? "";
      const arr = m.get(key) ?? [];
      arr.push(s);
      m.set(key, arr);
    });
    return m;
  }, [sales]);

  // Filtered customer list
  const filteredCustomers = customers.filter((c) => {
    return (
      trIncludes(c.fullName, searchQuery) ||
      c.phone.includes(searchQuery) ||
      trIncludes(c.email, searchQuery)
    );
  });

  // Open add modal
  const openAddModal = () => {
    setEditingCustomer(null);
    setFullName("");
    setPhone("");
    setEmail("");
    setAddress("");
    setTaxOffice("");
    setTaxNumber("");
    setCreditLimit("");
    setShowModal(true);
  };

  // Open edit modal
  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setFullName(c.fullName);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setTaxOffice(c.taxOffice || "");
    setTaxNumber(c.taxNumber || "");
    setCreditLimit(c.creditLimit ? c.creditLimit.toString() : "");
    setShowModal(true);
  };

  // Form submit handler
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) {
      void appAlert("Lütfen zorunlu alanları (Ad Soyad ve Telefon) doldurun!");
      return;
    }

    const parsedLimit = parseFloat(creditLimit);
    const customerData: Customer = {
      id: editingCustomer ? editingCustomer.id : newId("cust"),
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      taxOffice: taxOffice.trim() || undefined,
      taxNumber: taxNumber.trim() || undefined,
      creditLimit: !isNaN(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined,
      balance: editingCustomer ? editingCustomer.balance : 0,
      loyaltyPoints: editingCustomer ? editingCustomer.loyaltyPoints : 0,
      registeredDate: editingCustomer ? editingCustomer.registeredDate : new Date().toISOString()
    };

    if (editingCustomer) {
      onUpdateCustomer(customerData);
    } else {
      onAddCustomer(customerData);
    }
    setShowModal(false);
  };

  // Pay veresiye debt submission handler
  const handlePayDebtSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPayCustomer || !payAmount) return;

    const parsed = parsePositive(payAmount, "Tahsilat tutarı");
    if (isParseError(parsed)) {
      void appAlert(parsed.error);
      return;
    }
    const amt = parsed.value;

    if (amt > selectedPayCustomer.balance) {
      void appAlert(`Tahsilat tutarı borçtan fazla olamaz. Maksimum: ${selectedPayCustomer.balance.toFixed(2)} ${currency}`);
      return;
    }

    const ok = await onPayDebt(selectedPayCustomer.id, amt);
    if (ok === false) return;
    setShowPayModal(false);
    setPayAmount("");
    void appAlert("Ödeme tahsil edildi, kasaya işlendi ve müşteri borcundan düşüldü.");
  };

  return (
    <div className="space-y-6" id="customer-management-wrapper">
      {/* Top Welcome Title */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <User className="w-5.5 h-5.5 text-blue-600" />
            Müşteri Kartları ve Veresiye Takip Defteri
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Müşteri sadakat puanlarını, alışveriş geçmişlerini, veresiye borçlarını ve ödemelerini buradan yönetin.
          </p>
        </div>

        <button
          id="add-customer-btn"
          onClick={openAddModal}
          className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4.5 h-4.5" />
          Yeni Müşteri Tanımla
        </button>
      </div>

      {/* Main layout contents */}
      <div className="space-y-4">
        {/* Search Input Filter */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            id="customer-search"
            type="text"
            placeholder="Müşteri adı, telefonu veya e-posta ara..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-xl pl-10 pr-3 py-2.5 text-xs border border-slate-200"
          />
        </div>

        {/* Customer Cards Grid list */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" id="customers-cards-grid">
          {filteredCustomers.length > 0 ? (
            filteredCustomers.map((c) => {
              // Calculate custom stats using pre-indexed Map (O(1) lookup)
              const allCustomerSales = salesByCustomer.get(c.id) ?? [];
              const totalSpent = netRevenue(allCustomerSales);
              
              return (
                <div
                  key={c.id}
                  className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs hover:shadow-md transition overflow-hidden${c.balance > 0 ? " border-l-4 border-l-red-500" : ""}`}
                >
                  {/* Top Header info bar */}
                  <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800 flex justify-between items-start gap-2">
                    <div>
                      <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm flex items-center gap-1">
                        {c.fullName}
                      </h4>
                      <p className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                        <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        Sadakat Puanı: <strong className="font-bold text-amber-600">{c.loyaltyPoints} PTS</strong>
                      </p>
                    </div>

                    <div className="flex gap-1 shrink-0">
                      <button
                        id={`history-cust-${c.id}`}
                        onClick={() => setHistoryCustomer(c)}
                        className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                        title="Alışveriş Geçmişi"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                      </button>
                      <button
                        id={`edit-cust-${c.id}`}
                        onClick={() => openEditModal(c)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                        title="Bilgileri Düzenle"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          id={`delete-cust-${c.id}`}
                          onClick={async () => {
                            if (await appConfirm(`${c.fullName} müşterisini silmek istediğinize emin misiniz?`)) {
                              onDeleteCustomer(c.id);
                            }
                          }}
                          className="p-1.5 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg transition cursor-pointer"
                          title="Müşteriyi Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Body Contacts info */}
                  <div className="p-4 space-y-3 text-xs text-slate-600 dark:text-slate-400">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{c.phone}</span>
                      </div>
                      {c.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{c.email}</span>
                        </div>
                      )}
                      {c.address && (
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{c.address}</span>
                        </div>
                      )}
                    </div>

                    {c.taxNumber && (
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/20 border border-slate-100 text-[10px] text-slate-400 font-mono">
                        V.D: {c.taxOffice || "Belirtilmedi"} | Vergi No: {c.taxNumber}
                      </div>
                    )}

                    {/* Financial indices card */}
                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-1">
                          <ShoppingBag className="w-3.5 h-3.5 text-slate-400" />
                          Toplam Alışveriş
                        </span>
                        <p className="font-bold text-slate-850 dark:text-slate-200 mt-1">
                          {totalSpent.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 font-semibold">Veresiye Borç Seviyesi</span>
                        <p className={`font-black mt-1 text-sm ${c.balance > 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600"}`}>
                          {c.balance.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Bottom payment bar */}
                  <div className="p-3 bg-slate-50/60 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center px-4">
                    <span className="text-[9px] text-slate-400 font-semibold flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Kayıt: {new Date(c.registeredDate).toLocaleDateString("tr-TR")}
                    </span>

                    {c.balance > 0 ? (
                      <button
                        id={`pay-debt-btn-${c.id}`}
                        onClick={() => {
                          setSelectedPayCustomer(c);
                          setPayAmount(c.balance.toFixed(2));
                          setShowPayModal(true);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold transition cursor-pointer"
                      >
                        <CreditCard className="w-3 h-3" />
                        Borç Tahsilatı Yap
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">✓ Borçsuz Cari</span>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="col-span-full text-center text-slate-400 py-10">
              Aranan kriterlerde kayıtlı müşteri bulunamadı.
            </div>
          )}
        </div>
      </div>

      {/* CREATE / UPDATE CUSTOMER MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-md w-full overflow-hidden" id="customer-form-modal">
            <div className="bg-blue-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <User className="w-5 h-5" />
                {editingCustomer ? `${editingCustomer.fullName} - Kart Düzenle` : "Yeni Müşteri Kartı Oluşturma"}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Müşteri Ad Soyad *</label>
                <input
                  id="cust-form-name"
                  type="text"
                  required
                  placeholder="Örn: Sercan Başar"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Telefon Numarası *</label>
                <input
                  id="cust-form-phone"
                  type="text"
                  required
                  placeholder="05XX XXX XX XX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">E-Posta Adresi</label>
                <input
                  id="cust-form-email"
                  type="email"
                  placeholder="sercan@hotmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Vergi Dairesi</label>
                  <input
                    id="cust-form-taxoffice"
                    type="text"
                    placeholder="Nilüfer"
                    value={taxOffice}
                    onChange={(e) => setTaxOffice(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Vergi / T.C. No</label>
                  <input
                    id="cust-form-taxno"
                    type="text"
                    placeholder="11 Haneli T.C. veya Vergi No"
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Açık Adres</label>
                <textarea
                  id="cust-form-address"
                  placeholder="Müşteri açık adresi..."
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">
                  Veresiye Limiti ({currency}) <span className="font-normal text-slate-400">(0 veya boş = sınırsız)</span>
                </label>
                <input
                  id="cust-form-creditlimit"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Örn: 500 (limit yok için boş bırakın)"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                />
              </div>

              {/* Action buttons */}
              <div className="flex gap-2.5 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs transition cursor-pointer"
                >
                  {editingCustomer ? "Değişiklikleri Kaydet" : "Müşteriyi Kaydet"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOMER PURCHASE HISTORY MODAL */}
      {historyCustomer && (() => {
        const custSales = sales
          .filter(s => s.customerId === historyCustomer.id)
          .sort((a, b) => b.date.localeCompare(a.date));
        const normalSales = custSales.filter(s => !s.isReturned);
        const returnSales = custSales.filter(s => s.isReturned);
        const totalSpentHist = normalSales.reduce((acc, s) => acc + s.grandTotal, 0);
        const totalReturnedAmt = returnSales.reduce((acc, s) => acc + s.grandTotal, 0);

        const pmLabel = (pm: string) => {
          if (pm === "Nakit") return "Nakit";
          if (pm === "Kredi Kartı") return "Kart";
          if (pm === "Veresiye") return "Veresiye";
          if (pm === "Karma") return "Karma";
          if (pm === "Havale") return "Havale";
          return pm;
        };

        return (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-2xl flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="bg-emerald-600 text-white p-4 flex justify-between items-center rounded-t-2xl shrink-0">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <ShoppingBag className="w-4.5 h-4.5" />
                  {historyCustomer.fullName} — Alışveriş Geçmişi
                </h3>
                <button onClick={() => setHistoryCustomer(null)} className="text-white hover:text-slate-200 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Summary stats */}
              <div className="grid grid-cols-3 gap-3 p-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <div className="bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-xl p-3 text-center">
                  <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1">
                    <TrendingUp className="w-3 h-3" /> Toplam Alışveriş
                  </p>
                  <p className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                    {normalSales.length} <span className="text-xs font-semibold">fiş</span>
                  </p>
                </div>
                <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/30 rounded-xl p-3 text-center">
                  <p className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 flex items-center justify-center gap-1">
                    <Receipt className="w-3 h-3" /> Toplam Harcama
                  </p>
                  <p className="text-sm font-black text-blue-700 dark:text-blue-300 mt-0.5">
                    {totalSpentHist.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                  </p>
                </div>
                <div className="bg-rose-50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/30 rounded-xl p-3 text-center">
                  <p className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 flex items-center justify-center gap-1">
                    <RotateCcw className="w-3 h-3" /> İade
                  </p>
                  <p className="text-sm font-black text-rose-700 dark:text-rose-300 mt-0.5">
                    {returnSales.length > 0
                      ? `${returnSales.length} fiş / ${totalReturnedAmt.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ${currency}`
                      : "—"}
                  </p>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-y-auto overflow-x-auto flex-1">
                {custSales.length === 0 ? (
                  <p className="text-center text-slate-400 text-xs py-10">Bu müşteriye ait kayıtlı satış bulunmuyor.</p>
                ) : (
                  <table className="w-full min-w-[480px] text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">
                      <tr>
                        <th className="text-left p-3 font-semibold text-slate-500">Tarih</th>
                        <th className="text-left p-3 font-semibold text-slate-500">Fiş No</th>
                        <th className="text-center p-3 font-semibold text-slate-500">Ödeme</th>
                        <th className="text-center p-3 font-semibold text-slate-500">Ürün</th>
                        <th className="text-right p-3 font-semibold text-slate-500">Tutar</th>
                        <th className="text-center p-3 font-semibold text-slate-500">Durum</th>
                      </tr>
                    </thead>
                    <tbody>
                      {custSales.map(s => (
                        <tr key={s.id} className={`border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 ${s.isReturned ? "opacity-60" : ""}`}>
                          <td className="p-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {new Date(s.date).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                          </td>
                          <td className="p-3 font-mono text-slate-500 dark:text-slate-500 text-[10px]">{s.invoiceNo}</td>
                          <td className="p-3 text-center">
                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              s.paymentMethod === "Nakit" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400" :
                              s.paymentMethod === "Kredi Kartı" ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                              s.paymentMethod === "Veresiye" ? "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400" :
                              "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400"
                            }`}>
                              {pmLabel(s.paymentMethod)}
                            </span>
                          </td>
                          <td className="p-3 text-center text-slate-500">{s.details.length}</td>
                          <td className="p-3 text-right font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {s.grandTotal.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                          </td>
                          <td className="p-3 text-center">
                            {s.isReturned ? (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400">
                                <RotateCcw className="w-2.5 h-2.5" />
                                {s.returnKind === "Kısmi" ? "Kısmi İade" : "İade"}
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">Tamamlandı</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 shrink-0 flex justify-end">
                <button
                  onClick={() => setHistoryCustomer(null)}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  Kapat
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* COLLECT VERESIYE PAYMENT MODAL */}
      {showPayModal && selectedPayCustomer && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="pay-debt-modal">
            <div className="bg-emerald-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <DollarSign className="w-4.5 h-4.5" />
                Veresiye Borç Tahsilatı
              </h3>
              <button
                onClick={() => setShowPayModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePayDebtSubmit} className="p-5 space-y-4">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-200">{selectedPayCustomer.fullName}</p>
                <p className="text-slate-400 mt-1">
                  Müşterinin toplam birikmiş borcu: <strong className="text-red-600 font-black">{selectedPayCustomer.balance.toFixed(2)} {currency}</strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5">Tahsil Edilen Nakit Tutar ({currency})</label>
                <input
                  id="collect-amount-input"
                  type="number"
                  step="0.01"
                  required
                  placeholder="0.00"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-3 font-bold text-lg border border-slate-200 focus:outline-hidden"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  Ödemeyi Tahsil Et
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
