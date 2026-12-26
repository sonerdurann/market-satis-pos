/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState } from "react";
import {
  Users,
  Shield,
  Key,
  Plus,
  Trash2,
  X,
  Lock,
  UserCheck,
  Edit2
} from "lucide-react";
import { User, UserRole } from "../types";
import { hashPinSecure } from "../utils/hash";
import { appAlert, appConfirm } from "../ui/dialogs";

interface UserManagementProps {
  users: User[];
  activeUser: User;
  onAddUser: (user: User) => void;
  onUpdateUser: (user: User) => void;
  onDeleteUser: (id: string) => void;
  onSwitchUser: (userId: string, pin: string) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export default function UserManagement({
  users,
  activeUser,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onSwitchUser
}: UserManagementProps) {
  const [showModal, setShowModal] = useState(false);
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<UserRole>(UserRole.CASHIER);
  const [pin, setPin] = useState("");

  // Edit user state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editRole, setEditRole] = useState<UserRole>(UserRole.CASHIER);
  const [editPin, setEditPin] = useState("");
  const [editStatus, setEditStatus] = useState<"Aktif" | "Pasif">("Aktif");

  // Cashier PIN Switch locker state
  const [showSwitchBox, setShowSwitchBox] = useState(false);
  const [selectedSwitchUser, setSelectedSwitchUser] = useState<User | null>(null);
  const [inputPin, setInputPin] = useState("");

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !fullName.trim() || !pin.trim()) {
      void appAlert("Lütfen tüm alanları doldurun!");
      return;
    }

    if (!/^\d{4,12}$/.test(pin)) {
      void appAlert("Hızlı şifre (PIN) 4–12 haneli bir sayı olmalıdır!");
      return;
    }

    if (users.some(u => u.username.toLowerCase() === username.toLowerCase().trim())) {
      void appAlert("Bu kullanıcı adı zaten kullanılıyor!");
      return;
    }

    const newUser: User = {
      id: crypto.randomUUID(),
      username: username.toLowerCase().trim(),
      fullName: fullName.trim(),
      role,
      pin: await hashPinSecure(pin.trim()),
      status: "Aktif"
    };

