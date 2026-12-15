import {
  FieldValue,
  getFirestore,
  type DocumentReference,
  type DocumentSnapshot,
} from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";
import {
  onDocumentCreated,
  onDocumentWritten,
  type FirestoreEvent,
} from "firebase-functions/v2/firestore";
import { saveBlockedContent, type AppealCollection } from "./appeals.js";
import { GEMINI_API_KEY, GEMINI_MODEL } from "./config.js";
import { contentHash, moderate, type ModerationOutcome } from "./moderation/moderate.js";
import { storageRefFromUrl, type StorageRef } from "./moderation/paths.js";
import {
  shortReason,
  stricter,
  userMessage,
  type Surface,
  type Verdict,
} from "./moderation/policy.js";

/*
 * Asıl güvence: her yeni veya düzenlenen içerik sunucuda tekrar denetlenir.
 *
 * Her doküman `moderation: { status, reason, reasons, content_hash, checked_at }` alır.
 *   status: "allowed" | "sensitive" (yayında, akışta perdeli) | "pending" (gizli, incelemede)
 *           | "approved" (admin onayladı)
 *   reason: kısa Türkçe sebep ("küfür/argo", "alkol/tütün"…); kartta gösterilir.
 * content_hash değişmediyse tetikleyici hiçbir şey yapmaz. Bu, tetikleyicinin kendi
 * yazdığı güncellemeyle yeniden çalışmasını ve admin onayının ezilmesini önler.
 *
 * review/block durumunda moderation_queue'ya kayıt açılır (yalnızca Admin SDK okur).
 * sensitive içerik kuyruğa girmez; ilan ve profilde perde olmadığı için orada review gibi ele alınır.
 * Yorumlarda küfür/argo perdelenmez, policy.ts bunu doğrudan block yapar (yorum silinir).
 * Paylaşım ve yorumda block: belge silinir, içerik blocked_contents'e kopyalanır ve sahibine
 * tek seferlik "Bize Bildir" hakkı tanınır (appeals.ts).
 * Özel mesajlar (chats) bilerek denetlenmez: orada tetikleyici yok.
 */

const OPTS = { secrets: [GEMINI_API_KEY] };

type Extracted = { texts: string[]; imageUrls: string[] };
type Action = "hidden" | "deleted" | "reverted" | "cleared";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const urls = (...vals: unknown[]) =>
  vals.flatMap((v) => (Array.isArray(v) ? v : [v])).map(str).filter(Boolean);

/* ---------------- ORTAK ---------------- */

async function run(ex: Extracted, surface: Surface): Promise<ModerationOutcome> {
  const refs: StorageRef[] = [];
  const external: string[] = [];
  for (const u of ex.imageUrls) {
    const r = storageRefFromUrl(u);
    if (r) refs.push(r);
    else external.push(u);
  }

  const outcome = await moderate(
    { texts: ex.texts, images: refs, surface },
    { apiKey: GEMINI_API_KEY.value(), model: GEMINI_MODEL.value() }
  );

  // Storage dışından gelen görsel adresleri taranamaz; insan baksın.
  if (external.length > 0) {
    outcome.verdict = stricter(outcome.verdict, "review");
    outcome.reasons.push("image.error=external-url");
    outcome.message = userMessage(outcome);
    outcome.reason = shortReason(outcome);
  }
  return outcome;
}

function moderationField(status: string, outcome: ModerationOutcome | null, hash: string) {
  return {
    status,
    reason: status === "allowed" ? "" : (outcome?.reason ?? ""),
    reasons: outcome?.reasons ?? [],
    content_hash: hash,
    checked_at: FieldValue.serverTimestamp(),
  };
}

async function enqueue(entry: {
  collection: string;
  ref: DocumentReference;
  ownerId: string;
  outcome: ModerationOutcome;
  action: Action;
  ex: Extracted;
}) {
  await getFirestore()
    .collection("moderation_queue")
    .add({
      collection: entry.collection,
      doc_path: entry.ref.path,
      owner_id: entry.ownerId || null,
      verdict: entry.outcome.verdict,
      reasons: entry.outcome.reasons,
      action: entry.action,
      snapshot: { texts: entry.ex.texts, image_urls: entry.ex.imageUrls },
      status: "open",
      created_at: FieldValue.serverTimestamp(),
    });
}

async function deleteFiles(fileUrls: string[]) {
  await Promise.all(
    fileUrls.map(async (u) => {
      const r = storageRefFromUrl(u);
      if (!r) return;
      try {
        await getStorage().bucket(r.bucket).file(r.path).delete({ ignoreNotFound: true });
      } catch (e: any) {
        logger.warn("[moderation] dosya silinemedi", { path: r.path, message: e?.message });
      }
    })
  );
}

