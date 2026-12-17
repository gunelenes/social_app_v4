import {
  addDoc,
  collection,
  serverTimestamp,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  doc,
  runTransaction,
  getDoc, // Kullanıcı verisini çekmek için eklendi
} from "firebase/firestore";
import { db, auth } from "./firebaseConfig";
import { uploadOneWithProgress, type UploadProgressCallback } from "./uploads";
import { assertContentAllowed, isContentBlocked } from "./moderation";
import { emailDomain } from "./access";
import { createScopedPager, FEED_PAGE_SIZE, type PagerState } from "./scopedPager";
import { compressedImageBlob } from "../utils/imageCompression";
import { assertHasProfilePhoto, isPollEnded, pollEndFields } from "../utils/poll";

/* ================= TYPES ================= */

export type PostType = "image" | "note" | "file" | "poll";

export type PollOption = {
  id: string;
  text: string;
  votes: number;
};

export type PollVote = {
  user_id: string;
  option_id: string;
};

/* =========================================================
   IMAGE UPLOAD (EXPO / RN SAFE)
========================================================= */

export const uploadImage = async (
  file: any,
  onProgress?: UploadProgressCallback
): Promise<{ url: string; path: string }> => {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");

  // Yüklemeden önce cihazda sıkıştır (maks. 1080px genişlik, %75 JPEG)
  const blob = await compressedImageBlob(file.uri);

  const filename = `${Date.now()}_${file.name ?? "image.jpg"}`;
  const path = `images/${user.uid}/${filename}`;

  const url = await uploadOneWithProgress({ path, blob, contentType: "image/jpeg" }, onProgress);
  return { url, path };
};

/* =========================================================
   FILE UPLOAD (EXPO / RN SAFE)
========================================================= */

export const uploadFile = async (file: any, onProgress?: UploadProgressCallback) => {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");

  const response = await fetch(file.uri);
  const blob = await response.blob();

  const filename = `${Date.now()}_${file.name}`;
  const url = await uploadOneWithProgress(
    {
      path: `files/${user.uid}/${filename}`,
      blob,
      contentType: file.type || blob.type || "application/octet-stream",
    },
    onProgress
  );

  return {
    file_url: url,
    file_name: file.name,
    file_type: file.type,
  };
};

/* =========================================================
   CREATE POST (UPDATED WITH PROFILE PHOTO)
========================================================= */

export const createPost = async (params: {
  type: PostType;
  text?: string;
  imageFile?: any;
  file?: any;
  pollOptions?: string[];
  /** Anketin açık kalacağı süre; boşsa süresiz */
  pollDurationMs?: number | null;
  /** Görsel/dosya yükleme yüzdesi (0–100) */
  onProgress?: UploadProgressCallback;
  /** Yükleme bitti, AI moderasyon başlıyor */
  onModerating?: () => void;
}) => {
  const user = auth.currentUser;
  if (!user) throw new Error("User not authenticated");

  // 1. Kullanıcının profil bilgilerini Firestore'dan çek (Önemli Değişiklik)
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);
  const userData = userSnap.exists() ? userSnap.data() : null;

  // İsim girilmeden uygulamaya girilemediği için username her zaman dolu (RootNavigator → NameSetupScreen)
  const username = userData?.username ?? "";
  const profile_photo_url = userData?.photo_url ?? ""; // Profil fotoğrafı alanını al

  let image_url = "";
  let image_path = "";
  let file_url = "";
  let file_name = "";
  let file_type = "";
  let poll_options: PollOption[] = [];

  /* IMAGE */
  if (params.type === "image" && params.imageFile) {
    const uploaded = await uploadImage(params.imageFile, params.onProgress);
    image_url = uploaded.url;
    image_path = uploaded.path;
  }

  /* FILE */
  if (params.type === "file" && params.file) {
    const uploaded = await uploadFile(params.file, params.onProgress);
    file_url = uploaded.file_url;
    file_name = uploaded.file_name;
    file_type = uploaded.file_type;
  }

  /* POLL */
  if (params.type === "poll" && params.pollOptions) {
    poll_options = params.pollOptions.map((opt, i) => ({
      id: String(i),
      text: opt,
      votes: 0,
    }));
  }

  // Otomatik moderasyon: engellenirse ContentBlockedError fırlar. Yüklemeler hatayla döner;
  // kullanıcı "Bize Bildir" demezse uyarı ekranı siler (src/firebase/appeals.ts).
  params.onModerating?.();
  let review;
  try {
    review = await assertContentAllowed({
      texts: [params.text, ...poll_options.map((o) => o.text)],
      imagePaths: [image_path],
      appealDraft: {
        collection: "posts",
        fields: {
          type: params.type,
          text: params.text ?? "",
          image_url,
          file_url,
          file_name,
          file_type,
          poll_options,
          poll_duration_ms: params.pollDurationMs ?? null,
        },
      },
    });
  } catch (e) {
    // Ek dosya taranmaz ama paylaşımla birlikte saklanır/silinir.
    if (isContentBlocked(e) && file_url) e.uploads.push(file_url);
    throw e;
  }

  // 2. Postu profile_photo_url ile kaydet
  await addDoc(collection(db, "posts"), {
    user_id: user.uid,
    username,
    profile_photo_url, // Buraya eklendi
    type: params.type,
    text: params.text ?? "",
    image_url,
    file_url,
    file_name,
    file_type,
    poll_options,
    ...pollEndFields(params.pollDurationMs),
    voted_user_ids: [],
    comment_count: 0,
    created_date: serverTimestamp(),
    is_active: true,
    email_domain: emailDomain(user.email),
  });

  return review;
};

