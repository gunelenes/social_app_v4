import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

/** Satılan ilanlarda gösterilen "SATILDI" rozeti (akış kartı, detay, favoriler). */
export default function SoldBadge({
  size = "md",
  style,
}: {
  size?: "sm" | "md";
  style?: StyleProp<ViewStyle>;
}) {
  const sm = size === "sm";
  return (
    <View style={[styles.badge, sm && styles.badgeSm, style]}>
      <Ionicons name="checkmark-done" size={sm ? 11 : 13} color="#fff" />
      <Text style={[styles.text, sm && styles.textSm]}>SATILDI</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#dc2626",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  badgeSm: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  text: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  textSm: {
    fontSize: 10,
  },
});
