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
 * Favoriler — iki ayrı kategori, kullanıcının kendi alt koleksiyonlarında:
 *   users/{myUid}/favorite_listings/{listingId}        → Market Favorilerim
 *   users/{myUid}/favorite_faculty_posts/{postId}      → Fakülte Favorilerim
 * Belgede yalnızca id + tarih tutulur; içerik liste ekranında getDoc ile okunur.
 * Belge id'si içerik id'si olduğu için aynı içerik iki kez eklenemez.
 */

export type FavoriteKind = "market" | "faculty";

export type Favorite = {
  id: string;
  created_at?: any;
};

const COLLECTIONS: Record<FavoriteKind, { name: string; idField: string; source: string }> = {
  market: { name: "favorite_listings", idField: "listing_id", source: "listings" },
  faculty: { name: "favorite_faculty_posts", idField: "post_id", source: "faculty_posts" },
};

/** Favori kaydının işaret ettiği içerik koleksiyonu ("listings" | "faculty_posts"). */
export const favoriteSource = (kind: FavoriteKind) => COLLECTIONS[kind].source;

const notAuthenticated = () =>
  Object.assign(new Error("Not authenticated"), { code: "not-authenticated" });

const favCollection = (uid: string, kind: FavoriteKind) =>
  collection(db, "users", uid, COLLECTIONS[kind].name);

export const describeFavoriteError = (e: any): string => {
  const code: string = e?.code ?? "unknown";
  switch (code) {
    case "permission-denied":
      return "Bu içerik favorilere eklenemedi; kaldırılmış olabilir. (permission-denied)";
    case "unauthenticated":
    case "not-authenticated":
      return "Oturum bulunamadı, lütfen tekrar giriş yap. (" + code + ")";
    case "unavailable":
      return "Sunucuya ulaşılamadı, internet bağlantını kontrol et. (unavailable)";
    default:
      return `${e?.message ?? "Bilinmeyen hata"} (${code})`;
  }
};

export const addFavorite = async (kind: FavoriteKind, id: string) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();
  if (!id) return;
  const { idField } = COLLECTIONS[kind];
  // Kural: yalnızca {idField, created_at} alanları ve created_at == request.time
  await setDoc(doc(favCollection(user.uid, kind), id), {
    [idField]: id,
    created_at: serverTimestamp(),
  });
};

export const removeFavorite = async (kind: FavoriteKind, id: string) => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();
  if (!id) return;
  await deleteDoc(doc(favCollection(user.uid, kind), id));
};

export const subscribeFavorites = (
  kind: FavoriteKind,
  callback: (items: Favorite[]) => void
) => {
  const user = auth.currentUser;
  if (!user) {
    callback([]);
    return () => {};
  }

  const q = query(favCollection(user.uid, kind), orderBy("created_at", "desc"));
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, created_at: d.data().created_at }))),
    (error) => {
      // Kural henüz yayınlanmadıysa uygulama bozulmasın; liste boş görünür.
      console.warn(
        `[favorites] users/${user.uid}/${COLLECTIONS[kind].name} dinlenemedi:`,
        error?.code,
        error?.message
      );
      callback([]);
    }
  );
};
