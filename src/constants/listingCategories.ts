import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";

/**
 * Kampüs Market kategorileri. Anahtarlar Firestore'a yazılır (`listings.category`)
 * ve firestore.rules → validListingFields içindeki listeyle aynı kalmalı.
 */
export const LISTING_CATEGORIES = [
  { key: "books", label: "Kitap", icon: "book-outline" },
  { key: "electronics", label: "Elektronik", icon: "phone-portrait-outline" },
  { key: "home", label: "Ev & Yurt", icon: "bed-outline" },
  { key: "sports", label: "Spor", icon: "football-outline" },
  { key: "hobby", label: "Hobi", icon: "color-palette-outline" },
] as const satisfies readonly {
  key: string;
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
}[];

export type ListingCategory = (typeof LISTING_CATEGORIES)[number]["key"];

export const categoryLabel = (key?: string | null): string | null =>
  LISTING_CATEGORIES.find((c) => c.key === key)?.label ?? null;
