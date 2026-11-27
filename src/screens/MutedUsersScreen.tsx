import { useLayoutEffect, useState } from "react";
import { Alert, FlatList, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { describeMuteError, unmuteUser } from "../firebase/mutes";
import { useSafety } from "../context/SafetyContext";
import UserListRow from "../components/UserListRow";
import EmptyList from "../components/settings/EmptyList";

export default function MutedUsersScreen({ navigation }: any) {
  const { mutedList } = useSafety();
  const [pendingId, setPendingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Sessize alınanlar",
      headerBackTitle: "Ayarlar",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  const handleUnmute = async (uid: string) => {
    setPendingId(uid);
    try {
      await unmuteUser(uid);
    } catch (e: any) {
      Alert.alert("Sessizden çıkarılamadı", describeMuteError(e));
    } finally {
      setPendingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={mutedList}
        keyExtractor={(m) => m.muted_user_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={styles.info}>
            Bu kişilerin paylaşımları ve yorumları akışında görünmez. Sessize alındıklarını bilmezler.
          </Text>
        }
        ListEmptyComponent={
          <EmptyList icon="volume-high-outline" text="Sessize aldığın kimse yok." />
        }
        renderItem={({ item }) => (
          <UserListRow
            username={item.username}
            photoUrl={item.profile_photo_url}
            actionLabel="Kaldır"
            pending={pendingId === item.muted_user_id}
            onAction={() => handleUnmute(item.muted_user_id)}
            onPress={() => navigation.navigate("UserDetail", { userId: item.muted_user_id })}
          />
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  list: { padding: 16, gap: 10 },
  info: { fontSize: 13, color: "#64748b", marginBottom: 6, marginHorizontal: 4 },
});
