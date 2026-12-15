import { useEffect, useRef, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

/*
 * Akış kartlarındaki son yorum önizlemesi.
 *
 * Yalnızca ekranda görünen kartların yorumları dinlenir (FlatList onViewableItemsChanged).
 * Dinleyiciler id kümesine göre farkla açılıp kapanır: akıştaki bir paylaşım güncellenince
 * (tepki, oy) diğer dinleyiciler yeniden açılmaz. Ekrandan çıkan kartın son yorumları
 * bellekte kalır; geri kaydırınca boş görünmez.
 */

const PREVIEW_COUNT = 2;

export function useCommentPreviews(
  postCollection: "posts" | "faculty_posts",
  dateField: "created_date" | "created_at"
) {
  const [previews, setPreviews] = useState<Record<string, any[]>>({});
  const [visibleKey, setVisibleKey] = useState("");
  const subs = useRef(new Map<string, () => void>());

  useEffect(() => {
    const want = new Set(visibleKey ? visibleKey.split(",") : []);
    for (const [id, unsub] of subs.current) {
      if (!want.has(id)) {
        unsub();
        subs.current.delete(id);
      }
    }
    for (const id of want) {
      if (subs.current.has(id)) continue;
      const q = query(
        collection(db, postCollection, id, "comments"),
        orderBy(dateField, "desc"),
        limit(PREVIEW_COUNT)
      );
      subs.current.set(
        id,
        onSnapshot(
          q,
          (snap) =>
            setPreviews((prev) => ({
              ...prev,
              [id]: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
            })),
          (e) => console.warn("[comments] önizleme dinlenemedi:", e?.code)
        )
      );
    }
  }, [visibleKey, postCollection, dateField]);

  // Ekran kapanınca tüm dinleyiciler kapanır.
  useEffect(() => {
    const map = subs.current;
    return () => {
      map.forEach((u) => u());
      map.clear();
    };
  }, []);

  /** FlatList'e verilir; referansı sabit olmalı (FlatList değişmesine izin vermez). */
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: { item?: { id?: string } }[] }) => {
      const ids = viewableItems
        .map((v) => v.item?.id)
        .filter((id): id is string => !!id)
        .sort();
      setVisibleKey(ids.join(","));
    }
  ).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 }).current;

  return { previews, onViewableItemsChanged, viewabilityConfig };
}
