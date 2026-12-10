import { useLayoutEffect, useMemo } from "react";
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFavorites } from "../context/FavoritesContext";
import { useSafety } from "../context/SafetyContext";
import { useFavoritePreviews } from "../hooks/useFavoritePreviews";
import { isHiddenByModeration } from "../firebase/moderation";
import FavoriteButton from "../components/FavoriteButton";
import { EmptyState, LoadingState, NoFilterResults } from "../components/EmptyState";
import SoldBadge from "../components/SoldBadge";
import { isSold } from "../firebase/listings";

/** Market Favorilerim: favorilere eklenen ilanlar. */
export default function FavoriteListingsScreen({ navigation }: any) {
  const { marketList, marketLoaded } = useFavorites();
  const { isUserHidden } = useSafety();
  const previews = useFavoritePreviews("market", marketList);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Market Favorilerim",
      headerBackTitle: "Geri",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  // İncelemedeki ilanlar ve engellenen / sessize alınan kişilerin ilanları gösterilmez
  const visible = useMemo(
    () =>
      marketList.filter((f) => {
        const p = previews[f.id];
        if (!p || p === "deleted") return true;
        return !isHiddenByModeration(p, p.uid) && !isUserHidden(p.uid);
      }),
    [marketList, previews, isUserHidden]
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={visible}
        keyExtractor={(f) => f.id}
        contentContainerStyle={[styles.list, visible.length === 0 && styles.listEmpty]}
        ListEmptyComponent={
          !marketLoaded ? (
            <LoadingState text="Favoriler yükleniyor..." />
          ) : marketList.length > 0 ? (
            <NoFilterResults />
          ) : (
            <EmptyState
              icon="heart-outline"
              title="Henüz favori ilanın yok"
              description="Beğendiğin ilanlardaki kalbe dokun, hepsi burada seni beklesin."
              actionLabel="İlanlara göz at"
              actionIcon="pricetag-outline"
              onAction={() => navigation.navigate("MainTabs", { screen: "Listings" })}
            />
          )
        }
        renderItem={({ item }) => {
          const p = previews[item.id];

          if (p === "deleted") {
            return (
              <View style={styles.row}>
                <View style={styles.thumbPlaceholder}>
                  <Ionicons name="trash-outline" size={20} color="#94a3b8" />
                </View>
                <Text style={[styles.title, styles.flex]}>Bu ilan kaldırılmış</Text>
                <FavoriteButton kind="market" id={item.id} />
              </View>
            );
          }

          return (
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.7}
              disabled={!p}
              onPress={() => p && navigation.navigate("ListingDetail", { listing: p })}
            >
              {p?.images?.[0] ? (
                <Image source={{ uri: p.images[0] }} style={styles.thumb} />
              ) : (
                <View style={styles.thumbPlaceholder}>
                  <Ionicons name="pricetag-outline" size={20} color="#667eea" />
                </View>
              )}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>
                  {p ? p.shortText || "İlan" : "Yükleniyor..."}
                </Text>
                <View style={styles.metaRow}>
                  {!!p?.username && <Text style={styles.meta}>@{p.username}</Text>}
                  {isSold(p) && <SoldBadge size="sm" />}
                </View>
              </View>
              <FavoriteButton kind="market" id={item.id} />
            </TouchableOpacity>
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
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: "#e5e7eb" },
  thumbPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  meta: { fontSize: 12, color: "#94a3b8" },
});
