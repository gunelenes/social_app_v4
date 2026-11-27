import { useEffect, useMemo, useState } from "react";
import { HiddenPost, subscribeHiddenPosts } from "../firebase/reports";

/**
 * Giriş yapan kullanıcının şikayet ederek gizlediği paylaşımları gerçek zamanlı dinler.
 * Akışlar `hiddenIds` ile istemci tarafında filtreleme yapar.
 */
export function useHiddenPosts() {
  const [hiddenList, setHiddenList] = useState<HiddenPost[]>([]);

  useEffect(() => subscribeHiddenPosts(setHiddenList), []);

  const hiddenIds = useMemo(
    () => new Set(hiddenList.map((h) => h.post_id)),
    [hiddenList]
  );

  return { hiddenIds, hiddenList };
}
