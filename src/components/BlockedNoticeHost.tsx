import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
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
  setBlockedNoticeListener,
  subscribeMyBlockedContents,
  type BlockedNotice,
} from "../firebase/appeals";

const BODY =
  "Topluluk kurallarına aykırı olduğu için engellendi. Uygun olduğunu düşünüyorsanız bize bildirin.";

/**
 * Engellenen paylaşım/yorum uyarısı. Uygulama kökünde (oturum açıkken) bir kez durur:
 * - ekranların `showBlockedNotice` ile gönderdiği ön kontrol engellerini,
 * - sunucu tetikleyicisinin engelleyip `blocked_contents`'e yazdığı içerikleri
 * sırayla gösterir. "Bize Bildir" tek seferliktir; "Kapat" içeriği hemen siler.
 */
export default function BlockedNoticeHost({ uid }: { uid: string }) {
  const [queue, setQueue] = useState<BlockedNotice[]>([]);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const handled = useRef(new Set<string>());

  const enqueue = (n: BlockedNotice) => {
    if (handled.current.has(n.key)) return;
    handled.current.add(n.key);
    setQueue((q) => [...q, n]);
  };

  useEffect(() => {
    setBlockedNoticeListener(enqueue);
    const unsub = subscribeMyBlockedContents(uid, (items) => items.forEach(enqueue));
    return () => {
      setBlockedNoticeListener(null);
      unsub();
    };
  }, [uid]);

  const current = queue[0];

  const next = () => {
    setQueue((q) => q.slice(1));
    setNote("");
    setState("idle");
  };

  const close = () => {
    if (!current || state === "sending") return;
    // Bildirilmediyse içerik ve dosyalar bekletilmeden silinir.
    if (state !== "sent") void dismissBlocked(current);
    next();
  };

  const report = async () => {
    if (!current || state !== "idle") return;
    setState("sending");
    try {
      await appealBlocked(current, note);
      setState("sent");
    } catch (e: any) {
      setState("idle");
      Alert.alert("Gönderilemedi", e?.message ?? "Lütfen tekrar dene.");
    }
  };

  if (!current) return null;
  const title = current.kind === "comment" ? "Yorumunuz engellendi" : "Gönderiniz engellendi";

  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={styles.backdrop}>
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
      </View>
    </Modal>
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
