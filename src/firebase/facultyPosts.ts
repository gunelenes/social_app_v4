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

export const voteFacultyPoll = async (
  postId: string,
  optionIndex: number,
  userId: string
) => {
  const postRef = doc(db, "faculty_posts", postId);
  const votesRef = collection(db, "faculty_posts", postId, "votes");

  await runTransaction(db, async (tx) => {
    const postSnap = await tx.get(postRef);
    if (!postSnap.exists()) throw new Error("Post yok");

    const post = postSnap.data();

    // ⏳ Süre kontrolü
    if (post.poll_end_at && post.poll_end_at.toMillis() < Date.now()) {
      throw new Error("Anket sona erdi");
    }

    // Kullanıcının önceki oyu var mı?
    const q = query(votesRef, where("user_id", "==", userId));
    const prevVotes = await getDocs(q);

    // Önceki oy varsa geri al
    prevVotes.forEach((docSnap) => {
      const prev = docSnap.data();
      const prevIndex = prev.option_index;

      tx.update(postRef, {
        [`poll_options.${prevIndex}.votes`]:
          post.poll_options[prevIndex].votes - 1,
      });

      tx.delete(docSnap.ref);
    });

    // Yeni oy ekle
    tx.update(postRef, {
      [`poll_options.${optionIndex}.votes`]:
        post.poll_options[optionIndex].votes + 1,
    });

    tx.set(doc(votesRef), {
      user_id: userId,
      option_index: optionIndex,
    });
  });
};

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
    const voteSnap = await tx.get(voteRef);

    // ❌ Daha önce oy vermiş mi?
    if (voteSnap.exists()) {
      throw new Error("Bu ankete zaten oy verdiniz");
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
