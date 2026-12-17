import { createHash } from "node:crypto";
import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { GEMINI_API_KEY, GEMINI_MODEL } from "./config.js";
import { contentHash, moderate } from "./moderation/moderate.js";
import { storageRefFromUrl, type StorageRef } from "./moderation/paths.js";
import { deadTokens, isExpoToken, sendExpoPush, type PushMessage } from "./notifications.js";
import { isOwnedFile } from "./postCleanup.js";

/*
 * Engellenen içerik için itiraz ("Bize Bildir") akışı.
 *
 * - Ön kontrolde (callable moderateContent) engellenen içerik hiç yazılmaz. Kullanıcı
 *   "Bize Bildir" derse uygulama taslağı `resolveBlockedContent` ile gönderir; içerik
 *   burada yeniden denetlenir (önbellekten) ve gerçekten `block` ise itiraz açılır.
 * - Tetikleyicide (triggers.ts) engellenen içerik silinmeden önce `blocked_contents`'e
 *   kopyalanır, dosyaları silinmez. Kullanıcı "Bize Bildir" derse kayıt itiraza dönüşür,
 *   "Kapat" derse kayıt ve dosyalar hemen silinir.
 * - İtirazlar `moderation_appeals`'ta durur. Admin paneli "Onayla ve Yayınla" ile içeriği
 *   yazar ve status'u "approved" yapar; "Engeli Koru" ile itirazı siler. Silinen itirazın
 *   dosyaları ve kullanıcı bildirimi `onAppealWritten` ile hallolur.
 * - Tek seferlik: itiraz kimliği engel kaydına (veya kullanıcı + içerik özetine) bağlıdır,
 *   `create()` ikinci denemede başarısız olur.
 */

export type AppealCollection = "posts" | "faculty_posts" | "comments";
export const APPEAL_COLLECTIONS: AppealCollection[] = ["posts", "faculty_posts", "comments"];

const MAX_TEXT = 5000;
const MAX_NOTE = 500;
const MAX_POLL = 10;
const MAX_POLL_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Tetikleyicide engellenen içeriğin kayıt kimliği; itiraz da aynı kimliği alır. */
export function blockIdFor(collection: AppealCollection, postId: string, commentId?: string) {
  return collection === "comments" ? `comments_${postId}_${commentId}` : `${collection}_${postId}`;
}

/** Ön kontrolde engellenen taslağın itiraz kimliği (aynı içerik ikinci kez bildirilemez). */
export function precheckAppealId(
  uid: string,
  collection: AppealCollection,
  postId: string,
  texts: string[],
  imageUrls: string[]
) {
  return "pre_" + sha256([uid, collection, postId, contentHash(texts, imageUrls)].join("\n"));
}

export const appealTypeOf = (c: AppealCollection): "post" | "comment" =>
  c === "comments" ? "comment" : "post";

/** Yayınlanacak belgenin metinleri (moderasyonla aynı sırada). */
export function payloadTexts(payload: Record<string, any>): string[] {
  const poll = Array.isArray(payload.poll_options) ? payload.poll_options : [];
  return [str(payload.text), ...poll.map((o: any) => str(o?.text))];
}

/** Paylaşımın dosya adresleri (görsel + ek dosya). */
export const payloadFiles = (payload: Record<string, any>) =>
  [payload.image_url, payload.file_url].map(str).filter(Boolean);

/**
 * İstemcinin gönderdiği taslaktan yalnızca izin verilen alanları alır.
 * Kimlik, sayaç ve tarih alanları sunucuda eklenir. Geçersizse HttpsError fırlatır.
 */