/* =========================================================
   POLL – SINGLE CHOICE
========================================================= */

export const votePollSingleChoice = async (
  postId: string,
  optionIndex: number
) => {
  const user = auth.currentUser;
  if (!user) return;

  const postRef = doc(db, "posts", postId);

  await runTransaction(db, async (tx) => {
    const [snap, userSnap] = await Promise.all([
      tx.get(postRef),
      tx.get(doc(db, "users", user.uid)),
    ]);
    if (!snap.exists()) return;

    const data = snap.data();
    if (isPollEnded(data)) throw new Error("Anket sona erdi");
    assertHasProfilePhoto(userSnap);
    const options: PollOption[] = data.poll_options ?? [];
    let votes: PollVote[] = data.voted_user_ids ?? [];

    const existing = votes.find(
      (v) => v.user_id === user.uid
    );

    if (existing) {
      const oldIndex = Number(existing.option_id);
      if (options[oldIndex]) {
        options[oldIndex].votes = Math.max(
          0,
          options[oldIndex].votes - 1
        );
      }
      votes = votes.filter(
        (v) => v.user_id !== user.uid
      );
    }

    options[optionIndex].votes += 1;
    votes.push({
      user_id: user.uid,
      option_id: String(optionIndex),
    });

    tx.update(postRef, {
      poll_options: options,
      voted_user_ids: votes,
    });
  });
};

/* =========================================================
   HOME FEED (REAL-TIME)
========================================================= */

/** Yalnızca görünür uzantılardan (kendi uzantım + Akış paylaşım grupları) gelen paylaşımlar. */
export const openHomeFeed = (domains: string[], callback: (state: PagerState) => void) =>
  createScopedPager(
    "posts",
    [where("is_active", "==", true)],
    "created_date",
    domains,
    FEED_PAGE_SIZE,
    callback
  );

/* =========================================================
   PROFILE FEED (MY POSTS)
========================================================= */

/** Profilde gösterilen en yeni paylaşım sayısı. */
const MY_POSTS_LIMIT = 50;

export const subscribeMyProfilePosts = (
  callback: (posts: any[]) => void
) => {
  const user = auth.currentUser;
  if (!user) return () => {};

  const q = query(
    collection(db, "posts"),
    where("is_active", "==", true),
    where("user_id", "==", user.uid),
    orderBy("created_date", "desc"),
    limit(MY_POSTS_LIMIT)
  );

  return onSnapshot(q, (snapshot) => {
    callback(
      snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }))
    );
  });
};