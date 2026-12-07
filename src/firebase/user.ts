import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "./firebaseConfig";
import { User } from "firebase/auth";
import { emailDomain } from "./access";

export const createUserIfNotExists = async (
  user: User,
  faculty: string
) => {
  const userRef = doc(db, "users", user.uid);
  const userSnap = await getDoc(userRef);
  const email_domain = emailDomain(user.email);

  if (!userSnap.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      email: user.email,
      email_domain,
      emailVerified: user.emailVerified,
      createdAt: serverTimestamp(),
      // username yazılmaz: ilk girişte ad soyad girilince Cloud Function (setFullName) üretir.
      faculty, // 👈 BURASI
      // Yeni kullanıcı fotoğrafsız ve açıklamasız başlar; ekranlar boş avatar gösterir.
      bio: "",
      photo_url: "",
    });
  } else if (userSnap.data()?.email_domain !== email_domain) {
    // Eski hesaplar: uzantı alanı yoksa (veya e-posta değiştiyse) girişte tamamlanır.
    await updateDoc(userRef, { email_domain }).catch((e) =>
      console.warn("[user] email_domain güncellenemedi:", e?.code, e?.message)
    );
  }
};

export const updateUserProfile = async (
  uid: string,
  data: {
    bio?: string;
    photo_url?: string;
    faculty?: string;
  }
) => {
  const ref = doc(db, "users", uid);
  await updateDoc(ref, data);
};
