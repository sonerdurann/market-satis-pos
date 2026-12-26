/**
 * @license
 * SPDX-License-Identifier: LicenseRef-Apache-2.0-with-Commons-Clause
 */

/**
 * Türkçe'ye duyarlı küçük harfe çevirme.
 * JS'in varsayılan toLowerCase() fonksiyonu "İ" harfini "i̇" (i + ayrık nokta,
 * U+0069 U+0307) yapar; bu yüzden "İÇİM" içeren ürünler "içim" aramasıyla
 * eşleşmez. toLocaleLowerCase("tr-TR") ise İ→i ve I→ı dönüşümünü doğru yapar.
 */
export function trLower(s: string | null | undefined): string {
  return (s ?? "").toLocaleLowerCase("tr-TR");
}

/**
 * Türkçe alfabesine göre sıralama için Intl.Collator örneği.
 * Varsayılan Array.sort() Unicode kod noktasına göre çalışır; Ç, Ğ, İ, Ö, Ş, Ü
 * harfleri yanlış sıralanır. Bu collator tr-TR locale'ini kullanarak doğru sıralar.
 *
 * Kullanım: array.sort((a, b) => trCompare(a.name, b.name))
 */
export const trCollator = new Intl.Collator("tr-TR", { sensitivity: "base" });
export const trCompare = trCollator.compare.bind(trCollator);

/** Türkçe'ye duyarlı, büyük/küçük harf bağımsız "içeriyor mu" kontrolü. */
export function trIncludes(haystack: string, needle: string): boolean {
  return trLower(haystack).includes(trLower(needle));
}

/** Türkçe'ye duyarlı eşitlik kontrolü (büyük/küçük harf bağımsız). */
export function trEquals(a: string, b: string): boolean {
  return trLower(a) === trLower(b);
}
