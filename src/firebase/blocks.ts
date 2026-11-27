import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "./firebaseConfig";

/*
 * Engelleme (block) — iki yönlü görünmezlik.
 * Belgeler üst seviye `blocks` koleksiyonunda, deterministik ID ile tutulur:
 *   blocks/{blockerUid}_{blockedUid}
 * Böylece güvenlik kuralları `exists()` ile iki kişi arasında engel olup
 * olmadığını kontrol edebilir (ör. mesaj göndermeyi reddetmek için).
 *
 * Her istemci iki sorgu dinler:
 *   - blocker_id == ben → engellediklerim
 *   - blocked_id == ben → beni engelleyenler (arayüzde asla listelenmez)
 * Engellenen kişiye bildirim gitmez.
 */

export type BlockRecord = {
  blocker_id: string;
  blocked_id: string;
  blocked_username?: string;
  blocked_photo_url?: string;
  created_at?: any;
};

export const describeBlockError = (e: any): string => {
  const code: string = e?.code ?? "unknown";
  switch (code) {
    case "permission-denied":
      return "Firestore güvenlik kuralı bu işleme izin vermedi. blocks kuralını kontrol et. (permission-denied)";
    case "unauthenticated":
    case "not-authenticated":
      return "Oturum bulunamadı, lütfen tekrar giriş yap. (" + code + ")";
    case "unavailable":
      return "Sunucuya ulaşılamadı, internet bağlantını kontrol et. (unavailable)";
    case "invalid-argument":
      return `${e?.message ?? "Geçersiz veri gönderildi."} (invalid-argument)`;
    default:
      return `${e?.message ?? "Bilinmeyen hata"} (${code})`;
  }
};

const notAuthenticated = () =>
  Object.assign(new Error("Not authenticated"), { code: "not-authenticated" });

export const blockDocId = (blockerUid: string, blockedUid: string) =>
  `${blockerUid}_${blockedUid}`;

/* ========== BLOCK ========== */

export const blockUser = async (target: {
  user_id: string;
  username?: string;
  profile_photo_url?: string;
}) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();
  if (!target.user_id) {
    throw Object.assign(new Error("Kullanıcı bilgisi eksik."), { code: "invalid-argument" });
  }
  if (target.user_id === user.uid) return;

  const id = blockDocId(user.uid, target.user_id);
  try {
    await setDoc(doc(db, "blocks", id), {
      blocker_id: user.uid,
      blocked_id: target.user_id,
      blocked_username: target.username ?? "",
      blocked_photo_url: target.profile_photo_url ?? "",
      created_at: serverTimestamp(),
    });
  } catch (e: any) {
    console.error(`[block] setDoc başarısız → blocks/${id}`, e?.code, e?.message);
    throw e;
  }
};

/* ========== UNBLOCK ========== */

export const unblockUser = async (targetUserId: string) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();

  const id = blockDocId(user.uid, targetUserId);
  try {
    await deleteDoc(doc(db, "blocks", id));
  } catch (e: any) {
    console.error(`[block] deleteDoc başarısız → blocks/${id}`, e?.code, e?.message);
    throw e;
  }
};

/* ========== SUBSCRIBE ========== */

const subscribeBlocksWhere = (
  field: "blocker_id" | "blocked_id",
  callback: (records: BlockRecord[]) => void
) => {
  const user = auth.currentUser;
  if (!user) {
    callback([]);
    return () => {};
  }

  const q = query(collection(db, "blocks"), where(field, "==", user.uid));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as BlockRecord);
      // En yeni engel en üstte (serverTimestamp yazılana kadar null olabilir)
      list.sort(
        (a, b) => (b.created_at?.toMillis?.() ?? Date.now()) - (a.created_at?.toMillis?.() ?? Date.now())
      );
      callback(list);
    },
    (error) => {
      // Kurallar henüz eklenmediyse uygulama bozulmasın; sadece engel filtresi çalışmaz.
      console.warn(`[block] blocks (${field}) dinlenemedi:`, error?.code, error?.message);
      callback([]);
    }
  );
};

/** Benim engellediğim kullanıcılar. */
export const subscribeMyBlocks = (callback: (records: BlockRecord[]) => void) =>
  subscribeBlocksWhere("blocker_id", callback);

/** Beni engelleyen kullanıcılar (yalnızca filtreleme için, arayüzde gösterilmez). */
export const subscribeBlockedBy = (callback: (records: BlockRecord[]) => void) =>
  subscribeBlocksWhere("blocked_id", callback);
