import { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { isPollEnded, POLL_DURATIONS, pollTimeLeft } from "../utils/poll";

/** Anket paylaşırken "ne kadar açık kalsın?" seçimi. */
export function PollDurationPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (ms: number | null) => void;
}) {
  return (
    <View style={styles.picker}>
      <View style={styles.titleRow}>
        <Ionicons name="time-outline" size={18} color="#667eea" />
        <Text style={styles.title}>Anket ne kadar açık kalsın?</Text>
      </View>
      <View style={styles.chips}>
        {POLL_DURATIONS.map((d) => {
          const selected = d.ms === value;
          return (
            <TouchableOpacity
              key={d.label}
              onPress={() => onChange(d.ms)}
              style={[styles.chip, selected && styles.chipSelected]}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`Anket süresi: ${d.label}`}
            >
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{d.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.hint}>
        {value === null
          ? "Anket sen silene kadar oylamaya açık kalır."
          : "Süre dolunca oylama kapanır, sonuçlar görünmeye devam eder."}
      </Text>
    </View>
  );
}

/** Anket bitti mi? Ekran açıkken süre dolarsa kendiliğinden güncellenir. */
export function usePollEnded(post: any): boolean {
  const [, tick] = useState(0);
  const ended = isPollEnded(post);
  const running = !ended && !!post?.poll_end_at;

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(timer);
  }, [running]);

  return ended;
}

/** Kalan süre ya da "Anket sona erdi" şeridi; süresiz ankette görünmez. */
export function PollStatus({ post }: { post: any }) {
  const ended = usePollEnded(post);
  const left = pollTimeLeft(post);

  if (ended) {
    return (
      <View style={styles.endedBanner}>
        <Ionicons name="time-outline" size={16} color="#ef4444" />
        <Text style={styles.endedText}>Anket sona erdi</Text>
      </View>
    );
  }
  if (!left) return null;
  return (
    <View style={styles.leftRow}>
      <Ionicons name="time-outline" size={15} color="#64748b" />
      <Text style={styles.leftText}>{left}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 10, marginTop: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  title: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  chipSelected: { backgroundColor: "#eff6ff", borderColor: "#667eea" },
  chipText: { fontSize: 14, fontWeight: "600", color: "#64748b" },
  chipTextSelected: { color: "#667eea", fontWeight: "700" },
  hint: { fontSize: 12, color: "#94a3b8" },

  endedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#fef2f2",
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  endedText: { fontSize: 13, fontWeight: "700", color: "#ef4444" },
  leftRow: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 12 },
  leftText: { fontSize: 13, fontWeight: "600", color: "#64748b" },
});
