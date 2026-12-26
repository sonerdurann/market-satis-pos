/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import { useState } from "react";
import {
  FileText,
  Plus,
  Trash2,
  Layers,
  CheckCircle,
  Hash
} from "lucide-react";
import { Product, Supplier, Purchase, PurchaseDetail } from "../types";
import { newId } from "../utils/id";
import { businessDate } from "../utils/date";
import { parseQuantity, quantityStep } from "../utils/quantity";
import { isParseError, parsePositive, parseVatRate, requireTrimmed } from "../utils/forms";
import { appAlert } from "../ui/dialogs";

interface PurchasingProps {
  products: Product[];
  suppliers: Supplier[];
  currency: string;
  onAddPurchase: (purchase: Purchase) => boolean | Promise<boolean>;
  onNavigate: (view: string) => void;
}

export default function Purchasing({
  products,
  suppliers,
  currency,
  onAddPurchase,
  onNavigate: _onNavigate,
}: PurchasingProps) {
  // Purchasing states
  const [invoiceNo, setInvoiceNo] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(businessDate());
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [invoiceNote, setInvoiceNote] = useState("");

  // Invoice Items
  const [invoiceItems, setInvoiceItems] = useState<PurchaseDetail[]>([]);

  // Item selector states
  const [selectedProductId, setSelectedProductId] = useState("");
  const [itemQty, setItemQty] = useState("1");
  const [itemPrice, setItemPrice] = useState("");
  const [itemVat, setItemVat] = useState("10");

  // Calculations
  const subTotal = invoiceItems.reduce((acc, item) => acc + item.totalPrice, 0);
  const vatTotal = invoiceItems.reduce((acc, item) => acc + (item.totalPrice * item.vatRate) / 100, 0);
  const grandTotal = subTotal + vatTotal;

  // Add line item to invoice
  const handleAddLineItem = () => {
    if (!selectedProductId || !itemQty || !itemPrice) {
      void appAlert("Lütfen ürün, miktar ve alış fiyatı seçin!");
      return;
    }

    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) {
      void appAlert("Seçilen ürün katalogda bulunamadı. Listeyi yenileyip tekrar deneyin.");
      return;
    }

    const qty = parsePositive(itemQty, "Miktar");
    const price = parsePositive(itemPrice, "Alış fiyatı");
    const vat = parseVatRate(itemVat, 10);
    if (isParseError(qty)) { void appAlert(qty.error); return; }
    if (isParseError(price)) { void appAlert(price.error); return; }
    if (isParseError(vat)) { void appAlert(vat.error); return; }

    const qtyVal = parseQuantity(qty.value, prod.unit);
    if (qtyVal <= 0) { void appAlert("Miktar sıfırdan büyük olmalıdır."); return; }
    const priceVal = price.value;
    const vatVal = vat.value;

    // Check if product already in invoice items
    const existingIdx = invoiceItems.findIndex((item) => item.productId === prod.id);
    if (existingIdx > -1) {
      setInvoiceItems((prev) =>
        prev.map((item, idx) => {
          if (idx !== existingIdx) return item;
          const newQty = item.quantity + qtyVal;
          const newTotalPrice = parseFloat((item.totalPrice + qtyVal * priceVal).toFixed(2));
          const newAvgPrice = parseFloat((newTotalPrice / newQty).toFixed(4));
          return {
            ...item,
            quantity: newQty,
            purchasePrice: newAvgPrice,
            totalPrice: newTotalPrice
          };
        })
      );
    } else {
      setInvoiceItems((prev) => [
        ...prev,
        {
          productId: prod.id,
          productName: prod.name,
          barcode: prod.barcode,
          quantity: qtyVal,
          purchasePrice: priceVal,
          vatRate: vatVal,
          totalPrice: parseFloat((qtyVal * priceVal).toFixed(2))
        }
      ]);
    }

    // Clear item inputs
    setSelectedProductId("");
    setItemQty("1");
    setItemPrice("");
  };

  // Remove item from list
  const handleRemoveItem = (prodId: string) => {
    setInvoiceItems((prev) => prev.filter((item) => item.productId !== prodId));
  };

  // Complete purchasing invoice
  const handleCompletePurchase = async () => {
    const inv = requireTrimmed(invoiceNo, "Fatura numarası");
    if (isParseError(inv)) {
      void appAlert(inv.error);
      return;
    }
    if (!selectedSupplierId) {
      void appAlert("Lütfen tedarikçi firmayı seçin!");
      return;
    }
    if (invoiceItems.length === 0) {
      void appAlert("Faturaya hiç ürün eklenmedi!");
      return;
    }

    const sup = suppliers.find((s) => s.id === selectedSupplierId);
    if (!sup) return;

    const newPurchase: Purchase = {
      id: newId("pur"),
      invoiceNo: inv.value,
      date: purchaseDate + "T12:00:00.000Z",
      supplierId: sup.id,
      supplierName: sup.companyName,
      details: invoiceItems.map(d => ({ ...d })),
      subTotal: parseFloat(subTotal.toFixed(2)),
      vatTotal: parseFloat(vatTotal.toFixed(2)),
      discountTotal: 0,
      grandTotal: parseFloat(grandTotal.toFixed(2)),
      note: invoiceNote.trim() || undefined
    };

    const success = await onAddPurchase(newPurchase);
    if (!success) return;

    // Reset Form
    setInvoiceNo("");
    setPurchaseDate(businessDate());
    setSelectedSupplierId("");
    setInvoiceNote("");
    setInvoiceItems([]);
    void appAlert("Satın alma faturası başarıyla işlendi ve stoklar güncellendi!");
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" id="purchasing-wrapper">
      {/* LEFT: INVOICE GENERATOR FORM (8 cols) */}
      <div className="lg:col-span-8 flex flex-col bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden h-[calc(100vh-160px)] min-h-[500px]">
        
        {/* Header: Invoice metadata */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-3 shrink-0">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-slate-800 dark:text-white text-sm">Alış Faturası Girişi</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Invoice No */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Fatura Numarası *</label>
              <input
                id="pur-invoice-no"
                type="text"
                placeholder="Örn: ALM-2026-0041"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-xs border border-slate-200"
              />
            </div>

            {/* Date Picker */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Fatura Tarihi *</label>
              <input
                id="pur-invoice-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl px-3 py-2 text-xs border border-slate-200"
              />
            </div>

            {/* Supplier Selector */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Tedarikçi Firma *</label>
              <select
                id="pur-supplier-select"
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2 text-xs border border-slate-200"
              >
                <option value="">[Tedarikçi Seçin]</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.companyName} (Bakiye: {s.balance.toFixed(2)} {currency})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* List of current items in this purchase invoice */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2" id="purchase-invoice-lines">
          {invoiceItems.length > 0 ? (
            <div className="space-y-2">
              {invoiceItems.map((item) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/30 border border-slate-100 dark:border-slate-850 rounded-xl"
                >
                  <div className="flex-1 min-w-0 pr-3">
                    <p className="font-bold text-xs text-slate-800 dark:text-slate-200 truncate">{item.productName}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5 font-mono">{item.barcode}</p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {item.quantity} {products.find(p => p.id === item.productId)?.unit || "Adet"}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      x {item.purchasePrice.toFixed(2)} {currency}
                    </span>
                    <span className="text-xs font-bold text-slate-400">
                      KDV: %{item.vatRate}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white w-20 text-right">
                      {item.totalPrice.toFixed(2)} {currency}
                    </span>
                    <button
                      onClick={() => handleRemoveItem(item.productId)}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 py-10 space-y-3">
              <Hash className="w-8 h-8 text-slate-300" />
              <p className="text-xs font-semibold">Fatura kalemleri henüz girilmedi.</p>
              <p className="text-[10px] text-center max-w-xs">
                Sağdaki ürün listesinden stok girişi yapılacak ürünü, miktarını ve maliyetini yazarak faturaya ekleyin.
              </p>
            </div>
          )}
        </div>

        {/* Footer: Totals summary */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/20 space-y-3 shrink-0">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Açıklama / Fatura Notu</label>
              <input
                id="pur-note"
                type="text"
                placeholder="Örn: Vadeli alım, Peşin ödeme vb."
                value={invoiceNote}
                onChange={(e) => setInvoiceNote(e.target.value)}
                className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs rounded-lg p-2 border border-slate-200"
              />
            </div>

            <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400 text-right self-center">
              <p>Ara Toplam (KDV Hariç): <strong className="font-bold text-slate-800 dark:text-slate-200">{subTotal.toFixed(2)} {currency}</strong></p>
              <p>Hesaplanan KDV: <strong className="font-bold text-slate-800 dark:text-slate-200">{vatTotal.toFixed(2)} {currency}</strong></p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200/60 pt-2">
            <div>
              <span className="text-xs text-slate-500 font-semibold">Fatura Genel Toplamı:</span>
              <p className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                {grandTotal.toFixed(2)} {currency}
              </p>
            </div>

            <button
              id="pur-complete-btn"
              onClick={handleCompletePurchase}
              disabled={invoiceItems.length === 0 || !invoiceNo || !selectedSupplierId}
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle className="w-4.5 h-4.5" />
              Alımı Tamamla ve Stok Girişi Yap
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT: SELECT PRODUCT BOX (4 cols) */}
      <div className="lg:col-span-4 bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 h-[calc(100vh-160px)] min-h-[500px] flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 pb-2 border-b border-slate-200/60 dark:border-slate-800">
            <Layers className="w-4.5 h-4.5 text-slate-500" />
            <h4 className="font-bold text-slate-800 dark:text-white text-xs uppercase tracking-wider">Faturaya Ürün Ekle</h4>
          </div>

          {/* Product selector */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Giriş Yapılacak Ürün *</label>
            <select
              id="pur-item-select"
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                const prod = products.find((p) => p.id === e.target.value);
                if (prod) {
                  setItemPrice(prod.purchasePrice.toString());
                  setItemVat(prod.vatRate.toString());
                }
              }}
              className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2.5 text-xs font-semibold border border-slate-200/80"
            >
              <option value="">[Ürün Seçin]</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Stok: {p.currentStock})
                </option>
              ))}
            </select>
          </div>

          {/* Quantity */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Alım Miktarı (Birim bazlı) *</label>
            <input
              id="pur-item-qty"
              type="number"
              min={quantityStep(products.find(p => p.id === selectedProductId)?.unit)}
              step={quantityStep(products.find(p => p.id === selectedProductId)?.unit)}
              value={itemQty}
              onChange={(e) => setItemQty(e.target.value)}
              className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2.5 text-xs font-semibold border border-slate-200/80"
              placeholder="1"
            />
          </div>

          {/* Cost Price */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Fatura Alış Fiyatı (KDV Hariç) *</label>
            <input
              id="pur-item-price"
              type="number"
              step="0.01"
              value={itemPrice}
              onChange={(e) => setItemPrice(e.target.value)}
              className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2.5 text-xs font-semibold border border-slate-200/80"
              placeholder="0.00"
            />
          </div>

          {/* VAT */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 mb-1">Alım KDV Oranı (%)</label>
            <select
              id="pur-item-vat"
              value={itemVat}
              onChange={(e) => setItemVat(e.target.value)}
              className="w-full bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2.5 text-xs border border-slate-200/80"
            >
              <option value="0">%0</option>
              <option value="1">%1</option>
              <option value="8">%8</option>
              <option value="10">%10</option>
              <option value="18">%18</option>
              <option value="20">%20</option>
            </select>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200/60 dark:border-slate-800">
          <button
            id="pur-add-line-btn"
            onClick={handleAddLineItem}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Kalem Ekle (Faturaya Yaz)
          </button>
        </div>
      </div>
    </div>
  );
}
