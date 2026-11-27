import { useEffect, useMemo, useState } from "react";
import { MutedUser, subscribeMutedUsers } from "../firebase/mutes";

/**
 * Giriş yapan kullanıcının sessize aldığı hesapları gerçek zamanlı dinler.
 * Akışlar `mutedIds` ile istemci tarafında filtreleme yapar.
 */
export function useMutedUsers() {
  const [mutedList, setMutedList] = useState<MutedUser[]>([]);

  useEffect(() => subscribeMutedUsers(setMutedList), []);

  const mutedIds = useMemo(
    () => new Set(mutedList.map((m) => m.muted_user_id)),
    [mutedList]
  );

  return { mutedIds, mutedList };
}