export function sanitizeDraft(
  collection: AppealCollection,
  fields: unknown
): Record<string, unknown> {
  const f = (fields && typeof fields === "object" ? fields : {}) as Record<string, unknown>;
  const text = str(f.text);
  if (text.length > MAX_TEXT) throw new HttpsError("invalid-argument", "Metin çok uzun.");

  if (collection === "comments") {
    if (!text.trim()) throw new HttpsError("invalid-argument", "Yorum boş olamaz.");
    return { text };
  }

  const type = str(f.type);
  if (!["text", "note", "image", "file", "poll"].includes(type)) {
    throw new HttpsError("invalid-argument", "Paylaşım türü geçersiz.");
  }
  const rawPoll = Array.isArray(f.poll_options) ? f.poll_options : [];
  if (rawPoll.length > MAX_POLL) throw new HttpsError("invalid-argument", "Çok fazla seçenek.");
  const pollTexts = rawPoll.map((o: any) => str(o?.text).slice(0, 200));

  const out: Record<string, unknown> = {
    type,
    text,
    image_url: str(f.image_url),
    file_url: str(f.file_url),
    file_name: str(f.file_name).slice(0, 200),
  };
  if (collection === "posts") {
    out.file_type = str(f.file_type).slice(0, 100);
    out.poll_options = pollTexts.map((t, i) => ({ id: String(i), text: t, votes: 0 }));
  } else {
    out.faculty = str(f.faculty).slice(0, 200);
    if (!out.faculty) throw new HttpsError("invalid-argument", "Fakülte eksik.");
    if (pollTexts.length > 0) out.poll_options = pollTexts.map((t) => ({ text: t, votes: 0 }));
  }
  // Anket süresi; bitiş zamanını admin paneli onay anından hesaplar (approveAppeal).
  const duration = f.poll_duration_ms;
  if (type === "poll" && typeof duration === "number" && duration > 0) {
    out.poll_duration_ms = Math.min(duration, MAX_POLL_DURATION_MS);
  }
  return out;
}

const emailDomain = (email?: string | null) => {
  const at = (email ?? "").lastIndexOf("@");
  return at === -1 ? "" : (email as string).slice(at + 1).trim().toLowerCase();
};

async function deleteOwnedFiles(collection: AppealCollection, ownerId: string, urls: string[]) {
  if (collection === "comments") return;
  const bucket = getStorage().bucket().name;
  const refs = urls
    .map(storageRefFromUrl)
    .filter((r): r is StorageRef => isOwnedFile(r, collection, ownerId, bucket));
  await Promise.all(
    refs.map(async (r) => {
      try {
        await getStorage().bucket(r.bucket).file(r.path).delete({ ignoreNotFound: true });
      } catch (e: any) {
        logger.warn("[appeal] dosya silinemedi", { path: r.path, message: e?.message });
      }
    })
  );
}

async function userSnapshot(uid: string) {
  const snap = await getFirestore().doc(`users/${uid}`).get();
  return {
    username: str(snap.get("username")),
    photo_url: str(snap.get("photo_url")),
  };
}

/* ---------------- CALLABLE ---------------- */

type ResolveInput = {
  action?: unknown;
  blockId?: unknown;
  note?: unknown;
  draft?: { collection?: unknown; postId?: unknown; fields?: unknown };
};

