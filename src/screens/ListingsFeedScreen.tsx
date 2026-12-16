import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  Pressable,
  View,
  Dimensions,
  ScrollView,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  collection,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";
import FavoriteButton from "../components/FavoriteButton";
import { EmptyState, LoadingState } from "../components/EmptyState";
import { isHiddenByModeration, isPendingModeration } from "../firebase/moderation";
import PendingBanner from "../components/PendingBanner";
import { subscribeScoped } from "../firebase/access";
import { useSectionDomains } from "../context/AccessContext";
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useState, type ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import SoldBadge from "../components/SoldBadge";
import { openImageViewer } from "../components/ImageViewer";
import { isSold, listingSearchText } from "../firebase/listings";
import { LISTING_CATEGORIES, categoryLabel, type ListingCategory } from "../constants/listingCategories";
import { normalizeTr } from "../utils/names";

const { width } = Dimensions.get("window");
const IMAGE_WIDTH = width - 32;

export default function ListingsFeedScreen({ navigation }: any) {
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { domains: marketDomains, key: marketKey, ready: accessReady } = useSectionDomains("market");
  const [imageIndices, setImageIndices] = useState<Record<string, number>>({});

  /* ---------------- ARAMA / FİLTRE (istemci tarafı) ---------------- */
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ListingCategory | "all">("all");
  const deferredSearch = useDeferredValue(search);

  // Başlık + açıklama, snapshot başına bir kez normalize edilir.
  const searchIndex = useMemo(
    () => listings.map((item) => ({ item, text: listingSearchText(item) })),
    [listings]
  );

  const filtered = useMemo(() => {
    const term = normalizeTr(deferredSearch.trim().replace(/\s+/g, " "));
    return searchIndex
      .filter(
        ({ item, text }) =>
          (categoryFilter === "all" || item.category === categoryFilter) &&
          (!term || text.includes(term))
      )
      .map(({ item }) => item);
  }, [searchIndex, deferredSearch, categoryFilter]);

  const filtersActive = search.trim() !== "" || categoryFilter !== "all";
  const clearFilters = () => {
    setSearch("");
    setCategoryFilter("all");
  };

  /* ---------------- HEADER ---------------- */
  useLayoutEffect(() => {
    navigation.setOptions({
      title: "İlanlar",
      headerBackTitleVisible: false,
      headerStyle: {
        backgroundColor: "#fff",
      },
      headerTintColor: "#1e293b",
      headerTitleStyle: {
        fontWeight: "700",
        fontSize: 20,
      },
    });
  }, []);

  /* ---------------- DATA ---------------- */
  // Yalnızca görünür uzantılardaki ilanlar (kendi uzantım + İlanlar paylaşım grupları).
  useEffect(() => {
    if (!accessReady) return;
    return subscribeScoped("listings", [], "createdAt", marketDomains, (all) => {
      // İncelemedeki (otomatik moderasyon) ve satılan ilanlar yalnızca sahibine gösterilir;
      // sahibi satılan ilanını "SATILDI" rozetiyle görür ve tekrar satışa çıkarabilir.
      const myUid = auth.currentUser?.uid;
      const data = all.filter(
        (item) => !isHiddenByModeration(item, item.uid) && (!isSold(item) || item.uid === myUid)
      );
      setListings(data);
      setLoading(false);

      const indices: Record<string, number> = {};
      data.forEach((item) => {
        indices[item.id] = 0;
      });
      setImageIndices(indices);
    });
  }, [accessReady, marketKey]);

  const handleScroll = (listingId: string, event: any) => {
    const contentOffsetX = event.nativeEvent.contentOffset.x;
    const currentIndex = Math.round(contentOffsetX / IMAGE_WIDTH);
    setImageIndices((prev) => ({
      ...prev,
      [listingId]: currentIndex,
    }));
  };

  /* ---------------- UI ---------------- */
  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {/* Sabit üst alan: başlık, arama, filtreler (FlatList dışında: yazarken klavye kapanmaz) */}
      <View style={styles.topArea}>
        <View style={styles.listHeader}>
          <Text style={styles.listTitle}>Kampüs Market</Text>
          <TouchableOpacity
            style={styles.favoritesLink}
            onPress={() => navigation.navigate("MarketFavorites")}
            activeOpacity={0.7}
          >
            <Ionicons name="heart" size={16} color="#ef4444" />
            <Text style={styles.favoritesLinkText}>Favorilerim</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="İlanlarda ara..."
            placeholderTextColor="#94a3b8"
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color="#94a3b8" />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          keyboardShouldPersistTaps="handled"
        >
          <FilterChip label="Tümü" selected={categoryFilter === "all"} onPress={() => setCategoryFilter("all")} />
          {LISTING_CATEGORIES.map((c) => (
            <FilterChip
              key={c.key}
              label={c.label}
              icon={c.icon}
              selected={categoryFilter === c.key}
              onPress={() => setCategoryFilter(categoryFilter === c.key ? "all" : c.key)}
            />
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.listContent, filtered.length === 0 && styles.listContentEmpty]}
        ListEmptyComponent={
          loading ? (
            <LoadingState text="İlanlar yükleniyor..." />
          ) : listings.length > 0 && filtersActive ? (
            <EmptyState
              icon="search-outline"
              title="Aramanla eşleşen ilan yok"
              description="Farklı bir kelime dene ya da filtreleri temizle."
              actionLabel="Filtreleri temizle"
              onAction={clearFilters}
            />
          ) : (
            <EmptyState
              icon="pricetag-outline"
              title="Henüz ilan yok"
              description="Kampüs Market'te şu an ilan bulunmuyor. Satmak ya da paylaşmak istediğin bir şey varsa ilk ilanı sen ver."
              actionLabel="İlan oluştur"
              onAction={() => navigation.navigate("CreateListing")}
            />
          )
        }
        renderItem={({ item }) => {
          const currentImageIndex = imageIndices[item.id] || 0;
          const hasMultipleImages = item.images?.length > 1;
          const sold = isSold(item);
          const catLabel = categoryLabel(item.category);

          return (
            <View style={styles.card}>
              {isPendingModeration(item) && <PendingBanner />}
              {/* Header */}
              <View style={styles.cardHeader}>
                {item.userPhoto ? (
                <Image
                  source={{ uri: item.userPhoto }}
                  style={styles.avatarImage}
                />
              ) : (
                <LinearGradient
                  colors={["#667eea", "#764ba2"]}
                  style={styles.avatar}
                >
                  <Text style={styles.avatarText}>
                    {item.username?.charAt(0).toUpperCase()}
                  </Text>
                </LinearGradient>
              )}


                <View style={styles.headerInfo}>
                  <Text style={styles.username}>@{item.username}</Text>
                  <Text style={styles.timestamp}>{catLabel ?? "İlan"}</Text>
                </View>

                {sold ? (
                  <SoldBadge />
                ) : (
                  <LinearGradient
                    colors={["#f59e0b", "#f97316"]}
                    style={styles.badge}
                  >
                    <Text style={styles.badgeText}>İLAN</Text>
                  </LinearGradient>
                )}

                {item.uid !== auth.currentUser?.uid && (
                  <FavoriteButton kind="market" id={item.id} style={styles.favoriteButton} />
                )}
              </View>

              {/* Text */}
              <Text style={styles.shortText}>{item.shortText}</Text>

              {/* Images */}
              {item.images?.length > 0 && (
                <View style={[styles.imageSliderContainer, sold && styles.soldImages]}>
                  <ScrollView
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    onScroll={(e) => handleScroll(item.id, e)}
                    scrollEventThrottle={16}
                    snapToInterval={IMAGE_WIDTH}
                    decelerationRate="fast"
                  >
                    {item.images.map((img: string, i: number) => (
                      <Pressable key={i} style={styles.imageWrapper} onPress={() => openImageViewer(item.images, i)}>
                        <Image source={{ uri: img }} style={styles.image} />
                      </Pressable>
                    ))}
                  </ScrollView>

                  {hasMultipleImages && (
                    <>
                      <View style={styles.imageCounter}>
                        <Text style={styles.imageCounterText}>
                          {currentImageIndex + 1} / {item.images.length}
                        </Text>
                      </View>

                      <View style={styles.dotsContainer}>
                        {item.images.map((_: any, i: number) => (
                          <View
                            key={i}
                            style={[
                              styles.dot,
                              currentImageIndex === i && styles.activeDot,
                            ]}
                          />
                        ))}
                      </View>
                    </>
                  )}
                </View>
              )}

              {/* Button */}
              <TouchableOpacity
                style={styles.detailButton}
                onPress={() =>
                  navigation.navigate("ListingDetail", { listing: item })
                }
              >
                <LinearGradient
                  colors={["#667eea", "#764ba2"]}
                  style={styles.detailGradient}
                >
                  <Text style={styles.detailText}>İlanı İncele</Text>
                  <Ionicons name="arrow-forward" size={18} color="#fff" />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          );
        }}
      />

      {/* FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate("CreateListing")}
      >
        <LinearGradient
          colors={["#667eea", "#764ba2"]}
          style={styles.fabGradient}
        >
          <Ionicons name="add" size={28} color="#fff" />
        </LinearGradient>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

function FilterChip({
  label,
  icon,
  selected,
  onPress,
}: {
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.chip, selected && styles.chipSelected]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {icon && <Ionicons name={icon} size={14} color={selected ? "#fff" : "#667eea"} />}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ---------------- STYLES ---------------- */

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f7fa",
  },

  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 120,
  },

  topArea: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
  },

  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 12,
    height: 44,
  },

  searchInput: {
    flex: 1,
    fontSize: 15,
    color: "#1e293b",
    paddingVertical: 0,
  },

  chipRow: {
    flexDirection: "row",
    gap: 8,
  },

  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },

  chipSelected: {
    backgroundColor: "#667eea",
    borderColor: "#667eea",
  },

  chipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1e293b",
  },

  chipTextSelected: {
    color: "#fff",
  },

  soldImages: {
    opacity: 0.55,
  },

  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    marginBottom: 20,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
    overflow: "hidden",
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
  },

  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  avatarText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
  },

  headerInfo: {
    flex: 1,
  },

  username: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1e293b",
  },

  timestamp: {
    fontSize: 13,
    color: "#94a3b8",
  },

  favoriteButton: {
    marginLeft: 10,
  },
  listContentEmpty: {
    flexGrow: 1,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  listTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1e293b",
  },
  favoritesLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#fee2e2",
  },
  favoritesLinkText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1e293b",
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },

  badgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
  },

  shortText: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: "600",
    color: "#1e293b",
    paddingHorizontal: 16,
    marginBottom: 16,
  },

  imageSliderContainer: {
    marginBottom: 16,
  },

  imageWrapper: {
    width: IMAGE_WIDTH,
    paddingHorizontal: 16,
  },

  image: {
    width: "100%",
    height: 280,
    borderRadius: 16,
  },

  imageCounter: {
    position: "absolute",
    top: 16,
    right: 28,
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },

  imageCounterText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },

  dotsContainer: {
    position: "absolute",
    bottom: 16,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },

  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.5)",
  },

  activeDot: {
    width: 20,
    backgroundColor: "#fff",
  },

  detailButton: {
    margin: 16,
    borderRadius: 14,
    overflow: "hidden",
  },

  detailGradient: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 14,
    gap: 8,
  },

  detailText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },

  fab: {
    position: "absolute",
    right: 20,
    bottom: 20,
  },
    avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 12,
    backgroundColor: "#e5e7eb",
  },

  fabGradient: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
