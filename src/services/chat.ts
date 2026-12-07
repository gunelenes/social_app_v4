import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

/* =========================
   🔐 DETERMINISTIC CHAT ID
========================= */
export function makeDirectChatId(uidA: string, uidB: string) {
  return [uidA, uidB].sort().join("_");
}

/* =========================
   💬 CHAT OLUŞTUR
   - READ YOK
   - Permission safe
========================= */
export async function ensureDirectChat(params: {
  currentUid: string;
  otherUid: string;
  otherUsername?: string;
}) {
  const {
    currentUid,
    otherUid,
    otherUsername = "Kullanıcı",
  } = params;

  const chatId = makeDirectChatId(currentUid, otherUid);

  // Chat dokümanı (varsa merge). lastMessage burada yazılmaz: mevcut sohbet
  // yeniden açıldığında son mesaj özetini siliyordu.
  await setDoc(
    doc(db, "chats", chatId),
    {
      users: [currentUid, otherUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      typing: {},
    },
    { merge: true }
  );

  // SADECE kendi inbox
  const batch = writeBatch(db);

  batch.set(
    doc(db, "userChats", currentUid, "chats", chatId),
    {
      chatId,
      otherUserId: otherUid,
      otherUsername,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();

  return { chatId };
}

/* =========================
   ✍️ TYPING (SAFE)
========================= */
export async function setTyping(params: {
  chatId: string;
  uid: string;
  typing: boolean;
}) {
  const { chatId, uid, typing } = params;

  if (!chatId || !uid) return;

  await setDoc(
    doc(db, "chats", chatId),
    {
      typing: {
        [uid]: typing,
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/* =========================
   👁️ OKUNDU (unreadCount sıfırla)
   - Sayaç Cloud Function (onDirectMessageCreated) tarafından artırılır
========================= */
export async function markChatRead(uid: string, chatId: string) {
  if (!uid || !chatId) return;
  await setDoc(
    doc(db, "userChats", uid, "chats", chatId),
    { unreadCount: 0 },
    { merge: true }
  );
}

/**
 * Sohbet ekranı açıkken kendi inbox kaydını dinler; sayaç artarsa hemen sıfırlar.
 * (Sayaç sunucuda mesajdan biraz sonra arttığı için tek seferlik sıfırlama yetmez.)
 */
export function watchAndClearUnread(uid: string, chatId: string) {
  return onSnapshot(
    doc(db, "userChats", uid, "chats", chatId),
    (snap) => {
      if ((snap.data()?.unreadCount ?? 0) > 0) {
        markChatRead(uid, chatId).catch((e) =>
          console.warn("[chat] okundu yazılamadı:", e?.code ?? e)
        );
      }
    },
    (e) => console.warn("[chat] inbox dinlenemedi:", e?.code ?? e)
  );
}
