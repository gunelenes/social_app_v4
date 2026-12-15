import { Alert } from "react-native";
import { httpsCallable } from "firebase/functions";
import { deleteObject, ref } from "firebase/storage";
import { auth, functions, storage } from "./firebaseConfig";
import type { AppealDraft, BlockedNotice } from "./appeals";

/*
 * Otomatik içerik moderasyonu (istemci tarafı).
 *
 * İçerik yazılmadan önce `moderateContent` Cloud Function'ı çağrılır:
 *   allow     → normal devam
 *   sensitive → içerik yazılır, sunucu "hassas" işaretler (moderation.status = "sensitive");
 *               akışta başkalarına uyarı perdesiyle görünür
 *   review    → içerik yazılır ama sunucu onu gizler (moderation.status = "pending")
 *   block     → içerik yazılmaz. Paylaşım/yorumda kullanıcıya "Bize Bildir" uyarısı çıkar
 *               (src/firebase/appeals.ts); dosyalar kullanıcı karar verince silinir.
 *               Diğer yüzeylerde (ilan, profil) dosyalar hemen silinir.
 *
 * Bu kontrol kullanıcıya anında geri bildirim içindir. Asıl güvence sunucudaki
 * Firestore tetikleyicileridir (functions/src/triggers.ts): uygulama atlatılsa
 * ya da bu çağrı başarısız olsa da içerik sunucuda tekrar denetlenir.
 */

export type ModerationVerdict = "allow" | "sensitive" | "review" | "block";

/** İçeriğin yayınlanacağı yer. Yorumlarda küfür/argo perdelenmez, doğrudan engellenir. */
export type ModerationSurface = "post" | "comment" | "listing" | "profile";

export type ModerationResult = {
  verdict: ModerationVerdict;
  reasons: string[];
  message: string;
};

const ALLOW: ModerationResult = { verdict: "allow", reasons: [], message: "" };

/** Engellenen içerik için fırlatılır; ekranlar `isContentBlocked` ile yakalar. */
export class ContentBlockedError extends Error {
  code = "content-blocked";
  /** Bildirilebilir içerikte yayınlanacak taslak (paylaşım, yorum) */
  draft?: AppealDraft;
  /** Henüz silinmemiş yüklemeler; "Kapat" denince silinir */
  uploads: string[];
  constructor(message: string, opts?: { draft?: AppealDraft; uploads?: string[] }) {
    super(message);
    this.name = "ContentBlockedError";
    this.draft = opts?.draft;
    this.uploads = opts?.uploads ?? [];
  }
}

/** Engellenen paylaşım/yorum hatasını "Bize Bildir" uyarısına çevirir. */
export const blockedNoticeFrom = (e: ContentBlockedError): BlockedNotice => ({
  key: `draft:${Date.now()}`,
  kind: e.draft?.collection === "comments" ? "comment" : "post",
  draft: e.draft,
  uploads: e.uploads,
});

export const isContentBlocked = (e: any): e is ContentBlockedError =>
  e?.code === "content-blocked";

const callModerate = httpsCallable<
  { texts: string[]; imagePaths: string[]; surface?: ModerationSurface },
  ModerationResult
>(functions, "moderateContent");

/**
 * Metinleri ve Storage'a yüklenmiş görselleri denetler. Ağ veya sunucu hatasında
 * `allow` döner; içerik yine sunucu tetikleyicisinde denetlenir.
 */
export async function checkContent(input: {
  texts?: (string | undefined | null)[];
  imagePaths?: (string | undefined | null)[];
  surface?: ModerationSurface;
}): Promise<ModerationResult> {
  const texts = (input.texts ?? []).map((t) => (t ?? "").trim()).filter(Boolean);
  const imagePaths = (input.imagePaths ?? []).filter((p): p is string => !!p);
  if (texts.length === 0 && imagePaths.length === 0) return ALLOW;

  try {
    const res = await callModerate({ texts, imagePaths, surface: input.surface });
    const data = res.data;
    if (
      data?.verdict === "block" ||
      data?.verdict === "review" ||
      data?.verdict === "sensitive" ||
      data?.verdict === "allow"
    ) {
      return data;
    }
    return ALLOW;
  } catch (e: any) {
    console.warn("[moderation] ön kontrol yapılamadı, sunucu denetimine bırakılıyor:", e?.code, e?.message);
    return ALLOW;
  }
}