/**
 * Yalnızca oluşturulan içerik için (paylaşım, Fakültem, yorum):
 * allow → işaretle, sensitive → perdeli göster, review → gizle, block → sil.
 */
async function handleCreated(opts: {
  collection: AppealCollection;
  surface: Surface;
  ref: DocumentReference;
  data: Record<string, any>;
  ownerId: string;
  ex: Extracted;
  /** review durumunda ek alanlar (ör. posts için is_active:false) */
  hideFields?: Record<string, unknown>;
  afterDelete?: () => Promise<void>;
}) {
  // Admin itirazı onaylayıp yayınladı: tekrar denetleme. Bu alanı yalnızca Admin SDK
  // yazabilir (kurallar istemcinin `moderation` alanıyla belge oluşturmasını reddeder).
  if (opts.data.moderation?.override === true) return;
  const hash = contentHash(opts.ex.texts, opts.ex.imageUrls);
  if (opts.data.moderation?.content_hash === hash) return;

  const outcome = await run(opts.ex, opts.surface);
  const verdict: Verdict = outcome.verdict;

  if (verdict === "allow") {
    await opts.ref.update({ moderation: moderationField("allowed", outcome, hash) });
    return;
  }

  if (verdict === "sensitive") {
    // Yayında kalır (is_active değişmez); akış kartında uyarı perdesi çıkar.
    await opts.ref.update({ moderation: moderationField("sensitive", outcome, hash) });
    return;
  }

  if (verdict === "review") {
    await opts.ref.update({
      ...(opts.hideFields ?? {}),
      moderation: moderationField("pending", outcome, hash),
    });
    await enqueue({ ...opts, outcome, action: "hidden" });
    return;
  }

  // Kullanıcı itiraz edebilsin diye içerik blocked_contents'e kopyalanır; dosyalar
  // kullanıcı "Kapat" diyene ya da admin "Engeli Koru" diyene kadar silinmez (appeals.ts).
  // cleanupDeletedPost da bu kayıt varken dosyalara dokunmaz.
  await saveBlockedContent({
    collection: opts.collection,
    ref: opts.ref,
    data: opts.data,
    ownerId: opts.ownerId,
    reasons: outcome.reasons,
    reason: outcome.reason,
    message: outcome.message,
  });
  await opts.ref.delete();
  if (opts.afterDelete) await opts.afterDelete();
  await enqueue({ ...opts, outcome, action: "deleted" });
  logger.info("[moderation] içerik silindi", { path: opts.ref.path, reasons: outcome.reasons });
}

/* ---------------- PAYLAŞIMLAR ---------------- */

const postTexts = (d: Record<string, any>) => [
  str(d.text),
  ...(Array.isArray(d.poll_options) ? d.poll_options.map((o: any) => str(o?.text)) : []),
];

export const moderatePost = onDocumentCreated({ ...OPTS, document: "posts/{postId}" }, async (event) => {
  const snap = event.data;
  if (!snap) return;
  const data = snap.data();
  await handleCreated({
    collection: "posts",
    surface: "post",
    ref: snap.ref,
    data,
    ownerId: str(data.user_id),
    ex: { texts: postTexts(data), imageUrls: urls(data.image_url) },
    hideFields: { is_active: false },
  });
});

export const moderateFacultyPost = onDocumentCreated(
  { ...OPTS, document: "faculty_posts/{postId}" },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data();
    await handleCreated({
      collection: "faculty_posts",
      surface: "post",
      ref: snap.ref,
      data,
      ownerId: str(data.user_id),
      ex: { texts: postTexts(data), imageUrls: urls(data.image_url) },
    });
  }
);

/* ---------------- YORUMLAR ---------------- */

export const moderateComment = onDocumentCreated(
  { ...OPTS, document: "posts/{postId}/comments/{commentId}" },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const data = snap.data();
    // Yorum silinirse comment_count'u postCleanup.ts → syncPostCommentCount düşürür.
    await handleCreated({
      collection: "comments",
      surface: "comment",
      ref: snap.ref,
      data,
      ownerId: str(data.user_id),
      ex: { texts: [str(data.text)], imageUrls: [] },
    });
  }
);

/* ---------------- İLANLAR ---------------- */

const listingEx = (d: Record<string, any>): Extracted => ({
  texts: [str(d.shortText), str(d.longText)],
  imageUrls: urls(d.images),
});

type WrittenEvent = FirestoreEvent<
  { before: DocumentSnapshot; after: DocumentSnapshot } | undefined
>;

