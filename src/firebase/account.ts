import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signOut,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { deleteObject, ref } from "firebase/storage";
import { auth, db, storage } from "./firebaseConfig";
import { unregisterPush } from "../notifications/push";

/*
 * Hesap işlemleri: çıkış, şifre sıfırlama, hesabı silme.
 */

export const describeAccountError = (e: any): string => {
  const code: string = e?.code ?? "unknown";
  switch (code) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
      return "Şifre hatalı. Lütfen tekrar dene.";
    case "auth/too-many-requests":
      return "Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.";
    case "auth/requires-recent-login":
      return "Güvenlik için tekrar giriş yapman gerekiyor.";
    case "auth/network-request-failed":
    case "unavailable":
      return "Sunucuya ulaşılamadı, internet bağlantını kontrol et.";
    case "auth/missing-email":
    case "not-authenticated":
      return "Oturum bulunamadı, lütfen tekrar giriş yap.";
    default:
      return `${e?.message ?? "Bilinmeyen hata"} (${code})`;
  }
};

const notAuthenticated = () =>
  Object.assign(new Error("Not authenticated"), { code: "not-authenticated" });

/** Oturumu kapatır; App.tsx'teki onAuthStateChanged kullanıcıyı Login ekranına yönlendirir. */
export const logout = async () => {
  // Push token'ı oturum açıkken sil, yoksa çıkış yapılan cihaza bildirim gitmeye devam eder
  await unregisterPush(auth.currentUser?.uid);
  await signOut(auth);
};

/** Giriş yapan kullanıcının e-postasına şifre sıfırlama bağlantısı gönderir. */
export const sendMyPasswordReset = async () => {
  const email = auth.currentUser?.email;
  if (!email) throw notAuthenticated();
  await sendPasswordResetEmail(auth, email);
  return email;
};

/* ========== HESABI SİL ========== */

/** Bir adım başarısız olsa bile silme işlemi devam eder; sadece loglanır. */
const attempt = async (label: string, fn: () => Promise<unknown>, failures: string[]) => {
  try {
    await fn();
  } catch (e: any) {
    // Storage'da avatar yoksa sorun değil
    if (e?.code === "storage/object-not-found") return;
    console.warn(`[account] ${label} silinemedi:`, e?.code, e?.message);
    failures.push(label);
  }
};

const deleteQueryDocs = async (q: ReturnType<typeof query>) => {
  const snap = await getDocs(q);
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
};

/**
 * Hesabı ve kullanıcıya ait verileri siler.
 * 1) Şifreyle yeniden doğrulama (Firebase, deleteUser için yakın zamanda giriş ister)
 * 2) İstemcinin silebileceği veriler (en iyi çaba)
 * 3) Firebase Auth kullanıcısını silme → onAuthStateChanged Login'e yönlendirir
 *
 * Not: başkalarının paylaşımlarına yazılan yorumlar ve sohbet mesajları istemciden
 * güvenle silinemez; bunlar için ileride Cloud Function gerekir.
 *
 * @returns silinemeyen veri adımlarının listesi (boşsa her şey silindi)
 */
export const deleteMyAccount = async (password: string): Promise<string[]> => {
  const user = auth.currentUser;
  if (!user || !user.email) throw notAuthenticated();

  // 1) Yeniden doğrulama — şifre yanlışsa burada hata fırlatılır, hiçbir şey silinmez.
  await reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(user.email, password)
  );

  const uid = user.uid;
  const failures: string[] = [];

  // 2) Kullanıcı verileri
  await attempt("Paylaşımlar", () =>
    deleteQueryDocs(query(collection(db, "posts"), where("user_id", "==", uid))), failures);
  await attempt("Fakülte paylaşımları", () =>
    deleteQueryDocs(query(collection(db, "faculty_posts"), where("user_id", "==", uid))), failures);
  await attempt("İlanlar", () =>
    deleteQueryDocs(query(collection(db, "listings"), where("uid", "==", uid))), failures);
  await attempt("Sessize alınanlar", () =>
    deleteQueryDocs(query(collection(db, "users", uid, "muted_users"))), failures);
  await attempt("Gizlenen paylaşımlar", () =>
    deleteQueryDocs(query(collection(db, "users", uid, "hidden_posts"))), failures);
  await attempt("Market favorileri", () =>
    deleteQueryDocs(query(collection(db, "users", uid, "favorite_listings"))), failures);
  await attempt("Fakülte favorileri", () =>
    deleteQueryDocs(query(collection(db, "users", uid, "favorite_faculty_posts"))), failures);
  await attempt("Engellenenler", () =>
    deleteQueryDocs(query(collection(db, "blocks"), where("blocker_id", "==", uid))), failures);
  await attempt("Mesaj kutusu", () =>
    deleteQueryDocs(query(collection(db, "userChats", uid, "chats"))), failures);
  await attempt("Bildirim kaydı", () =>
    deleteDoc(doc(db, "users", uid, "private", "push")), failures);
  await attempt("Profil fotoğrafı", () =>
    deleteObject(ref(storage, `images/${uid}/avatar.jpg`)), failures);
  await attempt("Profil", () => deleteDoc(doc(db, "users", uid)), failures);

  // 3) Auth kullanıcısı
  await deleteUser(user);

  return failures;
};
