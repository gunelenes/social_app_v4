import { useEffect } from "react";
import {
  setBlockedNoticePresenter,
  showBlockedNotice,
  subscribeMyBlockedContents,
} from "../firebase/appeals";
import { navigationRef } from "../navigation/navigationRef";

/**
 * Engellenen içerik uyarılarının görünmeyen yöneticisi (App.tsx, oturum açıkken):
 * - uyarı kuyruğuna "BlockedNotice" ekranını açan fonksiyonu kaydeder,
 * - sunucu tetikleyicisinin engelleyip blocked_contents'e yazdığı içerikleri dinler.
 * Arayüz BlockedNoticeScreen'de; ekran olarak açıldığı için native modalların üstünde görünür.
 */
export default function BlockedNoticeHost({ uid, navReady }: { uid: string; navReady: boolean }) {
  useEffect(() => {
    if (!navReady) return;
    setBlockedNoticePresenter((notice) => {
      if (!navigationRef.isReady()) return false;
      if (!navigationRef.getRootState()?.routeNames?.includes("Root")) return false;
      (navigationRef as any).navigate("Root", { screen: "BlockedNotice", params: { notice } });
      return true;
    });
    return () => setBlockedNoticePresenter(null);
  }, [navReady, uid]);

  useEffect(
    () => subscribeMyBlockedContents(uid, (items) => items.forEach(showBlockedNotice)),
    [uid]
  );

  return null;
}
