/**
 * PIN hashing.
 * - New / upgraded pins: PBKDF2-SHA256 (210k) with random salt
 * - Legacy djb2 ("h…") still verifies until the user logs in once (then upgraded)
 * - Plaintext pins must never be stored; boot migrates them to PBKDF2
 */

export function isPbkdf2(pin: string): boolean {
  return pin.startsWith("pbkdf2$");
}

export function isLegacyDjb2(pin: string): boolean {
  return pin.startsWith("h") && !isPbkdf2(pin);
}

export function isHashed(pin: string): boolean {
  return isPbkdf2(pin) || isLegacyDjb2(pin);
}

/** @deprecated Only used to verify legacy records — never write new djb2 hashes. */
export function hashPin(pin: string): string {
  let h = 5381;
  for (let i = 0; i < pin.length; i++) {
    h = ((h << 5) + h) + pin.charCodeAt(i);
    h = h & 0x7fffffff;
  }
  return "h" + h.toString(36);
}

const PBKDF2_ITERATIONS = 210_000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}

async function derivePin(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, material, 256);
  return new Uint8Array(bits);
}

/** New PIN records are salted and deliberately expensive to verify. */
export async function hashPinSecure(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await derivePin(pin, salt);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(derived)}`;
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  if (isPbkdf2(stored)) {
    const [scheme, iterationText, saltText, expectedText] = stored.split("$");
    if (scheme !== "pbkdf2" || Number(iterationText) !== PBKDF2_ITERATIONS || !saltText || !expectedText) return false;
    try {
      const actual = await derivePin(pin, fromBase64(saltText));
      const expected = fromBase64(expectedText);
      if (actual.length !== expected.length) return false;
      let difference = 0;
      for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
      return difference === 0;
    } catch {
      return false;
    }
  }
  // Legacy djb2 — accepted only so existing tills can upgrade on next login
  if (isLegacyDjb2(stored)) return stored === hashPin(pin);
  return false;
}
