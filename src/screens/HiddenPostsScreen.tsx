import { useEffect, useLayoutEffect, useState } from "react";
import { Alert, FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";
import { describeReportError, unhidePost } from "../firebase/reports";
import { useSafety } from "../context/SafetyContext";
import EmptyList from "../components/settings/EmptyList";

type Preview = { username?: string; text?: string; type?: string } | "deleted";

const TYPE_LABELS: Record<string, string> = {
  note: "Not",
  image: "Fotoğraf",
  file: "Dosya",
  poll: "Anket",
};

export default function HiddenPostsScreen({ navigation }: any) {
  const { hiddenList } = useSafety();
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Gizlenen paylaşımlar",
      headerBackTitle: "Ayarlar",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  // Gizlenen kayıtta yalnızca ID var; önizleme için paylaşımı bir kez çek.
  useEffect(() => {
    const missing = hiddenList.filter((h) => !(h.post_id in previews));
    if (missing.length === 0) return;

    let cancelled = false;
    Promise.all(
      missing.map(async (h) => {
        try {
          const snap = await getDoc(doc(db, h.post_collection ?? "posts", h.post_id));
          return [h.post_id, snap.exists() ? (snap.data() as any) : "deleted"] as const;
        } catch {
          return [h.post_id, "deleted"] as const;
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setPreviews((prev) => {
        const next = { ...prev };
        entries.forEach(([id, data]) => {
          next[id] =
            data === "deleted"
              ? "deleted"
              : { username: data.username, text: data.text, type: data.type };
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [hiddenList]);

  const handleUnhide = async (postId: string) => {
    setPendingId(postId);
    try {
      await unhidePost(postId);
    } catch (e: any) {
      Alert.alert("Geri alınamadı", describeReportError(e));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={hiddenList}
        keyExtractor={(h) => h.post_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={styles.info}>
            Şikayet ettiğin paylaşımlar akışından gizlenir. Geri aldığında şikayetin geçerli kalır.
          </Text>
        }
        ListEmptyComponent={<EmptyList icon="eye-outline" text="Gizlenen paylaşım yok." />}
        renderItem={({ item }) => {
          const preview = previews[item.post_id];
          const deleted = preview === "deleted";
          const data = preview && preview !== "deleted" ? preview : null;

          return (
            <View style={styles.row}>
              <View style={styles.iconBox}>
                <Ionicons
                  name={deleted ? "trash-outline" : "document-text-outline"}
                  size={20}
                  color="#667eea"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>
                  {deleted
                    ? "Paylaşım kaldırılmış"
                    : data
                    ? `@${data.username ?? "kullanıcı"} · ${TYPE_LABELS[data.type ?? ""] ?? "Paylaşım"}`
                    : "Yükleniyor..."}
                </Text>
                {!!data?.text && (
                  <Text style={styles.text} numberOfLines={2}>
                    {data.text}
                  </Text>
                )}
                {item.post_collection === "faculty_posts" && (
                  <Text style={styles.meta}>Fakültem</Text>
                )}
              </View>
              {!deleted && (
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => handleUnhide(item.post_id)}
                  disabled={pendingId === item.post_id}
                  activeOpacity={0.7}
                >
                  <Text style={styles.actionText}>
                    {pendingId === item.post_id ? "..." : "Geri al"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  list: { padding: 16, gap: 10 },
  info: { fontSize: 13, color: "#64748b", marginBottom: 6, marginHorizontal: 4 },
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
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  text: { fontSize: 13, color: "#64748b", marginTop: 2 },
  meta: { fontSize: 12, color: "#94a3b8", marginTop: 2 },
  actionBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  actionText: { fontSize: 13, fontWeight: "700", color: "#667eea" },
});
