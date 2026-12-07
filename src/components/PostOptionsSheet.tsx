import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { describeMuteError, muteUser, unmuteUser } from "../firebase/mutes";
import { blockUser, describeBlockError } from "../firebase/blocks";
import {
  PostCollection,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  ReportReason,
  describeReportError,
  reportPost,
} from "../firebase/reports";

type SheetPost = {
  id: string;
  user_id: string;
  username?: string;
  profile_photo_url?: string;
  type?: string;
  text?: string;
  image_url?: string;
  file_url?: string;
  faculty?: string;
};

type Props = {
  post: SheetPost | null;
  /** Paylaşımın bulunduğu koleksiyon; şikayet kaydında kullanılır. */
  postCollection: PostCollection;
  /**
   * Paylaşım sahibi zaten sessizde mi? Ekran bu değeri menü açıldığı anda
   * hesaplayıp sabit tutmalı; aksi halde sessize alınca menü kapanırken
   * bir anlığına "sessize alındı" görünümüne geçer.
   */
  isMuted?: boolean;
  /**
   * Menünün açılacağı adım. "reason": doğrudan şikayet sebebi seçimi
   * (hassas içerik perdesindeki "Şikayet Et" butonu). Varsayılan "menu".
   */
  initialStep?: "menu" | "reason";
  onClose: () => void;
};

type Step = "menu" | "reason" | "note";

// iOS'ta modal kapanırken açılan Alert yutulabiliyor; kapanış animasyonunu bekle.
const ALERT_DELAY_MS = 350;

/**
 * Akış kartlarındaki "⋯" menüsü: kullanıcıyı sessize al ve paylaşımı şikayet et.
 */
