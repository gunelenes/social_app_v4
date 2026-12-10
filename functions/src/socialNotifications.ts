import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import {
  onDocumentCreated,
  onDocumentUpdatedWithAuthContext,
  onDocumentWritten,
  type Change,
  type DocumentSnapshot,
  type FirestoreEvent,
} from "firebase-functions/v2/firestore";
import {
  deadTokens,
  isExpoToken,
  sendExpoPush,
  truncate,
  type PushMessage,
} from "./notifications.js";

/*
 * Sosyal bildirimler: gönderiye (posts / faculty_posts) yorum yapılınca veya
 * ankete oy verilince gönderi sahibine Expo push gönderilir.
 *
 * Bildirim GİTMEZ: kendi gönderisine etkileşim, iki yönlü engel (blocks), sahibi
 * etkileşen kişiyi sessize aldıysa (users/{owner}/muted_users/{actor}), gönderi
 * incelemedeyse (moderation.status = "pending"), sahibi ilgili bildirimi
 * Ayarlar'dan kapattıysa (users/{owner}/private/push → notification_prefs).
 *
 * Yorumlar: bildirim, otomatik moderasyon yorumu görünür yaptığında gider
 * (allowed / sensitive / approved). Böylece engellenen bir yorumun metni bildirimde
 * görünmez, admin onayından sonra da bildirim bir kez gider.
 *
 * Spam önlemi (notification_throttle, yalnızca Admin SDK):
 *   - Aynı kişinin aynı gönderiye yorumları: en fazla 10 dakikada bir bildirim.
 *   - Anket: ilk oy hemen, sonrası gönderi başına saatte en fazla bir özet.
 *   - Alıcı başına toplam sosyal bildirim: saatte en fazla 20.
 * Throttle belgelerinde expires_at alanı var; Console'da TTL politikası açılırsa
 * eski belgeler otomatik silinir.
 */

export const COMMENT_WINDOW_MS = 10 * 60 * 1000;
export const POLL_WINDOW_MS = 60 * 60 * 1000;
export const GLOBAL_WINDOW_MS = 60 * 60 * 1000;
export const GLOBAL_MAX = 20;

export type SocialKind = "comment" | "poll_vote";
export type PostCollection = "posts" | "faculty_posts";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/* ---------------- SAF YARDIMCILAR (test edilir) ---------------- */

const VISIBLE_STATUSES = ["allowed", "sensitive", "approved"];

/** Yorum başkalarına görünüyor mu? (moderasyon kararı yazılmış ve gizli değil) */
export const isVisibleComment = (d: Record<string, any> | undefined): boolean =>
  !!d && VISIBLE_STATUSES.includes(d.moderation?.status);

/** Yorum bu yazımla görünür hale geldiyse true (ilk karar veya admin onayı). */
export const becameVisible = (
  before: Record<string, any> | undefined,
  after: Record<string, any> | undefined
): boolean => !isVisibleComment(before) && isVisibleComment(after);

/** voted_user_ids dizisine bu yazımla eklenen kullanıcılar (oy değiştirme sayılmaz). */
export function newVoterIds(before: unknown, after: unknown): string[] {
  const ids = (v: unknown) =>
    Array.isArray(v) ? v.map((x: any) => str(x?.user_id)).filter(Boolean) : [];
  const prev = new Set(ids(before));
  return [...new Set(ids(after))].filter((id) => !prev.has(id));
}

/** Ayarlar'daki anahtarlar; alan yoksa bildirim açık sayılır. */
export function wantsNotification(prefs: unknown, kind: SocialKind): boolean {
  const p = (prefs ?? {}) as Record<string, unknown>;
  return (kind === "comment" ? p.comments : p.polls) !== false;
}

export type KeyState = { last_sent_ms?: number; pending?: number };
export type GlobalState = { window_start_ms?: number; count?: number };

/**
 * Gönderi bazlı sınır. Pencere içinde gelen etkileşimler `pending` olarak birikir;
 * pencere dolunca gönderilen bildirim bunları da sayar (count).
 */
export function decideKey(prev: KeyState | undefined, now: number, windowMs: number) {
  const pending = (prev?.pending ?? 0) + 1;
  const send = !prev?.last_sent_ms || now - prev.last_sent_ms >= windowMs;
  return { send, count: pending };
}