/** Engellenen içerik için yüklenmiş dosyaları siler (hata yutulur). Storage path veya download URL alır. */
export async function discardUploads(paths: (string | undefined | null)[]) {
  await Promise.all(
    paths
      .filter((p): p is string => !!p)
      .map((p) =>
        deleteObject(ref(storage, p)).catch((e) =>
          console.warn("[moderation] dosya silinemedi:", p, e?.code)
        )
      )
  );
}

/**
 * Denetimi yapar; engellenirse ContentBlockedError fırlatır. `appealDraft` verilmişse
 * (paylaşım, yorum) dosyalar silinmez, hatayla birlikte döner: kullanıcı "Bize Bildir"
 * diyebilir. Verilmemişse dosyalar hemen silinir.
 * İncelemeye alındıysa `inReview`, hassas işaretlendiyse `sensitive` true döner:
 * içerik yazılır, kullanıcıya bilgi verilmeli.
 */
export async function assertContentAllowed(input: {
  texts?: (string | undefined | null)[];
  imagePaths?: (string | undefined | null)[];
  surface?: ModerationSurface;
  appealDraft?: AppealDraft;
}): Promise<{ inReview: boolean; sensitive: boolean; message: string }> {
  const result = await checkContent(input);
  if (result.verdict === "block") {
    const uploads = (input.imagePaths ?? []).filter((p): p is string => !!p);
    if (!input.appealDraft) await discardUploads(uploads);
    throw new ContentBlockedError(
      result.message || "İçeriğin topluluk kurallarına aykırı olduğu için yayınlanmadı.",
      input.appealDraft ? { draft: input.appealDraft, uploads } : undefined
    );
  }
  if (result.verdict === "sensitive") {
    return {
      inReview: false,
      sensitive: true,
      message:
        result.message ||
        "İçeriğin yayınlandı ama hassas içerik olarak işaretlendi. Diğer kullanıcılar onu bir uyarı perdesiyle görecek.",
    };
  }
  return {
    inReview: result.verdict === "review",
    sensitive: false,
    message:
      result.message || "İçeriğin incelemeye alındı. Onaylanana kadar yalnızca sen görebilirsin.",
  };
}

export const showBlockedAlert = (e: ContentBlockedError) =>
  Alert.alert("Yayınlanmadı", e.message);

export const showInReviewAlert = (message: string, onOk?: () => void) =>
  Alert.alert("İncelemeye alındı", message, [{ text: "Tamam", onPress: onOk }]);

export const showSensitiveAlert = (message: string, onOk?: () => void) =>
  Alert.alert("Hassas içerik olarak işaretlendi", message, [{ text: "Tamam", onPress: onOk }]);

/* ---------------- OKUMA TARAFI ---------------- */

/** Sunucu tetikleyicisinin gizlediği (incelemedeki) içerik mi? */
export const isPendingModeration = (item: any) => item?.moderation?.status === "pending";

/**
 * İncelemedeki içerik başkalarından gizlenir, sahibine görünür.
 * `ownerId`: içeriğin sahibi (koleksiyona göre user_id / uid / belge id).
 */
export const isHiddenByModeration = (item: any, ownerId?: string | null) =>
  isPendingModeration(item) && ownerId !== auth.currentUser?.uid;

/** Sunucunun "hassas" olarak işaretlediği (yayında, perdeli gösterilecek) içerik mi? */
export const isSensitive = (item: any) => item?.moderation?.status === "sensitive";

/** Perdede gösterilecek kısa sebep ("küfür/argo", "alkol/tütün"…). */
export const sensitiveReason = (item: any): string =>
  typeof item?.moderation?.reason === "string" ? item.moderation.reason : "";
