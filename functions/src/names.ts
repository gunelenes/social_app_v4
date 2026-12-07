/*
 * Ad soyad doğrulama ve kullanıcı adı üretimi (saf fonksiyonlar).
 * Kullanıcı adı serbest seçilmez; ad soyaddan türetilir: Enes Günel → enes.gunel.
 * Aynı isimdeki iki kişi aynı kullanıcı adını alır (benzersizlik aranmaz; kişiler uid ile ayrılır).
 * Uygulamadaki önizleme kopyası: src/utils/names.ts (ikisi aynı kalmalı).
 */

const TR_MAP: Record<string, string> = {
  ç: "c", ğ: "g", ı: "i", i: "i", ö: "o", ş: "s", ü: "u",
  â: "a", î: "i", û: "u",
};

/** Türkçe harfleri sadeleştirir ve küçük harfe çevirir: "Günel Işık" → "gunel isik". */
export function normalizeTr(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/[çğıiöşüâîû]/g, (ch) => TR_MAP[ch] ?? ch)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, ""); // kalan aksanlar (é → e)
}

const tokens = (s: string) => normalizeTr(s).split(/[^a-z]+/).filter(Boolean);

/** Yetki çağrıştıran veya resmi hesap izlenimi veren kelimeler (tam kelime eşleşmesi). */
export const RESERVED_WORDS = [
  "admin", "administrator", "yonetici", "yonetim", "moderator", "mod",
  "rektor", "rektorluk", "dekan", "dekanlik", "destek", "resmi", "official",
  "support", "sistem", "system", "hops", "universite", "fakulte",
];

const NAME_PART = /^\p{L}+(?:['’ -]\p{L}+)*$/u;

/** Ad veya soyadı tek tip yazar: "eNeS" → "Enes", "ali  can" → "Ali Can". */
export function formatNamePart(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr")
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase("tr"));
}

/** Geçerliyse null, değilse kullanıcıya gösterilecek Türkçe hata mesajı döner. */
export function validateName(first: string, last: string): string | null {
  const parts: [string, string][] = [
    ["Ad", typeof first === "string" ? first.trim().replace(/\s+/g, " ") : ""],
    ["Soyad", typeof last === "string" ? last.trim().replace(/\s+/g, " ") : ""],
  ];

  for (const [label, value] of parts) {
    if (value.length < 2) return `${label} en az 2 harf olmalı.`;
    if (value.length > 30) return `${label} en fazla 30 karakter olabilir.`;
    if (/\d/.test(value)) return `${label} rakam içeremez.`;
    if (!NAME_PART.test(value)) return `${label} yalnızca harf, boşluk, kesme işareti ve tire içerebilir.`;
    const letters = normalizeTr(value).replace(/[^a-z]/g, "");
    if (letters.length < 2) return `${label} en az 2 harf olmalı.`;
    if (/^(.)\1+$/.test(letters)) return `${label} gerçek bir isim gibi görünmüyor.`;
  }

  const all = tokens(`${first} ${last}`);
  if (all.some((t) => RESERVED_WORDS.includes(t))) {
    return "Bu isim resmi bir hesap izlenimi veriyor; lütfen kendi adını ve soyadını yaz.";
  }
  return null;
}

const HANDLE_MAX = 24;

/** Kullanıcı adı: "Ahmet Can" + "Yılmaz" → "ahmet.can.yilmaz" (en fazla 24 karakter, [a-z.]). */
export function handleBase(first: string, last: string): string {
  const parts = [...tokens(first), ...tokens(last)];
  let out = "";
  for (const p of parts) {
    const next = out ? `${out}.${p}` : p;
    if (next.length > HANDLE_MAX) break;
    out = next;
  }
  // İlk parça bile sığmıyorsa kes
  return out || parts.join(".").slice(0, HANDLE_MAX).replace(/\.+$/, "");
}

export type EmailNameMatch = "match" | "mismatch" | "unknown";

/**
 * E-postanın @ öncesi ile ad soyad uyuşuyor mu?
 * - "unknown": @ öncesi çoğunlukla rakam (okul numarası) → karşılaştırılamaz
 * - "match": ad ve soyad (ya da baş harf + soyad / ad + soyad baş harfi) e-postada geçiyor
 * - "mismatch": diğer durumlar (isim yine kabul edilir, admin incelemesine düşer)
 */
export function emailNameMatch(localPart: string, first: string, last: string): EmailNameMatch {
  const raw = (localPart ?? "").toLowerCase();
  const digits = raw.replace(/\D/g, "").length;
  const letters = normalizeTr(raw).replace(/[^a-z]/g, "");
  if (letters.length < 2 || digits >= letters.length) return "unknown";

  const f = tokens(first);
  const l = tokens(last);
  if (f.length === 0 || l.length === 0) return "mismatch";

  const hasFirst = f.some((t) => letters.includes(t));
  const hasLast = l.some((t) => letters.includes(t));
  if (hasFirst && hasLast) return "match";

  const initials = f.map((t) => t[0]).join("");
  if (l.some((t) => letters.includes(initials + t) || letters.includes(f[0][0] + t))) return "match";
  if (f.some((t) => letters.includes(t + l[0][0]))) return "match";
  return "mismatch";
}
