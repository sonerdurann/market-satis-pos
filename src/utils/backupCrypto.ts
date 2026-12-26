/**
 * Encrypted backup helpers (AES-256-GCM + PBKDF2).
 * Format: { format: "mpos-backup-v1", salt, iv, ciphertext } — all base64.
 */

import { appPrompt } from "../ui/dialogs";

const FORMAT = "mpos-backup-v1";
const PBKDF2_ITERATIONS = 210_000;

function toB64(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}

function fromB64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function isEncryptedBackup(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as { format?: string };
    return parsed?.format === FORMAT;
  } catch {
    return false;
  }
}

export async function encryptBackupJson(plainJson: string, passphrase: string): Promise<string> {
  if (passphrase.length < 8) throw new Error("Parola en az 8 karakter olmalıdır.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plainJson)
  );
  return JSON.stringify({
    format: FORMAT,
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    ciphertext: toB64(new Uint8Array(cipherBuf)),
  });
}

export async function decryptBackupJson(encryptedRaw: string, passphrase: string): Promise<string> {
  const parsed = JSON.parse(encryptedRaw) as {
    format?: string;
    salt?: string;
    iv?: string;
    ciphertext?: string;
    iterations?: number;
  };
  if (parsed.format !== FORMAT || !parsed.salt || !parsed.iv || !parsed.ciphertext) {
    throw new Error("Geçersiz şifreli yedek formatı.");
  }
  const salt = fromB64(parsed.salt);
  const iv = fromB64(parsed.iv);
  const ciphertext = fromB64(parsed.ciphertext);
  const key = await deriveKey(passphrase, salt);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("Yedek açılamadı — parola hatalı veya dosya bozuk.");
  }
}

export async function promptBackupPassphrase(mode: "export" | "import"): Promise<string | null> {
  if (mode === "export") {
    return appPrompt({
      title: "Yedek Parolası",
      message: "Yedek dosyası bu parola ile şifrelenir. Parolayı unutursanız yedek açılamaz.",
      tone: "warning",
      inputLabel: "Parola",
      confirmInputLabel: "Parola (tekrar)",
      inputType: "password",
      minLength: 8,
      confirmLabel: "Şifrele ve İndir",
      placeholder: "En az 8 karakter",
    });
  }
  return appPrompt({
    title: "Yedek Parolası",
    message: "Şifreli yedeği açmak için parolayı girin.",
    tone: "warning",
    inputLabel: "Parola",
    inputType: "password",
    minLength: 1,
    confirmLabel: "Aç",
  });
}
