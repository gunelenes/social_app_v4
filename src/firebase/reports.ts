import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "./firebaseConfig";

/*
 * Şikayet Et (report)
 * Şikayetler üst seviye `reports` koleksiyonunda tutulur:
 *   reports/{postCollection}_{postId}_{reporterUid}
 * Belge ID'si deterministik olduğu için aynı kişi aynı paylaşımı bir kez
 * şikayet edebilir (kural update'e izin vermez). İstemci şikayetleri okuyamaz;
 * moderasyon Firebase Console / Admin SDK üzerinden yapılır.
 *
 * Şikayet eden kişi o paylaşımı artık görmez:
 *   users/{myUid}/hidden_posts/{postId}
 * Paylaşım sahibine hiçbir yazma yapılmaz, kimin şikayet ettiğini bilemez.
 */

export type PostCollection = "posts" | "faculty_posts";

export type ReportReason =
  | "spam"
  | "harassment"
  | "hate"
  | "sexual"
  | "violence"
  | "misinformation"
  | "other";

/** firestore.rules içindeki liste ile aynı tutulmalı. */
export const REPORT_REASONS: {
  key: ReportReason;
  label: string;
  description: string;
}[] = [
  { key: "spam", label: "Spam", description: "Reklam, tekrar eden ya da alakasız içerik" },
  { key: "harassment", label: "Taciz veya zorbalık", description: "Birini hedef alan, rahatsız eden içerik" },
  { key: "hate", label: "Nefret söylemi", description: "Bir gruba yönelik aşağılayıcı ifadeler" },
  { key: "sexual", label: "Müstehcen içerik", description: "Cinsel veya uygunsuz görseller/metinler" },
  { key: "violence", label: "Şiddet veya tehdit", description: "Şiddet içeren ya da tehdit eden içerik" },
  { key: "misinformation", label: "Yanlış bilgi", description: "Yanıltıcı veya sahte bilgi" },
  { key: "other", label: "Diğer", description: "Kısaca açıklaman gerekiyor" },
];

export const REPORT_NOTE_MAX = 500;

export type ReportablePost = {
  id: string;
  user_id: string;
  username?: string;
  type?: string;
  text?: string;
  image_url?: string;
  file_url?: string;
  faculty?: string;
};

export type HiddenPost = {
  post_id: string;
  post_collection?: PostCollection;
  created_at?: any;
};

/**
 * Firestore hatasını kullanıcıya gösterilecek anlaşılır bir metne çevirir.
 */
export const describeReportError = (e: any): string => {
  const code: string = e?.code ?? "unknown";
  switch (code) {
    case "permission-denied":
      return "Bu paylaşımı daha önce şikayet etmiş olabilirsin ya da güvenlik kuralı izin vermedi. (permission-denied)";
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

const invalidArgument = (message: string) =>
  Object.assign(new Error(message), { code: "invalid-argument" });

const hiddenCollection = (uid: string) =>
  collection(db, "users", uid, "hidden_posts");

export const reportDocId = (
  postCollection: PostCollection,
  postId: string,
  reporterUid: string
) => `${postCollection}_${postId}_${reporterUid}`;

/* ========== REPORT ========== */

export const reportPost = async ({
  post,
  postCollection,
  reason,
  note,
}: {
  post: ReportablePost;
  postCollection: PostCollection;
  reason: ReportReason;
  note?: string;
}) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();
  if (!post?.id || !post.user_id) throw invalidArgument("Paylaşım bilgisi eksik.");
  if (post.user_id === user.uid) throw invalidArgument("Kendi paylaşımını şikayet edemezsin.");

  const trimmedNote = (note ?? "").trim();
  if (reason === "other" && !trimmedNote) {
    throw invalidArgument("\"Diğer\" seçeneği için kısa bir açıklama yazmalısın.");
  }
  if (trimmedNote.length > REPORT_NOTE_MAX) {
    throw invalidArgument(`Açıklama en fazla ${REPORT_NOTE_MAX} karakter olabilir.`);
  }

  const id = reportDocId(postCollection, post.id, user.uid);

  // Firestore `undefined` değerleri kabul etmez; boş alanlar null olarak yazılır.
  const data: Record<string, any> = {
    reporter_id: user.uid,
    post_id: post.id,
    post_collection: postCollection,
    post_owner_id: post.user_id,
    reason,
    status: "open",
    post_snapshot: {
      type: post.type ?? null,
      text: post.text ?? null,
      image_url: post.image_url ?? null,
      file_url: post.file_url ?? null,
      username: post.username ?? null,
    },
    created_at: serverTimestamp(),
  };
  if (trimmedNote) data.note = trimmedNote;
  if (postCollection === "faculty_posts" && post.faculty) data.faculty = post.faculty;

  try {
    await setDoc(doc(db, "reports", id), data);
  } catch (e: any) {
    console.error(`[report] setDoc başarısız → reports/${id}`, e?.code, e?.message);
    throw e;
  }

  // Şikayet kaydedildi; paylaşımı bu kullanıcının akışından gizle.
  // Gizleme başarısız olsa bile şikayet geçerlidir, kullanıcıya hata gösterilmez.
  try {
    await hidePost(post.id, postCollection);
  } catch (e: any) {
    console.warn(`[report] Paylaşım gizlenemedi → ${post.id}`, e?.code, e?.message);
  }
};

/* ========== HIDE / UNHIDE ========== */

export const hidePost = async (postId: string, postCollection: PostCollection) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();

  await setDoc(doc(hiddenCollection(user.uid), postId), {
    post_id: postId,
    post_collection: postCollection,
    created_at: serverTimestamp(),
  });
};

export const unhidePost = async (postId: string) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();

  await deleteDoc(doc(hiddenCollection(user.uid), postId));
};

/* ========== SUBSCRIBE ========== */

export const subscribeHiddenPosts = (callback: (posts: HiddenPost[]) => void) => {
  const user = auth.currentUser;
  if (!user) {
    callback([]);
    return () => {};
  }

  return onSnapshot(
    hiddenCollection(user.uid),
    (snap) => {
      callback(
        snap.docs.map((d) => ({
          ...(d.data() as HiddenPost),
          post_id: d.id,
        }))
      );
    },
    (error) => {
      // Kurallar henüz eklenmediyse akış bozulmasın; sadece gizleme çalışmaz.
      console.warn(
        `[report] users/${user.uid}/hidden_posts dinlenemedi:`,
        error?.code,
        error?.message
      );
      callback([]);
    }
  );
};
