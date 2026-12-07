/*
 * İsim ekranındaki önizleme için küçük kopya. Asıl doğrulama ve üretim sunucuda:
 * functions/src/names.ts (normalizeTr / formatNamePart / handleBase). İkisi aynı kalmalı.
 */

const TR_MAP: Record<string, string> = {
  ç: "c", ğ: "g", ı: "i", i: "i", ö: "o", ş: "s", ü: "u",
  â: "a", î: "i", û: "u",
};

export function normalizeTr(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/[çğıiöşüâîû]/g, (ch) => TR_MAP[ch] ?? ch)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

const tokens = (s: string) => normalizeTr(s).split(/[^a-z]+/).filter(Boolean);

export function formatNamePart(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr")
    .replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase("tr"));
}

const HANDLE_MAX = 24;

export function handleBase(first: string, last: string): string {
  const parts = [...tokens(first), ...tokens(last)];
  let out = "";
  for (const p of parts) {
    const next = out ? `${out}.${p}` : p;
    if (next.length > HANDLE_MAX) break;
    out = next;
  }
  return out || parts.join(".").slice(0, HANDLE_MAX).replace(/\.+$/, "");
}
