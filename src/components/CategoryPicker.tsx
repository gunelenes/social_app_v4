import { ScrollView, StyleSheet, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { LISTING_CATEGORIES, type ListingCategory } from "../constants/listingCategories";

/** İlan oluşturma / düzenleme formundaki kategori seçici. */
export default function CategoryPicker({
  value,
  onChange,
}: {
  value: ListingCategory | null;
  onChange: (key: ListingCategory) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      keyboardShouldPersistTaps="handled"
    >
      {LISTING_CATEGORIES.map((c) => {
        const selected = value === c.key;
        return (
          <TouchableOpacity
            key={c.key}
            style={[styles.chip, selected && styles.chipSelected]}
            onPress={() => onChange(c.key)}
            activeOpacity={0.8}
          >
            <Ionicons name={c.icon} size={16} color={selected ? "#fff" : "#667eea"} />
            <Text style={[styles.text, selected && styles.textSelected]}>{c.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 2 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: "#e2e8f0",
  },
  chipSelected: {
    backgroundColor: "#667eea",
    borderColor: "#667eea",
  },
  text: { fontSize: 14, fontWeight: "700", color: "#1e293b" },
  textSelected: { color: "#fff" },
});
