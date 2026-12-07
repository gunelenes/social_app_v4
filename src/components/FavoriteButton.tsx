import { StyleProp, TouchableOpacity, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFavorites } from "../context/FavoritesContext";
import type { FavoriteKind } from "../firebase/favorites";

type Props = {
  kind: FavoriteKind;
  id: string;
  size?: number;
  /** Boş (favori değil) ikonun rengi */
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** Kalp ikonu: dokununca favorilere ekler / çıkarır. */
export default function FavoriteButton({ kind, id, size = 22, color = "#94a3b8", style }: Props) {
  const { isFavorite, toggleFavorite } = useFavorites();
  const active = isFavorite(kind, id);

  return (
    <TouchableOpacity
      onPress={() => toggleFavorite(kind, id)}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      activeOpacity={0.7}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={active ? "Favorilerden çıkar" : "Favorilere ekle"}
    >
      <Ionicons name={active ? "heart" : "heart-outline"} size={size} color={active ? "#ef4444" : color} />
    </TouchableOpacity>
  );
}
