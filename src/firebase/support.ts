import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from "firebase/firestore";
import { Platform } from "react-native";
import { auth, db } from "./firebaseConfig";
import { APP_VERSION } from "../constants/appInfo";

/*
 * Destek kayıtları — admin paneli bu iki koleksiyonu okur ve yönetir.
 *
 *   feedback/{autoId}          → öneri ve şikayetler
 *   account_requests/{autoId}  → e-posta / şifre değişikliği gibi hesap talepleri
 *
 * İstemci sadece kendi kaydını oluşturabilir; `status` alanını yalnızca admin
 * (Admin SDK) değiştirir. Kullanıcı kendi taleplerinin durumunu okuyabilir,
 * geri bildirimleri okuyamaz. Kurallar Firebase Console'daki firestore.rules'ta.
 */

/* ========== ORTAK ========== */

const notAuthenticated = () =>
  Object.assign(new Error("Not authenticated"), { code: "not-authenticated" });

const invalidArgument = (message: string) =>
  Object.assign(new Error(message), { code: "invalid-argument" });

export const describeSupportError = (e: any): string => {
  const code: string = e?.code ?? "unknown";
  switch (code) {
    case "permission-denied":
      return "Güvenlik kuralı bu işleme izin vermedi. (permission-denied)";
    case "unauthenticated":
    case "not-authenticated":
      return "Oturum bulunamadı, lütfen tekrar giriş yap.";
    case "unavailable":
      return "Sunucuya ulaşılamadı, internet bağlantını kontrol et.";
    case "invalid-argument":
      return e?.message ?? "Geçersiz veri gönderildi.";
    default:
      return `${e?.message ?? "Bilinmeyen hata"} (${code})`;
  }
};

const currentUserOrThrow = () => {
  const user = auth.currentUser;
  if (!user) throw notAuthenticated();
  return user;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ========== ÖNERİ VE ŞİKAYET ========== */

export type FeedbackType = "suggestion" | "complaint";

export type FeedbackCategory = "app" | "content" | "user" | "account" | "other";

export const FEEDBACK_TYPES: { key: FeedbackType; label: string; icon: string }[] = [
  { key: "suggestion", label: "Öneri", icon: "bulb-outline" },
  { key: "complaint", label: "Şikayet", icon: "alert-circle-outline" },
];

export const FEEDBACK_CATEGORIES: { key: FeedbackCategory; label: string }[] = [
  { key: "app", label: "Uygulama / hata" },
  { key: "content", label: "İçerik" },
  { key: "user", label: "Kullanıcı" },
  { key: "account", label: "Hesap" },
  { key: "other", label: "Diğer" },
];

export const FEEDBACK_MESSAGE_MIN = 10;
export const FEEDBACK_MESSAGE_MAX = 1000;

export const sendFeedback = async ({
  type,
  category,
  message,
}: {
  type: FeedbackType;
  category: FeedbackCategory;
  message: string;
}) => {
  const user = currentUserOrThrow();
  const text = message.trim();
  if (text.length < FEEDBACK_MESSAGE_MIN) {
    throw invalidArgument(`Lütfen en az ${FEEDBACK_MESSAGE_MIN} karakter yaz.`);
  }
  if (text.length > FEEDBACK_MESSAGE_MAX) {
    throw invalidArgument(`Mesaj en fazla ${FEEDBACK_MESSAGE_MAX} karakter olabilir.`);
  }

  await addDoc(collection(db, "feedback"), {
    user_id: user.uid,
    email: user.email ?? null,
    type,
    category,
    message: text,
    status: "open",
    app_version: APP_VERSION,
    platform: Platform.OS,
    created_at: serverTimestamp(),
  });
};

/* ========== HESAP TALEPLERİ ========== */

export type AccountRequestType = "email_change" | "password_reset" | "other";

export type AccountRequestStatus = "pending" | "in_progress" | "completed" | "rejected";

export type AccountRequest = {
  id: string;
  user_id: string;
  email: string | null;
  type: AccountRequestType;
  new_email?: string | null;
  message?: string | null;
  status: AccountRequestStatus;
  admin_note?: string | null;
  created_at?: any;
  updated_at?: any;
};

export const ACCOUNT_REQUEST_TYPES: {
  key: AccountRequestType;
  label: string;
  description: string;
  icon: string;
}[] = [
  {
    key: "email_change",
    label: "E-posta değişikliği",
    description: "Hesabının e-posta adresini değiştirmek için",
    icon: "mail-outline",
  },
  {
    key: "password_reset",
    label: "Şifre değişikliği",
    description: "Onaylanınca e-postana sıfırlama bağlantısı gönderilir",
    icon: "key-outline",
  },
  {
    key: "other",
    label: "Diğer",
    description: "Hesabınla ilgili başka bir talep",
    icon: "help-circle-outline",
  },
];

export const ACCOUNT_REQUEST_STATUS_LABELS: Record<AccountRequestStatus, string> = {
  pending: "Bekliyor",
  in_progress: "İşleniyor",
  completed: "Tamamlandı",
  rejected: "Reddedildi",
};

export const REQUEST_MESSAGE_MAX = 500;

export const createAccountRequest = async ({
  type,
  newEmail,
  message,
  existing,
}: {
  type: AccountRequestType;
  newEmail?: string;
  message?: string;
  /** Aynı türde açık talep varsa yenisi oluşturulmaz. */
  existing: AccountRequest[];
}) => {
  const user = currentUserOrThrow();
  const note = (message ?? "").trim();
  const email = (newEmail ?? "").trim().toLowerCase();

  const hasOpen = existing.some(
    (r) => r.type === type && (r.status === "pending" || r.status === "in_progress")
  );
  if (hasOpen) {
    throw invalidArgument("Bu türde zaten açık bir talebin var. Sonuçlanmasını bekle.");
  }

  if (type === "email_change") {
    if (!EMAIL_RE.test(email)) throw invalidArgument("Geçerli bir e-posta adresi yaz.");
    if (email === (user.email ?? "").toLowerCase()) {
      throw invalidArgument("Yeni e-posta mevcut adresinle aynı olamaz.");
    }
  }
  if (type === "other" && !note) {
    throw invalidArgument("\"Diğer\" talebi için kısa bir açıklama yazmalısın.");
  }
  if (note.length > REQUEST_MESSAGE_MAX) {
    throw invalidArgument(`Açıklama en fazla ${REQUEST_MESSAGE_MAX} karakter olabilir.`);
  }

  await addDoc(collection(db, "account_requests"), {
    user_id: user.uid,
    email: user.email ?? null,
    type,
    new_email: type === "email_change" ? email : null,
    message: note || null,
    status: "pending",
    created_at: serverTimestamp(),
  });
};

/** Kullanıcının kendi taleplerini canlı dinler (yeniden eskiye). */
export const subscribeMyAccountRequests = (
  callback: (requests: AccountRequest[]) => void
) => {
  const user = auth.currentUser;
  if (!user) {
    callback([]);
    return () => {};
  }

  // orderBy kullanılmıyor → bileşik indeks gerekmez; sıralama istemcide.
  const q = query(collection(db, "account_requests"), where("user_id", "==", user.uid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ ...(d.data() as any), id: d.id }) as AccountRequest);
      // Yeni yazılan belgede sunucu zamanı henüz gelmemiştir → en üstte gösterilir.
      const ms = (r: AccountRequest) => r.created_at?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
      list.sort((a, b) => ms(b) - ms(a));
      callback(list);
    },
    (error) => {
      console.warn("[support] account_requests dinlenemedi:", error?.code, error?.message);
      callback([]);
    }
  );
};
