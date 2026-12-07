import { useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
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
import { LinearGradient } from "expo-linear-gradient";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebaseConfig";
import { logout } from "../firebase/account";
import { formatNamePart, handleBase } from "../utils/names";

/*
 * İlk girişte (ve adı olmayan eski hesaplarda) bir kez gösterilir.
 * Kullanıcı adı serbest seçilmez: ad soyaddan sunucuda üretilir (setFullName).
 * Kaydedilince MyProfileContext güncellenir ve RootNavigator uygulamayı açar.
 */

const callSetFullName = httpsCallable<
  { firstName: string; lastName: string },
  { username: string; full_name: string }
>(functions, "setFullName");

export default function NameSetupScreen() {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preview = first.trim() && last.trim() ? handleBase(first, last) : "";
  const fullPreview = preview ? `${formatNamePart(first)} ${formatNamePart(last)}` : "";
  const canSave = first.trim().length >= 2 && last.trim().length >= 2 && !saving;

  const onSave = async () => {
    if (!canSave) return;
    Keyboard.dismiss();
    setSaving(true);
    setError(null);
    try {
      await callSetFullName({ firstName: first, lastName: last });
      // Ekran kendiliğinden kapanır: kullanıcı belgesine full_name yazılınca kapı açılır.
    } catch (e: any) {
      setError(e?.message || "İsim kaydedilemedi, lütfen tekrar dene.");
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <LinearGradient colors={["#f0f4ff", "#e0e7ff"]} style={styles.iconCircle}>
            <Ionicons name="person-outline" size={48} color="#667eea" />
          </LinearGradient>

          <Text style={styles.title}>Adını ve soyadını gir</Text>
          <Text style={styles.subtitle}>
            Kampüsteki arkadaşların seni tanıyabilsin diye kullanıcı adın adından ve soyadından
            oluşturulur.
          </Text>

          <Text style={styles.label}>Ad</Text>
          <TextInput
            value={first}
            onChangeText={setFirst}
            placeholder="Örn. Enes"
            placeholderTextColor="#94a3b8"
            style={styles.input}
            autoCapitalize="words"
            autoComplete="given-name"
            textContentType="givenName"
            maxLength={30}
            returnKeyType="next"
          />

          <Text style={styles.label}>Soyad</Text>
          <TextInput
            value={last}
            onChangeText={setLast}
            placeholder="Örn. Günel"
            placeholderTextColor="#94a3b8"
            style={styles.input}
            autoCapitalize="words"
            autoComplete="family-name"
            textContentType="familyName"
            maxLength={30}
            returnKeyType="done"
            onSubmitEditing={onSave}
          />

          {!!preview && (
            <View style={styles.preview}>
              <Text style={styles.previewName}>{fullPreview}</Text>
              <Text style={styles.previewHandle}>Akışta @{preview} olarak görüneceksin</Text>
            </View>
          )}

          <View style={styles.notice}>
            <Ionicons name="lock-closed-outline" size={18} color="#64748b" />
            <Text style={styles.noticeText}>
              Adın sonradan değiştirilemez; hata olursa Ayarlar → Hesap Talepleri'nden düzeltme
              isteyebilirsin. Lütfen gerçek adını kullan.
            </Text>
          </View>

          {!!error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color="#dc2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[styles.button, !canSave && styles.buttonDisabled]}
            onPress={onSave}
            disabled={!canSave}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={canSave ? ["#667eea", "#764ba2"] : ["#cbd5e1", "#94a3b8"]}
              style={styles.buttonGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Kaydet ve devam et</Text>
              )}
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => logout()} style={styles.logout} disabled={saving}>
            <Text style={styles.logoutText}>Çıkış yap</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  flex: { flex: 1 },
  content: { padding: 24, paddingTop: 40, alignItems: "stretch" },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 20,
  },
  title: { fontSize: 22, fontWeight: "800", color: "#1e293b", textAlign: "center" },
  subtitle: {
    fontSize: 15,
    lineHeight: 21,
    color: "#64748b",
    textAlign: "center",
    marginTop: 8,
    marginBottom: 24,
  },
  label: { fontSize: 13, fontWeight: "700", color: "#475569", marginBottom: 6, marginLeft: 4 },
  input: {
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: "#1e293b",
    marginBottom: 16,
  },
  preview: {
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e0e7ff",
    marginBottom: 16,
  },
  previewName: { fontSize: 16, fontWeight: "700", color: "#1e293b" },
  previewHandle: { fontSize: 13, color: "#667eea", marginTop: 4, fontWeight: "600" },
  notice: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#f1f5f9",
    marginBottom: 16,
  },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18, color: "#475569" },
  errorBox: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    marginBottom: 16,
  },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18, color: "#b91c1c", fontWeight: "600" },
  button: { borderRadius: 16, overflow: "hidden" },
  buttonDisabled: { opacity: 0.8 },
  buttonGradient: { paddingVertical: 15, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  logout: { alignSelf: "center", marginTop: 18, padding: 8 },
  logoutText: { color: "#64748b", fontSize: 14, fontWeight: "600" },
});
