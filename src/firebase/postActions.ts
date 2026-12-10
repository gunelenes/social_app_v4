import { Alert } from "react-native";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "./firebaseConfig";

export type PostCollection = "posts" | "faculty_posts";

/**
 * Paylaşımı siler (yalnızca sahibi; kural denetler). Yorumlar, oylar ve sahibine ait
 * görsel/dosya sunucuda temizlenir: functions/src/postCleanup.ts → cleanupDeletedPost.
 */
export const deletePost = (collection: PostCollection, postId: string) =>
  deleteDoc(doc(db, collection, postId));

/** Onay sorup paylaşımı siler. Başarılıysa onDeleted çağrılır. */
export function confirmDeletePost(
  collection: PostCollection,
  postId: string,
  onDeleted?: () => void
) {
  Alert.alert(
    "Paylaşımı sil",
    "Bu paylaşım, yorumları ve oylarıyla birlikte kalıcı olarak silinecek. Emin misin?",
    [
      { text: "Vazgeç", style: "cancel" },
      {
        text: "Sil",
        style: "destructive",
        onPress: async () => {
          try {
            await deletePost(collection, postId);
            onDeleted?.();
          } catch {
            Alert.alert("Hata", "Paylaşım silinemedi. Tekrar dene.");
          }
        },
      },
    ]
  );
}
