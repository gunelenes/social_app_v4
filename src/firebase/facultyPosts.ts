import {
  addDoc,
  collection,
  serverTimestamp,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  runTransaction,
  getDocs
} from "firebase/firestore";
import { auth, db } from "./firebaseConfig";
import { assertContentAllowed, isContentBlocked } from "./moderation";
import { emailDomain } from "./access";
import { createScopedPager, FEED_PAGE_SIZE, type PagerState } from "./scopedPager";
import { assertHasProfilePhoto, isPollEnded, pollEndFields } from "../utils/poll";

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
  /** Anketin açık kalacağı süre; boşsa süresiz */
  poll_duration_ms?: number | null;
  /** Görselin Storage path'i (moderasyon için; dokümana yazılmaz) */
  image_path?: string;
}) => {
  const { image_path, poll_duration_ms, ...postData } = data;

  // Otomatik moderasyon: engellenirse ContentBlockedError fırlar. Yüklemeler hatayla döner;
  // kullanıcı "Bize Bildir" demezse uyarı ekranı siler (src/firebase/appeals.ts).
  let review;
  try {
    review = await assertContentAllowed({
      texts: [postData.text, ...(postData.poll_options ?? []).map((o) => o.text)],
      imagePaths: [image_path],
      appealDraft: {
        collection: "faculty_posts",
        fields: {
          type: postData.type,
          text: postData.text ?? "",
          faculty: postData.faculty,
          image_url: postData.image_url ?? "",
          file_url: postData.file_url ?? "",
          file_name: postData.file_name ?? "",
          poll_options: postData.poll_options ?? [],
          poll_duration_ms: poll_duration_ms ?? null,
        },
      },
    });
  } catch (e) {
    if (isContentBlocked(e) && postData.file_url) e.uploads.push(postData.file_url);
    throw e;
  }

  try {
    const docRef = await addDoc(collection(db, "faculty_posts"), {
      ...postData,
      ...pollEndFields(poll_duration_ms),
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
export const openFacultyFeed = (
  faculty: string,
  domains: string[],
  callback: (state: PagerState) => void
) =>
  createScopedPager(
    "faculty_posts",
    [where("faculty", "==", faculty)],
    "created_at",
    domains,
    FEED_PAGE_SIZE,
    callback
  );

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
    const [voteSnap, postSnap, userSnap] = await Promise.all([
      tx.get(voteRef),
      tx.get(postRef),
      tx.get(doc(db, "users", userId)),
    ]);

    // ❌ Daha önce oy vermiş mi?
    if (voteSnap.exists()) {
      throw new Error("Bu ankete zaten oy verdiniz");
    }

    if (!postSnap.exists()) throw new Error("Paylaşım bulunamadı");
    const post = postSnap.data();

    // ⏳ Süre ve seçenek kontrolü
    if (isPollEnded(post)) {
      throw new Error("Anket sona erdi");
    }
    if (!Array.isArray(post.poll_options) || !post.poll_options[optionIndex]) {
      throw new Error("Geçersiz seçenek");
    }

    assertHasProfilePhoto(userSnap);

    // 🗳️ Oy kaydı (KULLANICI = 1 DOC)
    tx.set(voteRef, {
      option_index: optionIndex,
      created_at: serverTimestamp(),
    });

    // 📈 Oy artır. Dizi bütün olarak yazılır: "poll_options.0.votes" gibi bir yol
    // Firestore'da dizinin yerine nesne yazar ve seçenekleri siler.
    tx.update(postRef, {
      poll_options: post.poll_options.map((o: any, i: number) =>
        i === optionIndex ? { ...o, votes: (o.votes ?? 0) + 1 } : o
      ),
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
