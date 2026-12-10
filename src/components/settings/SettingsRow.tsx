import { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type IconName = keyof typeof Ionicons.glyphMap;

/** Başlıklı, beyaz kartlı ayar grubu. */
export function SettingsSection({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      {!!title && <Text style={styles.sectionTitle}>{title}</Text>}
      <View style={styles.card}>{children}</View>
      {!!footer && <Text style={styles.sectionFooter}>{footer}</Text>}
    </View>
  );
}

type RowProps = {
  icon: IconName;
  label: string;
  subtitle?: string;
  /** Sağda gösterilen değer (ör. e-posta, sürüm) */
  value?: string;
  /** Sağda gösterilen sayı rozeti */
  badge?: number;
  destructive?: boolean;
  loading?: boolean;
  onPress?: () => void;
  isLast?: boolean;
  /** Verilirse satırın sağında açma/kapama anahtarı gösterilir (onPress yerine). */
  toggle?: { value: boolean; onValueChange: (value: boolean) => void; disabled?: boolean };
};

/** İkon + başlık + (açıklama / değer / rozet) + › satırı. */
export function SettingsRow({
  icon,
  label,
  subtitle,
  value,
  badge,
  destructive = false,
  loading = false,
  onPress,
  isLast = false,
  toggle,
}: RowProps) {
  const color = destructive ? "#ef4444" : "#667eea";

  return (
    <TouchableOpacity
      style={[styles.row, !isLast && styles.rowDivider]}
      activeOpacity={onPress ? 0.6 : 1}
      onPress={onPress}
      disabled={!onPress || loading}
      accessibilityRole={onPress ? "button" : "text"}
    >
      <View style={[styles.iconBox, destructive && styles.iconBoxDestructive]}>
        <Ionicons name={icon} size={19} color={color} />
      </View>

      <View style={styles.textBox}>
        <Text style={[styles.label, destructive && styles.labelDestructive]}>{label}</Text>
        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>

      {toggle ? (
        <Switch
          value={toggle.value}
          onValueChange={toggle.onValueChange}
          disabled={toggle.disabled}
          trackColor={{ true: "#667eea", false: "#e2e8f0" }}
          thumbColor="#fff"
          accessibilityLabel={label}
        />
      ) : loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <>
          {!!value && (
            <Text style={styles.value} numberOfLines={1}>
              {value}
            </Text>
          )}
          {!!badge && badge > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          )}
          {onPress && <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />}
        </>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 22 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
    marginLeft: 6,
  },
  sectionFooter: { fontSize: 12, color: "#94a3b8", marginTop: 6, marginHorizontal: 6 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#f1f5f9",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 56,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  iconBoxDestructive: { backgroundColor: "#fef2f2" },
  textBox: { flex: 1 },
  label: { fontSize: 15, fontWeight: "600", color: "#1e293b" },
  labelDestructive: { color: "#dc2626" },
  subtitle: { fontSize: 12, color: "#64748b", marginTop: 2 },
  value: { fontSize: 14, color: "#94a3b8", maxWidth: 170 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: "#667eea",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
