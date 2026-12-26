/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState, useRef, useEffect } from "react";
import QRCode from "qrcode";
import {
  Plus,
  Edit2,
  Trash2,
  Search,
  Filter,
  FileSpreadsheet,
  Upload,
  RefreshCw,
  Barcode,
  Printer,
  X,
  TrendingUp,
  Package,
  ImagePlus,
  Trash
} from "lucide-react";
import { Product, ProductUnit, Supplier } from "../types";
import { trIncludes } from "../utils/turkish";
import { newId } from "../utils/id";
import { escapeHtml } from "../utils/html";
import { downloadCsv, parseCsvLine, parseCsvNumber, parseCsvStock } from "../utils/csv";
import { printHtmlDocument } from "../utils/print";
import { normalizeUnit, quantityStep } from "../utils/quantity";
import { isParseError, parseNonNegative, parsePercent, parsePositive, parseTrNumber, parseVatRate, requireTrimmed } from "../utils/forms";
import { appAlert, appConfirm } from "../ui/dialogs";

interface ProductManagementProps {
  products: Product[];
  suppliers: Supplier[];
  currency: string;
  defaultVat?: number;
  canDelete?: boolean;
  canBulkUpdate?: boolean;
  onAddProduct: (prod: Product) => void;
  onBulkAddProducts?: (prods: Product[]) => Promise<boolean>;
  onUpdateProduct: (prod: Product) => void | Promise<void>;
  onDeleteProduct: (id: string) => void | Promise<void>;
  onBulkDeleteProducts?: (ids: string[]) => Promise<boolean>;
  onBulkUpdateProducts?: (
    category: string,
    opts: { price?: { percentChange: number; isIncrease: boolean }; stockDelta?: number }
  ) => Promise<boolean>;
  onBulkUpdatePrices: (category: string, percentChange: number, isIncrease: boolean) => void | Promise<void | boolean>;
  onBulkUpdateStock: (category: string, delta: number) => void | Promise<void | boolean>;
}

