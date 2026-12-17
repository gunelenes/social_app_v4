import { Alert } from "react-native";
import { ProfilePhotoRequiredError } from "./poll";

/** Profil sekmesini düzenleme penceresi açık olarak getirir. */
export const openProfileEdit = (navigation: any) =>
  navigation.navigate("MainTabs", { screen: "Profile", params: { openEdit: Date.now() } });

/**
 * Oy verilemediğinde uyarı gösterir. Sebep eksik profil fotoğrafıysa uyarıya
 * profil düzenlemeye götüren buton eklenir.
 */
export function showVoteError(e: any, onEditProfile: () => void) {
  if (e instanceof ProfilePhotoRequiredError) {
    Alert.alert("Profilini tamamla", e.message, [
      { text: "Vazgeç", style: "cancel" },
      { text: "Profili düzenle", onPress: onEditProfile },
    ]);
    return;
  }
  Alert.alert("Uyarı", e?.message || "Oy kullanılamadı");
}
