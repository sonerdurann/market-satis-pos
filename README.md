# Market Satış & Stok Takip

**Marketler, bakkallar ve küçük dükkânlar için internetsiz çalışan masaüstü POS uygulaması.**

![Version](https://img.shields.io/badge/versiyon-1.2.0-059669?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0ea5e9?style=flat-square)
![License](https://img.shields.io/badge/lisans-Apache--2.0%20%2B%20Commons%20Clause-f59e0b?style=flat-square)
![Offline](https://img.shields.io/badge/çalışma-İnternetsiz-6366f1?style=flat-square)
[![CI](https://github.com/sonerdurann/market-satis-pos/actions/workflows/ci.yml/badge.svg)](https://github.com/sonerdurann/market-satis-pos/actions/workflows/ci.yml)

![Hızlı satış ekranı](docs/screenshots/satis.png)

Satış, stok, veresiye, kasa ve raporlar tek uygulamada. Sunucu ve abonelik gerekmez; veriler bilgisayarınızda kalır.

## ⬇️ İndir ve Kur (Windows)

**[Son sürümü indirin](https://github.com/sonerdurann/market-satis-pos/releases/latest)** → `MarketPOS-Setup-x.y.z.exe` dosyasını çalıştırın.

Dosya imzalı olmadığı için Windows SmartScreen uyarı verebilir: **Ek bilgi → Yine de çalıştır**.

## Ekran Görüntüleri

| Yönetim paneli | Ürün yönetimi |
|---|---|
| ![Yönetim paneli](docs/screenshots/panel.png) | ![Ürün yönetimi](docs/screenshots/urunler.png) |

## Özellikler

**Satış**
- Barkod okuyucu ile hızlı satış, ekran tuş takımı ile miktar çarpanı
- Nakit, kredi kartı, veresiye ve karma ödeme
- Kalem veya fiş bazında indirim, sepeti askıya alma
- Tam ve kısmi iade
- 80 mm bilgi fişi yazdırma
- Kısayollar: `F1` nakit · `F2` POS · `F4` askıya al · `F5` karma ödeme · `F6` iptal

**Stok ve alış**
- 1.620 ürünlük hazır katalog (stoklar 0 gelir)
- CSV ile ürün içe / dışa aktarma, barkod etiketi yazdırma
- Kritik stok uyarıları ve stok hareket geçmişi
- Alış faturası girişi ve tedarikçi cari takibi

**Yönetim**
- Müşteri ve veresiye takibi, kasa hareketleri
- Ciro, brüt kâr ve kategori raporları
- Yönetici, Kasiyer, Muhasebe ve Depo rolleri; PIN ile giriş
- Şifreli yedekleme ve geri yükleme
- Farklı görünüm temaları ve koyu mod

## Kaynaktan Çalıştırma

Gereksinimler: Windows 10/11 ve [Node.js 22](https://nodejs.org/) veya üzeri.

```bash
git clone https://github.com/sonerdurann/market-satis-pos.git
cd market-satis-pos
npm ci
npm run electron:preview
```

Windows kurulum paketi üretmek için:

```bash
npm run electron:build
```

Çıktı `release/` klasörüne yazılır.

İlk açılışta yönetici hesabınızı siz oluşturursunuz; hazır bir varsayılan şifre yoktur.

## Geliştirme

| Komut | Açıklama |
|---|---|
| `npm run dev` | Geliştirme sunucusu (`localhost:3000`) |
| `npm run lint` | TypeScript tip kontrolü |
| `npm run eslint` | ESLint |
| `npm test` | Birim testleri (Vitest) |
| `npm run ci` | Tüm kontroller ve derleme |

## Teknoloji

React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Electron 43 · Dexie 4 (IndexedDB) · Recharts

```
src/
├── components/   # Ekranlar
├── services/     # Satış, stok, kasa, yedek, yetki iş kuralları
├── utils/        # Para, tarih, CSV, şifreleme yardımcıları
└── seed/         # Başlangıç ürün kataloğu
electron/         # Masaüstü kabuğu
```

## Bilmeniz Gerekenler

- Yazdırılan fiş **bilgi fişidir, mali geçerliliği yoktur**; yasal yazarkasa (ÖKC) yerine geçmez.
- Veriler yalnızca bu bilgisayarda tutulur. Düzenli yedek alın.
- Termal yazıcı ve barkod okuyucu donanımınızla kullanmadan önce deneyin.
- Proje geliştirilmeye devam ediyor; gerçek işletmede kullanmadan önce kendi senaryolarınızla test edin.

## Geri Bildirim

Hata veya öneri için [Issues](https://github.com/sonerdurann/market-satis-pos/issues) sayfasını kullanabilirsiniz.

## Lisans

[Apache License 2.0 + Commons Clause](LICENSE)

- ✅ Kendi işletmenizde ücretsiz kullanabilir, inceleyebilir ve değiştirebilirsiniz.
- ❌ Yazılımı veya değerini büyük ölçüde bu yazılımdan alan bir ürün ya da hizmeti (ücretli kurulum ve destek dahil) başkalarına **satamazsınız**.

Bağlayıcı olan metin [LICENSE](LICENSE) dosyasıdır.

Geliştirici: **Soner Duran**
