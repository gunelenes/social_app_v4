import { FieldValue, getFirestore, type Query } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { GEMINI_API_KEY, GEMINI_MODEL } from "./config.js";
import { moderate } from "./moderation/moderate.js";
import { emailNameMatch, formatNamePart, handleBase, validateName } from "./names.js";

/*
 * Ad soyad ve kullanıcı adı yalnızca sunucuda yazılır (firestore.rules istemciyi engeller).
 * - setFullName: kullanıcı ilk girişte adını bir kez girer; sonra kilitlenir.
 * - applyNameChangeRequest: "Ad soyad düzeltme" talebi admin panelinde "completed"
 *   yapılınca isim yeniden yazılır.
 * İkisi de eski paylaşım/yorum/ilan/sohbet kayıtlarındaki kullanıcı adı kopyalarını günceller.
 */

type NameFields = {
  first_name: string;
  last_name: string;
  full_name: string;
  username: string;
};

export function buildNameFields(first: string, last: string): NameFields {
  const first_name = formatNamePart(first);
  const last_name = formatNamePart(last);
  return {
    first_name,
    last_name,
    full_name: `${first_name} ${last_name}`,
    username: handleBase(first_name, last_name),
  };
}

/** Kullanıcı adının kopyalandığı kayıtları günceller. Bir sorgu başarısız olsa da diğerleri devam eder. */
export async function propagateUsername(uid: string, username: string) {
  const db = getFirestore();
  const targets: { label: string; query: Query; field: string }[] = [
    { label: "posts", query: db.collection("posts").where("user_id", "==", uid), field: "username" },
    { label: "faculty_posts", query: db.collection("faculty_posts").where("user_id", "==", uid), field: "username" },
    { label: "listings", query: db.collection("listings").where("uid", "==", uid), field: "username" },
    // posts/*/comments ve faculty_posts/*/comments
    { label: "comments", query: db.collectionGroup("comments").where("user_id", "==", uid), field: "username" },
    // userChats/*/chats (üst düzey chats belgelerinde otherUserId yok, filtreye takılmaz)
    { label: "userChats", query: db.collectionGroup("chats").where("otherUserId", "==", uid), field: "otherUsername" },
    { label: "muted_users", query: db.collectionGroup("muted_users").where("muted_user_id", "==", uid), field: "username" },
    { label: "blocks", query: db.collection("blocks").where("blocked_id", "==", uid), field: "blocked_username" },
  ];

  const writer = db.bulkWriter();
  let count = 0;
  for (const t of targets) {
    try {
      const snap = await t.query.get();
      snap.docs.forEach((d) => {
        writer.update(d.ref, { [t.field]: username });
        count++;
      });
    } catch (e) {
      // Çoğunlukla eksik koleksiyon grubu indeksi (firestore.indexes.json)
      logger.error(`Kullanıcı adı güncellenemedi: ${t.label}`, { uid, error: String(e) });
    }
  }
  await writer.close();
  logger.info("Kullanıcı adı kopyaları güncellendi", { uid, count });
}

async function writeName(
  uid: string,
  email: string,
  fields: NameFields,
  extra: Record<string, unknown> = {}
) {
  const db = getFirestore();
  const ref = db.doc(`users/${uid}`);
  const prev = await ref.get();
  const localPart = (email.split("@")[0] ?? "").trim();
  const match = emailNameMatch(localPart, fields.first_name, fields.last_name);

  await ref.set(
    {
      ...fields,
      previous_username: prev.get("username") ?? null,
      name_locked: true,
      name_set_at: FieldValue.serverTimestamp(),
      name_review: match === "mismatch" ? "pending" : null,
      ...extra,
    },
    { merge: true }
  );

  // Ad soyad e-postayla uyuşmuyorsa isim kabul edilir ama admin incelemesine düşer
  if (match === "mismatch") {
    await db.collection("moderation_queue").add({
      type: "name_mismatch",
      collection: "users",
      doc_path: ref.path,
      owner_id: uid,
      verdict: "review",
      reasons: ["name.email_mismatch"],
      action: "flagged",
      snapshot: { texts: [fields.full_name, email], image_urls: [] },
      status: "open",
      created_at: FieldValue.serverTimestamp(),
    });
  }

  if (prev.get("username") !== fields.username) {
    await propagateUsername(uid, fields.username);
  }
  return match;
}

export const setFullName = onCall(
  { secrets: [GEMINI_API_KEY], timeoutSeconds: 120 },
  async (request) => {
    const uid = request.auth?.uid;
    const token = request.auth?.token;
    if (!uid || !token) throw new HttpsError("unauthenticated", "Giriş yapmalısın.");
    if (!token.email_verified) {
      throw new HttpsError("failed-precondition", "Önce e-posta adresini doğrulamalısın.");
    }

    const { firstName, lastName } = (request.data ?? {}) as { firstName?: unknown; lastName?: unknown };
    const first = typeof firstName === "string" ? firstName : "";
    const last = typeof lastName === "string" ? lastName : "";

    const invalid = validateName(first, last);
    if (invalid) throw new HttpsError("invalid-argument", invalid);

    const userSnap = await getFirestore().doc(`users/${uid}`).get();
    if (userSnap.get("name_locked") === true) {
      throw new HttpsError(
        "failed-precondition",
        "Adın zaten kayıtlı. Düzeltmek için Ayarlar → Hesap Talepleri'nden istekte bulunabilirsin."
      );
    }

    const fields = buildNameFields(first, last);
    const outcome = await moderate(
      { texts: [fields.full_name], images: [], surface: "profile" },
      { apiKey: GEMINI_API_KEY.value(), model: GEMINI_MODEL.value() }
    );
    if (outcome.verdict !== "allow") {
      throw new HttpsError("invalid-argument", `Bu isim kabul edilmedi. ${outcome.message}`);
    }

    await writeName(uid, String(token.email ?? userSnap.get("email") ?? ""), fields);
    return { username: fields.username, full_name: fields.full_name };
  }
);

export const applyNameChangeRequest = onDocumentUpdated("account_requests/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  if (after.type !== "name_change") return;
  if (before.status === "completed" || after.status !== "completed") return;

  const uid = String(after.user_id ?? "");
  const first = String(after.requested_first_name ?? "");
  const last = String(after.requested_last_name ?? "");
  const invalid = uid ? validateName(first, last) : "Talepte kullanıcı yok.";
  if (invalid) {
    await event.data!.after.ref.update({ name_change_error: invalid });
    return;
  }

  const userSnap = await getFirestore().doc(`users/${uid}`).get();
  if (!userSnap.exists) {
    await event.data!.after.ref.update({ name_change_error: "Kullanıcı bulunamadı." });
    return;
  }

  // Admin onayladığı için tekrar moderasyona sokulmaz ve inceleme işareti kalkar
  const fields = buildNameFields(first, last);
  await writeName(uid, String(userSnap.get("email") ?? ""), fields, { name_review: "approved" });
  await event.data!.after.ref.update({
    name_change_error: FieldValue.delete(),
    applied_username: fields.username,
  });
});
