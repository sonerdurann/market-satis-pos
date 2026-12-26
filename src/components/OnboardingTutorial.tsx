import { useState } from "react";
import {
  ShoppingCart,
  Package,
  Users,
  BarChart3,
  Wallet,
  Settings,
  Truck,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Keyboard,
  Database
} from "lucide-react";

interface OnboardingTutorialProps {
  storeName: string;
  onComplete: () => void;
}

const STEPS = [
  {
    icon: ShoppingCart,
    title: "Hızlı Satış (POS)",
    description: "Barkod okuyucu veya hızlı butonlarla anında satış yapın. Nakit, kredi kartı, veresiye ve karma ödeme yöntemlerini destekler.",
    tips: [
      "Barkod okuyucu ile ürünleri tarayın",
      "F1 = Nakit hızlı ödeme, F2 = POS hızlı ödeme",
      "F4 = Fişi askıya al (beklet)",
      "Sepetteki ürüne tıklayarak miktar ve indirim düzenleyin"
    ],
    color: "emerald"
  },
  {
    icon: Package,
    title: "Ürün & Stok Yönetimi",
    description: "Tüm ürünlerinizi barkod, kategori, fiyat ve stok bilgileriyle yönetin. Toplu stok girişi ve Excel aktarımı desteklenir.",
    tips: [
      "Ürün eklerken barkod alanını boş bırakırsanız otomatik oluşturulur",
      "Alış ve satış fiyatını KDV dahil/hariç seçebilirsiniz",
      "Son kullanma tarihi (SKT) geçmiş ürünler otomatik satışa kapatılır",
      "Minimum stok seviyesi belirlediğinizde uyarı alırsınız"
    ],
    color: "blue"
  },
  {
    icon: Users,
    title: "Müşteri & Veresiye Takibi",
    description: "Müşterilerinizi kaydedin, veresiye bakiyelerini takip edin ve sadakat puanı sistemiyle müşteri bağlılığı oluşturun.",
    tips: [
      "Veresiye limiti belirleyerek kontrolsüz borçlanmayı önleyin",
      "Müşteri borç ödemelerini kasa hareketlerinden takip edin",
      "Sadakat puanı otomatik kazanılır, ödeme sırasında kullanılabilir"
    ],
    color: "purple"
  },
  {
    icon: Truck,
    title: "Tedarikçi & Alım Yönetimi",
    description: "Tedarikçi bilgilerini kaydedin, alım faturaları girin ve stok otomatik güncellensin.",
    tips: [
      "Alım faturası girdiğinizde stok otomatik artar",
      "Tedarikçi bakiyenizi (borç/alacak) takip edin",
      "Her ürüne tedarikçi atayarak sipariş planlaması yapın"
    ],
    color: "orange"
  },
  {
    icon: Wallet,
    title: "Kasa & Nakit Yönetimi",
    description: "Günlük kasa hareketlerini takip edin. Para giriş/çıkış, masraf, avans ve Z raporu alın.",
    tips: [
      "Gün sonunda Z Raporu alarak kasayı kapatın",
      "POS komisyon oranlarını Ayarlar'dan düzenleyin",
      "Kasa açığı/fazlası otomatik hesaplanır"
    ],
    color: "amber"
  },
  {
    icon: BarChart3,
    title: "Raporlar & Analiz",
    description: "Satış, kar, stok ve müşteri raporlarını detaylı filtrelerle inceleyin.",
    tips: [
      "Günlük, haftalık, aylık ve özel tarih aralığı seçebilirsiniz",
      "En çok satan ürünler ve kategori bazlı kar analizi",
      "Satış kanalı (Market/Yemek) bazlı ayrı raporlama"
    ],
    color: "cyan"
  },
  {
    icon: Keyboard,
    title: "Klavye Kısayolları",
    description: "Hızlı işlem için klavye kısayollarını kullanın.",
    tips: [
      "F1 — Nakit ile anında ödeme (fiş çıkmaz)",
      "F2 — Kredi kartı ile anında ödeme (fiş çıkmaz)",
      "F4 — Fişi askıya al",
      "F5 — Karma ödeme modalını aç",
      "F6 — Onaylı sepet iptali",
      "Barkod alanı her zaman aktiftir, direkt tarayın"
    ],
    color: "indigo"
  },
  {
    icon: Database,
    title: "Yedekleme & Güvenlik",
    description: "Verilerinizi düzenli yedekleyin. Tüm veriler cihazınızda saklanır, internet gerektirmez.",
    tips: [
      "Ayarlar → Yedekle ile tüm verilerinizi JSON dosyasına kaydedin",
      "Yedek dosyasını güvenli bir yerde (USB, bulut) saklayın",
      "Geri yükleme ile yedekten verileri geri alabilirsiniz",
      "Haftada en az 1 kez yedek almanızı öneririz"
    ],
    color: "rose"
  },
  {
    icon: Settings,
    title: "Son Adım: Ayarlar",
    description: "İşletme bilgilerinizi, fiyat politikalarını ve sistem tercihlerinizi yapılandırın.",
    tips: [
      "İşletme adı, adresi ve telefonu fiş başlığında görünür",
      "Varsayılan KDV oranını belirleyin",
      "POS komisyon oranlarını girin (kart, havale)",
      "Karanlık tema ile göz yorgunluğunu azaltın"
    ],
    color: "slate"
  }
];

