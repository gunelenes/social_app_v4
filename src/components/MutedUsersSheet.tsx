import { useState } from "react";
import {
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { describeMuteError, unmuteUser } from "../firebase/mutes";
import { useMutedUsers } from "../hooks/useMutedUsers";

const { height } = Dimensions.get("window");

type Props = {
  visible: boolean;
  onClose: () => void;
};

/** Kendi profilimden erişilen "Sessize alınanlar" listesi. */
export default function MutedUsersSheet({ visible, onClose }: Props) {
  const { mutedList } = useMutedUsers();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const handleUnmute = async (uid: string) => {
    setPendingId(uid);
    try {
      await unmuteUser(uid);
    } catch (e: any) {
      Alert.alert("Sessizden çıkarılamadı", describeMuteError(e));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>Sessize alınanlar</Text>
          <Text style={styles.subtitle}>
            Bu kişilerin paylaşımları akışında görünmez. Sessize alındıklarını bilmezler.
          </Text>

          <FlatList
            data={mutedList}
            keyExtractor={(m) => m.muted_user_id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Ionicons name="volume-high-outline" size={36} color="#c7d2fe" />
                <Text style={styles.emptyText}>Sessize aldığın kimse yok.</Text>
              </View>
            }
            renderItem={({ item }) => (
              <View style={styles.row}>
                {item.profile_photo_url ? (
                  <Image source={{ uri: item.profile_photo_url }} style={styles.avatar} />
                ) : (
                  <LinearGradient colors={["#667eea", "#764ba2"]} style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {item.username?.charAt(0).toUpperCase() || "?"}
                    </Text>
                  </LinearGradient>
                )}
                <Text style={styles.username} numberOfLines={1}>
                  @{item.username || "kullanıcı"}
                </Text>
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => handleUnmute(item.muted_user_id)}
                  disabled={pendingId === item.muted_user_id}
                  activeOpacity={0.7}
                >
                  <Text style={styles.removeText}>
                    {pendingId === item.muted_user_id ? "..." : "Kaldır"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          />

          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={styles.closeText}>Kapat</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: height * 0.75,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  handle: {
    width: 36,
    height: 4,
    backgroundColor: "#cbd5e1",
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#1e293b" },
  subtitle: { fontSize: 13, color: "#64748b", marginTop: 4, marginBottom: 12 },
  list: { gap: 10, paddingBottom: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  username: { flex: 1, fontSize: 15, fontWeight: "700", color: "#1e293b" },
  removeBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  removeText: { fontSize: 13, fontWeight: "700", color: "#667eea" },
  empty: { alignItems: "center", paddingVertical: 28, gap: 8 },
  emptyText: { fontSize: 14, color: "#94a3b8", fontWeight: "600" },
  closeBtn: {
    marginTop: 12,
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  closeText: { fontSize: 15, fontWeight: "700", color: "#667eea" },
});
