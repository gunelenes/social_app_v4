import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  signOut,
} from "firebase/auth";
import { auth } from "./firebaseConfig";
import { emailDomain, fetchAccessConfig, isEmailAllowed } from "./access";
import { createUserIfNotExists } from "./user";

/** Uzantı izinli değilse fırlatılır; kayıt ekranı bu kodla talep formunu önerir. */
export class DomainNotAllowedError extends Error {
  code = "domain-not-allowed";
  domain: string;
  constructor(domain: string) {
    super(
      domain
        ? `"@${domain}" uzantılı e-posta adresleri şu an sisteme kayıt olamıyor.`
        : "Geçerli bir e-posta adresi gir."
    );
    this.domain = domain;
  }
}

/** Kayıt olabilecek uzantılar admin panelinden yönetilir (app_config/access). */
export const assertEmailAllowed = async (email: string) => {
  const config = await fetchAccessConfig();
  if (!isEmailAllowed(config, email)) throw new DomainNotAllowedError(emailDomain(email));
};

// 🟢 Register
export const register = async (email: string, password: string, faculty: string) => {
  await assertEmailAllowed(email);

  const userCredential = await createUserWithEmailAndPassword(
    auth,
    email,
    password
  );

  try {
    // 📧 Mail doğrulama gönder
    await sendEmailVerification(userCredential.user);

    // Kullanıcı belgesi (boş fotoğraf/açıklama, seçilen fakülte, email_domain) oturum
    // kapanmadan oluşturulmalı: Firestore kuralı belgeyi yalnızca kendi oturumuyla yazdırır.
    // Başarısız olursa kayıt yarım kalmasın; belge ilk girişte profil ekranında oluşturulur.
    await createUserIfNotExists(userCredential.user, faculty).catch((e) =>
      console.warn("[register] kullanıcı belgesi oluşturulamadı:", e?.code, e?.message)
    );
  } finally {
    await signOut(auth); // doğrulanmadan giriş yapamasın
  }
};

// 🔵 Login
// Uzantı kontrolü yalnızca kayıtta yapılır: listeden çıkarılan bir uzantı yeni
// kayıtları durdurur, mevcut kullanıcıların hesabını kilitlemez.
export const login = async (email: string, password: string) => {
  const userCredential = await signInWithEmailAndPassword(
    auth,
    email,
    password
  );

  if (!userCredential.user.emailVerified) {
    await signOut(auth);
    throw new Error("Lütfen mail adresinizi doğrulayın.");
  }

  return userCredential.user;
};
