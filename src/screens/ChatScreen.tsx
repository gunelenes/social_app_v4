import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  Alert,
  TouchableWithoutFeedback,
  Keyboard,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth, db } from "../firebase/firebaseConfig";
import { ensureDirectChat, setTyping, watchAndClearUnread } from "../services/chat";
import { setActiveChatId } from "../notifications/push";
import { useIsFocused } from "@react-navigation/native";
import {
  ChatMessage,
  sendTextMessage,
  subscribeMessages,
} from "../services/messages";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { doc, onSnapshot } from "firebase/firestore";
import { useSafety } from "../context/SafetyContext";

export default function ChatScreen({ route, navigation }: any) {
  const currentUser = auth.currentUser;

  const {
  chatId: routeChatId,
  otherUserId,
  otherUsername,

} = route.params ?? {};
  const [otherUserPhoto, setOtherUserPhoto] = useState<string | null>(null);

  const [chatId, setChatId] = useState<string | null>(routeChatId ?? null);
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const typingTimer = useRef<any>(null);
  const isTyping = useRef<boolean>(false);
  const flatListRef = useRef<FlatList>(null);

  // İki taraftan biri engellediyse mesajlaşma kapalı (asıl koruma Firestore kuralında)
  const { blockedIds, isBlockedEitherWay } = useSafety();
  const chatBlocked = isBlockedEitherWay(otherUserId);
  const iBlocked = !!otherUserId && blockedIds.has(otherUserId);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: otherUsername ?? "Sohbet",
      headerBackTitle: "Mesajlar",
      headerStyle: {
        backgroundColor: "#fff",
      },
      headerTintColor: "#1e293b",
      headerTitleStyle: {
        fontWeight: "700",
      },
      headerRight: () => (
        <View style={styles.headerRight}>
          {otherUserPhoto ? (
            <Image
              source={{ uri: otherUserPhoto }}
              style={styles.headerAvatarImage}
            />
          ) : (
            <LinearGradient
              colors={["#667eea", "#764ba2"]}
              style={styles.headerAvatar}
            >
              <Text style={styles.headerAvatarText}>
                {otherUsername?.charAt(0).toUpperCase()}
              </Text>
            </LinearGradient>
          )}
        </View>
      ),
    });
  }, [otherUsername, otherUserPhoto]);

    useEffect(() => {
    if (!otherUserId) return;

    const unsub = onSnapshot(
      doc(db, "users", otherUserId),
      (snap) => {
        if (snap.exists()) {
          setOtherUserPhoto(snap.data().photo_url ?? null);
        }
      }
    );

    return unsub;
  }, [otherUserId]);

  useEffect(() => {
    if (!currentUser) return;

    if (routeChatId) {
      setChatId(routeChatId);
      return;
    }

    if (!otherUserId || chatBlocked) return;

    (async () => {
      try {
        const res = await ensureDirectChat({
          currentUid: currentUser.uid,
          otherUid: otherUserId,
          otherUsername,
        });
        setChatId(res.chatId);
      } catch (e) {
        console.error("❌ ensureDirectChat error:", e);
      }
    })();
  }, [currentUser?.uid, otherUserId, routeChatId, chatBlocked]);

  useEffect(() => {
    if (!chatId) return;
    const unsub = subscribeMessages(chatId, setMessages);
    return unsub;
  }, [chatId]);

  // Ekran açıkken: okunmamış sayacı sıfırla ve bu sohbetin bildirim banner'ını gizle
  // (Uygulama arka plandayken gelen mesajlar okunmuş sayılmaz)
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);
  const uid = currentUser?.uid;
  useEffect(() => {
    if (!isFocused || !appActive || !chatId || !uid) return;
    setActiveChatId(chatId);
    const unsub = watchAndClearUnread(uid, chatId);
    return () => {
      unsub();
      setActiveChatId(null);
    };
  }, [isFocused, appActive, chatId, uid]);

  const onChangeText = (val: string) => {
    setText(val);

    if (!chatId || !currentUser) return;

    if (!isTyping.current) {
      isTyping.current = true;
      setTyping({
        chatId,
        uid: currentUser.uid,
        typing: true,
      });
    }

    if (typingTimer.current) clearTimeout(typingTimer.current);

    typingTimer.current = setTimeout(() => {
      isTyping.current = false;
      setTyping({
        chatId,
        uid: currentUser.uid,
        typing: false,
      });
    }, 900);
  };

  const onSend = async () => {
    if (!text.trim() || chatBlocked) return;

    if (!chatId || !currentUser || !otherUserId) {
      Alert.alert("Hata", "Sohbet hazır değil");
      return;
    }

    const toSend = text;
    setText("");
    Keyboard.dismiss();

    try {
      await sendTextMessage({
        chatId,
        text: toSend,
        senderId: currentUser.uid,
        receiverId: otherUserId,
      });

      isTyping.current = false;
      setTyping({
        chatId,
        uid: currentUser.uid,
        typing: false,
      });
    } catch (e) {
      console.error("❌ sendTextMessage error:", e);
      Alert.alert("Hata", "Mesaj gönderilemedi");
      setText(toSend);
    }
  };

  const formatTime = (timestamp: any) => {
    if (!timestamp) return "";
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const EmptyState = () => (
    <View style={styles.emptyState}>
      <View style={styles.emptyIconContainer}>
        <LinearGradient
          colors={["#f0f4ff", "#e0e7ff"]}
          style={styles.emptyIconGradient}
        >
          <Ionicons name="chatbubbles-outline" size={64} color="#667eea" />
        </LinearGradient>
      </View>
      <Text style={styles.emptyTitle}>Henüz mesaj yok</Text>
      <Text style={styles.emptyText}>
        İlk mesajı göndererek sohbeti başlatın
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={styles.flex}>
            <FlatList
              ref={flatListRef}
              data={messages}
              inverted
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.messagesList}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={<EmptyState />}
              renderItem={({ item }) => {
                const mine = item.senderId === currentUser?.uid;
                return (
                  <View style={styles.messageContainer}>
                    {mine ? (
                      <View style={styles.myMessageWrapper}>
                        <View style={styles.myBubble}>
                          <LinearGradient
                            colors={["#667eea", "#764ba2"]}
                            style={styles.myBubbleGradient}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                          >
                            <Text style={styles.myMessageText}>{item.text}</Text>
                          </LinearGradient>
                        </View>
                        <Text style={styles.myMessageTime}>
                          {formatTime(item.createdAt)}
                        </Text>
                      </View>
                    ) : (
                      <View style={styles.theirMessageWrapper}>
                        <View style={styles.theirAvatar}>
                          {otherUserPhoto ? (
                      <Image
                        source={{ uri: otherUserPhoto }}
                        style={styles.chatAvatarImage}
                      />
                    ) : (
                      <LinearGradient
                        colors={["#667eea", "#764ba2"]}
                        style={styles.avatarGradient}
                      >
                        <Text style={styles.avatarText}>
                          {otherUsername?.charAt(0).toUpperCase()}
                        </Text>
                      </LinearGradient>
                    )}

                        </View>
                        <View style={styles.theirBubbleContainer}>
                          <View style={styles.theirBubble}>
                            <Text style={styles.theirMessageText}>{item.text}</Text>
                          </View>
                          <Text style={styles.theirMessageTime}>
                            {formatTime(item.createdAt)}
                          </Text>
                        </View>
                      </View>
                    )}
                  </View>
                );
              }}
            />
          </View>
        </TouchableWithoutFeedback>

        {chatBlocked ? (
          <View style={styles.blockedBanner}>
            <Ionicons name="ban-outline" size={18} color="#64748b" />
            <Text style={styles.blockedBannerText}>
              {iBlocked
                ? "Bu kişiyi engelledin. Mesajlaşmak için Ayarlar → Engellenenler'den engeli kaldırabilirsin."
                : "Bu kişiyle mesajlaşamazsın."}
            </Text>
          </View>
        ) : (
        <View style={styles.inputContainer}>
          <View style={styles.inputWrapper}>
            <TextInput
              value={text}
              onChangeText={onChangeText}
              placeholder="Mesajınızı yazın..."
              placeholderTextColor="#94a3b8"
              style={styles.input}
              multiline
              maxLength={1000}
              blurOnSubmit={false}
            />
            <TouchableOpacity
              onPress={onSend}
              disabled={!text.trim()}
              style={[
                styles.sendButton,
                !text.trim() && styles.sendButtonDisabled,
              ]}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={
                  !text.trim()
                    ? ["#cbd5e1", "#94a3b8"]
                    : ["#667eea", "#764ba2"]
                }
                style={styles.sendGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
              >
                <Ionicons name="send" size={20} color="#fff" />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  blockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    margin: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  blockedBannerText: { flex: 1, fontSize: 14, color: "#475569", fontWeight: "600" },
  container: {
    flex: 1,
    backgroundColor: "#f5f7fa",
  },

  keyboardView: {
    flex: 1,
  },

  flex: {
    flex: 1,
  },

  headerRight: {
    marginRight: 16,
  },

  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },

  headerAvatarText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },

  messagesList: {
    padding: 16,
    flexGrow: 1,
  },

  messageContainer: {
    marginBottom: 16,
  },

  myMessageWrapper: {
    alignItems: "flex-end",
  },

  myBubble: {
    maxWidth: "78%",
    borderRadius: 20,
    borderTopRightRadius: 4,
    overflow: "hidden",
    shadowColor: "#667eea",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },

  myBubbleGradient: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },

  myMessageText: {
    fontSize: 15,
    lineHeight: 20,
    color: "#fff",
  },

  myMessageTime: {
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 4,
    marginRight: 4,
    fontWeight: "500",
  },
  headerAvatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
  },

  chatAvatarImage: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
  },

  theirMessageWrapper: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },

  theirAvatar: {
    marginBottom: 16,
  },

  avatarGradient: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },

  avatarText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },

  theirBubbleContainer: {
    flex: 1,
  },

  theirBubble: {
    maxWidth: "90%",
    backgroundColor: "#fff",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderTopLeftRadius: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },

  theirMessageText: {
    fontSize: 15,
    lineHeight: 20,
    color: "#1e293b",
  },

  theirMessageTime: {
    fontSize: 11,
    color: "#94a3b8",
    marginTop: 4,
    marginLeft: 4,
    fontWeight: "500",
  },

  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 80,
    transform: [{ scaleY: -1 }],
  },

  emptyIconContainer: {
    marginBottom: 24,
  },

  emptyIconGradient: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1e293b",
    marginBottom: 8,
  },

  emptyText: {
    fontSize: 15,
    color: "#64748b",
    textAlign: "center",
  },

  inputContainer: {
    backgroundColor: "#fff",
    paddingTop: 12,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 5,
  },

  inputWrapper: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },

  input: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#e2e8f0",
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: "#1e293b",
    maxHeight: 100,
  },

  sendButton: {
    borderRadius: 24,
    overflow: "hidden",
    shadowColor: "#667eea",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },

  sendButtonDisabled: {
    shadowOpacity: 0.1,
    elevation: 1,
  },

  sendGradient: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});