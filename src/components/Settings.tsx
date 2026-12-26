/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState, useRef, useEffect, useCallback } from "react";
import { trEquals } from "../utils/turkish";
import type { Product } from "../types";
import { THEMES } from "../utils/themes";
import { parsePositive } from "../utils/forms";
import { newId } from "../utils/id";
import { appAlert } from "../ui/dialogs";
import {
  Store,
  Printer,
  Database,
  Upload,
  Download,
  CheckCircle,
  Shield,
  CreditCard,
  Trash2,
  AlertTriangle,
  ImageIcon,
  X,
  Save
} from "lucide-react";

interface SettingsProps {
  storeName: string;
  storeAddress: string;
  storePhone: string;
  currency: string;
  defaultVat: number;
  receiptHeader: string;
  receiptFooter: string;
  posKomisyonKrediKarti: number;
  posKomisyonBankaKarti: number;
  posKomisyonHavale: number;
  yemekCategories: string[];
  storeLogo: string;
  onUpdateStoreSettings: (settings: {
    storeName: string;
    storeAddress: string;
    storePhone: string;
    currency: string;
    defaultVat: number;
    receiptHeader: string;
    receiptFooter: string;
    posKomisyonKrediKarti: number;
    posKomisyonBankaKarti: number;
    posKomisyonHavale: number;
    yemekCategories: string[];
    storeLogo: string;
  }) => void;
  lastBackupTs?: number;
  onExportBackup: () => boolean | Promise<boolean>;
  onImportBackup: (backupData: string) => Promise<boolean>;
  onResetDatabase: () => Promise<void>;
  onAddProduct: (product: Product) => void;
  onShowTutorial?: () => void;
  themeConfig?: { themeId: string; customColors?: any };
  onChangeTheme?: (config: { themeId: string; customColors?: any }) => void;
}

