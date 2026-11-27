import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "./firebaseConfig";

/*
 * Sessize alma (mute) — tamamen özel bir işlemdir.
 * Veri yalnızca sessize alan kişinin kendi alt koleksiyonunda tutulur:
 *   users/{myUid}/muted_users/{targetUid}
 * Karşı tarafın belgelerine/paylaşımlarına hiçbir yazma yapılmaz,
 * bu yüzden karşı tarafa bildirim veya iz gitmez.
 */

export type MutedUser = {
  muted_user_id: string;
  username: string;
  profile_photo_url: string;
  created_at?: any;
};

/**
 * Firestore/Firebase hatasını kullanıcıya gösterilecek anlaşılır bir metne çevirir.
 * Hata kodu her zaman mesajın sonuna eklenir ki gerçek sebep görünsün.
 */
export const describeMuteError = (e: any): string => {
  const code: string = e?.code ?? "unknown";
  switch (code) {
    case "permission-denied":
      return "Firestore güvenlik kuralı bu işleme izin vermedi. muted_users kuralını kontrol et. (permission-denied)";
    case "unauthenticated":
    case "not-authenticated":
      return "Oturum bulunamadı, lütfen tekrar giriş yap. (" + code + ")";
    case "unavailable":
      return "Sunucuya ulaşılamadı, internet bağlantını kontrol et. (unavailable)";
    case "invalid-argument":
      return "Geçersiz veri gönderildi. (invalid-argument)";
    default:
      return `${e?.message ?? "Bilinmeyen hata"} (${code})`;
  }
};

const notAuthenticated = () =>
  Object.assign(new Error("Not authenticated"), { code: "not-authenticated" });

const mutedCollection = (uid: string) =>
  collection(db, "users", uid, "muted_users");

/* ========== MUTE ========== */

export const muteUser = async (target: {
  user_id: string;
  username?: string;
  profile_photo_url?: string;
}) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();
  if (!target.user_id) {
    throw Object.assign(new Error("Paylaşımda user_id alanı yok"), {
      code: "invalid-argument",
    });
  }
  if (target.user_id === user.uid) return;

  const path = `users/${user.uid}/muted_users/${target.user_id}`;
  try {
    await setDoc(doc(mutedCollection(user.uid), target.user_id), {
      muted_user_id: target.user_id,
      username: target.username ?? "",
      profile_photo_url: target.profile_photo_url ?? "",
      created_at: serverTimestamp(),
    });
  } catch (e: any) {
    console.error(`[mute] setDoc başarısız → ${path}`, e?.code, e?.message);
    throw e;
  }
};

/* ========== UNMUTE ========== */

export const unmuteUser = async (targetUserId: string) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();

  try {
    await deleteDoc(doc(mutedCollection(user.uid), targetUserId));
  } catch (e: any) {
    console.error(
      `[mute] deleteDoc başarısız → users/${user.uid}/muted_users/${targetUserId}`,
      e?.code,
      e?.message
    );
    throw e;
  }
};

/* ========== SUBSCRIBE ========== */

export const subscribeMutedUsers = (
  callback: (users: MutedUser[]) => void
) => {
  const user = auth.currentUser;
  if (!user) {
    callback([]);
    return () => {};
  }

  const q = query(mutedCollection(user.uid), orderBy("created_at", "desc"));

  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => ({
          ...(d.data() as MutedUser),
          muted_user_id: d.id,
        }))
      );
    },
    (error) => {
      // Kurallar henüz eklenmediyse akış bozulmasın; sadece filtre çalışmaz.
      console.warn(
        `[mute] users/${user.uid}/muted_users dinlenemedi:`,
        error?.code,
        error?.message
      );
      callback([]);
    }
  );
};
