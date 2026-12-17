import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

type IconName = keyof typeof Ionicons.glyphMap;

/*
 * Liste ekranları için ortak boş / yükleniyor görünümleri (mor tema).
 * FlatList'te ListEmptyComponent olarak kullanılırken contentContainerStyle'a
 * `flexGrow: 1` verilmeli ki görünüm ekranın ortasına otursun.
 */

type EmptyStateProps = {
  icon: IconName;
  title: string;
  description?: string;
  /** Buton metni; verilmezse buton gösterilmez */
  actionLabel?: string;
  actionIcon?: IconName;
  onAction?: () => void;
};

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionIcon = "add-circle-outline",
  onAction,
}: EmptyStateProps) {
  return (
    <View style={styles.container}>
      <LinearGradient colors={["#f0f4ff", "#e0e7ff"]} style={styles.iconCircle}>
        <Ionicons name={icon} size={52} color="#667eea" />
      </LinearGradient>

      <Text style={styles.title}>{title}</Text>
      {!!description && <Text style={styles.description}>{description}</Text>}

      {!!actionLabel && !!onAction && (
        <TouchableOpacity style={styles.button} onPress={onAction} activeOpacity={0.85}>
          <LinearGradient
            colors={["#667eea", "#764ba2"]}
            style={styles.buttonGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
          >
            <Ionicons name={actionIcon} size={20} color="#fff" />
            <Text style={styles.buttonText}>{actionLabel}</Text>
          </LinearGradient>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Sayfalı listenin altında, sonraki sayfa yüklenirken. */
export function ListFooterLoading() {
  return <ActivityIndicator color="#667eea" style={styles.footerLoading} />;
}

/** Arama sonucu boş döndüğünde. */
export function NoSearchResults({ onClear }: { onClear?: () => void }) {
  return (
    <EmptyState
      icon="search-outline"
      title="Aramanızla eşleşen sonuç bulunamadı"
      description="Farklı bir kelime deneyebilir ya da aramayı temizleyebilirsin."
      actionLabel={onClear ? "Aramayı temizle" : undefined}
      actionIcon="close-circle-outline"
      onAction={onClear}
    />
  );
}

/**
 * Veri var ama filtreden (gizlenen / engellenen / sessize alınan / incelemedeki) sonra liste boş kaldığında.
 */
export function NoFilterResults({ description }: { description?: string }) {
  return (
    <EmptyState
      icon="funnel-outline"
      title="Filtrelerinle eşleşen sonuç bulunamadı"
      description={
        description ??
        "Gizlediğin, sessize aldığın veya engellediğin kişilerin içerikleri burada gösterilmez."
      }
    />
  );
}

export function LoadingState({ text = "Yükleniyor..." }: { text?: string }) {
  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#667eea" />
      <Text style={styles.loadingText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footerLoading: { paddingVertical: 16 },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 48,
  },
  iconCircle: {
    width: 110,
    height: 110,
    borderRadius: 55,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 19,
    fontWeight: "700",
    color: "#1e293b",
    textAlign: "center",
    marginBottom: 8,
  },
  description: {
    fontSize: 15,
    lineHeight: 21,
    color: "#64748b",
    textAlign: "center",
  },
  button: {
    marginTop: 24,
    borderRadius: 24,
    overflow: "hidden",
    shadowColor: "#667eea",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonGradient: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 24,
  },
  buttonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  loadingText: { marginTop: 14, fontSize: 15, color: "#64748b", fontWeight: "600" },
});
