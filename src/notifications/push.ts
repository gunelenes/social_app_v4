import { useEffect } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import {
  arrayRemove,
  arrayUnion,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { navigationRef } from "../navigation/navigationRef";

/*
 * Push bildirimleri (istemci tarafı): DM, gönderiye yorum, ankete oy.
 * - Token: users/{uid}/private/push → expoPushTokens (yalnızca sahibi okur)
 * - Tercihler: aynı belgede notification_prefs { comments, polls } (yoksa açık)
 * - Gönderim: functions/src/notifications.ts → onDirectMessageCreated,
 *   functions/src/socialNotifications.ts → yorum / anket bildirimleri
 * - Not: Android'de Expo Go push desteklemez; development build gerekir.
 */

/* ---------- Ön planda gösterim ---------- */

// Kullanıcının şu an açık olan sohbeti; o sohbetin bildirimi banner olarak gösterilmez.
let activeChatId: string | null = null;
export const setActiveChatId = (chatId: string | null) => {
  activeChatId = chatId;
};

Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const data = n.request.content.data as Record<string, unknown> | undefined;
    const inThisChat = data?.type === "dm" && !!activeChatId && data.chatId === activeChatId;
    return {
      shouldShowBanner: !inThisChat,
      shouldShowList: !inThisChat,
      shouldPlaySound: !inThisChat,
      shouldSetBadge: false,
    };
  },
});

/* ---------- Token kaydı ---------- */

let currentToken: string | null = null;
const pushRef = (uid: string) => doc(db, "users", uid, "private", "push");

async function getToken(): Promise<string | null> {
  if (!Device.isDevice) return null; // simülatörde push yok

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("messages", {
      name: "Mesajlar",
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
    });
    await Notifications.setNotificationChannelAsync("social", {
      name: "Yorumlar ve anketler",
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: "default",
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== "granted") return null;

  const projectId =
    Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

export async function registerForPush(uid: string) {
  try {
    const token = await getToken();
    if (!token) return;
    currentToken = token;
    await setDoc(
      pushRef(uid),
      { expoPushTokens: arrayUnion(token), updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch (e: any) {
    // Expo Go (Android) veya izin/ağ hatası: uygulama çalışmaya devam eder
    console.warn("[push] token kaydedilemedi:", e?.message ?? e);
  }
}

/** Çıkıştan ÖNCE çağrılır (yazma için oturum gerekir). */
export async function unregisterPush(uid: string | undefined) {
  Notifications.setBadgeCountAsync(0).catch(() => {});
  if (!uid || !currentToken) return;
  try {
    await updateDoc(pushRef(uid), { expoPushTokens: arrayRemove(currentToken) });
  } catch (e: any) {
    console.warn("[push] token silinemedi:", e?.message ?? e);
  }
  currentToken = null;
}

/** Giriş yapılmış alanda (RootNavigator) bir kez çağrılır. */
export function usePushRegistration(uid: string | undefined) {
  useEffect(() => {
    if (uid) registerForPush(uid);
  }, [uid]);
}

/* ---------- Bildirim tercihleri (Ayarlar) ---------- */

export type NotificationPrefs = { comments: boolean; polls: boolean };

/** Tercihleri canlı dinler; alan yoksa ikisi de açık sayılır (sunucu da böyle yorumlar). */
export function subscribeNotificationPrefs(
  uid: string,
  callback: (prefs: NotificationPrefs) => void
) {
  return onSnapshot(
    pushRef(uid),
    (snap) => {
      const p = snap.get("notification_prefs") ?? {};
      callback({ comments: p.comments !== false, polls: p.polls !== false });
    },
    () => callback({ comments: true, polls: true })
  );
}

export async function setNotificationPref(uid: string, key: keyof NotificationPrefs, value: boolean) {
  await setDoc(pushRef(uid), { notification_prefs: { [key]: value } }, { merge: true });
}

/* ---------- Bildirime dokununca ilgili ekranı aç ---------- */

function openFromResponse(response: Notifications.NotificationResponse | null): boolean {
  const data = response?.notification.request.content.data as Record<string, unknown> | undefined;
  if (!data) return false;
  if (!navigationRef.isReady()) return false;
  if (!navigationRef.getRootState()?.routeNames?.includes("Root")) return false;

  if (data.type === "dm" && typeof data.chatId === "string") {
    navigationRef.navigate("Root", {
      screen: "Chat",
      params: {
        chatId: data.chatId,
        otherUserId: data.otherUserId,
        otherUsername: data.otherUsername,
      },
    });
  } else if (
    (data.type === "comment" || data.type === "poll_vote" || data.type === "appeal") &&
    (data.collection === "posts" || data.collection === "faculty_posts") &&
    typeof data.postId === "string"
  ) {
    navigationRef.navigate("Root", {
      screen: "PostDetail",
      params: { collection: data.collection, postId: data.postId },
    });
  } else {
    return false;
  }
  Notifications.clearLastNotificationResponse();
  return true;
}

/**
 * App.tsx'te kullanılır. `enabled`: kullanıcı giriş yapmış ve navigasyon hazır.
 * Uygulama kapalıyken dokunulan bildirim (soğuk açılış) de burada işlenir.
 */
export function useNotificationNavigation(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    // Soğuk açılış veya girişten önce dokunulmuş bildirim
    openFromResponse(Notifications.getLastNotificationResponse());

    const sub = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    return () => sub.remove();
  }, [enabled]);
}
