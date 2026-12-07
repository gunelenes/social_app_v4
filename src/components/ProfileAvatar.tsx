import { Image, ImageStyle, StyleProp, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

/**
 * Profil fotoğrafı. Fotoğraf yoksa (yeni kullanıcı, incelemede, silinmiş)
 * gri zemin üzerinde kişi ikonundan oluşan varsayılan boş avatar gösterilir.
 * `style` genişlik/yükseklik/köşe yarıçapını vermeli (ör. { width: 98, height: 98, borderRadius: 49 }).
 */
export default function ProfileAvatar({
  uri,
  style,
}: {
  uri?: string | null;
  style: StyleProp<ImageStyle>;
}) {
  const photo = (uri ?? "").trim();
  if (photo) return <Image source={{ uri: photo }} style={style} />;

  const flat = StyleSheet.flatten(style) ?? {};
  const size = typeof flat.width === "number" ? flat.width : 96;
  return (
    <View
      style={[style as any, styles.empty]}
      accessibilityRole="image"
      accessibilityLabel="Profil fotoğrafı yok"
    >
      <Ionicons name="person" size={Math.round(size * 0.55)} color="#94a3b8" />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { backgroundColor: "#e2e8f0", alignItems: "center", justifyContent: "center" },
});
