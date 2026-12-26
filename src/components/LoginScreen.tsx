/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import React, { useState, useRef, useEffect } from "react";
import { User } from "../types";
import { Shield, Delete, Eye, EyeOff } from "lucide-react";

interface LoginScreenProps {
  users: User[];
  storeName: string;
  onLogin: (userId: string, pin: string) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export default function LoginScreen({ users, storeName, onLogin }: LoginScreenProps) {
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [shake, setShake] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeUsers = users.filter(u => u.status === "Aktif");

  useEffect(() => {
    if (selectedUser && inputRef.current) {
      inputRef.current.focus();
    }
  }, [selectedUser]);

  const handleSelectUser = (user: User) => {
    setSelectedUser(user);
    setPin("");
    setError("");
  };

  const handlePinKey = (digit: string) => {
    if (pin.length >= 12) return;
    const newPin = pin + digit;
    setPin(newPin);
    setError("");
  };

  const handleDelete = () => {
    setPin(p => p.slice(0, -1));
    setError("");
  };

  const handleSubmit = async () => {
    if (!selectedUser || !pin) return;
    const result = await onLogin(selectedUser.id, pin);
    if (result.ok === true) return;
    setError(result.message);
    setPin("");
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  const handleBack = () => {
    setSelectedUser(null);
    setPin("");
    setError("");
  };

  const DIGITS = ["1","2","3","4","5","6","7","8","9","0"];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex flex-col items-center justify-center p-6">
      {/* Logo / başlık */}
      <div className="mb-8 text-center">
        <div className="w-16 h-16 bg-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-emerald-900/40">
          <Shield className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-2xl font-black text-white tracking-tight">{storeName || "Market POS"}</h1>
        <p className="text-slate-400 text-sm mt-1">Kullanıcı seçin ve şifrenizi girin</p>
      </div>

      {!selectedUser ? (
        /* Kullanıcı seçim ekranı */
        <div className="w-full max-w-md">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3 text-center">
            Hesabınızı Seçin
          </p>
          <div className="grid grid-cols-1 gap-2">
            {activeUsers.map(user => (
              <button
                key={user.id}
                onClick={() => handleSelectUser(user)}
                className="flex items-center gap-4 bg-slate-800/60 hover:bg-slate-700/80 border border-slate-700/50 hover:border-emerald-500/40 rounded-2xl px-5 py-4 text-left transition-all cursor-pointer group"
              >
                <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center text-white font-black text-base shrink-0 shadow-md">
                  {user.fullName.substring(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white font-bold text-sm truncate">{user.fullName}</p>
                  <p className="text-slate-400 text-xs mt-0.5 uppercase tracking-wider">{user.role}</p>
                </div>
                <div className="text-slate-600 group-hover:text-emerald-400 transition-colors text-lg">›</div>
              </button>
            ))}
          </div>
          {activeUsers.length === 0 && (
            <p className="text-center text-slate-500 text-sm mt-4">Aktif kullanıcı bulunamadı.</p>
          )}
        </div>
      ) : (
        /* PIN giriş ekranı */
        <div className={`w-full max-w-xs ${shake ? "animate-[shake_0.4s_ease-in-out]" : ""}`}>
          {/* Seçili kullanıcı */}
          <div className="flex items-center gap-3 bg-slate-800/60 border border-slate-700/50 rounded-2xl px-4 py-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 flex items-center justify-center text-white font-black text-sm shrink-0">
              {selectedUser.fullName.substring(0, 2).toUpperCase()}
            </div>
            <div className="flex-1">
              <p className="text-white font-bold text-sm">{selectedUser.fullName}</p>
              <p className="text-slate-400 text-xs uppercase tracking-wider">{selectedUser.role}</p>
            </div>
            <button
              onClick={handleBack}
              className="text-slate-500 hover:text-white text-xs cursor-pointer transition-colors px-2 py-1 rounded-lg hover:bg-slate-700"
            >
              Değiştir
            </button>
          </div>

          {/* PIN göstergesi */}
          <div className="relative mb-2">
            <input
              ref={inputRef}
              type={showPin ? "text" : "password"}
              value={pin}
              onChange={e => { setPin(e.target.value.replace(/\D/g, "")); setError(""); }}
              maxLength={12}
              onKeyDown={e => { if (e.key === "Enter") handleSubmit(); }}
              placeholder="Şifre"
              className={`w-full bg-slate-800/60 border ${error ? "border-rose-500" : "border-slate-700"} rounded-2xl px-4 py-3.5 text-white text-center text-xl font-bold tracking-[0.3em] placeholder:text-slate-600 placeholder:text-sm placeholder:tracking-normal focus:outline-none focus:border-emerald-500 transition-colors`}
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShowPin(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
            >
              {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p className="text-rose-400 text-xs text-center mb-3 font-medium">{error}</p>
          )}

          {/* Sayısal tuş takımı */}
          <div className="grid grid-cols-3 gap-2 mt-4">
            {DIGITS.slice(0, 9).map(d => (
              <button
                key={d}
                onClick={() => handlePinKey(d)}
                className="bg-slate-700/60 hover:bg-slate-600/80 active:bg-slate-500 border border-slate-600/40 rounded-xl py-3.5 text-white font-bold text-lg transition-all cursor-pointer select-none"
              >
                {d}
              </button>
            ))}
            {/* Alt satır: sil | 0 | giriş */}
            <button
              onClick={handleDelete}
              className="bg-slate-700/40 hover:bg-rose-900/40 active:bg-rose-800/50 border border-slate-600/40 rounded-xl py-3.5 flex items-center justify-center transition-all cursor-pointer"
            >
              <Delete className="w-5 h-5 text-slate-400" />
            </button>
            <button
              onClick={() => handlePinKey("0")}
              className="bg-slate-700/60 hover:bg-slate-600/80 active:bg-slate-500 border border-slate-600/40 rounded-xl py-3.5 text-white font-bold text-lg transition-all cursor-pointer select-none"
            >
              0
            </button>
            <button
              onClick={handleSubmit}
              disabled={!pin}
              className="bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-500/40 rounded-xl py-3.5 text-white font-black text-sm transition-all cursor-pointer"
            >
              Giriş
            </button>
          </div>
        </div>
      )}

      <p className="mt-10 text-slate-700 text-xs">Market POS · Çevrimdışı Sistem</p>
    </div>
  );
}