const COLOR_MAP: Record<string, { bg: string; text: string; icon: string; border: string }> = {
  emerald: { bg: "bg-emerald-500/10", text: "text-emerald-400", icon: "bg-emerald-600", border: "border-emerald-500/30" },
  blue: { bg: "bg-blue-500/10", text: "text-blue-400", icon: "bg-blue-600", border: "border-blue-500/30" },
  purple: { bg: "bg-purple-500/10", text: "text-purple-400", icon: "bg-purple-600", border: "border-purple-500/30" },
  orange: { bg: "bg-orange-500/10", text: "text-orange-400", icon: "bg-orange-600", border: "border-orange-500/30" },
  amber: { bg: "bg-amber-500/10", text: "text-amber-400", icon: "bg-amber-600", border: "border-amber-500/30" },
  cyan: { bg: "bg-cyan-500/10", text: "text-cyan-400", icon: "bg-cyan-600", border: "border-cyan-500/30" },
  indigo: { bg: "bg-indigo-500/10", text: "text-indigo-400", icon: "bg-indigo-600", border: "border-indigo-500/30" },
  rose: { bg: "bg-rose-500/10", text: "text-rose-400", icon: "bg-rose-600", border: "border-rose-500/30" },
  slate: { bg: "bg-slate-500/10", text: "text-slate-400", icon: "bg-slate-600", border: "border-slate-500/30" },
};

export default function OnboardingTutorial({ storeName, onComplete }: OnboardingTutorialProps) {
  const [step, setStep] = useState(0);
  const current = STEPS[step];
  const colors = COLOR_MAP[current.color];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-lg">
        {/* Header */}
        <div className="text-center mb-6">
          <h1 className="text-xl font-black text-white tracking-tight mb-1">
            {storeName || "Market POS"} — Başlangıç Rehberi
          </h1>
          <p className="text-slate-500 text-xs">
            Adım {step + 1} / {STEPS.length}
          </p>
        </div>

        {/* Progress bar */}
        <div className="flex gap-1 mb-6">
          {STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-all ${
                i <= step ? "bg-emerald-500" : "bg-slate-700"
              }`}
            />
          ))}
        </div>

        {/* Content card */}
        <div className={`${colors.bg} border ${colors.border} rounded-2xl p-6`}>
          {/* Icon + Title */}
          <div className="flex items-center gap-4 mb-4">
            <div className={`w-12 h-12 ${colors.icon} rounded-xl flex items-center justify-center shrink-0 shadow-lg`}>
              <Icon className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-black text-white">{current.title}</h2>
              <p className="text-slate-400 text-sm mt-0.5">{current.description}</p>
            </div>
          </div>

          {/* Tips */}
          <div className="mt-4 space-y-2">
            {current.tips.map((tip, i) => (
              <div key={i} className="flex items-start gap-2.5">
                <span className={`${colors.text} text-xs mt-0.5`}>●</span>
                <p className="text-slate-300 text-sm">{tip}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Navigation */}
        <div className="flex items-center justify-between mt-6">
          <button
            onClick={() => setStep(s => s - 1)}
            disabled={step === 0}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-slate-800/60 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed border border-slate-700/50 rounded-xl text-slate-300 text-sm font-medium transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Geri
          </button>

          <button
            onClick={onComplete}
            className="text-slate-500 hover:text-slate-300 text-xs cursor-pointer transition-colors px-3 py-2"
          >
            Atla
          </button>

          <button
            onClick={() => isLast ? onComplete() : setStep(s => s + 1)}
            className={`flex items-center gap-1.5 px-4 py-2.5 ${
              isLast
                ? "bg-emerald-600 hover:bg-emerald-500 border-emerald-500/40"
                : "bg-indigo-600 hover:bg-indigo-500 border-indigo-500/40"
            } border rounded-xl text-white text-sm font-bold transition-all cursor-pointer`}
          >
            {isLast ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                Başla
              </>
            ) : (
              <>
                İleri
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>

      <p className="mt-8 text-slate-700 text-xs">Bu rehberi daha sonra Ayarlar'dan tekrar görüntüleyebilirsiniz.</p>
    </div>
  );
}
