import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PagerState, ScopedPager } from "../firebase/scopedPager";

/*
 * Akış ekranlarının ortak sayfalama durumu (src/firebase/scopedPager.ts).
 *
 * `key` sorguyu tanımlar: değişince (paylaşım grubu, fakülte) ilk sayfadan yeniden başlar.
 * Sorgu için gereken bilgi henüz yoksa `null` verilir.
 * `isVisible` referansı kararlı olmalı (useCallback).
 */
export function usePagedFeed(
  key: string | null,
  open: (callback: (state: PagerState) => void) => ScopedPager,
  isVisible: (post: any) => boolean
) {
  const [state, setState] = useState<PagerState | null>(null);
  const pager = useRef<ScopedPager | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  // Son sayfa istendiğinde görünen paylaşım sayısı
  const countAtLoad = useRef(0);

  useEffect(() => {
    if (key === null) return;
    countAtLoad.current = 0;
    const current = openRef.current(setState);
    pager.current = current;
    return () => {
      current.stop();
      pager.current = null;
    };
  }, [key]);

  const docs = state?.docs;
  const posts = useMemo(() => (docs ?? []).filter(isVisible), [docs, isVisible]);
  const visibleCount = posts.length;
  const hasMore = state?.hasMore ?? false;
  const loadingMore = state?.loadingMore ?? false;

  const loadMore = useCallback(() => {
    countAtLoad.current = visibleCount;
    pager.current?.loadMore();
  }, [visibleCount]);

  // Gelen sayfanın tamamı gizliyse (engelli, sessiz, şikayet edilmiş) liste uzamaz ve
  // onEndReached bir daha tetiklenmeyebilir; sıradaki sayfa kendiliğinden istenir.
  useEffect(() => {
    if (hasMore && !loadingMore && visibleCount <= countAtLoad.current) loadMore();
  }, [docs, hasMore, loadingMore, visibleCount, loadMore]);

  return {
    /** Bu kullanıcıya görünen paylaşımlar */
    posts,
    /** Filtreden önce yüklenen paylaşım var mı (boş durum metnini seçmek için) */
    hasAny: (docs?.length ?? 0) > 0,
    loading: state === null,
    loadingMore,
    loadMore,
  };
}
