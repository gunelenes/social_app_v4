import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";
import {
  onDocumentDeleted,
  onDocumentWritten,
  type Change,
  type DocumentSnapshot,
  type FirestoreEvent,
  type QueryDocumentSnapshot,
} from "firebase-functions/v2/firestore";
import { storageRefFromUrl, type StorageRef } from "./moderation/paths.js";

/*
 * Paylaşım silme ve yorum sayacı.
 *
 * - syncPostCommentCount / syncFacultyPostCommentCount: comment_count yalnızca burada
 *   (Admin SDK) tutulur. Yorum eklenince +1, silinince -1 (yazan, gönderi sahibi veya
 *   moderasyon silmiş olabilir). İstemci bu alanı yazmaz.
 * - cleanupDeletedPost / cleanupDeletedFacultyPost: paylaşım silinince alt koleksiyonlar
 *   (comments, votes) ve sahibine ait görsel/dosya silinir. Dosyalar yalnızca varsayılan
 *   bucket'ta ve sahibinin kendi klasöründeyse silinir: başkasının dosya adresini
 *   paylaşımına yazıp sildirerek o dosya yok edilemez.
 */

type PostCollection = "posts" | "faculty_posts";

/** Paylaşım dosyalarının yüklendiği klasörler (src/firebase/posts.ts, FacultyCreatePostScreen). */
const OWNER_PREFIXES: Record<PostCollection, string[]> = {
  posts: ["images", "files"],
  faculty_posts: ["faculty_images", "faculty_files"],
};

/** Bu dosya, paylaşım sahibinin kendi klasöründe ve beklenen bucket'ta mı? */
export function isOwnedFile(
  ref: StorageRef | null,
  collection: PostCollection,
  ownerId: string,
  bucket: string
): ref is StorageRef {
  if (!ref || !ownerId || ref.bucket !== bucket) return false;
  if (ref.path.includes("..")) return false;
  return OWNER_PREFIXES[collection].some((p) => ref.path.startsWith(`${p}/${ownerId}/`));
}

/** Yorum yazımı sayacı nasıl değiştirir: oluşturma +1, silme -1, güncelleme 0. */
export function commentCountDelta(beforeExists: boolean, afterExists: boolean): -1 | 0 | 1 {
  if (!beforeExists && afterExists) return 1;
  if (beforeExists && !afterExists) return -1;
  return 0;
}

/* ---------------- YORUM SAYACI ---------------- */

async function syncCount(
  collection: PostCollection,
  event: FirestoreEvent<Change<DocumentSnapshot> | undefined, { postId: string; commentId: string }>
) {
  const delta = commentCountDelta(!!event.data?.before.exists, !!event.data?.after.exists);
  if (delta === 0) return;
  const db = getFirestore();
  const postRef = db.doc(`${collection}/${event.params.postId}`);

  try {
    if (delta === 1) {
      await postRef.update({ comment_count: FieldValue.increment(1) });
      return;
    }
    // Eski kayıtlarda sayaç eksik olabilir: sıfırın altına düşürme.
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(postRef);
      if (!snap.exists) return;
      const current = Number(snap.get("comment_count")) || 0;
      tx.update(postRef, { comment_count: Math.max(0, current - 1) });
    });
  } catch (e: any) {
    // Paylaşım silinmişse (yorumları temizlenirken) güncellenecek bir şey yok.
    if (e?.code === 5) return; // NOT_FOUND
    logger.error("comment_count güncellenemedi", { path: postRef.path, error: String(e) });
  }
}

export const syncPostCommentCount = onDocumentWritten(
  "posts/{postId}/comments/{commentId}",
  (event) => syncCount("posts", event)
);

export const syncFacultyPostCommentCount = onDocumentWritten(
  "faculty_posts/{postId}/comments/{commentId}",
  (event) => syncCount("faculty_posts", event)
);

/* ---------------- PAYLAŞIM SİLİNİNCE TEMİZLİK ---------------- */

async function cleanup(
  collection: PostCollection,
  event: FirestoreEvent<QueryDocumentSnapshot | undefined, { postId: string }>
) {
  const snap = event.data;
  if (!snap) return;
  const data = snap.data();
  const ownerId = typeof data.user_id === "string" ? data.user_id : "";
  const db = getFirestore();

  // Belge zaten silindi; recursiveDelete alt koleksiyonları (comments, votes) da siler.
  try {
    await db.recursiveDelete(snap.ref);
  } catch (e) {
    logger.error("Paylaşım alt koleksiyonları silinemedi", { path: snap.ref.path, error: String(e) });
  }

  // Moderasyon engelledi ve kullanıcı henüz karar vermedi ya da itiraz etti: dosyalar
  // itiraz akışında (appeals.ts) silinir veya yayınlanan içerikte kullanılır.
  const retainId = `${collection}_${event.params.postId}`;
  const [blocked, appeal] = await Promise.all([
    db.doc(`blocked_contents/${retainId}`).get(),
    db.doc(`moderation_appeals/${retainId}`).get(),
  ]);
  if (blocked.exists || appeal.exists) return;

  const bucket = getStorage().bucket().name;
  const refs = [data.image_url, data.file_url]
    .map(storageRefFromUrl)
    .filter((r): r is StorageRef => isOwnedFile(r, collection, ownerId, bucket));

  await Promise.all(
    refs.map(async (r) => {
      try {
        await getStorage().bucket(r.bucket).file(r.path).delete({ ignoreNotFound: true });
      } catch (e: any) {
        logger.warn("Paylaşım dosyası silinemedi", { path: r.path, message: e?.message });
      }
    })
  );
}

export const cleanupDeletedPost = onDocumentDeleted("posts/{postId}", (event) =>
  cleanup("posts", event)
);

export const cleanupDeletedFacultyPost = onDocumentDeleted("faculty_posts/{postId}", (event) =>
  cleanup("faculty_posts", event)
);
