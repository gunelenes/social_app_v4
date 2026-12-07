import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";
import { useSafety } from "../context/SafetyContext";

/**
 * Tüm sohbetlerdeki okunmamış mesaj toplamı (tab rozeti için).
 * Engellenen / beni engelleyen kişilerle olan sohbetler sayılmaz.
 * Sayaç alanı: userChats/{uid}/chats/{chatId}.unreadCount
 */
export function useUnreadTotal(): number {
  const uid = auth.currentUser?.uid;
  const { isBlockedEitherWay } = useSafety();
  const [rows, setRows] = useState<{ otherUserId?: string; unreadCount?: number }[]>([]);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      collection(db, "userChats", uid, "chats"),
      (snap) => setRows(snap.docs.map((d) => d.data() as any)),
      (e) => console.warn("[unread] dinlenemedi:", e?.code ?? e)
    );
  }, [uid]);

  return useMemo(
    () =>
      rows.reduce(
        (sum, r) =>
          isBlockedEitherWay(r.otherUserId) ? sum : sum + Math.max(0, Number(r.unreadCount) || 0),
        0
      ),
    [rows, isBlockedEitherWay]
  );
}

export const formatBadge = (n: number) => (n > 99 ? "99+" : String(n));
