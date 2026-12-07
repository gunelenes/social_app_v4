import { ReactNode } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafety } from "../context/SafetyContext";
import { isSensitive } from "../firebase/moderation";

/*
 * "Hassas içerik" perdesi. Sunucu bir paylaşımı moderation.status = "sensitive"
 * olarak işaretlediyse akış kartının içeriği (metin, görsel, dosya, anket) bu perdenin
 * arkasında kalır. "Yine de Göster" perdeyi bu oturum için kaldırır (SafetyContext.revealedIds).
 */

type GateProps = {
  /** false ise perde yok, içerik doğrudan gösterilir (ör. kendi paylaşımın). */
  active: boolean;
  /** Paylaşım id'si; "göster" durumu bununla tutulur. */
  id: string;
  /** moderation.reason ("küfür/argo", "alkol/tütün"…) */
  reason?: string;
  /** Görsel varsa perdenin arkasında bulanık gösterilir. */
  imageUrl?: string;
  /** "Şikayet Et": şikayet menüsünü doğrudan sebep adımında açar. */
  onReport: () => void;
  children: ReactNode;
};

export default function SensitiveContentGate({
  active,
  id,
  reason,
  imageUrl,
  onReport,
  children,
}: GateProps) {
  const { revealedIds, reveal, unreveal } = useSafety();

  if (!active) return <>{children}</>;

  if (revealedIds.has(id)) {
    return (
      <>
        <View style={styles.revealedBar}>
          <Ionicons name="eye-outline" size={14} color="#64748b" />
          <Text style={styles.revealedText}>Hassas içerik</Text>
          <TouchableOpacity
            onPress={() => unreveal(id)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Hassas içeriği tekrar gizle"
          >
            <Text style={styles.rehideText}>Tekrar Gizle</Text>
          </TouchableOpacity>
        </View>
        {children}
      </>
    );
  }

  return (
    <View style={[styles.curtain, imageUrl ? styles.curtainWithImage : null]}>
      {!!imageUrl && (
        <>
          <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} blurRadius={50} />
          <View style={[StyleSheet.absoluteFill, styles.dim]} />
        </>
      )}
      <View style={styles.curtainInner}>
        <Ionicons name="warning-outline" size={28} color="#fbbf24" />
        <Text style={styles.title}>⚠️ Bu gönderi hassas içerik barındırabilir</Text>
        {!!reason && <Text style={styles.reason}>Sebep: {reason}</Text>}
        <View style={styles.actions}>
          <TouchableOpacity
            style={[styles.button, styles.showButton]}
            onPress={() => reveal(id)}
            activeOpacity={0.8}
            accessibilityLabel="Hassas içeriği yine de göster"
          >
            <Ionicons name="eye-outline" size={16} color="#1e293b" />
            <Text style={styles.showText}>Yine de Göster</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.button, styles.reportButton]}
            onPress={onReport}
            activeOpacity={0.8}
            accessibilityLabel="Paylaşımı şikayet et"
          >
            <Ionicons name="flag-outline" size={16} color="#fff" />
            <Text style={styles.reportText}>Şikayet Et</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

/**
 * Yorum metni için satır içi perde. Bir <Text> döndürür; başka bir <Text>
 * içine gömülebilir (akıştaki "@kullanıcı yorum" önizlemesi gibi).
 */
export function SensitiveCommentText({
  comment,
  isOwner,
}: {
  comment: { id: string; text?: string; moderation?: any };
  isOwner: boolean;
}) {
  const { revealedIds, reveal } = useSafety();
  if (!isSensitive(comment) || isOwner || revealedIds.has(comment.id)) {
    return <Text>{comment.text}</Text>;
  }
  return (
    <Text
      style={styles.commentHidden}
      onPress={() => reveal(comment.id)}
      accessibilityRole="button"
      accessibilityLabel="Hassas yorumu göster"
    >
      Hassas yorum · Göster
    </Text>
  );
}

const styles = StyleSheet.create({
  curtain: {
    backgroundColor: "#1e293b",
    borderRadius: 16,
    overflow: "hidden",
    minHeight: 150,
    justifyContent: "center",
  },
  curtainWithImage: { minHeight: 220 },
  dim: { backgroundColor: "rgba(15, 23, 42, 0.55)" },
  curtainInner: { alignItems: "center", padding: 20, gap: 8 },
  title: { color: "#fff", fontSize: 15, fontWeight: "700", textAlign: "center" },
  reason: { color: "#cbd5e1", fontSize: 13, textAlign: "center" },
  actions: { flexDirection: "row", gap: 10, marginTop: 8 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
  },
  showButton: { backgroundColor: "#fff" },
  showText: { color: "#1e293b", fontWeight: "700", fontSize: 14 },
  reportButton: { backgroundColor: "rgba(255, 255, 255, 0.15)", borderWidth: 1, borderColor: "rgba(255, 255, 255, 0.4)" },
  reportText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  revealedBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  revealedText: { flex: 1, fontSize: 12, fontWeight: "600", color: "#64748b" },
  rehideText: { fontSize: 12, fontWeight: "700", color: "#667eea" },
  commentHidden: { color: "#94a3b8", fontStyle: "italic", fontWeight: "600" },
});