export default function Settings({
  storeName,
  storeAddress,
  storePhone,
  currency,
  defaultVat,
  receiptHeader,
  receiptFooter,
  posKomisyonKrediKarti,
  posKomisyonBankaKarti,
  posKomisyonHavale,
  yemekCategories,
  storeLogo,
  lastBackupTs = 0,
  onUpdateStoreSettings,
  onExportBackup,
  onImportBackup,
  onResetDatabase,
  onAddProduct,
  onShowTutorial,
  themeConfig,
  onChangeTheme,
}: SettingsProps) {
  const [name, setName] = useState(storeName);
  const [address, setAddress] = useState(storeAddress);
  const [phone, setPhone] = useState(storePhone);
  const [cur, setCur] = useState(currency);
  const [vat, setVat] = useState(defaultVat);
  const [header, setHeader] = useState(receiptHeader);
  const [footer, setFooter] = useState(receiptFooter);
  const [komKrediKarti, setKomKrediKarti] = useState(posKomisyonKrediKarti);
  const [komBankaKarti, setKomBankaKarti] = useState(posKomisyonBankaKarti);
  const [komHavale, setKomHavale] = useState(posKomisyonHavale);
  const [yemekCats, setYemekCats] = useState<string[]>(yemekCategories);
  const [newYemekCat, setNewYemekCat] = useState("");
  const [yemekProductName, setYemekProductName] = useState("");
  const [yemekProductPrice, setYemekProductPrice] = useState("");
  const [yemekProductCat, setYemekProductCat] = useState("");
  const [logoData, setLogoData] = useState(storeLogo);
  const [savedMsg, setSavedMsg] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setName(storeName); }, [storeName]);
  useEffect(() => { setAddress(storeAddress); }, [storeAddress]);
  useEffect(() => { setPhone(storePhone); }, [storePhone]);
  useEffect(() => { setCur(currency); }, [currency]);
  useEffect(() => { setVat(defaultVat); }, [defaultVat]);
  useEffect(() => { setHeader(receiptHeader); }, [receiptHeader]);
  useEffect(() => { setFooter(receiptFooter); }, [receiptFooter]);
  useEffect(() => { setKomKrediKarti(posKomisyonKrediKarti); }, [posKomisyonKrediKarti]);
  useEffect(() => { setKomBankaKarti(posKomisyonBankaKarti); }, [posKomisyonBankaKarti]);
  useEffect(() => { setKomHavale(posKomisyonHavale); }, [posKomisyonHavale]);
  useEffect(() => { setYemekCats(yemekCategories); }, [yemekCategories]);
  useEffect(() => { setLogoData(storeLogo); }, [storeLogo]);

  const buildSettings = useCallback((overrides?: Partial<{ yemekCatsOverride: string[]; logoOverride: string }>) => ({
    storeName: name.trim(),
    storeAddress: address.trim(),
    storePhone: phone.trim(),
    currency: cur,
    defaultVat: vat,
    receiptHeader: header.trim(),
    receiptFooter: footer.trim(),
    posKomisyonKrediKarti: komKrediKarti,
    posKomisyonBankaKarti: komBankaKarti,
    posKomisyonHavale: komHavale,
    yemekCategories: overrides?.yemekCatsOverride ?? yemekCats,
    storeLogo: overrides?.logoOverride ?? logoData,
  }), [name, address, phone, cur, vat, header, footer, komKrediKarti, komBankaKarti, komHavale, yemekCats, logoData]);

  const showSaved = () => {
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateStoreSettings(buildSettings());
    showSaved();
  };

  const handleAddYemekCat = () => {
    const cat = newYemekCat.trim();
    if (!cat || yemekCats.some(c => trEquals(c, cat))) return;
    const newCats = [...yemekCats, cat];
    setYemekCats(newCats);
    setNewYemekCat("");
    // Otomatik kaydet — kullanıcının ayrıca "Kaydet"e basması gerekmez
    onUpdateStoreSettings(buildSettings({ yemekCatsOverride: newCats }));
    showSaved();
  };

  const handleRemoveYemekCat = (cat: string) => {
    const newCats = yemekCats.filter(c => c !== cat);
    setYemekCats(newCats);
    onUpdateStoreSettings(buildSettings({ yemekCatsOverride: newCats }));
    showSaved();
  };

  const handleAddYemekProduct = () => {
    const pName = yemekProductName.trim();
    const price = parsePositive(yemekProductPrice, "Fiyat");
    if (!pName) {
      void appAlert("Ürün adı zorunludur.");
      return;
    }
    if (price.ok === false) {
      void appAlert(price.error);
      return;
    }
    const pPrice = price.value;
    const cat = yemekProductCat || yemekCats[0] || "Yemek";
    const newProduct: Product = {
      id: newId("prod_yemek"),
      barcode: "YMK" + Date.now() + Math.floor(Math.random() * 1000),
      name: pName,
      category: cat,
      brand: "",
      purchasePrice: 0,
      salePrice: pPrice,
      vatRate: vat,
      isVatIncluded: true,
      unit: "Adet",
      minStock: 0,
      currentStock: 9999,
      reservedStock: 0,
    };
    onAddProduct(newProduct);
    setYemekProductName("");
    setYemekProductPrice("");
    showSaved();
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      void appAlert("Lütfen bir resim dosyası seçin (PNG, JPG, SVG).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      void appAlert("Logo dosyası en fazla 2 MB olabilir. Daha küçük bir resim seçin.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const MAX = 200;
        const scale = Math.min(MAX / img.width, MAX / img.height, 1);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const resized = canvas.toDataURL("image/png");
        if (resized.length > 350_000) {
          void appAlert("Logo sıkıştırıldıktan sonra hâlâ çok büyük. Daha küçük bir görsel kullanın (önerilen: 200×200 PNG).");
          return;
        }
        setLogoData(resized);
        onUpdateStoreSettings(buildSettings({ logoOverride: resized }));
        showSaved();
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    if (logoInputRef.current) logoInputRef.current.value = "";
  };

  const handleRemoveLogo = () => {
    setLogoData("");
    onUpdateStoreSettings(buildSettings({ logoOverride: "" }));
    showSaved();
  };

  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      // Hata / iptal mesajları App.tsx tarafından yönetilir
      onImportBackup(content).catch(() => void appAlert("Hata: Dosya okunurken kritik bir hata oluştu."));
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="space-y-6" id="settings-module-container">

      {/* ─── TEMA & GÖRÜNÜM — Tam genişlik kart ─── */}
      {onChangeTheme && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 shadow-xs">
          <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 mb-4">
            🎨 Tema & Görünüm
            <span className="text-[10px] font-normal text-slate-400 ml-1">— Font, renk, köşe yuvarlama ve POS düzeni birlikte değişir</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-3 mb-4">
            {THEMES.map((t) => {
              const isActive = themeConfig?.themeId === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => onChangeTheme({ themeId: t.id })}
                  className={`relative rounded-xl overflow-hidden transition-all cursor-pointer text-left group ${
                    isActive ? "shadow-xl scale-[1.03]" : "shadow-md hover:shadow-xl hover:scale-[1.01]"
                  }`}
                  style={{ outline: isActive ? `2px solid ${t.colors.accent}` : "2px solid transparent", outlineOffset: "2px" }}
                >
                  {/* Mini önizleme */}
                  <div className="flex h-16 overflow-hidden" style={{ backgroundColor: t.colors.bodyBg }}>
                    <div className="w-7 flex flex-col gap-1 p-1 shrink-0" style={{ backgroundColor: t.colors.sidebarBg }}>
                      <div className="w-4 h-4 rounded-full mx-auto mb-0.5" style={{ backgroundColor: t.colors.sidebarActive, opacity: 0.9 }} />
                      {[0.6, 1, 0.4, 0.4].map((op, i) => (
                        <div key={i} className="w-full h-1 rounded-full" style={{ backgroundColor: t.colors.sidebarText, opacity: op }} />
                      ))}
                    </div>
                    <div className="flex-1 p-1 flex flex-col gap-0.5">
                      <div className="w-full h-2 rounded-full" style={{ backgroundColor: t.colors.accent, opacity: 0.85 }} />
                      <div className="flex gap-0.5 flex-1">
                        <div className="flex-1 rounded" style={{ backgroundColor: t.colors.cardBg, border: `1px solid ${t.colors.border}` }} />
                        <div className="flex-1 rounded" style={{ backgroundColor: t.colors.cardBg, border: `1px solid ${t.colors.border}` }} />
                      </div>
                      <div className="flex gap-0.5">
                        <div className="h-1.5 rounded-full flex-1" style={{ backgroundColor: t.colors.primary, opacity: 0.7 }} />
                        <div className="h-1.5 rounded-full w-6" style={{ backgroundColor: t.colors.success, opacity: 0.7 }} />
                      </div>
                    </div>
                  </div>
                  {/* İsim şeridi */}
                  <div className="px-2 py-1.5 flex items-center justify-between gap-1" style={{ backgroundColor: t.colors.cardBg }}>
                    <div className="min-w-0">
                      <p className="text-[10px] font-extrabold truncate leading-tight" style={{ color: t.colors.text }}>
                        {t.name}
                      </p>
                      <div className="flex gap-1 mt-0.5">
                        <span className="text-[7px] font-bold px-1 py-0.5 rounded-full leading-none" style={{ backgroundColor: t.colors.accent + "25", color: t.colors.accent }}>
                          {t.isDark ? "🌙" : "☀️"}
                        </span>
                        {t.posLayout === "mirrored" && (
                          <span className="text-[7px] font-bold px-1 py-0.5 rounded-full leading-none" style={{ backgroundColor: t.colors.warning + "25", color: t.colors.warning }}>⇄</span>
                        )}
                      </div>
                    </div>
                    {isActive ? (
                      <div className="w-4 h-4 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: t.colors.accent }}>
                        <svg className="w-2.5 h-2.5" fill="none" stroke="white" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
                      </div>
                    ) : (
                      <div className="w-4 h-4 rounded-full border-2 shrink-0" style={{ borderColor: t.colors.border }} />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Özel Renk Seçici */}
          <details className="mt-2 border-t border-slate-100 dark:border-slate-800 pt-3">
            <summary className="text-xs font-bold text-gray-600 dark:text-slate-300 cursor-pointer hover:text-gray-900 dark:hover:text-white">
              ⚙️ Özel Renkler (İleri Düzey)
            </summary>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {[
                { key: "primary", label: "Ana Renk" },
                { key: "accent", label: "Vurgu Rengi" },
                { key: "sidebarBg", label: "Kenar Çubuğu" },
                { key: "bodyBg", label: "Arka Plan" },
                { key: "headerBg", label: "Üst Bar" },
                { key: "cardBg", label: "Kart Rengi" },
              ].map(({ key, label }) => {
                const currentTheme = THEMES.find(t => t.id === themeConfig?.themeId);
                const currentColors = themeConfig?.customColors || currentTheme?.colors || THEMES[0].colors;
                return (
                  <label key={key} className="flex items-center gap-2">
                    <input
                      type="color"
                      value={(currentColors as Record<string, string>)[key] || "#000000"}
                      onChange={(e) => {
                        const base = themeConfig?.customColors || currentTheme?.colors || THEMES[0].colors;
                        onChangeTheme({
                          themeId: themeConfig?.themeId || "default-light",
                          customColors: { ...base, [key]: e.target.value },
                        });
                      }}
                      className="w-8 h-8 rounded-lg border border-gray-300 cursor-pointer"
                    />
                    <span className="text-[10px] font-semibold text-gray-600 dark:text-slate-400">{label}</span>
                  </label>
                );
              })}
            </div>
            <button
              onClick={() => { if (themeConfig?.themeId) onChangeTheme({ themeId: themeConfig.themeId }); }}
              className="mt-3 text-[10px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
            >
              Özel Renkleri Sıfırla
            </button>
          </details>
        </div>
      )}

    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

      {/* Kayıt bildirimi */}
      {savedMsg && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg animate-bounce">
          <CheckCircle className="w-4 h-4" /> Ayarlar kaydedildi
        </div>
      )}

      {/* LEFT FORM: STORE INFO & RECEIPT (8 cols) */}
      <form onSubmit={handleSaveSettings} className="lg:col-span-8 space-y-6">

        {/* Section 1: Market Logo & Profil */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5 pb-2 border-b">
            <Store className="w-5 h-5 text-indigo-500" /> Market Profil & Logo
          </h3>

          {/* Logo alanı */}
          <div className="flex items-start gap-4">
            <div className="shrink-0">
              <div className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center overflow-hidden bg-slate-50 dark:bg-slate-800">
                {logoData ? (
                  <img src={logoData} alt="Market Logo" className="w-full h-full object-contain p-1" />
                ) : (
                  <ImageIcon className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                )}
              </div>
            </div>
            <div className="flex-1 space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Market Logosu</p>
              <p className="text-[10px] text-slate-400 leading-relaxed">
                PNG, JPG veya SVG — maks. 2 MB. Logo 200×200 px'e sıkıştırılır; sidebar'da ve fiş başlığında görünür.
              </p>
              <div className="flex gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  id="logo-upload-input"
                  onChange={handleLogoUpload}
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs cursor-pointer transition"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Logo Yükle
                </button>
                {logoData && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="flex items-center gap-1 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold rounded-lg text-xs cursor-pointer transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    Kaldır
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">Market Adı / Unvanı *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: Sercan Market"
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 focus:outline-hidden"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">Dükkan Telefon Numarası</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Dükkan Adresi</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">Varsayılan Para Birimi</label>
              <select
                value={cur}
                onChange={(e) => setCur(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200"
              >
                <option value="₺">Türk Lirası (₺)</option>
                <option value="$">Dolar ($)</option>
                <option value="€">Euro (€)</option>
                <option value="£">Sterlin (£)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 mb-1">Varsayılan Ürün KDV Sınıfı</label>
              <select
                value={vat}
                onChange={(e) => setVat(parseInt(e.target.value))}
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200"
              >
                <option value={0}>%0 — İhraç / Muaf</option>
                <option value={1}>%1 — Temel Gıda</option>
                <option value={8}>%8 — Eski Gıda (geçiş)</option>
                <option value={10}>%10 — İşlenmiş Gıda / Yemek</option>
                <option value={18}>%18 — Eski Genel (geçiş)</option>
                <option value={20}>%20 — Genel</option>
              </select>
              <p className="text-[10px] text-slate-400 mt-1">%1 temel gıda · %10 işlenmiş/yemek · %20 genel</p>
            </div>
          </div>
        </div>

        {/* Section 2: Termal fiş şablonu */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5 pb-2 border-b">
            <Printer className="w-5 h-5 text-indigo-500" /> Termal Fiş & Fatura Şablonu
          </h3>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Fiş Üst Bilgi (Header)</label>
            <input
              type="text"
              value={header}
              onChange={(e) => setHeader(e.target.value)}
              placeholder="Örn: Hoş Geldiniz!"
              className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 mb-1">Fiş Alt Bilgi / Teşekkür (Footer)</label>
            <input
              type="text"
              value={footer}
              onChange={(e) => setFooter(e.target.value)}
              placeholder="Örn: Bizi tercih ettiğiniz için teşekkürler!"
              className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200"
            />
          </div>
        </div>

        {/* Section 3: POS Komisyon Oranları */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5 pb-2 border-b">
            <CreditCard className="w-5 h-5 text-indigo-500" /> POS Terminal Komisyon Oranları
          </h3>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Kartlı ödemelerden kesilen komisyon oranları. Kar hesaplamalarına otomatik yansıtılır.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { label: "Kredi Kartı (%)", val: komKrediKarti, set: setKomKrediKarti, hint: "Örn: %1.5" },
              { label: "Banka Kartı (%)", val: komBankaKarti, set: setKomBankaKarti, hint: "Örn: %0.5" },
              { label: "Havale / EFT (%)", val: komHavale, set: setKomHavale, hint: "Genellikle %0" },
            ].map(({ label, val, set, hint }) => (
              <div key={label}>
                <label className="block text-xs font-bold text-slate-500 mb-1">{label}</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="10"
                    value={val}
                    onChange={(e) => set(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 pr-8 text-xs font-semibold border border-slate-200"
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-slate-400 font-bold">%</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">{hint}</p>
              </div>
            ))}
          </div>
          <div className="bg-indigo-50 dark:bg-indigo-950/20 rounded-xl p-3 text-[11px] text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900/30">
            <strong>Bilgi:</strong> POS komisyonları nakit kasasından ayrı tutulur. Kartlı tahsilatlar kasa defterine girmez.
          </div>
        </div>

        {/* Kaydet butonu */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition cursor-pointer flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Değişiklikleri Kaydet
          </button>
        </div>
      </form>

      {/* RIGHT: Yemek kategorileri + Yedek + Güvenlik */}
      <div className="lg:col-span-4 space-y-6">

        {/* Yemek Kategorileri */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-orange-100 dark:border-orange-900/30 p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5 pb-2 border-b border-orange-100 dark:border-orange-900/30">
            <span className="text-base">🍽️</span> Yemek Tezgahı Kategorileri
          </h3>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            POS'ta <strong>🍽️ Yemek</strong> modunda yalnızca bu kategoriler gösterilir.
            Kategori eklemek/silmek <strong>otomatik kaydedilir</strong>.
          </p>

          {yemekCats.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {yemekCats.map(cat => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1 bg-orange-100 dark:bg-orange-950/30 text-orange-800 dark:text-orange-300 text-[11px] font-semibold px-2.5 py-1 rounded-full"
                >
                  {cat}
                  <button
                    type="button"
                    onClick={() => handleRemoveYemekCat(cat)}
                    className="text-orange-500 hover:text-rose-600 transition ml-0.5 font-bold leading-none cursor-pointer"
                    title="Sil"
                  >×</button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 italic">Henüz kategori eklenmedi.</p>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={newYemekCat}
              onChange={(e) => setNewYemekCat(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddYemekCat())}
              placeholder="Örn: Yemek, Döner, Kahvaltı"
              className="flex-1 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 focus:outline-hidden"
            />
            <button
              type="button"
              onClick={handleAddYemekCat}
              className="px-3 py-2 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl text-xs transition cursor-pointer whitespace-nowrap"
            >
              + Ekle
            </button>
          </div>

          {/* Hızlı Yemek Ürünü Ekle */}
          <div className="border-t border-orange-100 dark:border-orange-900/30 pt-4 space-y-2">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide">Hızlı Ürün Ekle</p>
            <p className="text-[10px] text-slate-400">Yemek menüsüne isim ve fiyat girerek direkt ürün ekleyin.</p>
            <div className="flex gap-2">
              <input
                type="text"
                value={yemekProductName}
                onChange={(e) => setYemekProductName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddYemekProduct())}
                placeholder="Ürün adı (Örn: Döner Porsiyon)"
                className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-orange-400"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                value={yemekProductPrice}
                onChange={(e) => setYemekProductPrice(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), handleAddYemekProduct())}
                placeholder="Fiyat"
                className="w-24 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700 focus:outline-hidden focus:ring-2 focus:ring-orange-400"
              />
            </div>
            {yemekCats.length > 0 && (
              <select
                value={yemekProductCat}
                onChange={(e) => setYemekProductCat(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
              >
                {yemekCats.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <button
              type="button"
              onClick={handleAddYemekProduct}
              className="w-full py-2 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl text-xs transition cursor-pointer"
            >
              Ürünü Kataloga Ekle
            </button>
          </div>
        </div>

        {/* Yedekleme */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-1.5 pb-2 border-b">
            <Database className="w-5 h-5 text-indigo-500" /> Yedekleme & Geri Yükleme
          </h3>
          {(() => {
            const daysSince = lastBackupTs > 0
              ? Math.floor((Date.now() - lastBackupTs) / (1000 * 60 * 60 * 24))
              : null;
            const isStale = daysSince === null || daysSince >= 7;
            return (
              <div className={`flex items-center justify-between p-3 rounded-xl text-[11px] font-semibold ${
                isStale
                  ? "bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400"
                  : "bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400"
              }`}>
                <span>
                  {daysSince === null
                    ? "Henüz yedek alınmadı!"
                    : daysSince === 0
                    ? "Son yedek: Bugün"
                    : `Son yedek: ${daysSince} gün önce`}
                </span>
                {isStale && <AlertTriangle className="w-4 h-4 shrink-0" />}
                {!isStale && <CheckCircle className="w-4 h-4 shrink-0" />}
              </div>
            );
          })()}
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Periyodik yedek alarak veri kayıplarından korunun.
          </p>
          <div className="space-y-3.5 pt-2">
            <button
              onClick={onExportBackup}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
            >
              <Download className="w-4 h-4" />
              Sistem Yedeğini İndir (.mposbak)
            </button>
            <div className="border border-dashed border-slate-200 dark:border-slate-800 p-3 rounded-xl bg-slate-50/50 dark:bg-slate-900/50 text-center">
              <span className="text-[10px] text-slate-400 font-semibold block mb-2">Yedek Dosyası Geri Yükle</span>
              <input
                type="file"
                ref={fileInputRef}
                accept=".mposbak,.json,application/json"
                onChange={handleRestoreBackup}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="mx-auto flex items-center gap-1 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Dosya Seç (.mposbak / .json)
              </button>
            </div>
          </div>
        </div>

        {/* Sistem güvenlik bilgisi */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-4 space-y-2 text-xs">
          <p className="font-bold text-slate-800 dark:text-slate-300 flex items-center gap-1">
            <Shield className="w-4 h-4 text-emerald-500" />
            Sistem Güvenlik Protokolü
          </p>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Tamamen çevrimdışı çalışır. Veriler <strong>IndexedDB</strong>'de saklanır. PIN'ler PBKDF2-SHA256 ile korunur (eski format girişte yükseltilir). Yedekler AES-256-GCM ile şifrelenir.
          </p>
        </div>

        {/* Danger Zone */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/40 p-5 space-y-4 shadow-xs">
          <h3 className="font-bold text-rose-700 dark:text-rose-400 text-sm flex items-center gap-1.5 pb-2 border-b border-rose-100 dark:border-rose-900/30">
            <AlertTriangle className="w-5 h-5" /> Tehlikeli Bölge
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Tüm veritabanını sıfırlayarak sistemi fabrika ayarlarına döndürür.
            Tüm veriler <strong className="text-rose-600">kalıcı olarak silinir</strong>. Bu işlem geri alınamaz.
          </p>
          <button
            onClick={onResetDatabase}
            className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-xs"
          >
            <Trash2 className="w-4 h-4" />
            Tüm Veritabanını Sıfırla
          </button>
          <p className="text-[10px] text-rose-400 dark:text-rose-500 text-center">
            Sıfırlama sonrası sistem boş başlar ve ilk kurulum ekranında yeni yönetici hesabı oluşturulur.
          </p>
        </div>

        {/* Öğretici */}
        {onShowTutorial && (
          <div className="mt-4">
            <button
              onClick={onShowTutorial}
              className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              Başlangıç Rehberini Tekrar Göster
            </button>
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
