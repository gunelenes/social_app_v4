import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { Favorite, FavoriteKind, favoriteSource } from "../firebase/favorites";

export type FavoritePreview = ({ id: string } & Record<string, any>) | "deleted";

/**
 * Favori kayıtlarında yalnızca id var; içeriği (ilan / fakülte paylaşımı) bir kez getDoc ile çeker.
 * Silinmiş ya da okunamayan içerik "deleted" olarak işaretlenir.
 */
export function useFavoritePreviews(kind: FavoriteKind, list: Favorite[]) {
  const [previews, setPreviews] = useState<Record<string, FavoritePreview>>({});

  useEffect(() => {
    const missing = list.filter((f) => !(f.id in previews));
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(
      missing.map(async (f) => {
        try {
          const snap = await getDoc(doc(db, favoriteSource(kind), f.id));
          return [f.id, snap.exists() ? { id: snap.id, ...snap.data() } : "deleted"] as const;
        } catch {
          return [f.id, "deleted"] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setPreviews((prev) => {
        const next = { ...prev };
        entries.forEach(([id, data]) => {
          next[id] = data as FavoritePreview;
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [kind, list]);

  return previews;
}
