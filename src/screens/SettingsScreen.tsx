import { useEffect, useLayoutEffect, useState } from "react";
import { Alert, Linking, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth } from "../firebase/firebaseConfig";
import { describeAccountError, logout, sendMyPasswordReset } from "../firebase/account";
import { useSafety } from "../context/SafetyContext";
import { SettingsRow, SettingsSection } from "../components/settings/SettingsRow";
import {
  setNotificationPref,
  subscribeNotificationPrefs,
  type NotificationPrefs,
} from "../notifications/push";
import {
  APP_VERSION,
  COMMUNITY_GUIDELINES,
  PRIVACY_POLICY_URL,
} from "../constants/appInfo";

export default function SettingsScreen({ navigation }: any) {
  const { blockedList, mutedList, hiddenList } = useSafety();
  const [sendingReset, setSendingReset] = useState(false);
  const email = auth.currentUser?.email ?? "";
  const uid = auth.currentUser?.uid;
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);

  useEffect(() => {
    if (!uid) return;
    return subscribeNotificationPrefs(uid, setPrefs);
  }, [uid]);

  const togglePref = (key: keyof NotificationPrefs) => async (value: boolean) => {
    if (!uid) return;
    setPrefs((p) => (p ? { ...p, [key]: value } : p)); // anında yansıt; snapshot doğrular
    try {
      await setNotificationPref(uid, key, value);
    } catch {
      setPrefs((p) => (p ? { ...p, [key]: !value } : p));
      Alert.alert("Kaydedilemedi", "Bildirim tercihi güncellenemedi. Tekrar dene.");
    }
  };

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Ayarlar",
      headerBackTitle: "Profil",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  const handleEditProfile = () => {
    navigation.navigate("MainTabs", { screen: "Profile", params: { openEdit: Date.now() } });
  };

  const handlePasswordReset = () => {
    Alert.alert(
      "Şifreni sıfırla",
      `${email} adresine şifre sıfırlama bağlantısı gönderilsin mi?`,
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Gönder",
          onPress: async () => {
            setSendingReset(true);
            try {
              await sendMyPasswordReset();
              Alert.alert(
                "Bağlantı gönderildi",
                "E-postanı (gerekirse gereksiz klasörünü) kontrol et."
              );
            } catch (e: any) {
              Alert.alert("Gönderilemedi", describeAccountError(e));
            } finally {
              setSendingReset(false);
            }
          },
        },
      ]
    );
  };

  const openUrlOrSoon = async (url: string, label: string) => {
    if (!url) {
      Alert.alert(label, "Bu bölüm yakında eklenecek.");
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Açılamadı", url);
    }
  };

  const handleGuidelines = () => {
    Alert.alert(
      "Topluluk kuralları",
      COMMUNITY_GUIDELINES.map((r) => `• ${r}`).join("\n\n")
    );
  };

  const handleLogout = () => {
    Alert.alert("Çıkış yap", "Hesabından çıkış yapmak istiyor musun?", [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Çıkış yap",
        style: "destructive",
        onPress: () =>
          logout().catch((e) => Alert.alert("Çıkış yapılamadı", describeAccountError(e))),
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsSection title="Hesap">
          <SettingsRow icon="person-circle-outline" label="Profili düzenle" onPress={handleEditProfile} />
          <SettingsRow icon="mail-outline" label="E-posta" value={email} />
          <SettingsRow
            icon="key-outline"
            label="Şifreni sıfırla"
            subtitle="E-postana sıfırlama bağlantısı gönderilir"
            loading={sendingReset}
            onPress={handlePasswordReset}
          />
          <SettingsRow
            icon="document-text-outline"
            label="Taleplerim"
            subtitle="E-posta veya şifre değişikliği talep et"
            onPress={() => navigation.navigate("AccountRequests")}
            isLast
          />
        </SettingsSection>

        <SettingsSection
          title="Bildirimler"
          footer="Sessize aldığın veya engellediğin kişilerden bu bildirimler hiç gelmez."
        >
          <SettingsRow
            icon="chatbubble-outline"
            label="Yorum bildirimleri"
            subtitle="Paylaşımına yorum yapıldığında"
            toggle={{
              value: prefs?.comments ?? true,
              onValueChange: togglePref("comments"),
              disabled: !prefs,
            }}
          />
          <SettingsRow
            icon="bar-chart-outline"
            label="Anket bildirimleri"
            subtitle="Anketine oy verildiğinde"
            toggle={{
              value: prefs?.polls ?? true,
              onValueChange: togglePref("polls"),
              disabled: !prefs,
            }}
            isLast
          />
        </SettingsSection>

        <SettingsSection
          title="Gizlilik ve güvenlik"
          footer="Engellediğin, sessize aldığın veya şikayet ettiğin kişilerin bundan haberi olmaz."
        >
          <SettingsRow
            icon="ban-outline"
            label="Engellenenler"
            badge={blockedList.length}
            onPress={() => navigation.navigate("BlockedUsers")}
          />
          <SettingsRow
            icon="volume-mute-outline"
            label="Sessize alınanlar"
            badge={mutedList.length}
            onPress={() => navigation.navigate("MutedUsers")}
          />
          <SettingsRow
            icon="eye-off-outline"
            label="Gizlenen paylaşımlar"
            subtitle="Şikayet ettiğin paylaşımlar"
            badge={hiddenList.length}
            onPress={() => navigation.navigate("HiddenPosts")}
            isLast
          />
        </SettingsSection>

        <SettingsSection title="Destek ve hakkında">
          <SettingsRow
            icon="chatbubble-ellipses-outline"
            label="Öneri ve şikayet"
            subtitle="Görüşlerini yönetim ekibine ilet"
            onPress={() => navigation.navigate("Feedback")}
          />
          <SettingsRow icon="people-outline" label="Topluluk kuralları" onPress={handleGuidelines} />
          <SettingsRow
            icon="shield-checkmark-outline"
            label="Gizlilik politikası"
            onPress={() => openUrlOrSoon(PRIVACY_POLICY_URL, "Gizlilik politikası")}
          />
          <SettingsRow icon="information-circle-outline" label="Sürüm" value={APP_VERSION} isLast />
        </SettingsSection>

        <SettingsSection title="Oturum">
          <SettingsRow icon="log-out-outline" label="Çıkış yap" onPress={handleLogout} />
          <SettingsRow
            icon="trash-outline"
            label="Hesabı sil"
            subtitle="Hesabın ve paylaşımların kalıcı olarak silinir"
            destructive
            onPress={() => navigation.navigate("DeleteAccount")}
            isLast
          />
        </SettingsSection>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  content: { padding: 16, paddingBottom: 32 },
});