/** Alıcı başına saatlik toplam sınır. */
export function decideGlobal(prev: GlobalState | undefined, now: number) {
  const fresh = !prev?.window_start_ms || now - prev.window_start_ms >= GLOBAL_WINDOW_MS;
  const windowStart = fresh ? now : prev!.window_start_ms!;
  const count = fresh ? 0 : prev?.count ?? 0;
  return { allow: count < GLOBAL_MAX, windowStart, count };
}

export function buildSocialMessages(
  tokens: string[],
  p: {
    kind: SocialKind;
    collection: PostCollection;
    postId: string;
    actorName: string;
    text?: string;
    /** Hassas yorum: metin bildirimde gösterilmez. */
    hideText?: boolean;
    /** Bu bildirimin kapsadığı etkileşim sayısı (özet). */
    count?: number;
  }
): PushMessage[] {
  const who = p.actorName ? `@${p.actorName}` : "Biri";
  const extra = Math.max(0, (p.count ?? 1) - 1);
  let title: string;
  let body: string;

  if (p.kind === "comment") {
    title = "Yeni yorum";
    const snippet = p.hideText ? "" : truncate(p.text ?? "", 80);
    body = extra > 0
      ? `${who} gönderine ${extra + 1} yorum yaptı`
      : snippet
        ? `${who} gönderine yorum yaptı: ${snippet}`
        : `${who} gönderine yorum yaptı`;
  } else {
    title = "Anketine oy geldi";
    body = extra > 0
      ? `${who} ve ${extra} kişi daha anketine oy verdi`
      : `${who} anketine oy verdi`;
  }

  return tokens.filter(isExpoToken).map((to) => ({
    to,
    title,
    body,
    sound: "default",
    channelId: "social",
    data: { type: p.kind, collection: p.collection, postId: p.postId },
  }));
}

/* ---------------- GÖNDERİM ---------------- */

const throttleTtl = (now: number) => Timestamp.fromMillis(now + 2 * 24 * 60 * 60 * 1000);

/** Spam sınırlarını transaction içinde uygular; gönderilecekse kapsanan etkileşim sayısını döner. */
async function consumeThrottle(opts: {
  ownerId: string;
  postId: string;
  actorId: string;
  kind: SocialKind;
}): Promise<number | null> {
  const db = getFirestore();
  const keyId =
    opts.kind === "comment"
      ? `${opts.ownerId}_${opts.postId}_comment_${opts.actorId}`
      : `${opts.ownerId}_${opts.postId}_poll`;
  const windowMs = opts.kind === "comment" ? COMMENT_WINDOW_MS : POLL_WINDOW_MS;
  const keyRef = db.doc(`notification_throttle/${keyId}`);
  const globalRef = db.doc(`notification_throttle/${opts.ownerId}_global`);

  return db.runTransaction(async (tx) => {
    const [keySnap, globalSnap] = await Promise.all([tx.get(keyRef), tx.get(globalRef)]);
    const now = Date.now();
    const key = decideKey(keySnap.data() as KeyState | undefined, now, windowMs);
    const global = decideGlobal(globalSnap.data() as GlobalState | undefined, now);

    if (!key.send || !global.allow) {
      // Gönderilmedi: etkileşim birikir, bir sonraki bildirim (özet) onu da sayar.
      tx.set(keyRef, { pending: key.count, expires_at: throttleTtl(now) }, { merge: true });
      return null;
    }

    tx.set(keyRef, { last_sent_ms: now, pending: 0, expires_at: throttleTtl(now) }, { merge: true });
    tx.set(globalRef, {
      window_start_ms: global.windowStart,
      count: global.count + 1,
      expires_at: throttleTtl(now),
    });
    return key.count;
  });
}