    onAddUser(newUser);
    setShowModal(false);
    setUsername("");
    setFullName("");
    setPin("");
    setRole(UserRole.CASHIER);
  };

  const handleOpenEdit = (u: User) => {
    setEditingUser(u);
    setEditFullName(u.fullName);
    setEditRole(u.role);
    setEditPin("");
    setEditStatus(u.status);
    setShowEditModal(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    if (editPin && !/^\d{4,12}$/.test(editPin)) {
      void appAlert("Yeni PIN 4–12 haneli bir sayı olmalıdır!");
      return;
    }

    // Kendi hesabını pasifleştirme — oturum açık kalır ama bir daha giriş yapamaz
    if (editingUser.id === activeUser.id && editStatus === "Pasif") {
      void appAlert("Aktif oturumdaki hesabınızı pasifleştiremezsiniz.");
      return;
    }

    // Sistemdeki son aktif yöneticinin rolü düşürülemez ve pasifleştirilemez —
    // aksi halde yönetim ekranlarına erişim tamamen kaybolur ve geri dönüş yolu kalmaz.
    if (
      editingUser.role === UserRole.ADMIN && editingUser.status === "Aktif" &&
      (editRole !== UserRole.ADMIN || editStatus === "Pasif") &&
      !users.some(u => u.id !== editingUser.id && u.role === UserRole.ADMIN && u.status === "Aktif")
    ) {
      void appAlert("Sistemdeki son aktif yöneticinin rolü veya durumu değiştirilemez. Önce başka bir yönetici tanımlayın.");
      return;
    }

    const updatedUser: User = {
      ...editingUser,
      fullName: editFullName.trim(),
      role: editRole,
      status: editStatus,
      pin: editPin.trim() ? await hashPinSecure(editPin.trim()) : editingUser.pin
    };

    onUpdateUser(updatedUser);
    setShowEditModal(false);
    setEditingUser(null);
    void appAlert(`${updatedUser.fullName} personeli başarıyla güncellendi.`);
  };

  const handleSwitchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSwitchUser) return;

    const result = await onSwitchUser(selectedSwitchUser.id, inputPin);
    if (result.ok === true) {
      void appAlert(`Oturum Başarılı! Aktif Kullanıcı: ${selectedSwitchUser.fullName}`);
      setShowSwitchBox(false);
      setInputPin("");
      return;
    }
    void appAlert(result.message);
    setInputPin("");
  };

  return (
    <div className="space-y-6" id="user-management-wrapper">
      {/* Top Banner and Quick Shift Info */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-5.5 h-5.5 text-indigo-600" />
            Personel Yönetimi ve Yetkilendirme
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Sisteme dâhil kasiyerleri, yöneticileri, ambar ve depo personellerini tanımlayın, hızlı PIN şifreleri verin.
          </p>
        </div>

        <div className="bg-indigo-50 dark:bg-indigo-950/20 px-4 py-2.5 rounded-xl border border-indigo-100/50 flex items-center gap-3">
          <div className="p-2 bg-indigo-600 text-white rounded-lg">
            <UserCheck className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] text-indigo-400 block font-semibold uppercase tracking-wider">Aktif Oturum</span>
            <span className="text-xs font-black text-indigo-900 dark:text-indigo-200">{activeUser.fullName} ({activeUser.role})</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" id="user-management-layout">
        {/* LEFT PANEL: Users Cards (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm">Tanımlı Personel Kadrosu</h3>
            {activeUser.role === UserRole.ADMIN && (
              <button
                id="new-user-btn"
                onClick={() => setShowModal(true)}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Personel Ekle
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4" id="users-cards-grid">
            {users.map((u) => {
              const isActive = u.id === activeUser.id;
              let roleBadge = "bg-slate-100 text-slate-700";
              if (u.role === UserRole.ADMIN) roleBadge = "bg-rose-50 text-rose-700 border border-rose-100";
              if (u.role === UserRole.ACCOUNTANT) roleBadge = "bg-indigo-50 text-indigo-700 border border-indigo-100";
              if (u.role === UserRole.WAREHOUSE) roleBadge = "bg-amber-50 text-amber-700 border border-amber-100";

              return (
                <div
                  key={u.id}
                  className={`p-4 rounded-2xl border transition relative flex flex-col justify-between ${
                    isActive
                      ? "bg-indigo-50/20 border-indigo-300 shadow-md"
                      : "bg-white dark:bg-slate-900 border-slate-100 shadow-xs"
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${roleBadge}`}>
                        {u.role}
                      </span>
                      {u.status === "Pasif" && (
                        <span className="ml-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          ⏸ Pasif
                        </span>
                      )}
                      <h4 className="font-black text-slate-800 dark:text-slate-200 text-sm mt-2">{u.fullName}</h4>
                      <p className="text-[10px] text-slate-400">Kullanıcı Adı: @{u.username}</p>
                    </div>

                    {activeUser.role === UserRole.ADMIN && (
                      <div className="flex gap-1">
                        <button
                          onClick={() => handleOpenEdit(u)}
                          className="p-1.5 text-slate-400 hover:text-indigo-500 rounded-lg cursor-pointer"
                          title="Personel Düzenle"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        {!isActive && (
                          <button
                            onClick={async () => {
                              const activeAdmins = users.filter(u2 => u2.role === UserRole.ADMIN && u2.status === "Aktif");
                              if (u.role === UserRole.ADMIN && activeAdmins.length <= 1) {
                                void appAlert("Sistemdeki son aktif yönetici silinemez.");
                                return;
                              }
                              if (await appConfirm(`"${u.fullName}" personelini silmek istediğinize emin misiniz?\n\nBu işlem geri alınamaz.`)) {
                                onDeleteUser(u.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg cursor-pointer"
                            title="Personel Sil"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-850 flex justify-between items-center">
                    <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-1">
                      <Key className="w-3.5 h-3.5" /> PIN: ****
                    </span>

                    {!isActive && (
                      <button
                        onClick={() => {
                          setSelectedSwitchUser(u);
                          setInputPin("");
                          setShowSwitchBox(true);
                        }}
                        className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold px-3 py-1.5 rounded-lg transition cursor-pointer"
                      >
                        Kullanıcı Değiştir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANEL: Roles and authorizations descriptors (4 cols) */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-4">
          <h4 className="font-bold text-xs uppercase tracking-wider text-slate-400 flex items-center gap-1 pb-2 border-b">
            <Shield className="w-4.5 h-4.5 text-indigo-500" /> Rol İzin Sınırları Matrisi
          </h4>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <p className="font-bold text-rose-600 flex items-center gap-1 text-[11px]">■ Yönetici (Admin)</p>
              <p className="text-slate-500 text-[10px] leading-relaxed pl-3">
                Sınırsız tam yetki. Ürün silme, fiyat düzenleme, raporları indirme, personelleri silme ve kasa sıfırlama hakkı.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-indigo-600 flex items-center gap-1 text-[11px]">■ Kasiyer (POS Cashier)</p>
              <p className="text-slate-500 text-[10px] leading-relaxed pl-3">
                POS satış, satış geçmişi, müşteri/veresiye ve iade işlemleri. Rapor, ayar, personel ve maliyet ekranlarına erişemez.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-emerald-600 flex items-center gap-1 text-[11px]">■ Muhasebe (Accountant)</p>
              <p className="text-slate-500 text-[10px] leading-relaxed pl-3">
                Panel, satış geçmişi, müşteri/tedarikçi cari, kasa ve mali raporlar. İade, ürün silme ve sistem ayarlarına erişemez.
              </p>
            </div>

            <div className="space-y-1">
              <p className="font-bold text-amber-600 flex items-center gap-1 text-[11px]">■ Depo Görevlisi (Stock Crew)</p>
              <p className="text-slate-500 text-[10px] leading-relaxed pl-3">
                Ürün kartları, ambar hareketleri ve alış faturası. Ürün silme / toplu fiyat güncelleme ve finansal ekranlara erişemez.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* CREATE USER MODAL */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="add-user-modal">
            <div className="bg-indigo-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <Users className="w-5 h-5" /> Personel Ekle
              </h3>
              <button onClick={() => setShowModal(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Adı Soyadı *</label>
                <input
                  id="usr-form-name"
                  type="text"
                  required
                  placeholder="Örn: Canan Yaman"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Kullanıcı Giriş Adı *</label>
                <input
                  id="usr-form-username"
                  type="text"
                  required
                  placeholder="cananyaman"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Dükkan Rolü *</label>
                <select
                  id="usr-form-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                >
                  <option value={UserRole.CASHIER}>Kasiyer</option>
                  <option value={UserRole.ADMIN}>Yönetici</option>
                  <option value={UserRole.ACCOUNTANT}>Muhasebe Sorumlusu</option>
                  <option value={UserRole.WAREHOUSE}>Depo / Ambar Görevlisi</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Hızlı Giriş Şifresi (4–12 Haneli PIN) *</label>
                <input
                  id="usr-form-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  required
                  placeholder="4–12 haneli PIN"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold rounded-xl border border-slate-200 tracking-widest text-center"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl"
                >
                  Personeli Kaydet
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT USER MODAL */}
      {showEditModal && editingUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="edit-user-modal">
            <div className="bg-amber-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <Edit2 className="w-5 h-5" /> Personel Düzenle
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-4">
              <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-3 text-[11px] text-slate-500">
                Kullanıcı: <span className="font-bold text-slate-800 dark:text-slate-200">@{editingUser.username}</span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Adı Soyadı *</label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Dükkan Rolü *</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-semibold rounded-xl border border-slate-200"
                >
                  <option value={UserRole.CASHIER}>Kasiyer</option>
                  <option value={UserRole.ADMIN}>Yönetici</option>
                  <option value={UserRole.ACCOUNTANT}>Muhasebe Sorumlusu</option>
                  <option value={UserRole.WAREHOUSE}>Depo / Ambar Görevlisi</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Hesap Durumu</label>
                <div className="flex gap-2">
                  {(["Aktif", "Pasif"] as const).map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEditStatus(st)}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                        editStatus === st
                          ? st === "Aktif"
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-rose-600 text-white border-rose-600"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {st === "Aktif" ? "✓ Aktif" : "⏸ Pasif"}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-400 mt-1">Pasif personel giriş ekranında görünmez ve oturum açamaz.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">
                  Yeni PIN (boş bırakırsan değişmez)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  placeholder="Yeni 4–12 haneli PIN (opsiyonel)"
                  value={editPin}
                  onChange={(e) => setEditPin(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold rounded-xl border border-slate-200 tracking-widest text-center"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl"
                >
                  Güncelle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK SWITCH USER PIN POPUP */}
      {showSwitchBox && selectedSwitchUser && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border max-w-sm w-full overflow-hidden shadow-2xl" id="switch-user-modal">
            <div className="bg-indigo-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Lock className="w-4.5 h-4.5" /> Oturum Switch Güvenlik Girişi
              </h3>
              <button onClick={() => setShowSwitchBox(false)} className="text-white hover:text-slate-200 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSwitchSubmit} className="p-5 space-y-4">
              <div className="text-center">
                <p className="text-xs text-slate-400">Şuna geçiş yapılıyor:</p>
                <h4 className="font-black text-slate-800 dark:text-white text-base mt-1">{selectedSwitchUser.fullName}</h4>
                <p className="text-[10px] text-indigo-500 font-bold mt-0.5">{selectedSwitchUser.role}</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1.5 text-center">Personel Giriş PIN Kodu</label>
                <input
                  id="switch-user-pin-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  required
                  autoFocus
                  placeholder="● ● ● ●"
                  value={inputPin}
                  onChange={(e) => setInputPin(e.target.value.replace(/\D/g, ""))}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-3 font-bold text-xl tracking-widest text-center border border-slate-200 focus:outline-hidden"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowSwitchBox(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl"
                >
                  Giriş Yap
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
