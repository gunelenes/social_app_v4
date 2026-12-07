import { useLayoutEffect, useState } from "react";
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
import {
  PUBLIC_MESSAGE_MAX,
  PUBLIC_REQUEST_TYPES,
  PublicRequestType,
  UNIVERSITY_MAX,
  createPublicRequest,
  describeSupportError,
} from "../firebase/support";

/** Giriş ekranından açılır; oturum gerektirmez. */
export default function PublicRequestScreen({ navigation, route }: any) {
  const initialType: PublicRequestType = route?.params?.type ?? "new_university";
  const [type, setType] = useState<PublicRequestType>(initialType);
  const [contactEmail, setContactEmail] = useState<string>(route?.params?.email ?? "");
  const [university, setUniversity] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: "Talep oluştur",
      headerBackTitle: "Geri",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  const isUni = type === "new_university";
  const canSend =
    !sending &&
    contactEmail.trim().length > 0 &&
    (isUni ? university.trim().length > 0 : message.trim().length > 0);

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await createPublicRequest({ type, contactEmail, university, message });
      Alert.alert(
        "Talebin alındı 🎉",
        `Talebini inceleyip ${contactEmail.trim()} adresinden sana dönüş yapacağız.`,
        [{ text: "Tamam", onPress: () => navigation.goBack() }]
      );
    } catch (e: any) {
      console.error("[public-request] gönderilemedi:", e);
      Alert.alert("Gönderilemedi", describeSupportError(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>Konu</Text>
          <View style={styles.card}>
            {PUBLIC_REQUEST_TYPES.map((t, i) => {
              const active = t.key === type;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.typeRow, i < PUBLIC_REQUEST_TYPES.length - 1 && styles.divider]}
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

          <Text style={styles.label}>İletişim e-postan</Text>
          <TextInput
            style={styles.input}
            value={contactEmail}
            onChangeText={setContactEmail}
            placeholder="sana ulaşabileceğimiz adres"
            placeholderTextColor="#94a3b8"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            editable={!sending}
          />

          {isUni && (
            <>
              <Text style={styles.label}>Üniversite</Text>
              <TextInput
                style={styles.input}
                value={university}
                onChangeText={setUniversity}
                placeholder="Örn. İzmir Demokrasi Üniversitesi"
                placeholderTextColor="#94a3b8"
                maxLength={UNIVERSITY_MAX}
                editable={!sending}
              />
            </>
          )}

          <Text style={styles.label}>Mesajın{isUni ? " (isteğe bağlı)" : ""}</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={message}
            onChangeText={setMessage}
            placeholder={
              isUni
                ? "Öğrenci e-posta uzantınızı biliyorsan yaz (örn. @dem.edu.tr)"
                : "Talebini kısaca anlat…"
            }
            placeholderTextColor="#94a3b8"
            multiline
            maxLength={PUBLIC_MESSAGE_MAX}
            textAlignVertical="top"
            editable={!sending}
          />

          <TouchableOpacity
            style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!canSend}
            activeOpacity={0.8}
          >
            {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Talebi gönder</Text>}
          </TouchableOpacity>

          <Text style={styles.note}>
            E-posta adresin yalnızca bu talebe dönüş yapmak için kullanılır.
          </Text>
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
  input: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: "#1e293b",
    backgroundColor: "#fff",
  },
  multiline: { minHeight: 110 },
  sendBtn: {
    marginTop: 20,
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
    backgroundColor: "#667eea",
  },
  sendBtnDisabled: { backgroundColor: "#c7d2fe" },
  sendText: { fontSize: 15, fontWeight: "700", color: "#fff" },
  note: { fontSize: 12, color: "#94a3b8", marginTop: 12, textAlign: "center" },
});
