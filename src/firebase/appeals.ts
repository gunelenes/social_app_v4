import { collection, onSnapshot, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "./firebaseConfig";
import { discardUploads } from "./moderation";

/*
 * Engellenen içerik için "Bize Bildir" (itiraz) akışı. Sunucu tarafı: functions/src/appeals.ts
 *
 * - Ön kontrolde engellenen içerik hiç yazılmaz; uyarı ekranındaki "Bize Bildir" taslağı
 *   (`draft`) sunucuya gönderir. "Kapat" denirse yüklenen dosyalar hemen silinir.
 * - Sunucu tetikleyicisinin engellediği içerik `blocked_contents`'te bekler (sahibi okuyabilir).
 *   Uygulama bunu dinler ve aynı uyarıyı gösterir; karar `blockId` ile gönderilir.
 * Her içerik yalnızca bir kez bildirilebilir; sunucu ikinci denemeyi reddeder.
 */

export type AppealCollection = "posts" | "faculty_posts" | "comments";

/** Ön kontrolde engellenen içeriğin yayınlanabilir taslağı. */
export type AppealDraft = {
  collection: AppealCollection;
  /** Yorumda üst gönderi */
  postId?: string;
  /** Belgeye yazılacak alanlar (sunucu yalnızca izin verilenleri alır) */
  fields: Record<string, unknown>;
};

export type BlockedNotice = {
  /** Uyarıyı tekilleştirmek için */
  key: string;
  kind: "post" | "comment";
  /** Tetikleyicide engellendiyse blocked_contents kimliği */
  blockId?: string;
  /** Ön kontrolde engellendiyse yayınlanacak taslak */
  draft?: AppealDraft;
  /** "Kapat" denince silinecek yüklemeler (ön kontrol) */
  uploads?: string[];
};

const callResolve = httpsCallable<
  { action: "appeal" | "dismiss"; blockId?: string; draft?: AppealDraft; note?: string },
  { ok: boolean }
>(functions, "resolveBlockedContent");

/** "Bize Bildir". Zaten bildirildiyse de başarılı sayılır (tek seferlik hak kullanılmış). */
export async function appealBlocked(notice: BlockedNotice, note?: string) {
  try {
    await callResolve({
      action: "appeal",
      blockId: notice.blockId,
      draft: notice.blockId ? undefined : notice.draft,
      note: note?.trim() || undefined,
    });
  } catch (e: any) {
    if (e?.code === "functions/already-exists") return;
    throw e;
  }
}

/** "Kapat": içerik ve dosyaları hemen silinir. */
export async function dismissBlocked(notice: BlockedNotice) {
  if (notice.blockId) {
    await callResolve({ action: "dismiss", blockId: notice.blockId }).catch((e) =>
      console.warn("[appeal] engel kaydı silinemedi:", e?.code, e?.message)
    );
    return;
  }
  await discardUploads(notice.uploads ?? []);
}

/* ---------------- UYARI KUYRUĞU ---------------- */

type Listener = (notice: BlockedNotice) => void;
let listener: Listener | null = null;

/** BlockedNoticeHost kendini kaydeder. */
export function setBlockedNoticeListener(fn: Listener | null) {
  listener = fn;
}

/** Ekranlar engellenen paylaşım/yorum için uyarıyı bununla açar. */
export function showBlockedNotice(notice: BlockedNotice) {
  if (listener) listener(notice);
  else void dismissBlocked(notice);
}

/** Sunucunun engellediği ve kullanıcının henüz karar vermediği içerikler. */
export function subscribeMyBlockedContents(uid: string, callback: (items: BlockedNotice[]) => void) {
  const q = query(collection(db, "blocked_contents"), where("user_id", "==", uid));
  return onSnapshot(
    q,
    (snap) =>
      callback(
        snap.docs.map((d) => ({
          key: `block:${d.id}`,
          kind: d.data().type === "comment" ? "comment" : "post",
          blockId: d.id,
        }))
      ),
    (e) => console.warn("[appeal] engellenen içerikler dinlenemedi:", e?.code)
  );
}
