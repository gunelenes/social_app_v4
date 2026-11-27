import { useSafety } from "../context/SafetyContext";

/**
 * Giriş yapan kullanıcının şikayet ederek gizlediği paylaşımlar.
 * Abonelik SafetyProvider'da tek sefer açılır; bu hook yalnızca okur.
 */
export function useHiddenPosts() {
  const { hiddenPostIds, hiddenList } = useSafety();
  return { hiddenIds: hiddenPostIds, hiddenList };
}