/** Düzenlenebilen içerikte (ilan, profil) değişiklik yoksa veya zaten denetlendiyse true. */
function unchanged(event: WrittenEvent, exOf: (d: Record<string, any>) => Extracted) {
  const after = event.data?.after;
  if (!after?.exists) return true;
  const a = after.data()!;
  const ex = exOf(a);
  const hash = contentHash(ex.texts, ex.imageUrls);
  if (a.moderation?.content_hash === hash) return true;
  const before = event.data?.before;
  if (before?.exists) {
    const b = exOf(before.data()!);
    // İçerikle ilgisiz bir alan değiştiyse (ör. sayaç) eski içeriği yeniden tarama.
    if (contentHash(b.texts, b.imageUrls) === hash) return true;
  }
  return false;
}

export const moderateListing = onDocumentWritten(
  { ...OPTS, document: "listings/{listingId}" },
  async (event) => {
    if (unchanged(event, listingEx)) return;
    const after = event.data!.after;
    const before = event.data!.before;
    const data = after.data()!;
    const ex = listingEx(data);
    const hash = contentHash(ex.texts, ex.imageUrls);
    const ownerId = str(data.uid);

    const outcome = await run(ex, "listing");

    if (outcome.verdict === "allow") {
      await after.ref.update({ moderation: moderationField("allowed", outcome, hash) });
      return;
    }
    // İlanlarda perde yok: hassas içerik de incelemeye alınır.
    if (outcome.verdict === "review" || outcome.verdict === "sensitive") {
      await after.ref.update({ moderation: moderationField("pending", outcome, hash) });
      await enqueue({ collection: "listings", ref: after.ref, ownerId, outcome, action: "hidden", ex });
      return;
    }

    // block
    if (!before.exists) {
      await after.ref.delete();
      await deleteFiles(ex.imageUrls);
      await enqueue({ collection: "listings", ref: after.ref, ownerId, outcome, action: "deleted", ex });
      return;
    }

    // Düzenleme engellendi: ilan önceki haline döner, yeni eklenen görseller silinir.
    const prev = before.data()!;
    const prevEx = listingEx(prev);
    await after.ref.update({
      shortText: prev.shortText ?? "",
      longText: prev.longText ?? "",
      images: Array.isArray(prev.images) ? prev.images : [],
      moderation: moderationField(
        prev.moderation?.status ?? "allowed",
        outcome,
        contentHash(prevEx.texts, prevEx.imageUrls)
      ),
    });
    await deleteFiles(ex.imageUrls.filter((u) => !prevEx.imageUrls.includes(u)));
    await enqueue({ collection: "listings", ref: after.ref, ownerId, outcome, action: "reverted", ex });
  }
);

/* ---------------- PROFİL ---------------- */

const profileEx = (d: Record<string, any>): Extracted => ({
  texts: [str(d.bio)],
  imageUrls: urls(d.photo_url),
});

export const moderateProfile = onDocumentWritten(
  { ...OPTS, document: "users/{uid}" },
  async (event) => {
    if (unchanged(event, profileEx)) return;
    const after = event.data!.after;
    const data = after.data()!;
    const ex = profileEx(data);
    const outcome = await run(ex, "profile");

    if (outcome.verdict === "allow") {
      await after.ref.update({
        moderation: moderationField("allowed", outcome, contentHash(ex.texts, ex.imageUrls)),
      });
      return;
    }

    // Engellenen parça temizlenir, sınırda olan parça kalır ama profil gizlenir.
    const updates: Record<string, unknown> = {};
    let bio = str(data.bio);
    let photo = str(data.photo_url);
    let remaining: Verdict = "allow";

    if (outcome.text?.verdict === "block") {
      bio = "";
      updates.bio = "";
    } else if (outcome.text) {
      remaining = stricter(remaining, outcome.text.verdict);
    }

    const imageVerdict = outcome.images.reduce<Verdict>(
      (v, i) => stricter(v, i.decision.verdict),
      outcome.reasons.includes("image.error=external-url") ? "review" : "allow"
    );
    if (imageVerdict === "block") {
      await deleteFiles([photo]);
      photo = "";
      updates.photo_url = "";
    } else {
      remaining = stricter(remaining, imageVerdict);
    }

    // Profilde perde yok: hassas içerik de profili gizler (incelemeye alınır).
    const status = remaining === "allow" ? "allowed" : "pending";
    updates.moderation = moderationField(status, outcome, contentHash([bio], urls(photo)));
    await after.ref.update(updates);

    const action: Action = outcome.verdict === "block" ? "cleared" : "hidden";
    await enqueue({ collection: "users", ref: after.ref, ownerId: event.params.uid, outcome, action, ex });
  }
);
