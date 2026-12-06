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
  FEEDBACK_CATEGORIES,
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_MESSAGE_MIN,
  FEEDBACK_TYPES,
  FeedbackCategory,
  FeedbackType,
  describeSupportError,
  sendFeedback,
} from "../firebase/support";

export default function FeedbackScreen({ navigation }: any) {
  const [type, setType] = useState<FeedbackType>("suggestion");
  const [category, setCategory] = useState<FeedbackCategory>("app");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Öneri ve şikayet",
      headerBackTitle: "Ayarlar",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  const length = message.trim().length;
  const canSend = length >= FEEDBACK_MESSAGE_MIN && length <= FEEDBACK_MESSAGE_MAX && !sending;

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await sendFeedback({ type, category, message });
      Alert.alert(
        "Teşekkürler!",
        type === "suggestion"
          ? "Önerin bize ulaştı. Uygulamayı geliştirmemize yardım ettiğin için teşekkürler."
          : "Şikayetin bize ulaştı. En kısa sürede inceleyeceğiz.",
        [{ text: "Tamam", onPress: () => navigation.goBack() }]
      );
    } catch (e: any) {
      console.error("[feedback] gönderilemedi:", e);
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
          <Text style={styles.label}>Ne paylaşmak istersin?</Text>
          <View style={styles.typeRow}>
            {FEEDBACK_TYPES.map((t) => {
              const active = t.key === type;
              return (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.typeCard, active && styles.typeCardActive]}
                  onPress={() => setType(t.key)}
                  activeOpacity={0.8}
                  disabled={sending}
                >
                  <Ionicons
                    name={t.icon as any}
                    size={22}
                    color={active ? "#fff" : "#667eea"}
                  />
                  <Text style={[styles.typeText, active && styles.typeTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Konu</Text>
          <View style={styles.chips}>
            {FEEDBACK_CATEGORIES.map((c) => {
              const active = c.key === category;
              return (
                <TouchableOpacity
                  key={c.key}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setCategory(c.key)}
                  activeOpacity={0.8}
                  disabled={sending}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.label}>Mesajın</Text>
          <TextInput
            style={styles.input}
            value={message}
            onChangeText={setMessage}
            placeholder={
              type === "suggestion"
                ? "Uygulamada neyin daha iyi olabileceğini anlat…"
                : "Yaşadığın sorunu olabildiğince ayrıntılı anlat…"
            }
            placeholderTextColor="#94a3b8"
            multiline
            maxLength={FEEDBACK_MESSAGE_MAX}
            textAlignVertical="top"
            editable={!sending}
          />
          <Text style={styles.counter}>
            {length}/{FEEDBACK_MESSAGE_MAX}
            {length > 0 && length < FEEDBACK_MESSAGE_MIN ? `  ·  en az ${FEEDBACK_MESSAGE_MIN} karakter` : ""}
          </Text>

          <TouchableOpacity
            style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
            onPress={handleSend}
            disabled={!canSend}
            activeOpacity={0.8}
          >
            {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Gönder</Text>}
          </TouchableOpacity>

          <Text style={styles.note}>
            Mesajın, hesabınla (e-posta adresin) birlikte yalnızca yönetim ekibine iletilir.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  content: { padding: 20, paddingBottom: 40 },
  label: { fontSize: 14, fontWeight: "700", color: "#1e293b", marginTop: 18, marginBottom: 10 },
  typeRow: { flexDirection: "row", gap: 12 },
  typeCard: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    paddingVertical: 16,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  typeCardActive: { backgroundColor: "#667eea", borderColor: "#667eea" },
  typeText: { fontSize: 15, fontWeight: "700", color: "#1e293b" },
  typeTextActive: { color: "#fff" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  chipActive: { backgroundColor: "#f0f4ff", borderColor: "#667eea" },
  chipText: { fontSize: 13, fontWeight: "600", color: "#475569" },
  chipTextActive: { color: "#667eea" },
  input: {
    minHeight: 150,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: "#1e293b",
    backgroundColor: "#fff",
  },
  counter: { fontSize: 12, color: "#94a3b8", marginTop: 6, textAlign: "right" },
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
