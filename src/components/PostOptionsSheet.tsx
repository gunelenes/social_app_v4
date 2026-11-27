import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { describeMuteError, muteUser, unmuteUser } from "../firebase/mutes";

type SheetPost = {
  user_id: string;
  username?: string;
  profile_photo_url?: string;
};

type Props = {
  post: SheetPost | null;
  /**
   * Paylaşım sahibi zaten sessizde mi? Ekran bu değeri menü açıldığı anda
   * hesaplayıp sabit tutmalı; aksi halde sessize alınca menü kapanırken
   * bir anlığına "sessize alındı" görünümüne geçer.
   */
  isMuted?: boolean;
  onClose: () => void;
};

/**
 * Akış kartlarındaki "⋯" menüsü. Şimdilik tek seçenek: kullanıcıyı sessize al
 * (zaten sessizdeyse: Geri Al / Tamam).
 * İleride "Şikayet Et" gibi seçenekler buraya eklenebilir.
 */
export default function PostOptionsSheet({ post, isMuted = false, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const username = post?.username ?? "kullanıcı";

  const handleUnmute = async () => {
    if (!post || busy) return;
    setBusy(true);
    try {
      await unmuteUser(post.user_id);
      onClose();
    } catch (e: any) {
      console.error("[mute] Sessizden çıkarma hatası:", e);
      Alert.alert("Sessizden çıkarılamadı", describeMuteError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleMute = async () => {
    if (!post || busy) return;
    const target = post;
    setBusy(true);
    try {
      await muteUser(target);
      onClose();
      // iOS'ta modal kapanırken açılan Alert yutulabiliyor; kapanış animasyonunu bekle.
      setTimeout(() => {
        Alert.alert(
          `@${target.username ?? "kullanıcı"} sessize alındı`,
          "Paylaşımlarını artık akışında görmeyeceksin.",
          [
            {
              text: "Geri Al",
              style: "cancel",
              onPress: () => {
                unmuteUser(target.user_id).catch((err) =>
                  Alert.alert("İşlem geri alınamadı", describeMuteError(err))
                );
              },
            },
            { text: "Tamam" },
          ]
        );
      }, 350);
    } catch (e: any) {
      console.error("[mute] Sessize alma hatası:", e);
      Alert.alert("Kullanıcı sessize alınamadı", describeMuteError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={!!post}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.handle} />

          {isMuted ? (
            <>
              {/* Zaten sessizde: bilgi + Geri Al / Tamam */}
              <View style={styles.option}>
                <View style={styles.optionIcon}>
                  <Ionicons name="volume-mute" size={22} color="#667eea" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>@{username} adlı kullanıcı sessize alındı</Text>
                  <Text style={styles.optionSubtitle}>
                    Paylaşımlarını akışında görmüyorsun. Bundan haberi yok.
                  </Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.undoBtn]}
                  onPress={handleUnmute}
                  disabled={busy}
                  activeOpacity={0.7}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color="#667eea" />
                  ) : (
                    <Text style={styles.undoText}>Geri Al</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.okBtn]}
                  onPress={onClose}
                  disabled={busy}
                  activeOpacity={0.8}
                >
                  <Text style={styles.okText}>Tamam</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={styles.option}
                activeOpacity={0.7}
                onPress={handleMute}
                disabled={busy}
              >
                <View style={styles.optionIcon}>
                  {busy ? (
                    <ActivityIndicator size="small" color="#667eea" />
                  ) : (
                    <Ionicons name="volume-mute-outline" size={22} color="#667eea" />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>@{username} adlı kullanıcıyı sessize al</Text>
                  <Text style={styles.optionSubtitle}>
                    Paylaşımlarını akışında görmezsin. Bundan haberi olmaz.
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity style={styles.cancelBtn} onPress={onClose} activeOpacity={0.7}>
                <Text style={styles.cancelText}>Vazgeç</Text>
              </TouchableOpacity>
            </>
          )}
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
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  optionTitle: { fontSize: 15, fontWeight: "700", color: "#1e293b" },
  optionSubtitle: { fontSize: 13, color: "#64748b", marginTop: 2 },
  cancelBtn: {
    marginTop: 12,
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  cancelText: { fontSize: 15, fontWeight: "700", color: "#667eea" },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 12, marginBottom: 8 },
  actionBtn: {
    flex: 1,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
  },
  undoBtn: { backgroundColor: "#f0f4ff", borderWidth: 1, borderColor: "#e0e7ff" },
  undoText: { fontSize: 15, fontWeight: "700", color: "#667eea" },
  okBtn: { backgroundColor: "#667eea" },
  okText: { fontSize: 15, fontWeight: "700", color: "#fff" },
});
