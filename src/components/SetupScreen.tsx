import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";

interface SetupScreenProps {
  onCreateAdministrator: (username: string, fullName: string, pin: string) => Promise<boolean>;
}

export default function SetupScreen({ onCreateAdministrator }: SetupScreenProps) {
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!/^[a-z0-9._-]{3,32}$/i.test(username.trim())) return setError("Kullanıcı adı 3–32 karakter olmalıdır.");
    if (fullName.trim().length < 2) return setError("Ad soyad girin.");
    if (!/^\d{4,12}$/.test(pin)) return setError("PIN 4–12 haneli olmalıdır.");
    if (pin !== confirmPin) return setError("PIN alanları eşleşmiyor.");
    setSaving(true);
    const ok = await onCreateAdministrator(username.trim(), fullName.trim(), pin);
    setSaving(false);
    if (!ok) setError("Yönetici hesabı oluşturulamadı. Lütfen tekrar deneyin.");
  };

  return <main className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
    <form onSubmit={submit} className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl">
      <div className="text-center space-y-2"><ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto" /><h1 className="text-xl font-black">İlk Kurulum</h1><p className="text-sm text-slate-400">İlk yönetici hesabını oluşturun. Ortak varsayılan şifre kullanılmaz.</p></div>
      <label className="block text-sm">Kullanıcı adı<input required value={username} onChange={e => setUsername(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-800 border border-slate-600 p-2" /></label>
      <label className="block text-sm">Ad soyad<input required value={fullName} onChange={e => setFullName(e.target.value)} className="mt-1 w-full rounded-lg bg-slate-800 border border-slate-600 p-2" /></label>
      <label className="block text-sm">PIN<input required inputMode="numeric" type="password" maxLength={12} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ""))} className="mt-1 w-full rounded-lg bg-slate-800 border border-slate-600 p-2" /></label>
      <label className="block text-sm">PIN tekrar<input required inputMode="numeric" type="password" maxLength={12} value={confirmPin} onChange={e => setConfirmPin(e.target.value.replace(/\D/g, ""))} className="mt-1 w-full rounded-lg bg-slate-800 border border-slate-600 p-2" /></label>
      {error && <p role="alert" className="text-sm text-rose-400">{error}</p>}
      <button disabled={saving} className="w-full rounded-lg bg-emerald-600 py-2.5 font-bold disabled:opacity-50">{saving ? "Kaydediliyor…" : "Yönetici hesabını oluştur"}</button>
    </form>
  </main>;
}
