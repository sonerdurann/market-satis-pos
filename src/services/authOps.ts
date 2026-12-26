/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

import type { User } from "../types";
import { hashPinSecure, isPbkdf2, verifyPin } from "../utils/hash";

export type AuthResult = { ok: true; user: User; upgradedPin?: string } | { ok: false; message: string };

export type PinLockout = { count: number; blockedUntil: number };

/** Pure PIN check + lockout accounting (caller persists lockout map). */
export async function attemptPinLogin(args: {
  userId: string;
  enteredPin: string;
  users: User[];
  lockouts: Map<string, PinLockout>;
  maxAttempts?: number;
  lockMs?: number;
}): Promise<{ result: AuthResult; lockouts: Map<string, PinLockout> }> {
  const maxAttempts = args.maxAttempts ?? 5;
  const lockMs = args.lockMs ?? 30_000;
  const lockouts = new Map(args.lockouts);
  const target = args.users.find(u => u.id === args.userId);
  if (!target || target.status !== "Aktif") {
    return { result: { ok: false, message: "Kullanıcı bulunamadı veya pasif." }, lockouts };
  }
  const attempt = lockouts.get(args.userId);
  if (attempt?.blockedUntil && attempt.blockedUntil > Date.now()) {
    const secs = Math.ceil((attempt.blockedUntil - Date.now()) / 1000);
    return { result: { ok: false, message: `Hesap kilitli. ${secs} saniye sonra tekrar deneyin.` }, lockouts };
  }

  const match = await verifyPin(args.enteredPin, target.pin);
  if (match) {
    lockouts.delete(args.userId);
    let upgradedPin: string | undefined;
    if (!isPbkdf2(target.pin)) {
      upgradedPin = await hashPinSecure(args.enteredPin);
    }
    const user = upgradedPin ? { ...target, pin: upgradedPin } : target;
    return { result: { ok: true, user, upgradedPin }, lockouts };
  }

  const nextCount = (attempt?.count ?? 0) + 1;
  const locked = nextCount >= maxAttempts;
  lockouts.set(args.userId, {
    count: nextCount,
    blockedUntil: locked ? Date.now() + lockMs : 0,
  });
  if (locked) {
    return { result: { ok: false, message: `${maxAttempts} hatalı deneme. Hesap ${Math.round(lockMs / 1000)} saniye kilitlendi.` }, lockouts };
  }
  return { result: { ok: false, message: `Hatalı şifre. Kalan deneme: ${maxAttempts - nextCount}` }, lockouts };
}
