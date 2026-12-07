import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

/** Otomatik moderasyonun incelemeye aldığı içeriğin sahibine gösterilen şerit. */
export default function PendingBanner({
  text = "İncelemede: onaylanana kadar yalnızca sen görüyorsun",
}: {
  text?: string;
}) {
  return (
    <View style={styles.banner}>
      <Ionicons name="time-outline" size={14} color="#92400e" />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fef3c7",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  text: { flex: 1, fontSize: 12, fontWeight: "600", color: "#92400e" },
});
