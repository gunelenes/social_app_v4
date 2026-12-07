import { useEffect, useLayoutEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { auth } from "../firebase/firebaseConfig";
import {
  ACCOUNT_REQUEST_STATUS_LABELS,
  ACCOUNT_REQUEST_TYPES,
  AccountRequest,
  AccountRequestStatus,
  AccountRequestType,
  REQUEST_MESSAGE_MAX,
  createAccountRequest,
  describeSupportError,
  subscribeMyAccountRequests,
} from "../firebase/support";

const STATUS_COLORS: Record<AccountRequestStatus, { bg: string; fg: string }> = {
  pending: { bg: "#fef3c7", fg: "#b45309" },
  in_progress: { bg: "#dbeafe", fg: "#1d4ed8" },
  completed: { bg: "#dcfce7", fg: "#15803d" },
  rejected: { bg: "#fee2e2", fg: "#b91c1c" },
};

const typeLabel = (t: AccountRequestType) =>
  ACCOUNT_REQUEST_TYPES.find((x) => x.key === t)?.label ?? t;

const formatDate = (ts: any) => {
  const d: Date | undefined = ts?.toDate?.();
  if (!d) return "Az önce";
  return d.toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
};

export default function AccountRequestsScreen({ navigation }: any) {
  const [type, setType] = useState<AccountRequestType>("email_change");
  const [newEmail, setNewEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [requests, setRequests] = useState<AccountRequest[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const currentEmail = auth.currentUser?.email ?? "";

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Taleplerim",
      headerBackTitle: "Ayarlar",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  useEffect(() => {
    const unsub = subscribeMyAccountRequests((list) => {
      setRequests(list);
      setLoadingList(false);
    });
    return unsub;
  }, []);

  const hasOpenOfType = requests.some(
    (r) => r.type === type && (r.status === "pending" || r.status === "in_progress")
  );
  const canSend =
    !sending &&
    !hasOpenOfType &&
    (type !== "email_change" || newEmail.trim().length > 0) &&
    (type !== "name_change" || (firstName.trim().length >= 2 && lastName.trim().length >= 2)) &&
    (type !== "other" || message.trim().length > 0);

  const submit = async () => {
    setSending(true);
    try {
      await createAccountRequest({
        type,
        newEmail,
        firstName,
        lastName,
        message,
        existing: requests,
      });
      setNewEmail("");
      setFirstName("");
      setLastName("");
      setMessage("");
      Alert.alert(
        "Talebin alındı",
        type === "password_reset"
          ? `Talebin onaylandığında ${currentEmail} adresine şifre sıfırlama bağlantısı gönderilecek.`
          : "Talebin yönetim ekibine iletildi. Durumunu bu ekrandan takip edebilirsin."
      );
    } catch (e: any) {
      console.error("[requests] oluşturulamadı:", e);
      Alert.alert("Gönderilemedi", describeSupportError(e));
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => {
    if (!canSend) return;
    submit();
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>Yeni talep</Text>
          <View style={styles.card}>
            {ACCOUNT_REQUEST_TYPES.map((t, i) => {
              const active = t.key === type;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.typeRow, i < ACCOUNT_REQUEST_TYPES.length - 1 && styles.divider]}
                  onPress={() => setType(t.key)}
                  activeOpacity={0.7}
                  disabled={sending}
                >
                  <View style={styles.iconBox}>
                    <Ionicons name={t.icon as any} size={19} color="#667eea" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.typeLabel}>{t.label}</Text>
                    <Text style={styles.typeDesc}>{t.description}</Text>
                  </View>
                  <Ionicons
                    name={active ? "radio-button-on" : "radio-button-off"}
                    size={22}
                    color={active ? "#667eea" : "#cbd5e1"}
                  />
                </TouchableOpacity>
              );
            })}
          </View>

          {type === "email_change" && (
            <>
              <Text style={styles.label}>Mevcut e-posta</Text>
              <Text style={styles.readonly}>{currentEmail}</Text>
              <Text style={styles.label}>Yeni e-posta</Text>
              <TextInput
                style={styles.input}
                value={newEmail}
                onChangeText={setNewEmail}
                placeholder="ornek@universite.edu.tr"
                placeholderTextColor="#94a3b8"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                editable={!sending}
              />
            </>
          )}

          {type === "name_change" && (
            <>
              <Text style={styles.label}>Doğru ad</Text>
              <TextInput
                style={styles.input}
                value={firstName}
                onChangeText={setFirstName}
                placeholder="Örn. Enes"
                placeholderTextColor="#94a3b8"
                autoCapitalize="words"
                maxLength={30}
                editable={!sending}
              />
              <Text style={styles.label}>Doğru soyad</Text>
              <TextInput
                style={styles.input}
                value={lastName}
                onChangeText={setLastName}
                placeholder="Örn. Günel"
                placeholderTextColor="#94a3b8"
                autoCapitalize="words"
                maxLength={30}
                editable={!sending}
              />
            </>
          )}

          <Text style={styles.label}>
            Açıklama{type === "other" ? "" : " (isteğe bağlı)"}
          </Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={message}
            onChangeText={setMessage}
            placeholder="Talebinle ilgili eklemek istediğin bir şey var mı?"
            placeholderTextColor="#94a3b8"
            multiline
            maxLength={REQUEST_MESSAGE_MAX}
            textAlignVertical="top"
            editable={!sending}
          />

          {hasOpenOfType && (
            <Text style={styles.warning}>
              Bu türde açık bir talebin var. Sonuçlandığında yenisini oluşturabilirsin.
            </Text>
          )}

          <TouchableOpacity
            style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!canSend}
            activeOpacity={0.8}
          >
            {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Talep oluştur</Text>}
          </TouchableOpacity>

          <Text style={[styles.sectionTitle, { marginTop: 30 }]}>Geçmiş talepler</Text>
          {loadingList ? (
            <ActivityIndicator color="#667eea" style={{ marginTop: 12 }} />
          ) : requests.length === 0 ? (
            <Text style={styles.empty}>Henüz bir talebin yok.</Text>
          ) : (
            <View style={styles.card}>
              {requests.map((r, i) => {
                const color = STATUS_COLORS[r.status] ?? STATUS_COLORS.pending;
                return (
                  <View
                    key={r.id}
                    style={[styles.requestRow, i < requests.length - 1 && styles.divider]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.typeLabel}>{typeLabel(r.type)}</Text>
                      {!!r.new_email && <Text style={styles.typeDesc}>→ {r.new_email}</Text>}
                      {!!r.requested_first_name && (
                        <Text style={styles.typeDesc}>
                          → {r.requested_first_name} {r.requested_last_name}
                        </Text>
                      )}
                      {!!r.admin_note && <Text style={styles.adminNote}>{r.admin_note}</Text>}
                      <Text style={styles.date}>{formatDate(r.created_at)}</Text>
                    </View>
                    <View style={[styles.status, { backgroundColor: color.bg }]}>
                      <Text style={[styles.statusText, { color: color.fg }]}>
                        {ACCOUNT_REQUEST_STATUS_LABELS[r.status] ?? r.status}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  content: { padding: 16, paddingBottom: 40 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
    marginLeft: 6,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#f1f5f9",
    overflow: "hidden",
  },
  divider: { borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  typeRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  typeLabel: { fontSize: 15, fontWeight: "600", color: "#1e293b" },
  typeDesc: { fontSize: 12, color: "#64748b", marginTop: 2 },
  label: { fontSize: 14, fontWeight: "700", color: "#1e293b", marginTop: 18, marginBottom: 8, marginLeft: 4 },
  readonly: { fontSize: 15, color: "#64748b", marginLeft: 4 },
  input: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: "#1e293b",
    backgroundColor: "#fff",
  },
  multiline: { minHeight: 100 },
  warning: { fontSize: 13, color: "#b45309", marginTop: 12, marginHorizontal: 4 },
  sendBtn: {
    marginTop: 18,
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
    backgroundColor: "#667eea",
  },
  sendBtnDisabled: { backgroundColor: "#c7d2fe" },
  sendText: { fontSize: 15, fontWeight: "700", color: "#fff" },
  empty: { fontSize: 14, color: "#94a3b8", marginLeft: 6 },
  requestRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  adminNote: { fontSize: 13, color: "#475569", marginTop: 4, fontStyle: "italic" },
  date: { fontSize: 12, color: "#94a3b8", marginTop: 4 },
  status: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12 },
  statusText: { fontSize: 12, fontWeight: "700" },
});
