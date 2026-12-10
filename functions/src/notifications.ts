import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentCreated } from "firebase-functions/v2/firestore";

/*
 * DM bildirimleri.
 * Yeni mesaj gelince alıcının userChats kaydında unreadCount artırılır ve
 * Expo push bildirimi gönderilir.
 * İki taraftan biri diğerini engellediyse hiçbir şey yapılmaz.
 * Mesaj içeriği moderasyona sokulmaz; özel mesajlar bilerek denetlenmez.
 * Push token'ları users/{uid}/private/push → expoPushTokens dizisinde tutulur.
 */

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const BODY_MAX = 100;

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Sohbetteki gönderen olmayan kullanıcıyı döner; geçersiz veride null. */
export function pickReceiver(users: unknown, senderId: string): string | null {
  if (!Array.isArray(users) || users.length !== 2 || !senderId) return null;
  if (!users.includes(senderId)) return null;
  const other = users.find((u) => u !== senderId);
  return typeof other === "string" && other ? other : null;
}

export function truncate(text: string, max = BODY_MAX): string {
  const t = text.trim().replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export const isExpoToken = (t: unknown): t is string =>
  typeof t === "string" && /^Expo(nent)?PushToken\[.+\]$/.test(t);

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  sound: "default";
  channelId: string;
  data: Record<string, string>;
};

export function buildMessages(
  tokens: string[],
  p: { chatId: string; senderId: string; senderName: string; text: string }
): PushMessage[] {
  return tokens.filter(isExpoToken).map((to) => ({
    to,
    title: p.senderName,
    body: truncate(p.text) || "Yeni mesaj",
    sound: "default",
    channelId: "messages",
    data: {
      type: "dm",
      chatId: p.chatId,
      otherUserId: p.senderId,
      otherUsername: p.senderName,
    },
  }));
}

export type Ticket = { status: "ok" | "error"; details?: { error?: string } };

/** Ticket listesinden artık geçersiz olan (DeviceNotRegistered) token'ları bulur. */
export function deadTokens(messages: PushMessage[], tickets: Ticket[]): string[] {
  return tickets.flatMap((t, i) =>
    t?.status === "error" && t.details?.error === "DeviceNotRegistered" && messages[i]
      ? [messages[i].to]
      : []
  );
}

export async function sendExpoPush(messages: PushMessage[]): Promise<Ticket[]> {
  const res = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(messages),
  });
  if (!res.ok) throw new Error(`Expo push HTTP ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { data?: Ticket[] };
  return Array.isArray(json.data) ? json.data : [];
}

export const onDirectMessageCreated = onDocumentCreated(
  "chats/{chatId}/messages/{messageId}",
  async (event) => {
    const msg = event.data?.data();
    if (!msg) return;
    const { chatId } = event.params;
    const senderId = str(msg.senderId);
    const db = getFirestore();

    const chatSnap = await db.doc(`chats/${chatId}`).get();
    const receiverId = pickReceiver(chatSnap.get("users"), senderId);
    if (!receiverId) {
      logger.warn("DM bildirimi: alıcı bulunamadı", { chatId, senderId });
      return;
    }

    // Engel varsa sayaç da push da yok
    const [b1, b2] = await Promise.all([
      db.doc(`blocks/${senderId}_${receiverId}`).get(),
      db.doc(`blocks/${receiverId}_${senderId}`).get(),
    ]);
    if (b1.exists || b2.exists) return;

    await db
      .doc(`userChats/${receiverId}/chats/${chatId}`)
      .set({ unreadCount: FieldValue.increment(1) }, { merge: true });

    const [pushSnap, senderSnap] = await Promise.all([
      db.doc(`users/${receiverId}/private/push`).get(),
      db.doc(`users/${senderId}`).get(),
    ]);
    const tokens: string[] = (pushSnap.get("expoPushTokens") ?? []).filter(isExpoToken);
    if (tokens.length === 0) return;

    const senderName = str(senderSnap.get("username")) || "Yeni mesaj";
    const messages = buildMessages(tokens, {
      chatId,
      senderId,
      senderName,
      text: str(msg.text),
    });

    try {
      const tickets = await sendExpoPush(messages);
      const dead = deadTokens(messages, tickets);
      if (dead.length > 0) {
        await pushSnap.ref.update({ expoPushTokens: FieldValue.arrayRemove(...dead) });
      }
    } catch (e) {
      logger.error("DM push gönderilemedi", { chatId, error: String(e) });
    }
  }
);
