/*
 * Kelime listesi eşleşmesi için metni sadeleştirir. Amaç gizlenmiş yazımları
 * ("a.m.k", "@mk", "s1kt1r", "siiiktir") yakalamaktır.
 *
 * Bilerek yapılmayanlar:
 * - "ı" → "i" dönüşümü YOK. Yapılırsa "sıkıcı", "sıktı" gibi masum kelimeler
 *   küfür kalıplarıyla çakışır. Diğer Türkçe harfler (ç ğ ö ş ü) sadeleştirilir.
 */

const LEET: Record<string, string> = {
  "@": "a",
  "4": "a",
  "0": "o",
  "1": "i",
  "!": "i",
  "3": "e",
  "€": "e",
  "$": "s",
  "5": "s",
  "7": "t",
};

const FOLD: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ö: "o",
  ş: "s",
  ü: "u",
  â: "a",
  î: "i",
  û: "u",
};

const LETTER = /[a-zçğıöşüâîû]/;

export type NormalizedToken = {
  /** Küçük harf, Türkçe harfler korunmuş (ör. "göt") */
  raw: string;
  /** Türkçe harfler sadeleştirilmiş, ı korunmuş (ör. "got") */
  folded: string;
  /** folded + tekrar eden harfler teke indirilmiş (ör. "siiiktir" → "siktir") */
  collapsed: string;
};

const foldChars = (s: string) => s.replace(/[çğöşüâîû]/g, (c) => FOLD[c] ?? c);

export const collapseRepeats = (s: string) => s.replace(/(.)\1+/g, "$1");

/**
 * Metni kelimelere böler. Tek harflik ardışık parçalar birleştirilir:
 * "a m k", "a.m.k", "s-i-k-t-i-r" → tek kelime.
 */
export function tokenize(input: string): NormalizedToken[] {
  const lower = input.normalize("NFKC").toLocaleLowerCase("tr");

  // 1) Boşluklara göre böl; harf içeren parçalarda leet karakterlerini harfe çevir.
  const chunks = lower.split(/\s+/).filter(Boolean);
  const pieces: string[] = [];
  for (const chunk of chunks) {
    const hasLetter = LETTER.test(chunk);
    const mapped = hasLetter ? [...chunk].map((c) => LEET[c] ?? c).join("") : chunk;
    // 2) Harf olmayan her şeyden böl ("a.m.k" → a, m, k)
    for (const p of mapped.split(/[^a-zçğıöşüâîû]+/)) {
      if (p) pieces.push(p);
    }
  }

  // 3) Ardışık tek harfleri birleştir
  const merged: string[] = [];
  let buffer = "";
  for (const p of pieces) {
    if (p.length === 1) {
      buffer += p;
      continue;
    }
    if (buffer) {
      merged.push(buffer);
      buffer = "";
    }
    merged.push(p);
  }
  if (buffer) merged.push(buffer);

  return merged.map((raw) => {
    const folded = foldChars(raw);
    return { raw, folded, collapsed: collapseRepeats(folded) };
  });
}

/** Kelimeleri tek satırda birleştirir (ifade kalıpları için). */
export function normalizedPhrase(input: string): string {
  return tokenize(input)
    .map((t) => t.folded)
    .join(" ");
}
