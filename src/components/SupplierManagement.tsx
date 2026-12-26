/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState } from "react";
import {
  Truck,
  Plus,
  Edit2,
  Trash2,
  Search,
  Phone,
  Mail,
  MapPin,
  DollarSign,
  X,
  CreditCard,
  History
} from "lucide-react";
import { Supplier, Purchase } from "../types";
import { trIncludes } from "../utils/turkish";
import { newId } from "../utils/id";
import { isParseError, parsePositive } from "../utils/forms";
import { appAlert, appConfirm } from "../ui/dialogs";

interface SupplierManagementProps {
  suppliers: Supplier[];
  purchases: Purchase[];
  currency: string;
  canDelete?: boolean;
  onAddSupplier: (sup: Supplier) => void;
  onUpdateSupplier: (sup: Supplier) => void;
  onDeleteSupplier: (id: string) => void;
  onPaySupplier: (id: string, amount: number) => boolean | void | Promise<boolean | void>;
}

export default function SupplierManagement({
  suppliers,
  purchases,
  currency,
  canDelete = true,
  onAddSupplier,
  onUpdateSupplier,
  onDeleteSupplier,
  onPaySupplier
}: SupplierManagementProps) {
  // Navigation & edit states
  const [showModal, setShowModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [showPayModal, setShowPayModal] = useState(false);
  const [selectedPaySupplier, setSelectedPaySupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState("");

  const [searchQuery, setSearchQuery] = useState("");

  // Form states
  const [companyName, setCompanyName] = useState("");
  const [authorizedPerson, setAuthorizedPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [taxOffice, setTaxOffice] = useState("");
  const [taxNumber, setTaxNumber] = useState("");

  // Filtered Suppliers list
  const filteredSuppliers = suppliers.filter((s) => {
    return (
      trIncludes(s.companyName, searchQuery) ||
      trIncludes(s.authorizedPerson, searchQuery) ||
      s.phone.includes(searchQuery)
    );
  });

  // Open add modal
  const openAddModal = () => {
    setEditingSupplier(null);
    setCompanyName("");
    setAuthorizedPerson("");
    setPhone("");
    setEmail("");
    setAddress("");
    setTaxOffice("");
    setTaxNumber("");
    setShowModal(true);
  };

  // Open edit modal
  const openEditModal = (s: Supplier) => {
    setEditingSupplier(s);
    setCompanyName(s.companyName);
    setAuthorizedPerson(s.authorizedPerson);
    setPhone(s.phone);
    setEmail(s.email);
    setAddress(s.address);
    setTaxOffice(s.taxOffice || "");
    setTaxNumber(s.taxNumber || "");
    setShowModal(true);
  };

  // Form submit handler
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !authorizedPerson.trim() || !phone.trim()) {
      void appAlert("Lütfen zorunlu alanları doldurun!");
      return;
    }

    const supplierData: Supplier = {
      id: editingSupplier ? editingSupplier.id : newId("sup"),
      companyName: companyName.trim(),
      authorizedPerson: authorizedPerson.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      taxOffice: taxOffice.trim() || undefined,
      taxNumber: taxNumber.trim() || undefined,
      balance: editingSupplier ? editingSupplier.balance : 0, // balance carries over
      lastPurchaseDate: editingSupplier ? editingSupplier.lastPurchaseDate : undefined
    };

    if (editingSupplier) {
      onUpdateSupplier(supplierData);
    } else {
      onAddSupplier(supplierData);
    }
    setShowModal(false);
  };

  // Pay Supplier Submit handler
  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaySupplier || !payAmount) return;

    const parsed = parsePositive(payAmount, "Ödeme tutarı");
    if (isParseError(parsed)) {
      void appAlert(parsed.error);
      return;
    }
    const amt = parsed.value;

    if (amt > selectedPaySupplier.balance) {
      if (!(await appConfirm("Ödeme tutarı tedarikçiye olan toplam borcunuzdan büyüktür. Devam edilsin mi?"))) {
        return;
      }
    }

    const ok = await onPaySupplier(selectedPaySupplier.id, amt);
    if (ok === false) return;
    setShowPayModal(false);
    setPayAmount("");
    void appAlert("Borç ödemesi kasadan düşüldü ve tedarikçi carisine işlendi.");
  };

  return (
    <div className="space-y-6" id="supplier-management-wrapper">
      {/* Top Welcome Panel */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="w-5.5 h-5.5 text-indigo-600" />
            Tedarikçi Firmalar ve Cari Hesaplar
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Toptancı cari borç durumlarını, son alım faturalarını ve tedarikçi bilgilerini yönetin.
          </p>
        </div>

        <button
          id="add-supplier-btn"
          onClick={openAddModal}
          className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition cursor-pointer self-start md:self-auto"
        >
          <Plus className="w-4.5 h-4.5" />
          Yeni Tedarikçi Kartı
        </button>
      </div>

      {/* Main Grid: Search & Cards list */}
      <div className="space-y-4">
        {/* Search filter bar */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
          <input
            id="supplier-search"
            type="text"
            placeholder="Tedarikçi adı, yetkili veya telefon ara..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-xl pl-10 pr-3 py-2.5 text-xs border border-slate-200"
          />
        </div>

        {/* Suppliers cards list */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5" id="suppliers-list-grid">
          {filteredSuppliers.length > 0 ? (
            filteredSuppliers.map((s) => {
              // Calculate aggregate stats from purchase history
              const supPurchases = purchases.filter((p) => p.supplierId === s.id);
              const totalSpent = supPurchases.reduce((acc, p) => acc + p.grandTotal, 0);

              return (
                <div
                  key={s.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs hover:shadow-md transition overflow-hidden"
                >
                  {/* Top company banner */}
                  <div className="p-4 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800 flex justify-between items-start gap-2">
                    <div>
                      <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm line-clamp-1">
                        {s.companyName}
                      </h4>
                      <p className="text-[10px] text-slate-400 mt-0.5">Yetkili: {s.authorizedPerson}</p>
                    </div>

                    <div className="flex gap-1 shrink-0">
                      <button
                        id={`edit-sup-${s.id}`}
                        onClick={() => openEditModal(s)}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                        title="Bilgileri Düzenle"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          id={`delete-sup-${s.id}`}
                          onClick={async () => {
                            if (await appConfirm(`${s.companyName} tedarikçisini silmek istediğinize emin misiniz?`)) {
                              onDeleteSupplier(s.id);
                            }
                          }}
                          className="p-1.5 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg transition cursor-pointer"
                          title="Cariyi Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Body contact & Tax details */}
                  <div className="p-4 space-y-3.5 text-xs text-slate-600 dark:text-slate-400">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{s.phone}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{s.email}</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="line-clamp-2">{s.address}</span>
                      </div>
                    </div>

                    {/* Tax specifications */}
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/20 border border-slate-100 dark:border-slate-800 flex justify-between text-[10px] text-slate-400 font-mono">
                      <span>V.D: {s.taxOffice || "Belirtilmedi"}</span>
                      <span>V.N: {s.taxNumber || "Belirtilmedi"}</span>
                    </div>

                    {/* Financial Balances Card */}
                    <div className="grid grid-cols-2 gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="text-[10px] text-slate-400 font-medium">Toplam Alışveriş</span>
                        <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                          {totalSpent.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-400 font-medium">Güncel Cari Borç</span>
                        <p className={`font-black mt-0.5 text-sm ${s.balance > 0 ? "text-rose-600 dark:text-rose-400 animate-pulse" : "text-emerald-600"}`}>
                          {s.balance.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} {currency}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Bottom payoff actions */}
                  <div className="p-3 bg-slate-50/60 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center px-4">
                    <span className="text-[9px] text-slate-400 font-semibold flex items-center gap-1">
                      <History className="w-3.5 h-3.5" />
                      Son Alış: {s.lastPurchaseDate ? new Date(s.lastPurchaseDate).toLocaleDateString("tr-TR") : "Alım Yok"}
                    </span>

                    {s.balance > 0 && (
                      <button
                        id={`pay-sup-btn-${s.id}`}
                        onClick={() => {
                          setSelectedPaySupplier(s);
                          setPayAmount(s.balance.toString());
                          setShowPayModal(true);
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold transition cursor-pointer"
                      >
                        <CreditCard className="w-3 h-3" />
                        Borç Ödemesi Yap
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="col-span-full text-center text-slate-400 py-10">
              Aranan kriterlerde tedarikçi bulunamadı.
            </div>
          )}
        </div>
      </div>

      {/* CREATE / UPDATE MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-md w-full overflow-hidden" id="supplier-form-modal">
            <div className="bg-indigo-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <Truck className="w-5 h-5" />
                {editingSupplier ? `${editingSupplier.companyName} - Cari Düzenle` : "Yeni Tedarikçi Firma Tanımlama"}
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
                <label className="block text-xs font-bold text-slate-500 mb-1">Firma / Unvan Adı *</label>
                <input
                  id="sup-form-name"
                  type="text"
                  required
                  placeholder="Örn: Özgıda Toptan Ltd."
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Yetkili Kişi *</label>
                  <input
                    id="sup-form-person"
                    type="text"
                    required
                    placeholder="Ad Soyad"
                    value={authorizedPerson}
                    onChange={(e) => setAuthorizedPerson(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Telefon No *</label>
                  <input
                    id="sup-form-phone"
                    type="text"
                    required
                    placeholder="05XX XXX XX XX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">E-Posta Adresi</label>
                <input
                  id="sup-form-email"
                  type="email"
                  placeholder="info@firma.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Vergi Dairesi</label>
                  <input
                    id="sup-form-taxoffice"
                    type="text"
                    placeholder="Bornova"
                    value={taxOffice}
                    onChange={(e) => setTaxOffice(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">Vergi Numarası</label>
                  <input
                    id="sup-form-taxno"
                    type="text"
                    placeholder="10 Haneli No"
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Adres Bilgisi</label>
                <textarea
                  id="sup-form-address"
                  placeholder="Firma açık adresi..."
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                />
              </div>

              {/* Form triggers */}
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
                  className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs transition cursor-pointer"
                >
                  {editingSupplier ? "Değişiklikleri Kaydet" : "Tedarikçiyi Kaydet"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REPAY TO WHOLESALER DEBT MODAL */}
      {showPayModal && selectedPaySupplier && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="pay-supplier-modal">
            <div className="bg-emerald-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <DollarSign className="w-4.5 h-4.5" />
                Ödeme Yap - Tedarikçi Borcu
              </h3>
              <button
                onClick={() => setShowPayModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePaySubmit} className="p-5 space-y-4">
              <div className="bg-slate-50 dark:bg-slate-800/40 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-200">{selectedPaySupplier.companyName}</p>
                <p className="text-slate-400 mt-1">
                  Firmaya olan toplam güncel borcunuz: <strong className="text-rose-600">{selectedPaySupplier.balance.toFixed(2)} {currency}</strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5">Ödenecek Nakit Tutarı ({currency})</label>
                <input
                  id="repay-amount-input"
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
                  Ödemeyi Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