export const resolveBlockedContent = onCall(
  { secrets: [GEMINI_API_KEY], timeoutSeconds: 60 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Giriş yapmalısın.");
    const data = (request.data ?? {}) as ResolveInput;
    const action = data.action === "dismiss" ? "dismiss" : data.action === "appeal" ? "appeal" : null;
    if (!action) throw new HttpsError("invalid-argument", "Geçersiz işlem.");
    const note = str(data.note).trim().slice(0, MAX_NOTE);
    const db = getFirestore();

    /* Tetikleyicide engellenmiş içerik (blocked_contents kaydı var) */
    if (typeof data.blockId === "string" && data.blockId) {
      const blockedRef = db.doc(`blocked_contents/${data.blockId}`);
      const appealRef = db.doc(`moderation_appeals/${data.blockId}`);

      if (action === "dismiss") {
        const snap = await blockedRef.get();
        if (!snap.exists) return { ok: true };
        if (snap.get("user_id") !== uid) throw new HttpsError("permission-denied", "Bu kayıt senin değil.");
        await blockedRef.delete();
        await deleteOwnedFiles(snap.get("collection"), uid, snap.get("file_urls") ?? []);
        return { ok: true };
      }

      const user = await userSnapshot(uid);
      await db.runTransaction(async (tx) => {
        const [blocked, existing] = await Promise.all([tx.get(blockedRef), tx.get(appealRef)]);
        if (existing.exists) throw new HttpsError("already-exists", "Bu içeriği zaten bildirdin.");
        if (!blocked.exists) throw new HttpsError("not-found", "Kayıt bulunamadı.");
        const b = blocked.data()!;
        if (b.user_id !== uid) throw new HttpsError("permission-denied", "Bu kayıt senin değil.");
        tx.create(appealRef, {
          type: appealTypeOf(b.collection),
          collection: b.collection,
          post_id: b.post_id ?? null,
          user_id: uid,
          user_snapshot: user,
          payload: b.payload ?? {},
          text: payloadTexts(b.payload ?? {}).filter(Boolean).join("\n"),
          file_urls: b.file_urls ?? [],
          ai_reasons: b.reasons ?? [],
          ai_reason: b.reason ?? "",
          user_note: note,
          source: "trigger",
          status: "pending",
          created_at: FieldValue.serverTimestamp(),
          reviewed_at: null,
          reviewed_by: null,
          published_path: null,
        });
        tx.delete(blockedRef);
      });
      return { ok: true };
    }

    /* Ön kontrolde engellenmiş taslak */
    if (action === "dismiss") return { ok: true }; // dosyaları uygulama siler
    const draft = data.draft ?? {};
    const collection = draft.collection as AppealCollection;
    if (!APPEAL_COLLECTIONS.includes(collection)) {
      throw new HttpsError("invalid-argument", "Geçersiz içerik türü.");
    }
    const postId = str(draft.postId);
    if (collection === "comments") {
      if (!postId || postId.includes("/")) throw new HttpsError("invalid-argument", "Gönderi eksik.");
      const parent = await db.doc(`posts/${postId}`).get();
      if (!parent.exists) throw new HttpsError("not-found", "Gönderi bulunamadı.");
    }

    const fields = sanitizeDraft(collection, draft.fields);
    const files = payloadFiles(fields);
    const bucket = getStorage().bucket().name;
    if (collection !== "comments") {
      for (const u of files) {
        if (!isOwnedFile(storageRefFromUrl(u), collection, uid, bucket)) {
          throw new HttpsError("permission-denied", "Bu dosya bildirilemez.");
        }
      }
    }

    // Yalnızca gerçekten engellenen içerik bildirilebilir (sonuç önbellekten gelir).
    const texts = payloadTexts(fields);
    const imageRef = storageRefFromUrl(fields.image_url);
    const outcome = await moderate(
      {
        texts,
        images: imageRef ? [imageRef] : [],
        surface: collection === "comments" ? "comment" : "post",
      },
      { apiKey: GEMINI_API_KEY.value(), model: GEMINI_MODEL.value() }
    );
    if (outcome.verdict !== "block") {
      throw new HttpsError("failed-precondition", "Bu içerik engellenmemiş, tekrar paylaşmayı dene.");
    }

    const appealRef = db.doc(
      `moderation_appeals/${precheckAppealId(uid, collection, postId, texts, files)}`
    );
    const user = await userSnapshot(uid);
    const payload: Record<string, unknown> = {
      ...fields,
      user_id: uid,
      username: user.username,
      profile_photo_url: user.photo_url,
    };
    if (collection !== "comments") {
      payload.comment_count = 0;
      payload.email_domain = emailDomain(request.auth?.token?.email);
      if (collection === "posts") {
        payload.voted_user_ids = [];
        payload.is_active = true;
      }
    }

    try {
      await appealRef.create({
        type: appealTypeOf(collection),
        collection,
        post_id: collection === "comments" ? postId : null,
        user_id: uid,
        user_snapshot: user,
        payload,
        text: texts.filter(Boolean).join("\n"),
        file_urls: files,
        ai_reasons: outcome.reasons,
        ai_reason: outcome.reason,
        user_note: note,
        source: "precheck",
        status: "pending",
        created_at: FieldValue.serverTimestamp(),
        reviewed_at: null,
        reviewed_by: null,
        published_path: null,
      });
    } catch (e: any) {
      if (e?.code === 6) throw new HttpsError("already-exists", "Bu içeriği zaten bildirdin.");
      throw e;
    }
    return { ok: true };
  }
);

