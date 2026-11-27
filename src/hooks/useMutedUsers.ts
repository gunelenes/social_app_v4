import { useSafety } from "../context/SafetyContext";

/**
 * Giriş yapan kullanıcının sessize aldığı hesaplar.
 * Abonelik SafetyProvider'da tek sefer açılır; bu hook yalnızca okur.
 */
export function useMutedUsers() {
  const { mutedIds, mutedList } = useSafety();
  return { mutedIds, mutedList };
}
