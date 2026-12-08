import { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { auth } from "../firebase/firebaseConfig";
import {
  REACTIONS,
  ReactionCollection,
  ReactionKey,
  setReaction,
  summarizeReactions,
} from "../firebase/reactions";

type Props = {
  collection: ReactionCollection;
  postId: string;
  /** Gönderi belgesindeki reactions haritası ({ uid: anahtar }) */
  reactions?: Record<string, unknown> | null;
};

/**
 * Hızlı emoji tepkileri. Dokununca tepki eklenir, aynısına tekrar dokununca kaldırılır,
 * başka bir emojiye dokununca değişir. Seçili tepki vurgulanır.
 */
export default function ReactionBar({ collection, postId, reactions }: Props) {
  const uid = auth.currentUser?.uid;
  const summary = useMemo(() => summarizeReactions(reactions, uid), [reactions, uid]);
  // İyimser durum: yazma sürerken gösterilen tepki (undefined = sunucudaki durum geçerli)
  const [pending, setPending] = useState<ReactionKey | null | undefined>(undefined);

  const mine = pending === undefined ? summary.mine : pending;
  const counts = { ...summary.counts };
  if (pending !== undefined && pending !== summary.mine) {
    if (summary.mine) counts[summary.mine] = Math.max(0, counts[summary.mine] - 1);
    if (pending) counts[pending] += 1;
  }

  const handlePress = async (key: ReactionKey) => {
    if (!uid || pending !== undefined) return;
    const next = mine === key ? null : key;
    setPending(next);
    try {
      await setReaction(collection, postId, next);
    } catch (e: any) {
      console.warn("[reactions] yazılamadı:", e?.code, e?.message);
      Alert.alert("Tepki verilemedi", "Lütfen biraz sonra tekrar dene.");
    } finally {
      setPending(undefined);
    }
  };

  return (
    <View style={styles.row}>
      {REACTIONS.map(({ key, emoji, label }) => {
        const selected = mine === key;
        const count = counts[key];
        return (
          <TouchableOpacity
            key={key}
            onPress={() => handlePress(key)}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            style={[styles.chip, selected && styles.chipSelected]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${label} tepkisi, ${count}`}
          >
            <Text style={styles.emoji}>{emoji}</Text>
            {count > 0 && (
              <Text style={[styles.count, selected && styles.countSelected]}>{count}</Text>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 15,
    backgroundColor: "#f8fafc",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  chipSelected: { borderColor: "#667eea", backgroundColor: "#f0f4ff" },
  emoji: { fontSize: 15 },
  count: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  countSelected: { color: "#667eea" },
});