/* ---------------- TETİKLEYİCİ YARDIMCISI ---------------- */

/** triggers.ts: engellenen belgeyi silmeden önce kullanıcının kararı için saklar. */
export async function saveBlockedContent(opts: {
  collection: AppealCollection;
  ref: DocumentReference;
  data: Record<string, any>;
  ownerId: string;
  reasons: string[];
  reason: string;
  message: string;
}) {
  const segments = opts.ref.path.split("/");
  const postId = segments[1];
  const commentId = opts.collection === "comments" ? segments[3] : undefined;
  const { moderation: _m, ...payload } = opts.data;
  await getFirestore()
    .doc(`blocked_contents/${blockIdFor(opts.collection, postId, commentId)}`)
    .set({
      type: appealTypeOf(opts.collection),
      collection: opts.collection,
      post_id: opts.collection === "comments" ? postId : null,
      user_id: opts.ownerId,
      payload,
      text: payloadTexts(payload).filter(Boolean).join("\n"),
      file_urls: opts.collection === "comments" ? [] : payloadFiles(payload),
      reasons: opts.reasons,
      reason: opts.reason,
      message: opts.message,
      created_at: FieldValue.serverTimestamp(),
    });
}

/* ---------------- KARAR BİLDİRİMİ ---------------- */

export type AppealDecision = "approved" | "rejected" | null;

/** İtiraz belgesindeki değişiklik bir admin kararı mı? */
export function decisionOf(
  before: Record<string, any> | undefined,
  after: Record<string, any> | undefined
): AppealDecision {
  if (before?.status !== "pending") return null;
  if (!after) return "rejected"; // "Engeli Koru" itirazı siler
  if (after.status === "approved") return "approved";
  return null;
}

export function buildAppealMessages(
  tokens: string[],
  p: { decision: "approved" | "rejected"; type: "post" | "comment"; collection: string; postId: string }
): PushMessage[] {
  const noun = p.type === "comment" ? "Yorumun" : "Gönderin";
  const body =
    p.decision === "approved"
      ? `${noun} incelendi ve yayınlandı.`
      : `${noun} incelendi; topluluk kurallarına aykırı bulunduğu için engel korundu.`;
  const openable = p.decision === "approved" && !!p.postId;
  const data: Record<string, string> = openable
    ? { type: "appeal", collection: p.collection, postId: p.postId }
    : { type: "appeal" };
  return tokens.filter(isExpoToken).map((to): PushMessage => ({
    to,
    title: "Bildirimin incelendi",
    body,
    sound: "default",
    channelId: "social",
    data,
  }));
}

export const onAppealWritten = onDocumentWritten("moderation_appeals/{appealId}", async (event) => {
  const before = event.data?.before.exists ? event.data.before.data() : undefined;
  const after = event.data?.after.exists ? event.data.after.data() : undefined;
  const decision = decisionOf(before, after);
  if (!decision || !before) return;

  const uid = str(before.user_id);
  const collection = before.collection as AppealCollection;

  if (decision === "rejected") {
    await deleteOwnedFiles(collection, uid, before.file_urls ?? []);
  }

  // Yayınlanan içeriğin açılacağı gönderi: paylaşımda kendisi, yorumda üst gönderi.
  const published = str(after?.published_path).split("/");
  const postCollection = collection === "comments" ? "posts" : collection;
  const postId = collection === "comments" ? str(before.post_id) : published[1] ?? "";

  const pushSnap = await getFirestore().doc(`users/${uid}/private/push`).get();
  const tokens: string[] = (pushSnap.get("expoPushTokens") ?? []).filter(isExpoToken);
  if (tokens.length === 0) return;
  const messages = buildAppealMessages(tokens, {
    decision,
    type: appealTypeOf(collection),
    collection: postCollection,
    postId,
  });
  try {
    const tickets = await sendExpoPush(messages);
    const dead = deadTokens(messages, tickets);
    if (dead.length > 0) {
      await pushSnap.ref.update({ expoPushTokens: FieldValue.arrayRemove(...dead) });
    }
  } catch (e) {
    logger.error("[appeal] push gönderilemedi", { uid, error: String(e) });
  }
});
