import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  deleteDoc,
  doc,
  getDoc, // Kullanıcı verisini çekmek için eklendi
} from "firebase/firestore";
import { db, auth } from "./firebaseConfig";
import { assertContentAllowed } from "./moderation";

/* ========== CREATE COMMENT ========== */

export const createComment = async (
  postId: string,
  text: string
) => {
  const user = auth.currentUser;
  if (!user) throw new Error("Not authenticated");

  // 1. Kullanıcının güncel profil bilgilerini Firestore'dan çekiyoruz
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);
  const userData = userSnap.exists() ? userSnap.data() : null;

  // İsim girilmeden uygulamaya girilemediği için username her zaman dolu (RootNavigator → NameSetupScreen)
  const username = userData?.username ?? "";
  const profile_photo_url = userData?.photo_url ?? ""; // Profil fotoğrafı bilgisini aldık

  // Otomatik moderasyon: engellenirse ContentBlockedError fırlar.
  const review = await assertContentAllowed({
    texts: [text],
    surface: "comment",
    appealDraft: { collection: "comments", postId, fields: { text } },
  });

  // 2. Yorumu profil fotoğrafı URL'si ile birlikte kaydediyoruz
  await addDoc(collection(db, "posts", postId, "comments"), {
    user_id: user.uid,
    username,
    profile_photo_url, // Denormalizasyon: Fotoğraf URL'sini yoruma kopyaladık
    text,
    created_date: serverTimestamp(),
  });

  // comment_count sunucuda tutulur: functions/src/postCleanup.ts → syncPostCommentCount
  return review;
};

/* ========== DELETE COMMENT ========== */

/**
 * Yorumu siler. Yorumu yazan kişi veya gönderinin sahibi silebilir (kural denetler).
 * comment_count sunucuda düşürülür.
 */
export const deleteComment = async (
  postId: string,
  commentId: string
) => {
  await deleteDoc(
    doc(db, "posts", postId, "comments", commentId)
  );
};

/** Gönderinin sahibinin uid'si (gönderi yoksa null). */
export const getPostOwnerId = async (postId: string): Promise<string | null> => {
  const snap = await getDoc(doc(db, "posts", postId));
  return snap.exists() ? (snap.data().user_id ?? null) : null;
};

/* ========== SUBSCRIBE COMMENTS ========== */

export const subscribePostComments = (
  postId: string,
  callback: (comments: any[]) => void
) => {
  const q = query(
    collection(db, "posts", postId, "comments"),
    orderBy("created_date", "asc")
  );

  return onSnapshot(q, (snap) => {
    callback(
      snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    );
  });
};