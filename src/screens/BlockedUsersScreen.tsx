import { useLayoutEffect, useState } from "react";
import { Alert, FlatList, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { describeBlockError, unblockUser } from "../firebase/blocks";
import { useSafety } from "../context/SafetyContext";
import UserListRow from "../components/UserListRow";
import EmptyList from "../components/settings/EmptyList";

export default function BlockedUsersScreen({ navigation }: any) {
  const { blockedList } = useSafety();
  const [pendingId, setPendingId] = useState<string | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: "Engellenenler",
      headerBackTitle: "Ayarlar",
      headerStyle: { backgroundColor: "#f5f7fa" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
      headerShadowVisible: false,
    });
  }, []);

  const handleUnblock = (uid: string, username?: string) => {
    Alert.alert(
      `@${username || "kullanıcı"} adlı kullanıcının engeli kaldırılsın mı?`,
      "Birbirinizin paylaşımlarını tekrar görebilir ve mesajlaşabilirsiniz. Bundan haberi olmaz.",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Engeli kaldır",
          onPress: async () => {
            setPendingId(uid);
            try {
              await unblockUser(uid);
            } catch (e: any) {
              Alert.alert("Engel kaldırılamadı", describeBlockError(e));
            } finally {
              setPendingId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        data={blockedList}
        keyExtractor={(b) => b.blocked_id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <Text style={styles.info}>
            Engellediğin kişiler seni ve paylaşımlarını göremez, sana mesaj atamaz.
          </Text>
        }
        ListEmptyComponent={<EmptyList icon="ban-outline" text="Engellediğin kimse yok." />}
        renderItem={({ item }) => (
          <UserListRow
            username={item.blocked_username}
            photoUrl={item.blocked_photo_url}
            actionLabel="Engeli kaldır"
            pending={pendingId === item.blocked_id}
            onAction={() => handleUnblock(item.blocked_id, item.blocked_username)}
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
