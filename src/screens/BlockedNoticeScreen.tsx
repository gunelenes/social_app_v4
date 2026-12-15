import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  appealBlocked,
  dismissBlocked,
  finishBlockedNotice,
  type BlockedNotice,
} from "../firebase/appeals";

const BODY =
  "Topluluk kurallarına aykırı olduğu için engellendi. Uygun olduğunu düşünüyorsanız bize bildirin.";

/**
 * Engellenen paylaşım/yorum uyarısı. Şeffaf modal ekran olarak açılır (RootNavigator →
 * "BlockedNotice"), böylece PostModal gibi native modal ekranların üzerinde de görünür.
 * Kuyruğu ve açılmayı src/firebase/appeals.ts yönetir.
 * "Bize Bildir" tek seferliktir. Bildirmeden kapatmak (Kapat, geri tuşu) içeriği hemen siler.
 */
export default function BlockedNoticeScreen({ route, navigation }: any) {
  const notice: BlockedNotice = route.params.notice;
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const stateRef = useRef(state);
  stateRef.current = state;

  // Ekran hangi yolla kapanırsa kapansın (buton, Android geri tuşu) karar bir kez işlenir.
  useEffect(
    () => () => {
      // Bildirim gönderilirken kapanırsa (Android geri tuşu) içerik silinmez; itiraz sürüyor.
      if (stateRef.current === "idle") void dismissBlocked(notice);
      finishBlockedNotice(notice.key);
    },
    [notice]
  );

  const close = () => {
    if (state === "sending") return;
    navigation.goBack();
  };

  const report = async () => {
    if (state !== "idle") return;
    setState("sending");
    try {
      await appealBlocked(notice, note);
      setState("sent");
    } catch (e: any) {
      setState("idle");
      Alert.alert("Gönderilemedi", e?.message ?? "Lütfen tekrar dene.");
    }
  };

  const title = notice.kind === "comment" ? "Yorumunuz engellendi" : "Gönderiniz engellendi";

  return (
    <KeyboardAvoidingView
      style={styles.backdrop}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="shield-outline" size={26} color="#b91c1c" />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>
          {state === "sent"
            ? "Bildirimin bize ulaştı. İçeriğini inceleyip sonucu sana bildireceğiz."
            : BODY}
        </Text>

        {state !== "sent" && (
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            placeholder="Açıklama (isteğe bağlı)"
            placeholderTextColor="#94a3b8"
            maxLength={500}
            multiline
            editable={state === "idle"}
          />
        )}

        <View style={styles.row}>
          <Pressable style={[styles.btn, styles.secondary]} onPress={close} disabled={state === "sending"}>
            <Text style={styles.secondaryText}>{state === "sent" ? "Tamam" : "Kapat"}</Text>
          </Pressable>
          <Pressable
            style={[styles.btn, styles.primary, state !== "idle" && styles.disabled]}
            onPress={report}
            disabled={state !== "idle"}
          >
            {state === "sending" ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryText}>{state === "sent" ? "Bildirildi ✓" : "Bize Bildir"}</Text>
            )}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.55)",
    justifyContent: "center",
    padding: 24,
  },
  card: { backgroundColor: "#fff", borderRadius: 18, padding: 20 },
  iconWrap: {
    alignSelf: "center",
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  title: { fontSize: 17, fontWeight: "700", color: "#0f172a", textAlign: "center" },
  body: { fontSize: 14, color: "#475569", textAlign: "center", marginTop: 8, lineHeight: 20 },
  input: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    padding: 10,
    minHeight: 60,
    maxHeight: 120,
    fontSize: 14,
    color: "#0f172a",
    textAlignVertical: "top",
  },
  row: { flexDirection: "row", gap: 10, marginTop: 16 },
  btn: { flex: 1, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  secondary: { backgroundColor: "#f1f5f9" },
  secondaryText: { color: "#334155", fontWeight: "600" },
  primary: { backgroundColor: "#4f46e5" },
  primaryText: { color: "#fff", fontWeight: "700" },
  disabled: { opacity: 0.6 },
});
