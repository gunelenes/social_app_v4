import { useLayoutEffect, useMemo } from "react";
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFavorites } from "../context/FavoritesContext";
import { useSafety } from "../context/SafetyContext";
import { useFavoritePreviews } from "../hooks/useFavoritePreviews";
import { isHiddenByModeration } from "../firebase/moderation";
import { downloadAndShareFile } from "../utils/downloadFile";
import FavoriteButton from "../components/FavoriteButton";
import { EmptyState, LoadingState, NoFilterResults } from "../components/EmptyState";

type IconName = keyof typeof Ionicons.glyphMap;

const TYPES: Record<string, { label: string; icon: IconName }> = {
  note: { label: "Not", icon: "document-text-outline" },
  image: { label: "Fotoğraf", icon: "image-outline" },
  file: { label: "Dosya", icon: "attach-outline" },
  poll: { label: "Anket", icon: "stats-chart-outline" },
};

/**
 * Fakülte Favorilerim: favorilere eklenen fakülte paylaşımları / ders notları.
 * Fakülte paylaşımlarının ayrı bir detay ekranı olmadığı için her kayıt burada kart olarak gösterilir.
 */
export default function FavoriteFacultyPostsScreen({ navigation }: any) {
  const { facultyList, facultyLoaded } = useFavorites();
  const { isUserHidden, hiddenPostIds } = useSafety();
  const previews = useFavoritePreviews("faculty", facultyList);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Fakülte Favorilerim",
      headerBackTitle: "Geri",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  // İncelemedeki, şikayet edilip gizlenen ve engellenen / sessize alınan kişilerin paylaşımları gösterilmez
  const visible = useMemo(
    () =>
      facultyList.filter((f) => {
        const p = previews[f.id];
        if (!p || p === "deleted") return true;
        return (
          !isHiddenByModeration(p, p.user_id) && !isUserHidden(p.user_id) && !hiddenPostIds.has(f.id)
        );
      }),
    [facultyList, previews, isUserHidden, hiddenPostIds]
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={visible}
        keyExtractor={(f) => f.id}
        contentContainerStyle={[styles.list, visible.length === 0 && styles.listEmpty]}
        ListEmptyComponent={
          !facultyLoaded ? (
            <LoadingState text="Favoriler yükleniyor..." />
          ) : facultyList.length > 0 ? (
            <NoFilterResults />
          ) : (
            <EmptyState
              icon="heart-outline"
              title="Henüz favori paylaşımın yok"
              description="Fakülte akışındaki ders notlarını ve paylaşımları kalbe dokunarak buraya kaydedebilirsin."
              actionLabel="Fakülte akışına git"
              actionIcon="school-outline"
              onAction={() => navigation.navigate("FacultyFeed")}
            />
          )
        }
        renderItem={({ item }) => {
          const p = previews[item.id];

          if (p === "deleted") {
            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.iconBox}>
                    <Ionicons name="trash-outline" size={20} color="#94a3b8" />
                  </View>
                  <Text style={[styles.title, styles.flex]}>Bu paylaşım kaldırılmış</Text>
                  <FavoriteButton kind="faculty" id={item.id} />
                </View>
              </View>
            );
          }

          const type = TYPES[p?.type ?? ""] ?? { label: "Paylaşım", icon: "document-outline" as IconName };

          return (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.iconBox}>
                  <Ionicons name={type.icon} size={20} color="#667eea" />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={1}>
                    {p ? `@${p.username ?? "kullanıcı"}` : "Yükleniyor..."}
                  </Text>
                  {!!p && (
                    <Text style={styles.meta}>
                      {type.label}
                      {p.faculty ? ` · ${p.faculty}` : ""}
                    </Text>
                  )}
                </View>
                <FavoriteButton kind="faculty" id={item.id} />
              </View>

              {!!p?.text && (
                <Text style={styles.text} numberOfLines={4}>
                  {p.text}
                </Text>
              )}

              {!!p?.image_url && <Image source={{ uri: p.image_url }} style={styles.image} />}

              {p?.type === "poll" && Array.isArray(p.poll_options) && (
                <View style={styles.poll}>
                  {p.poll_options.map((o: any, i: number) => (
                    <Text key={i} style={styles.pollOption} numberOfLines={1}>
                      • {o?.text} ({o?.votes ?? 0})
                    </Text>
                  ))}
                </View>
              )}

              {!!p?.file_url && (
                <TouchableOpacity
                  style={styles.fileBtn}
                  activeOpacity={0.7}
                  onPress={() => downloadAndShareFile(p.file_url, p.file_name || "dosya")}
                >
                  <Ionicons name="download-outline" size={16} color="#667eea" />
                  <Text style={styles.fileText} numberOfLines={1}>
                    {p.file_name || "Dosyayı aç"}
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
  listEmpty: { flexGrow: 1 },
  flex: { flex: 1 },
  card: {
    padding: 12,
    gap: 10,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  meta: { fontSize: 12, color: "#94a3b8", marginTop: 2 },
  text: { fontSize: 14, color: "#334155", lineHeight: 20 },
  image: { width: "100%", height: 180, borderRadius: 12, backgroundColor: "#e5e7eb" },
  poll: { gap: 4 },
  pollOption: { fontSize: 13, color: "#475569" },
  fileBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  fileText: { flex: 1, fontSize: 13, fontWeight: "700", color: "#667eea" },
});
