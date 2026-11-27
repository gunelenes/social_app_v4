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
import { deleteMyAccount, describeAccountError } from "../firebase/account";

const WILL_DELETE = [
  "Profilin ve profil fotoğrafın",
  "Akış ve Fakültem paylaşımların, ilanların",
  "Engellediğin, sessize aldığın ve gizlediğin listeler",
  "Mesaj kutundaki sohbet listesi",
];

export default function DeleteAccountScreen({ navigation }: any) {
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Hesabı sil",
      headerBackTitle: "Ayarlar",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  const runDelete = async () => {
    setDeleting(true);
    try {
      const failures = await deleteMyAccount(password);
      // Başarılı olunca onAuthStateChanged Login ekranına geçer; bu ekran kapanır.
      if (failures.length > 0) {
        console.warn("[account] Silinemeyen veriler:", failures);
      }
    } catch (e: any) {
      console.error("[account] Hesap silme hatası:", e);
      Alert.alert("Hesap silinemedi", describeAccountError(e));
      setDeleting(false);
    }
  };

  const handleDelete = () => {
    if (!password || deleting) return;
    Alert.alert(
      "Emin misin?",
      "Hesabın kalıcı olarak silinecek. Bu işlem geri alınamaz.",
      [
        { text: "Vazgeç", style: "cancel" },
        { text: "Hesabımı sil", style: "destructive", onPress: runDelete },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.warningIcon}>
            <Ionicons name="warning-outline" size={36} color="#ef4444" />
          </View>
          <Text style={styles.title}>Hesabını kalıcı olarak sil</Text>
          <Text style={styles.text}>Bu işlem geri alınamaz. Aşağıdakiler silinecek:</Text>

          <View style={styles.card}>
            {WILL_DELETE.map((item) => (
              <View key={item} style={styles.bulletRow}>
                <Ionicons name="close-circle" size={18} color="#ef4444" />
                <Text style={styles.bulletText}>{item}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.note}>
            Başkalarının paylaşımlarına yazdığın yorumlar ve gönderdiğin mesajlar karşı tarafta
            kalabilir.
          </Text>

          <Text style={styles.label}>Devam etmek için şifreni gir</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Şifre"
            placeholderTextColor="#94a3b8"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="password"
            editable={!deleting}
          />

          <TouchableOpacity
            style={[styles.deleteBtn, (!password || deleting) && styles.deleteBtnDisabled]}
            onPress={handleDelete}
            disabled={!password || deleting}
            activeOpacity={0.8}
          >
            {deleting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.deleteText}>Hesabımı kalıcı olarak sil</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => navigation.goBack()}
            disabled={deleting}
            activeOpacity={0.7}
          >
            <Text style={styles.cancelText}>Vazgeç</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  content: { padding: 20, paddingBottom: 40 },
  warningIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#fef2f2",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: "800", color: "#1e293b", textAlign: "center" },
  text: { fontSize: 14, color: "#475569", textAlign: "center", marginTop: 8, marginBottom: 16 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#fee2e2",
    padding: 14,
    gap: 10,
  },
  bulletRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  bulletText: { flex: 1, fontSize: 14, color: "#1e293b" },
  note: { fontSize: 12, color: "#94a3b8", marginTop: 10, marginHorizontal: 4 },
  label: { fontSize: 14, fontWeight: "700", color: "#1e293b", marginTop: 24, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: "#1e293b",
    backgroundColor: "#fff",
  },
  deleteBtn: {
    marginTop: 20,
    padding: 15,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
    backgroundColor: "#ef4444",
  },
  deleteBtnDisabled: { backgroundColor: "#fca5a5" },
  deleteText: { fontSize: 15, fontWeight: "700", color: "#fff" },
  cancelBtn: { marginTop: 12, padding: 14, borderRadius: 12, alignItems: "center" },
  cancelText: { fontSize: 15, fontWeight: "700", color: "#667eea" },
});
