import { useEffect, useLayoutEffect, useState } from "react";
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { collection as col, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";
import { votePollSingleChoice } from "../firebase/posts";
import { subscribeMyFacultyPollVote, voteFacultyPollOnce } from "../firebase/facultyPosts";
import { isHiddenByModeration, isPendingModeration, isSensitive, sensitiveReason } from "../firebase/moderation";
import { useSafety } from "../context/SafetyContext";
import { downloadAndShareFile } from "../utils/downloadFile";
import SensitiveContentGate, { SensitiveCommentText } from "../components/SensitiveContentGate";
import PendingBanner from "../components/PendingBanner";
import PostOptionsSheet from "../components/PostOptionsSheet";
import ReactionBar from "../components/ReactionBar";
import { EmptyState, LoadingState } from "../components/EmptyState";
import { confirmDeletePost } from "../firebase/postActions";

type PostCollection = "posts" | "faculty_posts";

/** Koleksiyona göre tarih alanı (CLAUDE.md → alan adları tablosu). */
const DATE_FIELD: Record<PostCollection, string> = { posts: "created_date", faculty_posts: "created_at" };
const COMMENT_DATE_FIELD: Record<PostCollection, string> = { posts: "created_date", faculty_posts: "created_at" };

function formatTimestamp(timestamp: any) {
  if (!timestamp) return "Az önce";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const diff = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diff < 60) return "Az önce";
  if (diff < 3600) return `${Math.floor(diff / 60)} dk önce`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} sa önce`;
  const days = Math.floor(diff / 86400);
  if (days === 1) return "Dün";
  if (days < 7) return `${days} gün önce`;
  return date.toLocaleDateString("tr-TR");
}

/**
 * Tek bir paylaşımı (Akış veya Fakültem) gösterir. Yorum / anket bildirimine
 * dokununca açılır: params { collection, postId }.
 */
export default function PostDetailScreen({ route, navigation }: any) {
  const { collection, postId } = route.params as { collection: PostCollection; postId: string };
  const uid = auth.currentUser?.uid;
  const { mutedIds, hiddenPostIds, isUserHidden } = useSafety();

  const [post, setPost] = useState<any>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [comments, setComments] = useState<any[]>([]);
  const [myFacultyVote, setMyFacultyVote] = useState<number | null>(null);
  const [optionsPost, setOptionsPost] = useState<any>(null);
  const [optionsMuted, setOptionsMuted] = useState(false);
  const [optionsStep, setOptionsStep] = useState<"menu" | "reason">("menu");

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      title: "Paylaşım",
      headerBackTitle: "Geri",
      headerStyle: { backgroundColor: "#fff" },
      headerTintColor: "#1e293b",
      headerTitleStyle: { fontWeight: "700" },
    });
  }, []);

  useEffect(
    () =>
      onSnapshot(
        doc(db, collection, postId),
        (snap) => {
          if (!snap.exists()) {
            setState("missing");
            return;
          }
          setPost({ id: snap.id, ...snap.data() });
          setState("ready");
        },
        () => setState("missing")
      ),
    [collection, postId]
  );

  useEffect(
    () =>
      onSnapshot(
        query(col(db, collection, postId, "comments"), orderBy(COMMENT_DATE_FIELD[collection], "desc"), limit(3)),
        (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
        () => setComments([])
      ),
    [collection, postId]
  );

  useEffect(() => {
    if (collection !== "faculty_posts" || !uid) return;
    return subscribeMyFacultyPollVote(postId, uid, setMyFacultyVote);
  }, [collection, postId, uid]);

  if (state === "loading") return <LoadingState text="Paylaşım yükleniyor..." />;

  // Silinmiş, incelemede (başkasına ait), sahibi engellenmiş / sessizde veya şikayet edilip gizlenmiş
  const unavailable =
    state === "missing" ||
    !post ||
    isHiddenByModeration(post, post.user_id) ||
    isUserHidden(post.user_id) ||
    hiddenPostIds.has(post.id);

  if (unavailable) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <EmptyState
          icon="document-outline"
          title="Bu paylaşım görüntülenemiyor"
          description="Paylaşım silinmiş, incelemeye alınmış ya da artık sana gösterilmiyor olabilir."
          actionLabel="Geri dön"
          onAction={() => navigation.goBack()}
        />
      </SafeAreaView>
    );
  }

  const isMyPost = post.user_id === uid;
  const pollOptions: any[] = Array.isArray(post.poll_options) ? post.poll_options : [];
  const totalVotes = pollOptions.reduce((s, o) => s + (o.votes || 0), 0);
  const maxVotes = Math.max(...pollOptions.map((o) => o.votes || 0), 0);
  const pollEnded = !!post.poll_end_at?.toMillis && post.poll_end_at.toMillis() < Date.now();
  const votedIndex =
    collection === "posts"
      ? (() => {
          const v = post.voted_user_ids?.find((x: any) => x.user_id === uid);
          return v ? Number(v.option_id) : null;
        })()
      : myFacultyVote;
  const visibleComments = comments.filter(
    (c) => !isUserHidden(c.user_id) && !isHiddenByModeration(c, c.user_id)
  );

  const openProfile = (targetId: string) => {
    if (targetId && targetId !== uid) navigation.navigate("UserDetail", { userId: targetId });
  };

  const openPostOptions = (step: "menu" | "reason" = "menu") => {
    setOptionsMuted(mutedIds.has(post.user_id));
    setOptionsStep(step);
    setOptionsPost(post);
  };

  const vote = async (index: number) => {
    try {
      if (collection === "posts") await votePollSingleChoice(post.id, index);
      else if (uid) await voteFacultyPollOnce(post.id, index, uid);
    } catch (e: any) {
      Alert.alert("Uyarı", e?.message || "Oy kullanılamadı");
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          {isMyPost && isPendingModeration(post) && <PendingBanner />}
          {isMyPost && isSensitive(post) && <PendingBanner variant="sensitive" />}

          {/* Header */}
          <View style={styles.cardHeader}>
            <TouchableOpacity
              style={styles.cardHeaderProfile}
              activeOpacity={isMyPost ? 1 : 0.7}
              onPress={() => openProfile(post.user_id)}
            >
              {post.profile_photo_url ? (
                <Image source={{ uri: post.profile_photo_url }} style={styles.avatarImage} />
              ) : (
                <LinearGradient colors={["#667eea", "#764ba2"]} style={styles.avatar}>
                  <Text style={styles.avatarText}>{post.username?.charAt(0).toUpperCase()}</Text>
                </LinearGradient>
              )}
              <View style={styles.headerInfo}>
                <Text style={styles.username}>@{post.username}</Text>
                <Text style={styles.timestamp}>
                  {collection === "faculty_posts" ? "Fakültem · " : ""}
                  {formatTimestamp(post[DATE_FIELD[collection]])}
                </Text>
              </View>
            </TouchableOpacity>
            {isMyPost ? (
              <TouchableOpacity
                style={styles.moreButton}
                onPress={() => confirmDeletePost(collection, post.id, () => navigation.goBack())}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel="Paylaşımı sil"
              >
                <Ionicons name="trash-outline" size={19} color="#94a3b8" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.moreButton}
                onPress={() => openPostOptions()}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel="Paylaşım seçenekleri"
              >
                <Ionicons name="ellipsis-horizontal" size={20} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>

          {/* Content */}
          <View style={styles.content}>
            <SensitiveContentGate
              active={isSensitive(post) && !isMyPost}
              id={post.id}
              reason={sensitiveReason(post)}
              imageUrl={post.type === "image" ? post.image_url : undefined}
              onReport={() => openPostOptions("reason")}
            >
              {post.type !== "poll" && !!post.text && <Text style={styles.text}>{post.text}</Text>}

              {post.type === "image" && !!post.image_url && (
                <View style={styles.imageContainer}>
                  <Image source={{ uri: post.image_url }} style={styles.image} />
                </View>
              )}

              {post.type === "file" && (
                <TouchableOpacity
                  style={styles.fileBox}
                  onPress={() => downloadAndShareFile(post.file_url, post.file_name || "dosya")}
                  activeOpacity={0.7}
                >
                  <View style={styles.fileIconContainer}>
                    <Ionicons name="document" size={24} color="#667eea" />
                  </View>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {post.file_name || "Dosya"}
                  </Text>
                  <Ionicons name="download-outline" size={20} color="#667eea" />
                </TouchableOpacity>
              )}

              {post.type === "poll" && pollOptions.length > 0 && (
                <View style={styles.pollBox}>
                  <Text style={styles.pollQuestion}>{post.text}</Text>
                  {pollEnded && (
                    <View style={styles.pollEndedBanner}>
                      <Ionicons name="time-outline" size={16} color="#ef4444" />
                      <Text style={styles.pollEndedText}>Anket sona erdi</Text>
                    </View>
                  )}
                  {pollOptions.map((opt, index) => {
                    const percent = totalVotes === 0 ? 0 : Math.round(((opt.votes || 0) / totalVotes) * 100);
                    const isTop = (opt.votes || 0) === maxVotes && maxVotes > 0;
                    const isSelected = votedIndex === index;
                    return (
                      <TouchableOpacity
                        key={index}
                        disabled={pollEnded}
                        onPress={() => vote(index)}
                        style={[styles.pollOption, isSelected && styles.selectedOption]}
                        activeOpacity={0.7}
                      >
                        <View style={[styles.pollBar, { width: `${percent}%` }, isTop && styles.pollBarTop]} />
                        <View style={styles.pollRow}>
                          <Text style={styles.pollText}>{opt.text}</Text>
                          <Text style={styles.pollPercent}>
                            {percent}% <Text style={styles.pollVotes}>• {opt.votes || 0}</Text>
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                  <Text style={styles.totalVotes}>Toplam {totalVotes} oy</Text>
                </View>
              )}
            </SensitiveContentGate>
          </View>

          {/* Footer */}
          <View style={styles.footer}>
            <ReactionBar collection={collection} postId={post.id} reactions={post.reactions} />
            <View style={styles.statItem}>
              <Ionicons name="chatbubble-outline" size={18} color="#64748b" />
              <Text style={styles.statText}>{post.comment_count ?? 0}</Text>
            </View>
          </View>

          {/* Son yorumlar */}
          {visibleComments.length > 0 && (
            <View style={styles.commentsBox}>
              {visibleComments.map((c) => {
                const isMyComment = c.user_id === uid;
                return (
                  <View key={c.id} style={styles.commentItem}>
                    <TouchableOpacity activeOpacity={isMyComment ? 1 : 0.7} onPress={() => openProfile(c.user_id)}>
                      <View style={styles.commentAvatar}>
                        {c.profile_photo_url ? (
                          <Image source={{ uri: c.profile_photo_url }} style={styles.commentAvatarImage} />
                        ) : (
                          <Text style={styles.commentAvatarText}>{c.username?.charAt(0).toUpperCase()}</Text>
                        )}
                      </View>
                    </TouchableOpacity>
                    <View style={styles.commentContent}>
                      <Text style={styles.commentText}>
                        <Text style={styles.commentUsername} onPress={() => openProfile(c.user_id)}>
                          @{c.username}
                        </Text>{" "}
                        <SensitiveCommentText comment={c} isOwner={isMyComment} />
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {/* Yorum ekranı yalnızca Akış paylaşımları için var */}
          {collection === "posts" && (
            <TouchableOpacity
              onPress={() => navigation.navigate("Comments", { postId: post.id })}
              style={styles.commentButton}
            >
              <Text style={styles.commentButtonText}>
                💭 {visibleComments.length > 0 ? "Tüm yorumları gör" : "İlk yorumu sen yap"}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      <PostOptionsSheet
        post={optionsPost}
        postCollection={collection}
        isMuted={optionsMuted}
        initialStep={optionsStep}
        onClose={() => setOptionsPost(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f5f7fa" },
  scroll: { padding: 16, paddingBottom: 32 },
  card: { backgroundColor: "#fff", borderRadius: 20, elevation: 3, overflow: "hidden" },
  cardHeader: { flexDirection: "row", alignItems: "center", padding: 16, paddingBottom: 12 },
  cardHeaderProfile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  moreButton: { width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: 8 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  avatarImage: { width: 44, height: 44, borderRadius: 22 },
  avatarText: { color: "#fff", fontSize: 18, fontWeight: "700" },
  headerInfo: { flex: 1 },
  username: { fontSize: 16, fontWeight: "700", color: "#1e293b" },
  timestamp: { fontSize: 13, color: "#94a3b8" },
  content: { paddingHorizontal: 16 },
  text: { fontSize: 15, lineHeight: 22, color: "#334155", marginBottom: 12 },
  imageContainer: { marginBottom: 12, borderRadius: 16, overflow: "hidden" },
  image: { width: "100%", height: 300, resizeMode: "cover" },
  fileBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 12,
  },
  fileIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#e0e7ff",
    alignItems: "center",
    justifyContent: "center",
  },
  fileName: { flex: 1, fontSize: 15, fontWeight: "600", color: "#1e293b" },
  pollBox: { marginTop: 4, marginBottom: 12 },
  pollQuestion: { fontSize: 16, fontWeight: "700", color: "#1e293b", marginBottom: 16 },
  pollEndedBanner: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  pollEndedText: { color: "#ef4444", fontSize: 13, fontWeight: "700" },
  pollOption: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 10,
    borderWidth: 2,
    borderColor: "transparent",
  },
  selectedOption: { borderColor: "#667eea", backgroundColor: "#f0f4ff" },
  pollBar: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "#e0e7ff" },
  pollBarTop: { backgroundColor: "#c7d2fe" },
  pollRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 14 },
  pollText: { fontSize: 15, fontWeight: "600", color: "#1e293b", flex: 1 },
  pollPercent: { fontSize: 15, fontWeight: "700", color: "#667eea" },
  pollVotes: { fontSize: 13, fontWeight: "400", color: "#64748b" },
  totalVotes: { marginTop: 4, fontSize: 13, color: "#64748b", fontWeight: "600" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  statItem: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: "auto" },
  statText: { fontSize: 14, fontWeight: "600", color: "#64748b" },
  commentsBox: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  commentItem: { flexDirection: "row", gap: 10 },
  commentAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#e0e7ff",
    alignItems: "center",
    justifyContent: "center",
  },
  commentAvatarImage: { width: 32, height: 32, borderRadius: 16 },
  commentAvatarText: { color: "#667eea", fontSize: 14, fontWeight: "700" },
  commentContent: { flex: 1, backgroundColor: "#f8fafc", padding: 10, borderRadius: 12 },
  commentText: { fontSize: 14, color: "#334155" },
  commentUsername: { fontWeight: "700", color: "#1e293b" },
  commentButton: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 16,
    padding: 12,
    backgroundColor: "#f0f4ff",
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e0e7ff",
  },
  commentButtonText: { fontSize: 14, fontWeight: "700", color: "#667eea" },
});