export async function notifyPostOwner(opts: {
  kind: SocialKind;
  collection: PostCollection;
  postId: string;
  actorId: string;
  text?: string;
  hideText?: boolean;
}) {
  const { kind, collection, postId, actorId } = opts;
  if (!actorId) return;
  const db = getFirestore();

  const postSnap = await db.doc(`${collection}/${postId}`).get();
  if (!postSnap.exists) return;
  const ownerId = str(postSnap.get("user_id"));
  if (!ownerId || ownerId === actorId) return; // kendi gönderisi
  if (postSnap.get("moderation.status") === "pending") return; // incelemedeki gönderi

  const [b1, b2, muted, pushSnap] = await Promise.all([
    db.doc(`blocks/${actorId}_${ownerId}`).get(),
    db.doc(`blocks/${ownerId}_${actorId}`).get(),
    db.doc(`users/${ownerId}/muted_users/${actorId}`).get(),
    db.doc(`users/${ownerId}/private/push`).get(),
  ]);
  if (b1.exists || b2.exists || muted.exists) return;
  if (!wantsNotification(pushSnap.get("notification_prefs"), kind)) return;

  const tokens: string[] = (pushSnap.get("expoPushTokens") ?? []).filter(isExpoToken);
  if (tokens.length === 0) return;

  const count = await consumeThrottle({ ownerId, postId, actorId, kind });
  if (count === null) return;

  const actorSnap = await db.doc(`users/${actorId}`).get();
  const messages = buildSocialMessages(tokens, {
    kind,
    collection,
    postId,
    actorName: str(actorSnap.get("username")),
    text: opts.text,
    hideText: opts.hideText,
    count,
  });

  try {
    const tickets = await sendExpoPush(messages);
    const dead = deadTokens(messages, tickets);
    if (dead.length > 0) {
      await pushSnap.ref.update({ expoPushTokens: FieldValue.arrayRemove(...dead) });
    }
  } catch (e) {
    logger.error("Sosyal push gönderilemedi", { kind, collection, postId, error: String(e) });
  }
}

/* ---------------- TETİKLEYİCİLER ---------------- */

async function onCommentWritten(
  collection: PostCollection,
  event: FirestoreEvent<Change<DocumentSnapshot> | undefined, { postId: string; commentId: string }>
) {
  const before = event.data?.before;
  const after = event.data?.after;
  if (!after?.exists) return;
  const a = after.data()!;
  if (!becameVisible(before?.exists ? before.data() : undefined, a)) return;
  await notifyPostOwner({
    kind: "comment",
    collection,
    postId: event.params.postId,
    actorId: str(a.user_id),
    text: str(a.text),
    hideText: a.moderation?.status === "sensitive",
  });
}

export const notifyPostComment = onDocumentWritten(
  "posts/{postId}/comments/{commentId}",
  (event) => onCommentWritten("posts", event)
);

/**
 * Fakülte yorumları: uygulamada henüz yazma yolu ve moderasyon tetikleyicisi yok.
 * moderation alanı yazılmadıkça yorum "görünür" sayılmaz, yani bildirim gitmez;
 * fakülte yorumu eklenirken moderateComment'in bu yolu da kapsaması gerekir.
 */
export const notifyFacultyPostComment = onDocumentWritten(
  "faculty_posts/{postId}/comments/{commentId}",
  (event) => onCommentWritten("faculty_posts", event)
);

/**
 * posts anketi: oy, gönderideki voted_user_ids dizisinde tutulur. Kural diziyi herkesin
 * yazmasına izin verdiği için yalnızca yazan kişinin (authId) kendi eklenmesi oy sayılır.
 */
export const notifyPostPollVote = onDocumentUpdatedWithAuthContext("posts/{postId}", async (event) => {
  const change = event.data;
  if (!change) return;
  const after = change.after.data();
  if (after.type !== "poll") return;
  const added = newVoterIds(change.before.data().voted_user_ids, after.voted_user_ids);
  if (added.length === 0) return;

  const actorId = event.authId;
  if (!actorId || !added.includes(actorId)) {
    logger.warn("Anket oyu yazan kişiyle eşleşmedi", { postId: event.params.postId, added });
    return;
  }
  await notifyPostOwner({
    kind: "poll_vote",
    collection: "posts",
    postId: event.params.postId,
    actorId,
  });
});

/** faculty_posts anketi: oy belgesinin id'si oy verenin uid'si (kural garanti eder). */
export const notifyFacultyPollVote = onDocumentCreated(
  "faculty_posts/{postId}/votes/{voterId}",
  async (event) => {
    await notifyPostOwner({
      kind: "poll_vote",
      collection: "faculty_posts",
      postId: event.params.postId,
      actorId: event.params.voterId,
    });
  }
);
