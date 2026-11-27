import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

type Props = {
  username?: string;
  photoUrl?: string;
  subtitle?: string;
  actionLabel: string;
  pending?: boolean;
  onAction: () => void;
  onPress?: () => void;
};

/** Engellenenler / Sessize alınanlar listelerindeki ortak satır. */
export default function UserListRow({
  username,
  photoUrl,
  subtitle,
  actionLabel,
  pending = false,
  onAction,
  onPress,
}: Props) {
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={onPress ? 0.7 : 1}
      onPress={onPress}
      disabled={!onPress}
    >
      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={styles.avatar} />
      ) : (
        <LinearGradient colors={["#667eea", "#764ba2"]} style={styles.avatar}>
          <Text style={styles.avatarText}>{username?.charAt(0).toUpperCase() || "?"}</Text>
        </LinearGradient>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.username} numberOfLines={1}>
          @{username || "kullanıcı"}
        </Text>
        {!!subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      <TouchableOpacity
        style={styles.actionBtn}
        onPress={onAction}
        disabled={pending}
        activeOpacity={0.7}
      >
        <Text style={styles.actionText}>{pending ? "..." : actionLabel}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 17, fontWeight: "700" },
  username: { fontSize: 15, fontWeight: "700", color: "#1e293b" },
  subtitle: { fontSize: 13, color: "#64748b", marginTop: 2 },
  actionBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
    minWidth: 76,
    alignItems: "center",
  },
  actionText: { fontSize: 13, fontWeight: "700", color: "#667eea" },
});