export default function PostOptionsSheet({
  post,
  postCollection,
  isMuted = false,
  initialStep = "menu",
  onClose,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>("menu");
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const username = post?.username ?? "kullanıcı";

  // Her yeni paylaşım için menü baştan başlar.
  useEffect(() => {
    if (post) {
      setStep(initialStep);
      setReason(null);
      setNote("");
    }
  }, [post?.id, initialStep]);

  // Doğrudan sebep adımında açıldıysa geri, menüye değil kapatmaya gider.
  const backFromReason = () => {
    if (initialStep === "reason") handleClose();
    else setStep("menu");
  };

  const handleClose = () => {
    if (busy) return;
    onClose();
  };

  const handleUnmute = async () => {
    if (!post || busy) return;
    setBusy(true);
    try {
      await unmuteUser(post.user_id);
      onClose();
    } catch (e: any) {
      console.error("[mute] Sessizden çıkarma hatası:", e);
      Alert.alert("Sessizden çıkarılamadı", describeMuteError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleMute = async () => {
    if (!post || busy) return;
    const target = post;
    setBusy(true);
    try {
      await muteUser(target);
      onClose();
      setTimeout(() => {
        Alert.alert(
          `@${target.username ?? "kullanıcı"} sessize alındı`,
          "Paylaşımlarını artık akışında görmeyeceksin.",
          [
            {
              text: "Geri Al",
              style: "cancel",
              onPress: () => {
                unmuteUser(target.user_id).catch((err) =>
                  Alert.alert("İşlem geri alınamadı", describeMuteError(err))
                );
              },
            },
            { text: "Tamam" },
          ]
        );
      }, ALERT_DELAY_MS);
    } catch (e: any) {
      console.error("[mute] Sessize alma hatası:", e);
      Alert.alert("Kullanıcı sessize alınamadı", describeMuteError(e));
    } finally {
      setBusy(false);
    }
  };

  const confirmBlock = (target: SheetPost, afterClose: boolean) => {
    const name = target.username ?? "kullanıcı";
    Alert.alert(
      `@${name} engellensin mi?`,
      "Paylaşımlarını ve yorumlarını görmezsin; o da seni göremez ve sana mesaj atamaz. Engellendiğini bilmez. İstediğin zaman Ayarlar'dan kaldırabilirsin.",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Engelle",
          style: "destructive",
          onPress: async () => {
            try {
              await blockUser(target);
              if (!afterClose) onClose();
              setTimeout(
                () => Alert.alert(`@${name} engellendi`, "Artık birbirinizin içeriklerini görmeyeceksiniz."),
                afterClose ? 0 : ALERT_DELAY_MS
              );
            } catch (e: any) {
              console.error("[block] Engelleme hatası:", e);
              Alert.alert("Kullanıcı engellenemedi", describeBlockError(e));
            }
          },
        },
      ]
    );
  };

  const handlePickReason = (key: ReportReason) => {
    setReason(key);
    setStep("note");
  };

  const handleSubmitReport = async () => {
    if (!post || !reason || busy) return;
    const target = post;
    setBusy(true);
    try {
      await reportPost({ post: target, postCollection, reason, note });
      onClose();
      setTimeout(() => {
        const buttons: any[] = [
          {
            text: `@${target.username ?? "kullanıcı"} adlı kullanıcıyı engelle`,
            style: "destructive",
            onPress: () => confirmBlock(target, true),
          },
          { text: "Tamam" },
        ];
        if (!isMuted) {
          buttons.unshift({
            text: `@${target.username ?? "kullanıcı"} adlı kullanıcıyı sessize al`,
            onPress: () => {
              muteUser(target).catch((err) =>
                Alert.alert("Kullanıcı sessize alınamadı", describeMuteError(err))
              );
            },
          });
        }
        Alert.alert(
          "Şikayetin alındı",
          "Teşekkürler. Bu paylaşımı artık akışında görmeyeceksin.",
          buttons
        );
      }, ALERT_DELAY_MS);
    } catch (e: any) {
      console.error("[report] Şikayet hatası:", e);
      Alert.alert("Şikayet gönderilemedi", describeReportError(e));
    } finally {
      setBusy(false);
    }
  };

  const selectedReason = REPORT_REASONS.find((r) => r.key === reason);
  const noteRequired = reason === "other";
  const canSubmit = !!reason && (!noteRequired || note.trim().length > 0) && !busy;

  const renderHeader = (title: string, onBack: () => void) => (
    <View style={styles.stepHeader}>
      <TouchableOpacity
        onPress={onBack}
        disabled={busy}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityLabel="Geri"
      >
        <Ionicons name="chevron-back" size={24} color="#1e293b" />
      </TouchableOpacity>
      <Text style={styles.stepTitle}>{title}</Text>
      <View style={{ width: 24 }} />
    </View>
  );

  const renderMenu = () => (
    <>
      {isMuted ? (
        <View style={styles.option}>
          <View style={styles.optionIcon}>
            <Ionicons name="volume-mute" size={22} color="#667eea" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>@{username} adlı kullanıcı sessize alındı</Text>
            <Text style={styles.optionSubtitle}>
              Paylaşımlarını akışında görmüyorsun. Bundan haberi yok.
            </Text>
          </View>
          <TouchableOpacity
            style={styles.inlineUndo}
            onPress={handleUnmute}
            disabled={busy}
            activeOpacity={0.7}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#667eea" />
            ) : (
              <Text style={styles.undoText}>Geri Al</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.option}
          activeOpacity={0.7}
          onPress={handleMute}
          disabled={busy}
        >
          <View style={styles.optionIcon}>
            {busy ? (
              <ActivityIndicator size="small" color="#667eea" />
            ) : (
              <Ionicons name="volume-mute-outline" size={22} color="#667eea" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>@{username} adlı kullanıcıyı sessize al</Text>
            <Text style={styles.optionSubtitle}>
              Paylaşımlarını akışında görmezsin. Bundan haberi olmaz.
            </Text>
          </View>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={[styles.option, styles.reportOption]}
        activeOpacity={0.7}
        onPress={() => post && confirmBlock(post, false)}
        disabled={busy}
      >
        <View style={[styles.optionIcon, styles.reportIcon]}>
          <Ionicons name="ban-outline" size={22} color="#ef4444" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.optionTitle, styles.reportTitle]}>@{username} adlı kullanıcıyı engelle</Text>
          <Text style={styles.optionSubtitle}>
            Birbirinizi göremez, mesajlaşamazsınız. Bundan haberi olmaz.
          </Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.option, styles.reportOption]}
        activeOpacity={0.7}
        onPress={() => setStep("reason")}
        disabled={busy}
      >
        <View style={[styles.optionIcon, styles.reportIcon]}>
          <Ionicons name="flag-outline" size={22} color="#ef4444" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.optionTitle, styles.reportTitle]}>Paylaşımı şikayet et</Text>
          <Text style={styles.optionSubtitle}>
            Kimin şikayet ettiği paylaşan kişiye gösterilmez.
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
      </TouchableOpacity>

      <TouchableOpacity style={styles.cancelBtn} onPress={handleClose} activeOpacity={0.7}>
        <Text style={styles.cancelText}>Vazgeç</Text>
      </TouchableOpacity>
    </>
  );

  const renderReasons = () => (
    <>
      {renderHeader("Neden şikayet ediyorsun?", backFromReason)}
      {REPORT_REASONS.map((r) => (
        <TouchableOpacity
          key={r.key}
          style={styles.reasonRow}
          activeOpacity={0.7}
          onPress={() => handlePickReason(r.key)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.reasonLabel}>{r.label}</Text>
            <Text style={styles.reasonDescription}>{r.description}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
        </TouchableOpacity>
      ))}
    </>
  );

  const renderNote = () => (
    <>
      {renderHeader(selectedReason?.label ?? "Şikayet", () => setStep("reason"))}
      <Text style={styles.noteHint}>
        {noteRequired
          ? "Lütfen sorunu kısaca açıkla."
          : "İstersen ek bilgi yazabilirsin (isteğe bağlı)."}
      </Text>
      <TextInput
        style={styles.noteInput}
        value={note}
        onChangeText={setNote}
        placeholder="Açıklama"
        placeholderTextColor="#94a3b8"
        multiline
        maxLength={REPORT_NOTE_MAX}
        editable={!busy}
        textAlignVertical="top"
      />
      <Text style={styles.noteCounter}>
        {note.length}/{REPORT_NOTE_MAX}
      </Text>

      <TouchableOpacity
        style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
        onPress={handleSubmitReport}
        disabled={!canSubmit}
        activeOpacity={0.8}
      >
        {busy ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <Text style={styles.submitText}>Şikayeti gönder</Text>
        )}
      </TouchableOpacity>
    </>
  );

  return (
    <Modal
      visible={!!post}
      transparent
      animationType="slide"
      onRequestClose={() => {
        // Android geri tuşu: önce bir önceki adıma dön
        if (step === "note") setStep("reason");
        else if (step === "reason") backFromReason();
        else handleClose();
      }}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={handleClose}
        />

        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.handle} />
          {step === "menu" && renderMenu()}
          {step === "reason" && renderReasons()}
          {step === "note" && renderNote()}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  handle: {
    width: 36,
    height: 4,
    backgroundColor: "#cbd5e1",
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#f0f4ff",
    alignItems: "center",
    justifyContent: "center",
  },
  optionTitle: { fontSize: 15, fontWeight: "700", color: "#1e293b" },
  optionSubtitle: { fontSize: 13, color: "#64748b", marginTop: 2 },
  inlineUndo: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
    minWidth: 72,
    alignItems: "center",
  },
  undoText: { fontSize: 14, fontWeight: "700", color: "#667eea" },
  reportOption: { marginTop: 10, backgroundColor: "#fffafa", borderColor: "#fee2e2" },
  reportIcon: { backgroundColor: "#fef2f2" },
  reportTitle: { color: "#dc2626" },
  cancelBtn: {
    marginTop: 12,
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#f0f4ff",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  cancelText: { fontSize: 15, fontWeight: "700", color: "#667eea" },
  stepHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  stepTitle: { fontSize: 16, fontWeight: "800", color: "#1e293b" },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  reasonLabel: { fontSize: 15, fontWeight: "600", color: "#1e293b" },
  reasonDescription: { fontSize: 13, color: "#64748b", marginTop: 2 },
  noteHint: { fontSize: 14, color: "#475569", marginBottom: 8 },
  noteInput: {
    minHeight: 100,
    maxHeight: 180,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: "#1e293b",
    backgroundColor: "#f8fafc",
  },
  noteCounter: { alignSelf: "flex-end", fontSize: 12, color: "#94a3b8", marginTop: 4 },
  submitBtn: {
    marginTop: 12,
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    backgroundColor: "#ef4444",
  },
  submitBtnDisabled: { backgroundColor: "#fca5a5" },
  submitText: { fontSize: 15, fontWeight: "700", color: "#fff" },
});
