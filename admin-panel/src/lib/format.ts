const TZ = "Europe/Istanbul";

/** Firestore Timestamp, Date, ISO metni ya da milisaniye → Date */
export function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);
  if (typeof value === "string") {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const v = value as { toDate?: () => Date; _seconds?: number; seconds?: number };
  if (typeof v.toDate === "function") return v.toDate();
  const s = v._seconds ?? v.seconds;
  return typeof s === "number" ? new Date(s * 1000) : null;
}

export function formatDate(value: unknown, withTime = false): string {
  const d = toDate(value);
  if (!d) return "—";
  return d.toLocaleString("tr-TR", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

/** İstanbul saatine göre YYYY-MM-DD gün anahtarı */
export function dayKey(d: Date): string {
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}

export function shortDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("tr-TR", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
  });
}

/** 1.284 / 12,9 B / 4,2 Mn */
export function compact(n: number): string {
  return new Intl.NumberFormat("tr-TR", { notation: n >= 10000 ? "compact" : "standard" }).format(n);
}
