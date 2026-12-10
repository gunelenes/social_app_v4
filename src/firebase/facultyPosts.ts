import {
  addDoc,
  collection,
  serverTimestamp,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  increment,
  runTransaction,
  getDocs
} from "firebase/firestore";
import { auth, db } from "./firebaseConfig";
import { assertContentAllowed, discardUploads, isContentBlocked } from "./moderation";
import { emailDomain, subscribeScoped } from "./access";

/* =====================================================
   📝 FAKÜLTE POSTU OLUŞTURMA
===================================================== */
export const createFacultyPost = async (data: {
  text: string;
  type: "note" | "image" | "file" | "poll";
  faculty: string;
  username: string;
  user_id: string;
  profile_photo_url?: string;
  image_url?: string;
  file_url?: string;
  file_name?: string;
  poll_options?: { text: string; votes: number }[];
  /** Görselin Storage path'i (moderasyon için; dokümana yazılmaz) */
  image_path?: string;
}) => {
  const { image_path, ...postData } = data;

  // Otomatik moderasyon: engellenirse görsel/dosya silinir ve ContentBlockedError fırlar.
  let review;
  try {
    review = await assertContentAllowed({
      texts: [postData.text, ...(postData.poll_options ?? []).map((o) => o.text)],
      imagePaths: [image_path],
    });
  } catch (e) {
    if (isContentBlocked(e) && postData.file_url) await discardUploads([postData.file_url]);
    throw e;
  }

  try {
    const docRef = await addDoc(collection(db, "faculty_posts"), {
      ...postData,
      comment_count: 0,
      email_domain: emailDomain(auth.currentUser?.email),
      created_at: serverTimestamp(),
    });

    return { id: docRef.id, ...review };
  } catch (error) {
    console.error("❌ Faculty post oluşturma hatası:", error);
    throw error;
  }
};

/* =====================================================
   📡 FAKÜLTE FEED DİNLEME
===================================================== */
/** Aynı fakülte + görünür uzantılar (kendi uzantım + Fakültem paylaşım grupları). */
export const subscribeFacultyFeedPosts = (
  faculty: string,
  domains: string[],
  callback: (data: any[]) => void
) =>
  subscribeScoped("faculty_posts", [where("faculty", "==", faculty)], "created_at", domains, callback);

/* =====================================================
   📊 ANKET – TEK OY GARANTİLİ (SERVER SIDE)
===================================================== */
export const voteFacultyPollOnce = async (
  postId: string,
  optionIndex: number,
  userId: string
) => {
  const postRef = doc(db, "faculty_posts", postId);
  const voteRef = doc(db, "faculty_posts", postId, "votes", userId);

  await runTransaction(db, async (tx) => {
    const [voteSnap, postSnap] = await Promise.all([tx.get(voteRef), tx.get(postRef)]);

    // ❌ Daha önce oy vermiş mi?
    if (voteSnap.exists()) {
      throw new Error("Bu ankete zaten oy verdiniz");
    }

    if (!postSnap.exists()) throw new Error("Paylaşım bulunamadı");
    const post = postSnap.data();

    // ⏳ Süre ve seçenek kontrolü
    if (post.poll_end_at && post.poll_end_at.toMillis() < Date.now()) {
      throw new Error("Anket sona erdi");
    }
    if (!Array.isArray(post.poll_options) || !post.poll_options[optionIndex]) {
      throw new Error("Geçersiz seçenek");
    }

    // 🗳️ Oy kaydı (KULLANICI = 1 DOC)
    tx.set(voteRef, {
      option_index: optionIndex,
      created_at: serverTimestamp(),
    });

    // 📈 Oy artır
    tx.update(postRef, {
      [`poll_options.${optionIndex}.votes`]: increment(1),
    });
  });
};

/** Kullanıcının bu ankete verdiği oyu canlı dinler (oy yoksa null). */
export const subscribeMyFacultyPollVote = (
  postId: string,
  userId: string,
  callback: (optionIndex: number | null) => void
) =>
  onSnapshot(
    doc(db, "faculty_posts", postId, "votes", userId),
    (snap) => callback(snap.exists() ? (snap.data().option_index ?? null) : null),
    () => callback(null)
  );

/* =====================================================
   📥 KULLANICININ OYUNU OKUMA (UI için)
===================================================== */
export const getMyFacultyPollVote = async (
  postId: string,
  userId: string
): Promise<number | null> => {
  const voteRef = doc(db, "faculty_posts", postId, "votes", userId);
  const snap = await getDocs(
    query(collection(db, "faculty_posts", postId, "votes"))
  );

  const voteDoc = snap.docs.find((d) => d.id === userId);
  return voteDoc ? voteDoc.data().option_index : null;
};