export default function ProductManagement({
  products,
  suppliers,
  currency,
  defaultVat = 10,
  canDelete = true,
  canBulkUpdate = true,
  onAddProduct,
  onBulkAddProducts,
  onUpdateProduct,
  onDeleteProduct,
  onBulkDeleteProducts,
  onBulkUpdateProducts,
  onBulkUpdatePrices,
  onBulkUpdateStock
}: ProductManagementProps) {
  // Navigation / views
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Tümü");
  const [stockStatusFilter, setStockStatusFilter] = useState<"Tümü" | "Kritik" | "Stokta Var" | "Tükendi">("Tümü");

  // Form states
  const [formBarcode, setFormBarcode] = useState("");
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formSubCategory, setFormSubCategory] = useState("");
  const [formBrand, setFormBrand] = useState("");
  const [formPurchasePrice, setFormPurchasePrice] = useState("");
  const [formSalePrice, setFormSalePrice] = useState("");
  const [formVatRate, setFormVatRate] = useState(String(defaultVat));
  const [formIsVatIncluded, setFormIsVatIncluded] = useState(true);
  const [formUnit, setFormUnit] = useState<ProductUnit>("Adet");
  const [formRackCode, setFormRackCode] = useState("");
  const [formMinStock, setFormMinStock] = useState("10");
  const [formCurrentStock, setFormCurrentStock] = useState("0");
  const [formSupplierId, setFormSupplierId] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formExpiryDate, setFormExpiryDate] = useState("");
  const [formBatchNumber, setFormBatchNumber] = useState("");
  const [formImageUrl, setFormImageUrl] = useState("");

  // Bulk Operations State
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("Hepsi");
  const [bulkPriceChange, setBulkPriceChange] = useState("");
  const [bulkPriceIsIncrease, setBulkPriceIsIncrease] = useState(true);
  const [bulkStockDelta, setBulkStockDelta] = useState("");

  // T29: Sütun sıralama state
  const [sortField, setSortField] = useState<"name" | "purchasePrice" | "salePrice" | "currentStock" | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [listPage, setListPage] = useState(1);
  const LIST_PAGE_SIZE = 50;

  const handleSortClick = (field: typeof sortField) => {
    if (sortField === field) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  // Barcode Label Print state
  const [showLabelModal, setShowLabelModal] = useState(false);
  const [selectedLabelProd, setSelectedLabelProd] = useState<Product | null>(null);
  const [labelQty, setLabelQty] = useState(1);
  const [qrDataUrl, setQrDataUrl] = useState("");

  useEffect(() => {
    if (!selectedLabelProd) { setQrDataUrl(""); return; }
    QRCode.toDataURL(selectedLabelProd.barcode, { width: 120, margin: 1, color: { dark: "#000000", light: "#ffffff" } })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [selectedLabelProd]);

  // Batch Barcode Print state
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchCategory, setBatchCategory] = useState("Tümü");
  const [batchLabelQty, setBatchLabelQty] = useState(1);
  const [batchColumns, setBatchColumns] = useState(3);
  const [batchSelectedIds, setBatchSelectedIds] = useState<Set<string>>(new Set());
  const [batchPrinting, setBatchPrinting] = useState(false);

  const batchFilteredProducts = batchCategory === "Tümü"
    ? products
    : products.filter(p => p.category === batchCategory);

  const openBatchModal = () => {
    setBatchCategory("Tümü");
    setBatchLabelQty(1);
    setBatchSelectedIds(new Set(products.map(p => p.id)));
    setShowBatchModal(true);
  };

  useEffect(() => {
    setBatchSelectedIds(new Set(batchFilteredProducts.map(p => p.id)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchCategory]);

  const toggleBatchProduct = (id: string) => {
    setBatchSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchPrint = async () => {
    const selected = batchFilteredProducts.filter(p => batchSelectedIds.has(p.id));
    if (selected.length === 0) { void appAlert("Yazdırılacak ürün seçilmedi."); return; }

    setBatchPrinting(true);
    try {
      const qrMap: Record<string, string> = {};
      await Promise.all(selected.map(async p => {
        try {
          qrMap[p.id] = await QRCode.toDataURL(p.barcode, { width: 100, margin: 1, color: { dark: "#000000", light: "#ffffff" } });
        } catch { qrMap[p.id] = ""; }
      }));

      const labelHtml = selected.flatMap(p =>
        Array(batchLabelQty).fill(null).map(() => `
          <div class="label">
            <div class="label-cat">${escapeHtml(p.category)}</div>
            <div class="label-name">${escapeHtml(p.name)}</div>
            <div class="label-body">
              ${qrMap[p.id] ? `<img src="${qrMap[p.id]}" class="label-qr" />` : ''}
              <div class="label-price-block">
                <div class="label-price-title">SATIŞ FİYATI</div>
                <div class="label-price">${escapeHtml(p.salePrice.toFixed(2))} ${escapeHtml(currency)}</div>
                <div class="label-vat">KDV %${escapeHtml(p.vatRate)} Dahil</div>
              </div>
            </div>
            <div class="label-barcode-bars">
              <div class="barcode-sim"></div>
              <div class="label-barcode-num">${escapeHtml(p.barcode)}</div>
            </div>
            <div class="label-footer">Raf: ${escapeHtml(p.rackCode || '-')} | Marka: ${escapeHtml(p.brand || '-')}</div>
          </div>`)
      ).join("");

      const cols = batchColumns;
      const labelWidthMm = Math.floor((210 - 14 - (cols - 1) * 2) / cols);
      const html = `<!DOCTYPE html><html><head><title>Toplu Barkod Etiketi</title>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        @page { size: A4 portrait; margin: 7mm; }
        body { background: #fff; font-family: monospace; }
        .grid { display: grid; grid-template-columns: repeat(${cols}, ${labelWidthMm}mm); gap: 0; }
        .label {
          width: ${labelWidthMm}mm;
          border: 1px dashed #aaa;
          padding: 3mm;
          page-break-inside: avoid;
          font-family: monospace;
          background: #fff;
          position: relative;
        }
        /* Corner cut marks */
        .label::before, .label::after {
          content: '';
          position: absolute;
          width: 3mm;
          height: 3mm;
          border-color: #bbb;
          border-style: solid;
        }
        .label::before { top: -1px; left: -1px; border-width: 1px 0 0 1px; }
        .label::after  { top: -1px; right: -1px; border-width: 1px 1px 0 0; }
        .label-cat { font-size: 6px; color: #888; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #eee; padding-bottom: 1.5mm; margin-bottom: 1.5mm; font-family: sans-serif; }
        .label-name { font-size: ${cols >= 4 ? 7 : 9}px; font-weight: bold; color: #000; margin-bottom: 2mm; font-family: sans-serif; line-height: 1.25; max-height: ${cols >= 4 ? 20 : 26}px; overflow: hidden; }
        .label-body { display: flex; align-items: center; gap: 2mm; margin-bottom: 2mm; }
        .label-qr { width: ${cols >= 4 ? 32 : 44}px; height: ${cols >= 4 ? 32 : 44}px; flex-shrink: 0; }
        .label-price-block { flex: 1; }
        .label-price-title { font-size: 6px; color: #888; font-family: sans-serif; }
        .label-price { font-size: ${cols >= 4 ? 11 : 14}px; font-weight: 900; color: #1a56db; font-family: sans-serif; line-height: 1; }
        .label-vat { font-size: 6px; color: #aaa; font-family: sans-serif; }
        .label-barcode-bars { text-align: center; margin-bottom: 1.5mm; }
        .barcode-sim { height: 12px; background: repeating-linear-gradient(90deg, #000 0, #000 2px, #fff 2px, #fff 3px, #000 3px, #000 5px, #fff 5px, #fff 7px, #000 7px, #000 8px, #fff 8px, #fff 10px); margin: 0 auto 1.5mm; width: 85%; }
        .label-barcode-num { font-size: 7px; letter-spacing: 1.5px; color: #333; }
        .label-footer { font-size: 6px; color: #bbb; font-family: sans-serif; border-top: 1px solid #f0f0f0; padding-top: 1.5mm; }
        @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
      </style></head>
      <body><div class="grid">${labelHtml}</div></body></html>`;
      if (!printHtmlDocument(html)) {
        void appAlert("Yazdırma penceresi başlatılamadı.");
      }
    } finally {
      setBatchPrinting(false);
    }
  };

  // Row selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const allSelected = displayProducts.every(p => selectedIds.has(p.id));
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        displayProducts.forEach(p => next.delete(p.id));
      } else {
        displayProducts.forEach(p => next.add(p.id));
      }
      return next;
    });
  };

  const handlePrintSelected = async () => {
    const selected = products.filter(p => selectedIds.has(p.id));
    if (selected.length === 0) return;

    const cols = batchColumns;
    const labelWidthMm = Math.floor((210 - 14 - (cols - 1) * 2) / cols);
    const qrMap: Record<string, string> = {};
    await Promise.all(selected.map(async p => {
      try { qrMap[p.id] = await QRCode.toDataURL(p.barcode, { width: 100, margin: 1, color: { dark: "#000000", light: "#ffffff" } }); }
      catch { qrMap[p.id] = ""; }
    }));
    const labelHtml = selected.map(p => `
      <div class="label">
        <div class="label-cat">${escapeHtml(p.category)}</div>
        <div class="label-name">${escapeHtml(p.name)}</div>
        <div class="label-body">
          ${qrMap[p.id] ? `<img src="${qrMap[p.id]}" class="label-qr" />` : ''}
          <div class="label-price-block">
            <div class="label-price-title">SATIŞ FİYATI</div>
            <div class="label-price">${escapeHtml(p.salePrice.toFixed(2))} ${escapeHtml(currency)}</div>
            <div class="label-vat">KDV %${escapeHtml(p.vatRate)} Dahil</div>
          </div>
        </div>
        <div class="label-barcode-bars"><div class="barcode-sim"></div><div class="label-barcode-num">${escapeHtml(p.barcode)}</div></div>
        <div class="label-footer">Raf: ${escapeHtml(p.rackCode || '-')} | Marka: ${escapeHtml(p.brand || '-')}</div>
      </div>`).join("");
    const html = `<!DOCTYPE html><html><head><title>Barkod Etiketi</title>
    <style>
      *{box-sizing:border-box;margin:0;padding:0}
      @page{size:A4 portrait;margin:7mm}
      body{background:#fff;font-family:monospace}
      .grid{display:grid;grid-template-columns:repeat(${cols},${labelWidthMm}mm);gap:0}
      .label{width:${labelWidthMm}mm;border:1px dashed #aaa;padding:3mm;page-break-inside:avoid;background:#fff;position:relative}
      .label::before,.label::after{content:'';position:absolute;width:3mm;height:3mm;border-color:#bbb;border-style:solid}
      .label::before{top:-1px;left:-1px;border-width:1px 0 0 1px}
      .label::after{top:-1px;right:-1px;border-width:1px 1px 0 0}
      .label-cat{font-size:6px;color:#888;text-transform:uppercase;letter-spacing:.5px;border-bottom:1px solid #eee;padding-bottom:1.5mm;margin-bottom:1.5mm;font-family:sans-serif}
      .label-name{font-size:9px;font-weight:bold;color:#000;margin-bottom:2mm;font-family:sans-serif;line-height:1.25;max-height:26px;overflow:hidden}
      .label-body{display:flex;align-items:center;gap:2mm;margin-bottom:2mm}
      .label-qr{width:44px;height:44px;flex-shrink:0}
      .label-price-block{flex:1}
      .label-price-title{font-size:6px;color:#888;font-family:sans-serif}
      .label-price{font-size:14px;font-weight:900;color:#1a56db;font-family:sans-serif;line-height:1}
      .label-vat{font-size:6px;color:#aaa;font-family:sans-serif}
      .label-barcode-bars{text-align:center;margin-bottom:1.5mm}
      .barcode-sim{height:12px;background:repeating-linear-gradient(90deg,#000 0,#000 2px,#fff 2px,#fff 3px,#000 3px,#000 5px,#fff 5px,#fff 7px,#000 7px,#000 8px,#fff 8px,#fff 10px);margin:0 auto 1.5mm;width:85%}
      .label-barcode-num{font-size:7px;letter-spacing:1.5px;color:#333}
      .label-footer{font-size:6px;color:#bbb;font-family:sans-serif;border-top:1px solid #f0f0f0;padding-top:1.5mm}
      @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style></head><body><div class="grid">${labelHtml}</div></body></html>`;
    if (!printHtmlDocument(html)) {
      void appAlert("Yazdırma penceresi başlatılamadı.");
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    if (!(await appConfirm(`Seçili ${selectedIds.size} ürünü silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`))) return;
    const ids = Array.from(selectedIds);
    if (onBulkDeleteProducts) {
      const ok = await onBulkDeleteProducts(ids);
      if (ok) setSelectedIds(new Set());
    } else {
      for (const id of ids) await onDeleteProduct(id);
      setSelectedIds(new Set());
    }
  };

  // File drag-and-drop state
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Categories list (Türkçe alfabetik sıralı)
  const categories = ["Tümü", ...Array.from(new Set(products.map((p) => p.category))).sort((a, b) => a.localeCompare(b, "tr"))];
  const formCategories = Array.from(new Set(products.map((p) => p.category))).sort((a, b) => a.localeCompare(b, "tr"));

  // Filtered list
  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      trIncludes(p.name, searchQuery) ||
      p.barcode.includes(searchQuery) ||
      (p.brand && trIncludes(p.brand, searchQuery));

    const matchesCategory = selectedCategory === "Tümü" || p.category === selectedCategory;

    let matchesStock = true;
    if (stockStatusFilter === "Kritik") {
      matchesStock = p.currentStock <= p.minStock;
    } else if (stockStatusFilter === "Stokta Var") {
      matchesStock = p.currentStock > p.minStock;
    } else if (stockStatusFilter === "Tükendi") {
      matchesStock = p.currentStock <= 0;
    }

    return matchesSearch && matchesCategory && matchesStock;
  });

  // T29: Sıralanmış ürün listesi
  const displayProducts = sortField
    ? [...filteredProducts].sort((a, b) => {
        const aVal = a[sortField];
        const bVal = b[sortField];
        if (typeof aVal === "string" && typeof bVal === "string") {
          return sortDir === "asc" ? aVal.localeCompare(bVal, "tr") : bVal.localeCompare(aVal, "tr");
        }
        return sortDir === "asc" ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
      })
    : filteredProducts;

  const listPageCount = Math.max(1, Math.ceil(displayProducts.length / LIST_PAGE_SIZE));
  const safeListPage = Math.min(listPage, listPageCount);
  const pagedProducts = displayProducts.slice((safeListPage - 1) * LIST_PAGE_SIZE, safeListPage * LIST_PAGE_SIZE);

  // Open Add Modal
  const openAddModal = () => {
    setEditingProduct(null);
    setFormBarcode(Math.floor(1000000000000 + Math.random() * 9000000000000).toString()); // Auto code
    setFormName("");
    setFormCategory("");
    setFormSubCategory("");
    setFormBrand("");
    setFormPurchasePrice("");
    setFormSalePrice("");
    setFormVatRate(String(defaultVat));
    setFormIsVatIncluded(true);
    setFormUnit("Adet");
    setFormRackCode("");
    setFormMinStock("10");
    setFormCurrentStock("0");
    setFormSupplierId("");
    setFormDescription("");
    setFormExpiryDate("");
    setFormBatchNumber("");
    setFormImageUrl("");
    setShowFormModal(true);
  };

  // Open Edit Modal
  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setFormBarcode(p.barcode);
    setFormName(p.name);
    setFormCategory(p.category);
    setFormSubCategory(p.subCategory || "");
    setFormBrand(p.brand || "");
    setFormPurchasePrice(p.purchasePrice.toString());
    setFormSalePrice(p.salePrice.toString());
    setFormVatRate(p.vatRate.toString());
    setFormIsVatIncluded(p.isVatIncluded);
    setFormUnit(normalizeUnit(p.unit));
    setFormRackCode(p.rackCode || "");
    setFormMinStock(p.minStock.toString());
    setFormCurrentStock(p.currentStock.toString());
    setFormSupplierId(p.supplierId || "");
    setFormDescription(p.description || "");
    setFormExpiryDate(p.expiryDate || "");
    setFormBatchNumber(p.batchNumber || "");
    setFormImageUrl(p.imageUrl || "");
    setShowFormModal(true);
  };

  // Submit Add/Edit form
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = requireTrimmed(formBarcode, "Barkod");
    const name = requireTrimmed(formName, "Ürün adı");
    const category = requireTrimmed(formCategory, "Kategori");
    if (isParseError(barcode)) { void appAlert(barcode.error); return; }
    if (isParseError(name)) { void appAlert(name.error); return; }
    if (isParseError(category)) { void appAlert(category.error); return; }

    const salePrice = parsePositive(formSalePrice, "Satış fiyatı");
    const purchasePrice = parseNonNegative(formPurchasePrice, "Alış fiyatı");
    if (isParseError(salePrice)) { void appAlert(salePrice.error); return; }
    if (isParseError(purchasePrice)) { void appAlert(purchasePrice.error); return; }

    const vat = parseVatRate(formVatRate, defaultVat);
    if (isParseError(vat)) { void appAlert(vat.error); return; }
    const minStock = parseNonNegative(formMinStock || "0", "Min. stok");
    if (isParseError(minStock)) { void appAlert(minStock.error); return; }
    const currentStock = parseNonNegative(formCurrentStock || "0", "Mevcut stok");
    if (isParseError(currentStock)) { void appAlert(currentStock.error); return; }

    // Barkod tekrarı kontrolü (yeni ürün ve düzenleme için)
    const duplicate = products.find(
      (p) => p.barcode === barcode.value && p.id !== editingProduct?.id
    );
    if (duplicate) {
      void appAlert(`Bu barkod (${barcode.value}) zaten kayıtlı!\nMevcut ürün: ${duplicate.name}`);
      return;
    }

    const itemData: Product = {
      id: editingProduct ? editingProduct.id : newId("prod"),
      barcode: barcode.value,
      name: name.value,
      category: category.value,
      subCategory: formSubCategory.trim() || undefined,
      brand: formBrand.trim() || "Diğer",
      purchasePrice: purchasePrice.value,
      salePrice: salePrice.value,
      vatRate: vat.value,
      isVatIncluded: formIsVatIncluded,
      unit: formUnit,
      rackCode: formRackCode.trim() || undefined,
      minStock: Math.floor(minStock.value),
      currentStock: currentStock.value,
      reservedStock: editingProduct ? editingProduct.reservedStock : 0,
      supplierId: formSupplierId || undefined,
      description: formDescription.trim() || undefined,
      expiryDate: formExpiryDate || undefined,
      batchNumber: formBatchNumber.trim() || undefined,
      imageUrl: formImageUrl || undefined
    };

    if (editingProduct) {
      onUpdateProduct(itemData);
    } else {
      onAddProduct(itemData);
    }
    setShowFormModal(false);
  };

  const imageInputRef = useRef<HTMLInputElement>(null);
  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return;
    if (file.size > 2 * 1024 * 1024) {
      void appAlert("Resim boyutu en fazla 2 MB olmalıdır.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX = 400;
        let w = img.width, h = img.height;
        if (w > MAX || h > MAX) {
          if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
          else { w = Math.round(w * MAX / h); h = MAX; }
        }
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
        setFormImageUrl(canvas.toDataURL("image/webp", 0.8));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // Run Bulk Price / Stock modifiers
  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkPriceChange && !bulkStockDelta) {
      void appAlert("Lütfen en az bir güncelleme alanını doldurun!");
      return;
    }
    const cat = bulkCategory === "Hepsi" ? "" : bulkCategory;
    let priceOpt: { percentChange: number; isIncrease: boolean } | undefined;
    let stockDelta: number | undefined;

    if (bulkPriceChange) {
      const pct = parsePercent(bulkPriceChange, "Fiyat değişim oranı");
      if (isParseError(pct)) {
        void appAlert(pct.error);
        return;
      }
      priceOpt = { percentChange: pct.value, isIncrease: bulkPriceIsIncrease };
    }

    if (bulkStockDelta) {
      const delta = parseTrNumber(bulkStockDelta, "Stok değişim miktarı");
      if (isParseError(delta)) {
        void appAlert(delta.error);
        return;
      }
      if (delta.value === 0) {
        void appAlert("Stok değişim miktarı 0 olamaz!");
        return;
      }
      stockDelta = delta.value;
    }

    let ok = false;
    if (onBulkUpdateProducts) {
      ok = await onBulkUpdateProducts(cat, { price: priceOpt, stockDelta });
    } else {
      if (priceOpt) {
        await onBulkUpdatePrices(cat, priceOpt.percentChange, priceOpt.isIncrease);
        ok = true;
      }
      if (stockDelta !== undefined) {
        await onBulkUpdateStock(cat, stockDelta);
        ok = true;
      }
    }

    if (!ok) return;
    setBulkPriceChange("");
    setBulkStockDelta("");
    setShowBulkModal(false);
    void appAlert("Toplu güncelleme başarıyla uygulandı.");
  };

  // Download real formatted CSV
  const handleExportCSV = () => {
    const headers = [
      "Barkod",
      "Urun Adi",
      "Kategori",
      "Marka",
      "Alis Fiyati",
      "Satis Fiyati",
      "KDV Orani",
      "Birim",
      "Raf Kodu",
      "Min Stok",
      "Mevcut Stok",
      "SKT",
      "Parti No"
    ];

    const rows = products.map((p) => [
      p.barcode,
      p.name,
      p.category,
      p.brand,
      p.purchasePrice,
      p.salePrice,
      p.vatRate,
      p.unit,
      p.rackCode || "",
      p.minStock,
      p.currentStock,
      p.expiryDate || "",
      p.batchNumber || ""
    ]);

    downloadCsv(`Market_Urun_Listesi_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
  };

  // CSV Drag-and-drop parser
  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      parseCSV(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      parseCSV(e.target.files[0]);
    }
  };

  const parseCSV = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        // Türkçe karakter desteği: UTF-8 geçerli değilse Windows-1254 (Türkçe Excel) olarak çöz
        const buffer = event.target?.result as ArrayBuffer;
        let text: string;
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
        } catch {
          text = new TextDecoder("windows-1254").decode(buffer);
        }
        // UTF-8 BOM temizle
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

        // Barkod normalizasyonu: Excel bilimsel notasyon "5,449E+12" → "5449000000000"
        const parseBarcode = (s: string): string => {
          if (!s || !s.trim()) return "";
          const t = s.trim().replace(/^'+/, "").replace(/"/g, "");
          const withDot = t.replace(",", ".");
          if (/[eE][+-]?\d+$/.test(withDot)) {
            const num = parseFloat(withDot);
            if (!isNaN(num) && isFinite(num) && num > 0) return Math.round(num).toString();
          }
          return t;
        };

        const lines = text.split(/\r?\n/);
        const headerLine = lines[0] ?? "";
        const separator = headerLine.includes(";") ? ";" : ",";
        let dupBarcodeCount = 0;
        let skippedCount = 0;

        const seenBarcodes = new Set(products.map(p => p.barcode));
        const dupOriginals = new Map<string, number>();
        const parsedProducts: Product[] = [];

        // Skip headers, iterate lines
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;

          const cols = parseCsvLine(line, separator);
          if (cols.length < 2) { skippedCount++; continue; }

          const rawBarcode = parseBarcode(cols[0] || "");
          const name = (cols[1] || "").trim();
          const category = (cols[2] || "").trim() || "Diğer";
          const brand = (cols[3] || "").trim() || "";
          const purchasePrice = cols[4] ? parseCsvNumber(cols[4]) : 0;
          const salePrice = cols[5] ? parseCsvNumber(cols[5]) : 0;
          const vatRaw = parseInt((cols[6] || "").trim(), 10);
          const vatRate = Number.isNaN(vatRaw) || vatRaw < 0 || vatRaw > 100 ? defaultVat : vatRaw;
          const unit = normalizeUnit(cols[7]);
          const rackCode = (cols[8] || "").trim() || undefined;
          const minStockRaw = parseInt((cols[9] || "").trim(), 10);
          const minStock = Number.isNaN(minStockRaw) || minStockRaw < 0 ? 0 : minStockRaw;
          const currentStock = parseCsvStock(cols[10] || "", unit);
          const expiryDate = (cols[11] || "").trim() || undefined;
          const batchNumber = (cols[12] || "").trim() || undefined;

          if (!rawBarcode || !name) { skippedCount++; continue; }

          // Barkod çakışmasında suffix ekleyerek tüm ürünleri aktar
          let finalBarcode = rawBarcode;
          if (seenBarcodes.has(rawBarcode)) {
            const cnt = (dupOriginals.get(rawBarcode) || 0) + 1;
            dupOriginals.set(rawBarcode, cnt);
            finalBarcode = `${rawBarcode}_${cnt}`;
            dupBarcodeCount++;
          } else {
            dupOriginals.set(rawBarcode, 0);
          }
          seenBarcodes.add(finalBarcode);

          parsedProducts.push({
            id: newId("prod_csv"),
            barcode: finalBarcode,
            name,
            category,
            brand: brand || "Genel",
            purchasePrice,
            salePrice,
            vatRate,
            isVatIncluded: true,
            unit,
            rackCode,
            minStock,
            currentStock,
            reservedStock: 0,
            expiryDate,
            batchNumber
          });
        }

        if (parsedProducts.length > 0) {
          if (onBulkAddProducts) {
            const ok = await onBulkAddProducts(parsedProducts);
            if (!ok) return;
          } else {
            parsedProducts.forEach(p => onAddProduct(p));
          }
        }

        let msg = `CSV aktarımı tamamlandı:\n✓ ${parsedProducts.length} ürün eklendi`;
        if (dupBarcodeCount > 0) msg += `\n⚠ ${dupBarcodeCount} ürün aynı barkodu paylaşıyordu — barkodlara _1, _2 eki eklendi`;
        if (skippedCount > 0) msg += `\n⚠ ${skippedCount} satır atlandı (barkod veya isim boş)`;
        void appAlert(msg);
      } catch (_err) {
        void appAlert("Hata: CSV dosyası çözümlenemedi. Lütfen şablonu kontrol edin.");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="space-y-6" id="product-management-wrapper">
      {/* Header Panel */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Package className="w-5.5 h-5.5 text-blue-600" />
            Ürün Kataloğu ve Kartları
          </h2>
          <p className="text-slate-400 dark:text-slate-500 text-xs mt-0.5">
            Sistemdeki tüm ürünlerin tanımlarını yapın, fiyat güncelleyin ve barkod etiketleri oluşturun.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="batch-barcode-btn"
            onClick={openBatchModal}
            className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Toplu Barkod Yazdır
          </button>
          {canBulkUpdate && (
            <button
              id="bulk-update-btn"
              onClick={() => setShowBulkModal(true)}
              className="flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-700 dark:text-amber-400 border border-amber-200/50 dark:border-amber-900/40 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Toplu Güncelle
            </button>
          )}
          <button
            id="export-csv-btn"
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-900/40 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel/CSV İndir
          </button>
          <button
            id="add-product-btn"
            onClick={openAddModal}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition cursor-pointer"
          >
            <Plus className="w-4.5 h-4.5" />
            Yeni Ürün Kartı
          </button>
        </div>
      </div>

      {/* Grid: Main filter panel & Product list */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" id="product-filtering-layout">
        
        {/* Left Column: Filter Sidebar & Excel Drag-and-drop (4 cols) */}
        <div className="lg:col-span-3 space-y-4">
          
          {/* Controls box */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs space-y-4">
            <h3 className="font-bold text-xs text-slate-400 dark:text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              Gelişmiş Arama Filtreleri
            </h3>

            {/* Keyword search input */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Ürün İsmi / Barkod / Marka</label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                <input
                  id="product-search-sidebar"
                  type="text"
                  placeholder="Ara..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setListPage(1); }}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl pl-9 pr-3 py-2 text-xs border border-slate-200/60 dark:border-slate-700 focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Category Select Filter */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Kategori Filtresi</label>
              <select
                id="product-category-sidebar"
                value={selectedCategory}
                onChange={(e) => { setSelectedCategory(e.target.value); setListPage(1); }}
                className="w-full bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2 text-xs border border-slate-200/60 dark:border-slate-700"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Stock Level Filter */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 mb-1">Stok Durumu</label>
              <div className="space-y-1.5 mt-1">
                {(["Tümü", "Kritik", "Stokta Var", "Tükendi"] as const).map((status) => (
                  <button
                    key={status}
                    onClick={() => { setStockStatusFilter(status); setListPage(1); }}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                      stockStatusFilter === status
                        ? "bg-blue-50 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <span>{status}</span>
                    {status === "Kritik" && (
                      <span className="bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 px-1.5 py-0.2 text-[9px] rounded-full font-bold">
                        {products.filter((p) => p.currentStock <= p.minStock).length}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Drag & Drop CSV importer */}
          <div
            id="csv-drag-drop-zone"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleFileDrop}
            className={`p-5 rounded-2xl border-2 border-dashed text-center transition flex flex-col items-center justify-center space-y-2 cursor-pointer ${
              isDragging
                ? "border-blue-500 bg-blue-50/20"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            }`}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="w-8 h-8 text-slate-400" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">CSV/Excel Ürün İçe Aktar</p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-relaxed px-2">
              Bilgisayarınızdaki uyumlu CSV tablosunu buraya bırakın veya tıklayın.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>

        </div>

        {/* Right Column: Detailed Product table List (9 cols) */}
        <div className="lg:col-span-9 bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between min-h-[54px]">
            {selectedIds.size > 0 ? (
              <div className="flex items-center gap-2 flex-wrap w-full">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black mr-1">{selectedIds.size}</span>
                  ürün seçildi
                </span>
                <button
                  onClick={handlePrintSelected}
                  className="flex items-center gap-1 bg-slate-900 dark:bg-white hover:bg-slate-700 dark:hover:bg-slate-100 text-white dark:text-slate-900 px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Barkod Yazdır
                </button>
                {canDelete && (
                  <button
                    onClick={handleDeleteSelected}
                    className="flex items-center gap-1 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Seçilenleri Sil
                  </button>
                )}
                <button
                  onClick={() => setSelectedIds(new Set())}
                  className="ml-auto text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 font-semibold cursor-pointer"
                >
                  Seçimi Temizle ✕
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
                {filteredProducts.length} Ürün Listeleniyor
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse" id="product-records-table">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-bold uppercase">
                  <th className="p-4 w-10">
                    <input
                      type="checkbox"
                      checked={displayProducts.length > 0 && displayProducts.every(p => selectedIds.has(p.id))}
                      ref={el => { if (el) el.indeterminate = displayProducts.some(p => selectedIds.has(p.id)) && !displayProducts.every(p => selectedIds.has(p.id)); }}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                      title="Tümünü Seç / Kaldır"
                    />
                  </th>
                  {([
                    { label: "Barkod & Ürün Adı", field: "name" as const, align: "left" },
                    { label: "Kategori / Marka", field: null, align: "left" },
                    { label: "Alış Fiyatı", field: "purchasePrice" as const, align: "right" },
                    { label: "Satış Fiyatı", field: "salePrice" as const, align: "right" },
                    { label: "Stok Seviyesi", field: "currentStock" as const, align: "center" },
                    { label: "İşlemler", field: null, align: "center" },
                  ] as const).map(col => (
                    <th key={col.label} className={`p-4 font-medium text-${col.align}`}>
                      {col.field ? (
                        <button
                          onClick={() => handleSortClick(col.field)}
                          className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer transition-colors"
                        >
                          {col.label}
                          <span className="text-[10px]">
                            {sortField === col.field ? (sortDir === "asc" ? "▲" : "▼") : "⇅"}
                          </span>
                        </button>
                      ) : col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {displayProducts.length > 0 ? (
                  pagedProducts.map((p) => {
                    const isCritical = p.currentStock <= p.minStock;
                    const isSelected = selectedIds.has(p.id);
                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors cursor-default ${isSelected ? "bg-blue-50/60 dark:bg-blue-950/20" : "hover:bg-slate-50/50 dark:hover:bg-slate-800/30"}`}
                      >
                        <td className="p-4 w-10">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(p.id)}
                            className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt="" className="w-10 h-10 object-cover rounded-xl border border-slate-200 dark:border-slate-700 shrink-0" />
                            ) : (
                              <span className="p-2 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 rounded-xl">
                                <Barcode className="w-5 h-5" />
                              </span>
                            )}
                            <div>
                              <p className="font-bold text-slate-800 dark:text-slate-200 text-sm leading-snug">
                                {p.name}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[10px] font-mono text-slate-400 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.2 rounded">
                                  {p.barcode}
                                </span>
                                {p.expiryDate && (
                                  <span className="text-[9px] text-amber-600 bg-amber-50 dark:bg-amber-950/20 px-1 rounded">
                                    SKT: {p.expiryDate}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          <p className="font-semibold text-slate-700 dark:text-slate-300">{p.category}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5">{p.brand || "Genel"}</p>
                        </td>
                        <td className="p-4 text-right font-semibold text-slate-600 dark:text-slate-400">
                          {p.purchasePrice.toFixed(2)} {currency}
                        </td>
                        <td className="p-4 text-right font-extrabold text-blue-600 dark:text-blue-400">
                          {p.salePrice.toFixed(2)} {currency}
                        </td>
                        <td className="p-4">
                          <div className="flex flex-col items-center">
                            <span className={`font-black text-sm ${isCritical ? "text-rose-600 dark:text-rose-400 animate-pulse" : "text-slate-800 dark:text-slate-200"}`}>
                              {p.currentStock} {p.unit}
                            </span>
                            <span className="text-[9px] text-slate-400 mt-0.5">Min: {p.minStock}</span>
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              id={`label-prod-${p.id}`}
                              onClick={() => {
                                setSelectedLabelProd(p);
                                setLabelQty(1);
                                setShowLabelModal(true);
                              }}
                              className="p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                              title="Barkod Etiketi Yazdır"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              id={`edit-prod-${p.id}`}
                              onClick={() => openEditModal(p)}
                              className="p-2 text-indigo-500 hover:text-indigo-600 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer"
                              title="Kartı Düzenle"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {canDelete && (
                              <button
                                id={`delete-prod-${p.id}`}
                                onClick={async () => {
                                  if (await appConfirm(`${p.name} ürününü silmek istediğinize emin misiniz?`)) {
                                    onDeleteProduct(p.id);
                                  }
                                }}
                                className="p-2 text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg transition cursor-pointer"
                                title="Sil"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-400 dark:text-slate-500">
                      Hiç ürün kartı bulunmamaktadır veya arama kriterleri eşleşmedi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {displayProducts.length > LIST_PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-400 font-semibold">
                {(safeListPage - 1) * LIST_PAGE_SIZE + 1}–{Math.min(safeListPage * LIST_PAGE_SIZE, displayProducts.length)} / {displayProducts.length}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safeListPage <= 1}
                  onClick={() => setListPage(p => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Önceki
                </button>
                <span className="px-2 py-1.5 font-bold text-slate-500">{safeListPage} / {listPageCount}</span>
                <button
                  type="button"
                  disabled={safeListPage >= listPageCount}
                  onClick={() => setListPage(p => Math.min(listPageCount, p + 1))}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Sonraki
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ADD/EDIT MODAL FORM */}
      {showFormModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-2xl w-full overflow-hidden" id="product-form-modal">
            <div className="bg-blue-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <Package className="w-5 h-5" />
                {editingProduct ? `${editingProduct.name} - Kart Düzenle` : "Yeni Ürün Kartı Tanımlama"}
              </h3>
              <button
                onClick={() => setShowFormModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                
                {/* Barcode input */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Barkod Kodu (Zorunlu) *
                  </label>
                  <input
                    id="form-product-barcode"
                    type="text"
                    required
                    value={formBarcode}
                    onChange={(e) => setFormBarcode(e.target.value)}
                    placeholder="Barkod numarası"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setFormBarcode(Math.floor(1000000000000 + Math.random() * 9000000000000).toString())}
                    className="text-[10px] text-blue-600 hover:underline mt-1 font-semibold cursor-pointer"
                  >
                    Rastgele Üret
                  </button>
                </div>

                {/* Product Name */}
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Ürün Adı (Zorunlu) *
                  </label>
                  <input
                    id="form-product-name"
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Örn: Sütaş Süt 1 Lt"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Category input with datalist */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Kategori *
                  </label>
                  <input
                    id="form-product-category"
                    type="text"
                    required
                    list="categories-list"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="Kategori adı"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                  />
                  <datalist id="categories-list">
                    {formCategories.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                {/* Subcategory */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Alt Kategori</label>
                  <input
                    id="form-product-subcategory"
                    type="text"
                    value={formSubCategory}
                    onChange={(e) => setFormSubCategory(e.target.value)}
                    placeholder="Alt kategori (Örn: Peynir)"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Brand */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Marka</label>
                  <input
                    id="form-product-brand"
                    type="text"
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    placeholder="Örn: Sütaş"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Purchase Price */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Alış Fiyatı (KDV Hariç) *
                  </label>
                  <input
                    id="form-product-purchase-price"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formPurchasePrice}
                    onChange={(e) => setFormPurchasePrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Sale Price */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    Satış Fiyatı (KDV Dahil) *
                  </label>
                  <input
                    id="form-product-sale-price"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={formSalePrice}
                    onChange={(e) => setFormSalePrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs font-semibold border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* VAT Rate */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">KDV Oranı (%)</label>
                  <select
                    id="form-product-vat"
                    value={formVatRate}
                    onChange={(e) => setFormVatRate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  >
                    <option value="0">%0 (Tekel / Tütün Ürünleri)</option>
                    <option value="1">%1 (Temel Gıda)</option>
                    <option value="8">%8 (Eski Gıda Oranı — geçiş)</option>
                    <option value="10">%10 (İşlenmiş Gıda / Genel Gıda)</option>
                    <option value="18">%18 (Eski Genel Oran — geçiş)</option>
                    <option value="20">%20 (Temizlik / Elektronik vb)</option>
                  </select>
                  <label className="flex items-center gap-2 mt-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formIsVatIncluded}
                      onChange={(e) => setFormIsVatIncluded(e.target.checked)}
                      className="w-3.5 h-3.5 accent-blue-600"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Fiyata KDV dahil</span>
                  </label>
                </div>

                {/* Product Unit */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Birim</label>
                  <select
                    id="form-product-unit"
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value as ProductUnit)}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  >
                    <option value="Adet">Adet</option>
                    <option value="Kg">Kg</option>
                    <option value="Lt">Lt</option>
                    <option value="Metre">Metre</option>
                    <option value="Paket">Paket</option>
                    <option value="Koli">Koli</option>
                  </select>
                </div>

                {/* Min Stock */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Kritik/Min Stok</label>
                  <input
                    id="form-product-min-stock"
                    type="number"
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(e.target.value)}
                    placeholder="10"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Current Stock */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Mevcut Stok</label>
                  <input
                    id="form-product-current-stock"
                    type="number"
                    step={quantityStep(formUnit)}
                    value={formCurrentStock}
                    onChange={(e) => setFormCurrentStock(e.target.value)}
                    placeholder="0"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Rack Code */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Raf Kodu</label>
                  <input
                    id="form-product-rack"
                    type="text"
                    value={formRackCode}
                    onChange={(e) => setFormRackCode(e.target.value)}
                    placeholder="Örn: A-12-3"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Expiry Date (SKT) */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Son Kullanma Tarihi (SKT)</label>
                  <input
                    id="form-product-expiry"
                    type="date"
                    value={formExpiryDate}
                    onChange={(e) => setFormExpiryDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Batch/Lot Number */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Parti / Lot No</label>
                  <input
                    id="form-product-batch"
                    type="text"
                    value={formBatchNumber}
                    onChange={(e) => setFormBatchNumber(e.target.value)}
                    placeholder="Örn: LOT-STS-33"
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>

                {/* Supplier selection */}
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Tedarikçi</label>
                  <select
                    id="form-product-supplier"
                    value={formSupplierId}
                    onChange={(e) => setFormSupplierId(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">[Tedarikçi Atanmadı]</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.companyName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Product Image */}
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">Ürün Resmi</label>
                  <div className="flex items-center gap-4">
                    {formImageUrl ? (
                      <div className="relative group">
                        <img src={formImageUrl} alt="Ürün" className="w-20 h-20 object-cover rounded-xl border border-slate-200 dark:border-slate-700" />
                        <button
                          type="button"
                          onClick={() => setFormImageUrl("")}
                          className="absolute -top-2 -right-2 w-5 h-5 bg-rose-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        onClick={() => imageInputRef.current?.click()}
                        className="w-20 h-20 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-900/20 transition-colors"
                      >
                        <ImagePlus className="w-5 h-5 text-slate-400" />
                        <span className="text-[9px] text-slate-400 mt-1">Ekle</span>
                      </div>
                    )}
                    <div className="flex-1">
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
                      >
                        {formImageUrl ? "Değiştir" : "Resim Seç"}
                      </button>
                      <p className="text-[10px] text-slate-400 mt-1">JPG, PNG, WebP — maks. 2 MB</p>
                    </div>
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageSelect}
                    />
                  </div>
                </div>

                {/* Description */}
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-500 mb-1">Açıklama / Not</label>
                  <textarea
                    id="form-product-desc"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Ürünle ilgili detaylar veya not..."
                    rows={2}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              {/* Form Actions */}
              <div className="flex gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-xs hover:shadow-md transition cursor-pointer"
                >
                  {editingProduct ? "Kartı Güncelle" : "Yeni Ürün Kartı Oluştur"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK UPDATE MODAL */}
      {showBulkModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-md w-full overflow-hidden" id="bulk-update-modal">
            <div className="bg-amber-600 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-base flex items-center gap-1.5">
                <RefreshCw className="w-5 h-5 animate-spin" style={{ animationDuration: '4s' }} />
                Toplu Ürün Güncelleme
              </h3>
              <button
                onClick={() => setShowBulkModal(false)}
                className="text-white hover:text-slate-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkSubmit} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Uygulanacak Kategori</label>
                <select
                  id="bulk-category-select"
                  value={bulkCategory}
                  onChange={(e) => setBulkCategory(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl p-2.5 text-xs border border-slate-200 dark:border-slate-700"
                >
                  <option value="Hepsi">Tüm Kategoriler</option>
                  {formCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Price update parameters */}
              <div className="p-3.5 rounded-xl border border-dashed border-amber-200 bg-amber-50/30 dark:border-slate-800/80 dark:bg-slate-950/20 space-y-3">
                <p className="text-xs font-black text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  Toplu Satış Fiyatı Güncelleme
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Yönü</label>
                    <select
                      id="bulk-price-direction"
                      value={bulkPriceIsIncrease ? "Artış" : "İndirim"}
                      onChange={(e) => setBulkPriceIsIncrease(e.target.value === "Artış")}
                      className="w-full bg-white dark:bg-slate-800 text-xs p-2 rounded-lg border border-slate-200"
                    >
                      <option value="Artış">Fiyat Artışı (+)</option>
                      <option value="İndirim">İndirim (-)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1">Değişim Oranı (%)</label>
                    <input
                      id="bulk-price-percent"
                      type="number"
                      value={bulkPriceChange}
                      onChange={(e) => setBulkPriceChange(e.target.value)}
                      placeholder="Örn: 10"
                      className="w-full bg-white dark:bg-slate-800 text-xs p-2 rounded-lg border border-slate-200"
                    />
                  </div>
                </div>
              </div>

              {/* Stock update parameters */}
              <div className="p-3.5 rounded-xl border border-dashed border-blue-200 bg-blue-50/20 dark:border-slate-800/80 dark:bg-slate-950/20 space-y-3">
                <p className="text-xs font-black text-blue-800 dark:text-blue-400 flex items-center gap-1.5">
                  <Package className="w-4 h-4" />
                  Toplu Stok Giriş/Çıkış Düzenleme
                </p>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Miktar Ekle (+) veya Çıkar (-)</label>
                  <input
                    id="bulk-stock-delta"
                    type="number"
                    value={bulkStockDelta}
                    onChange={(e) => setBulkStockDelta(e.target.value)}
                    placeholder="Örn: 50 veya -20"
                    className="w-full bg-slate-50 dark:bg-slate-800 p-2.5 text-xs rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              {/* Submit triggers */}
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
                >
                  Kapat
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs shadow-xs transition cursor-pointer"
                >
                  Güncellemeyi Uygula
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BATCH BARCODE PRINT MODAL */}
      {showBatchModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="bg-slate-950 text-white p-4 flex justify-between items-center shrink-0">
              <h3 className="font-bold text-sm flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-400" />
                Toplu Barkod Etiket Yazdır
              </h3>
              <button onClick={() => setShowBatchModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Controls */}
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-wider">Kategori</label>
                  <select
                    value={batchCategory}
                    onChange={e => setBatchCategory(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2 text-xs border border-slate-200 dark:border-slate-700 font-semibold"
                  >
                    <option value="Tümü">Tümü ({products.length} ürün)</option>
                    {formCategories.map(cat => (
                      <option key={cat} value={cat}>
                        {cat} ({products.filter(p => p.category === cat).length})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-wider">Ürün Başına Etiket Adedi</label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    value={batchLabelQty}
                    onChange={e => setBatchLabelQty(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl p-2 text-xs border border-slate-200 dark:border-slate-700 font-bold text-center"
                  />
                </div>
              </div>
              {/* A4 layout settings */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">A4 Sayfa Yerleşimi — Satır Başına Etiket</label>
                <div className="flex gap-2">
                  {[2, 3, 4, 5].map(n => (
                    <button
                      key={n}
                      onClick={() => setBatchColumns(n)}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        batchColumns === n
                          ? "bg-slate-950 text-white border-slate-950 dark:bg-white dark:text-slate-950"
                          : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400"
                      }`}
                    >
                      {n} sütun
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-400 mt-1.5">Kesim çizgileri otomatik eklenir. A4 sayfaya sığacak şekilde boyutlandırılır.</p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  <span className="font-bold text-slate-800 dark:text-slate-200">{batchSelectedIds.size}</span> ürün seçili
                  {' · '}
                  <span className="font-bold text-slate-800 dark:text-slate-200">{batchSelectedIds.size * batchLabelQty}</span> etiket basılacak
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => setBatchSelectedIds(new Set(batchFilteredProducts.map(p => p.id)))}
                    className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    Tümünü Seç
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <button
                    onClick={() => setBatchSelectedIds(new Set())}
                    className="text-[10px] font-bold text-rose-500 hover:underline cursor-pointer"
                  >
                    Tümünü Kaldır
                  </button>
                </div>
              </div>
            </div>

            {/* Product checklist */}
            <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
              {batchFilteredProducts.map(p => (
                <label
                  key={p.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer group"
                >
                  <input
                    type="checkbox"
                    checked={batchSelectedIds.has(p.id)}
                    onChange={() => toggleBatchProduct(p.id)}
                    className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{p.name}</p>
                    <p className="text-[10px] text-slate-400">{p.barcode} · {p.category}</p>
                  </div>
                  <span className="text-xs font-bold text-blue-600 shrink-0">{p.salePrice.toFixed(2)} {currency}</span>
                </label>
              ))}
              {batchFilteredProducts.length === 0 && (
                <p className="text-center text-slate-400 text-xs py-8">Bu kategoride ürün bulunamadı.</p>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex gap-2.5 shrink-0">
              <button
                onClick={() => setShowBatchModal(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold rounded-xl text-xs transition cursor-pointer"
              >
                Kapat
              </button>
              <button
                onClick={handleBatchPrint}
                disabled={batchPrinting || batchSelectedIds.size === 0}
                className="flex-1 py-2.5 bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                {batchPrinting ? "Hazırlanıyor..." : `${batchSelectedIds.size * batchLabelQty} Etiket Yazdır`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BARCODE & QR LABEL MODAL */}
      {showLabelModal && selectedLabelProd && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-2xl max-w-sm w-full overflow-hidden" id="barcode-label-modal">
            <div className="bg-slate-950 text-white p-4 flex justify-between items-center">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <Barcode className="w-5 h-5 text-blue-500" />
                Barkod & Etiket Yazıcı
              </h3>
              <button
                onClick={() => setShowLabelModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Aşağıda seçili ürün için özel tasarlanmış termal raf etiketi ve QR kodu simülasyonu yer almaktadır.
              </div>

              {/* Printable Label View */}
              <div className="border border-slate-300 dark:border-slate-700 rounded-xl p-4 bg-white text-slate-900 space-y-3 font-mono text-center flex flex-col items-center justify-center relative shadow-xs" id="printable-thermal-label">
                <span className="text-[9px] font-sans font-extrabold uppercase bg-slate-100 text-slate-700 px-2 py-0.5 rounded absolute top-2 left-2">Etiket</span>
                
                <h4 className="font-bold text-xs uppercase tracking-wide text-slate-950 mt-4">{selectedLabelProd.name}</h4>
                
                <div className="flex gap-4 items-center justify-center py-2">
                  {/* Gerçek QR Kodu */}
                  {qrDataUrl
                    ? <img src={qrDataUrl} alt="QR" className="w-16 h-16 border border-slate-200" />
                    : <div className="w-16 h-16 border border-slate-200 bg-slate-50 animate-pulse rounded" />
                  }

                  {/* Pricing Display */}
                  <div className="text-left">
                    <p className="text-[10px] text-slate-500 font-sans">SATIŞ FİYATI</p>
                    <p className="text-xl font-sans font-black text-blue-600">
                      {selectedLabelProd.salePrice.toFixed(2)} {currency}
                    </p>
                    <p className="text-[8px] text-slate-400 font-sans">KDV Dahil Oran: %{selectedLabelProd.vatRate}</p>
                  </div>
                </div>

                {/* Simulated Linear Barcode bars */}
                <div className="space-y-1 flex flex-col items-center justify-center w-full">
                  <div className="w-48 h-8 flex gap-0.5 bg-slate-950 items-stretch" title="Barcode Simulation">
                    {/* Generates alternating spacing bars */}
                    {Array.from({ length: 42 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="bg-white shrink-0"
                        style={{ width: `${idx % 3 === 0 ? 3 : idx % 5 === 0 ? 5 : 1}px` }}
                      />
                    ))}
                  </div>
                  <span className="text-[10px] font-bold tracking-widest font-mono text-slate-700">{selectedLabelProd.barcode}</span>
                </div>

                <div className="text-[8px] text-slate-400 font-sans border-t pt-1.5 w-full">
                  Raf: {selectedLabelProd.rackCode || "Bilinmiyor"} | Marka: {selectedLabelProd.brand || "Belirtilmemiş"}
                </div>
              </div>

              {/* Controls */}
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">Basılacak Etiket Adedi</label>
                <input
                  type="number"
                  min="1"
                  value={labelQty}
                  onChange={(e) => setLabelQty(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full bg-slate-50 dark:bg-slate-800 rounded-xl p-2.5 text-xs font-bold text-center border"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setShowLabelModal(false)}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl transition cursor-pointer"
                >
                  Kapat
                </button>
                <button
                  onClick={() => {
                    const label = document.getElementById("printable-thermal-label");
                    if (!label) return;
                    const cssLinks = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => (l as HTMLLinkElement).outerHTML).join("");
                    const styleBlocks = Array.from(document.querySelectorAll("style")).map(s => `<style>${s.textContent}</style>`).join("");
                    const repeated = Array(labelQty).fill(label.outerHTML).join('<div style="page-break-after:always;margin:8px 0;"></div>');
                    const html = `<!DOCTYPE html><html><head><title>Etiket</title>${cssLinks}${styleBlocks}<style>body{background:#fff;margin:16px;}</style></head><body>${repeated}</body></html>`;
                    if (!printHtmlDocument(html)) {
                      void appAlert("Yazdırma penceresi başlatılamadı.");
                    }
                  }}
                  className="flex-1 py-2.5 bg-slate-950 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1"
                >
                  <Printer className="w-4 h-4" />
                  Yazdır ({labelQty} Adet)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
