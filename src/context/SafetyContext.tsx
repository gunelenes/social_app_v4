import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { MutedUser, subscribeMutedUsers } from "../firebase/mutes";
import { HiddenPost, subscribeHiddenPosts } from "../firebase/reports";
import { BlockRecord, subscribeBlockedBy, subscribeMyBlocks } from "../firebase/blocks";

/**
 * Sessize alma, engelleme ve gizlenen paylaşım aboneliklerini uygulama genelinde
 * tek bir yerde açar. Ekranlar bu context'i okur; her ekran ayrı listener açmaz.
 * Yalnızca giriş yapılmış ağacın (RootNavigator) içinde kullanılır.
 */
type SafetyState = {
  mutedList: MutedUser[];
  blockedList: BlockRecord[];
  hiddenList: HiddenPost[];
  mutedIds: Set<string>;
  /** Benim engellediklerim */
  blockedIds: Set<string>;
  /** Beni engelleyenler */
  blockedByIds: Set<string>;
  hiddenPostIds: Set<string>;
  /** İki taraftan biri engellediyse true (mesajlaşma, profil görünürlüğü). */
  isBlockedEitherWay: (uid?: string | null) => boolean;
  /** Sessize alınmış ya da iki yönden biri engellenmişse true (akış/yorum/arama filtresi). */
  isUserHidden: (uid?: string | null) => boolean;
  /**
   * Bu oturumda "Yine de Göster" ile açılan hassas içerik (paylaşım/yorum id'leri).
   * Yalnızca bellekte tutulur; uygulama kapanınca perde geri gelir.
   */
  revealedIds: Set<string>;
  reveal: (id: string) => void;
  unreveal: (id: string) => void;
};

const SafetyContext = createContext<SafetyState | null>(null);

export function SafetyProvider({ children }: { children: ReactNode }) {
  const [mutedList, setMutedList] = useState<MutedUser[]>([]);
  const [blockedList, setBlockedList] = useState<BlockRecord[]>([]);
  const [blockedByList, setBlockedByList] = useState<BlockRecord[]>([]);
  const [hiddenList, setHiddenList] = useState<HiddenPost[]>([]);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  const reveal = useCallback((id: string) => {
    setRevealedIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);

  const unreveal = useCallback((id: string) => {
    setRevealedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  useEffect(() => subscribeMutedUsers(setMutedList), []);
  useEffect(() => subscribeMyBlocks(setBlockedList), []);
  useEffect(() => subscribeBlockedBy(setBlockedByList), []);
  useEffect(() => subscribeHiddenPosts(setHiddenList), []);

  const mutedIds = useMemo(() => new Set(mutedList.map((m) => m.muted_user_id)), [mutedList]);
  const blockedIds = useMemo(() => new Set(blockedList.map((b) => b.blocked_id)), [blockedList]);
  const blockedByIds = useMemo(
    () => new Set(blockedByList.map((b) => b.blocker_id)),
    [blockedByList]
  );
  const hiddenPostIds = useMemo(() => new Set(hiddenList.map((h) => h.post_id)), [hiddenList]);

  const isBlockedEitherWay = useCallback(
    (uid?: string | null) => !!uid && (blockedIds.has(uid) || blockedByIds.has(uid)),
    [blockedIds, blockedByIds]
  );

  const isUserHidden = useCallback(
    (uid?: string | null) => !!uid && (mutedIds.has(uid) || isBlockedEitherWay(uid)),
    [mutedIds, isBlockedEitherWay]
  );

  const value = useMemo<SafetyState>(
    () => ({
      mutedList,
      blockedList,
      hiddenList,
      mutedIds,
      blockedIds,
      blockedByIds,
      hiddenPostIds,
      isBlockedEitherWay,
      isUserHidden,
      revealedIds,
      reveal,
      unreveal,
    }),
    [mutedList, blockedList, hiddenList, mutedIds, blockedIds, blockedByIds, hiddenPostIds, isBlockedEitherWay, isUserHidden, revealedIds, reveal, unreveal]
  );

  return <SafetyContext.Provider value={value}>{children}</SafetyContext.Provider>;
}

export function useSafety(): SafetyState {
  const ctx = useContext(SafetyContext);
  if (!ctx) throw new Error("useSafety, SafetyProvider içinde kullanılmalı");
  return ctx;
}
