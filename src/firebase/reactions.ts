import { deleteField, doc, updateDoc } from "firebase/firestore";
import { auth, db } from "./firebaseConfig";

/*
 * Hızlı tepkiler — gönderi belgesinin içinde tek harita:
 *   posts/{id}.reactions         = { <uid>: ReactionKey }
 *   faculty_posts/{id}.reactions = { <uid>: ReactionKey }
 * Kullanıcı başına gönderi başına tek tepki. Sayılar haritadan istemcide hesaplanır.
 * Kural (firestore.rules → isOwnReactionChange): yalnızca kendi uid anahtarı, yalnızca geçerli anahtarlar.
 */

export type ReactionKey = "love" | "haha" | "fire" | "clap" | "sad";
export type ReactionCollection = "posts" | "faculty_posts";

export const REACTIONS: { key: ReactionKey; emoji: string; label: string }[] = [
  { key: "love", emoji: "❤️", label: "Kalp" },
  { key: "haha", emoji: "😂", label: "Gülme" },
  { key: "fire", emoji: "🔥", label: "Ateş" },
  { key: "clap", emoji: "👏", label: "Alkış" },
  { key: "sad", emoji: "😢", label: "Üzgün" },
];

const VALID_KEYS = new Set<string>(REACTIONS.map((r) => r.key));

export type ReactionSummary = {
  counts: Record<ReactionKey, number>;
  total: number;
  mine: ReactionKey | null;
};

export const summarizeReactions = (
  reactions: Record<string, unknown> | undefined | null,
  uid: string | undefined
): ReactionSummary => {
  const counts = { love: 0, haha: 0, fire: 0, clap: 0, sad: 0 } as Record<ReactionKey, number>;
  let total = 0;
  let mine: ReactionKey | null = null;
  if (reactions && typeof reactions === "object") {
    for (const [userId, value] of Object.entries(reactions)) {
      if (typeof value !== "string" || !VALID_KEYS.has(value)) continue;
      counts[value as ReactionKey] += 1;
      total += 1;
      if (userId === uid) mine = value as ReactionKey;
    }
  }
  return { counts, total, mine };
};

/** Tepkiyi yazar; key null ise kullanıcının tepkisini kaldırır. */
export const setReaction = async (
  collectionName: ReactionCollection,
  postId: string,
  key: ReactionKey | null
) => {
  const user = auth.currentUser;
  if (!user) throw Object.assign(new Error("Not authenticated"), { code: "not-authenticated" });
  await updateDoc(doc(db, collectionName, postId), {
    [`reactions.${user.uid}`]: key ?? deleteField(),
  });
};
