import { Timestamp, type DocumentSnapshot } from "firebase/firestore";

/*
 * Anket süresi. Paylaşımda iki alan tutulur; süresiz ankette ikisi de yoktur:
 *   poll_end_at       → bitiş zamanı (Timestamp), oylama bundan sonra kapanır
 *   poll_duration_ms  → seçilen süre; admin engellenen anketi sonradan yayınlarsa
 *                       bitiş zamanı onay anından yeniden hesaplanır
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Paylaşırken sunulan süreler. `null` = süresiz. */
export const POLL_DURATIONS: { label: string; ms: number | null }[] = [
  { label: "1 saat", ms: HOUR },
  { label: "6 saat", ms: 6 * HOUR },
  { label: "1 gün", ms: DAY },
  { label: "3 gün", ms: 3 * DAY },
  { label: "1 hafta", ms: 7 * DAY },
  { label: "Süresiz", ms: null },
];

export const DEFAULT_POLL_DURATION: number | null = DAY;

/** Belgeye yazılacak süre alanları. Süre, yazma anından başlar. */
export const pollEndFields = (durationMs?: number | null) =>
  durationMs
    ? { poll_duration_ms: durationMs, poll_end_at: Timestamp.fromMillis(Date.now() + durationMs) }
    : {};

/** Profil fotoğrafı olmayan kullanıcı oy veremez (bkz. utils/voteError.ts). */
export class ProfilePhotoRequiredError extends Error {
  constructor() {
    super("Oy verebilmek için önce profil bilgilerini ve fotoğrafını tamamlamalısın.");
    this.name = "ProfilePhotoRequiredError";
    Object.setPrototypeOf(this, ProfilePhotoRequiredError.prototype);
  }
}

/** Oy transaction'ı içinde, hiçbir şey yazılmadan önce çağrılır. */
export const assertHasProfilePhoto = (userSnap: DocumentSnapshot) => {
  const photo = userSnap.get("photo_url");
  if (typeof photo !== "string" || !photo.trim()) throw new ProfilePhotoRequiredError();
};

const endMillis = (post: any): number | null => post?.poll_end_at?.toMillis?.() ?? null;

export const isPollEnded = (post: any, now = Date.now()) => {
  const end = endMillis(post);
  return end !== null && end <= now;
};

/** "3 gün kaldı" gibi kalan süre; süresiz veya bitmiş ankette null. */
export const pollTimeLeft = (post: any, now = Date.now()): string | null => {
  const end = endMillis(post);
  if (end === null || end <= now) return null;
  const minutes = Math.max(1, Math.round((end - now) / 60000));
  if (minutes < 60) return `${minutes} dk kaldı`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} sa kaldı`;
  return `${Math.round(hours / 24)} gün kaldı`;
};
