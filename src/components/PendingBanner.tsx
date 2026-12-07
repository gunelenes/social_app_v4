import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type Variant = "pending" | "sensitive";

const VARIANTS: Record<
  Variant,
  { icon: keyof typeof Ionicons.glyphMap; text: string; bg: string; fg: string }
> = {
  pending: {
    icon: "time-outline",
    text: "İncelemede: onaylanana kadar yalnızca sen görüyorsun",
    bg: "#fef3c7",
    fg: "#92400e",
  },
  sensitive: {
    icon: "eye-off-outline",
    text: "Hassas içerik olarak işaretlendi: diğerleri bu paylaşımı uyarı perdesiyle görüyor",
    bg: "#f1f5f9",
    fg: "#475569",
  },
};

/**
 * Otomatik moderasyonun işaretlediği içeriğin sahibine gösterilen şerit:
 * incelemede (pending) veya hassas (sensitive).
 */
export default function PendingBanner({
  variant = "pending",
  text,
}: {
  variant?: Variant;
  text?: string;
}) {
  const v = VARIANTS[variant];
  return (
    <View style={[styles.banner, { backgroundColor: v.bg }]}>
      <Ionicons name={v.icon} size={14} color={v.fg} />
      <Text style={[styles.text, { color: v.fg }]}>{text ?? v.text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  text: { flex: 1, fontSize: 12, fontWeight: "600" },
});
