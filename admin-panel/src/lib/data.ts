import "server-only";
import { FieldValue, Timestamp, type Query } from "firebase-admin/firestore";
import type { UserRecord } from "firebase-admin/auth";
import { requireAdmin } from "./auth";
import { adminAuth, adminDb } from "./firebaseAdmin";
import { dayKey, toDate } from "./format";

/*
 * Her dışa açık okuma fonksiyonu önce requireAdmin() çağırır: Next.js layout ile
 * sayfayı paralel render ettiği için layout'taki kontrol tek başına yetmez.
 *
 * Firestore alan adları mobil uygulamadan geliyor ve koleksiyona göre değişiyor:
 *   users          → createdAt, username, email, faculty, photo_url, bio
 *   posts          → user_id, created_date
 *   faculty_posts  → user_id, created_at, faculty
 *   listings       → uid, createdAt
 *   feedback       → user_id, email, type, category, message, status, created_at
 *   moderation_appeals → user_id, type, collection, status, created_at
 */

export const FACULTIES = [
  "Mühendislik Fakültesi",
  "İktisadi ve İdari Bilimler Fakültesi",
  "Edebiyat Fakültesi",
  "Fen Fakültesi",
  "Hukuk Fakültesi",
  "Tıp Fakültesi",
  "İlahiyat Fakültesi",
  "Eğitim Fakültesi",
  "Güzel Sanatlar Fakültesi",
  "Denizcilik Fakültesi",
];

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => Timestamp.fromMillis(Date.now() - n * DAY);

async function count(q: Query): Promise<number> {
  try {
    return (await q.count().get()).data().count;
  } catch (e) {
    console.warn("[data] sayım başarısız:", (e as Error).message);
    return 0;
  }
}

/** Son `days` günün gün anahtarları (eskiden yeniye) */
function lastDays(days: number): string[] {
  return Array.from({ length: days }, (_, i) => dayKey(new Date(Date.now() - (days - 1 - i) * DAY)));
}

async function dailyCounts(
  sources: { collection: string; field: string }[],
  days: number
): Promise<{ day: string; value: number }[]> {
  const keys = lastDays(days);
  const buckets = new Map(keys.map((k) => [k, 0]));
  const since = daysAgo(days);
  await Promise.all(
    sources.map(async ({ collection, field }) => {
      try {
        const snap = await adminDb().collection(collection).where(field, ">=", since).select(field).get();
        for (const doc of snap.docs) {
          const d = toDate(doc.get(field));
          if (!d) continue;
          const k = dayKey(d);
          if (buckets.has(k)) buckets.set(k, buckets.get(k)! + 1);
        }
      } catch (e) {
        console.warn(`[data] ${collection} günlük sayım başarısız:`, (e as Error).message);
      }
    })
  );
  return keys.map((day) => ({ day, value: buckets.get(day) ?? 0 }));
}

/** Firebase Auth'taki tüm kullanıcılar (son giriş zamanı için) */
async function listAllAuthUsers(): Promise<UserRecord[]> {
  const out: UserRecord[] = [];
  let pageToken: string | undefined;
  do {
    const page = await adminAuth().listUsers(1000, pageToken);
    out.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);
  return out;
}

/* ========== KPI ========== */

export async function getKpis() {
  await requireAdmin();
  const db = adminDb();
  const users = db.collection("users");

  const [
    totalUsers,
    newUsers7,
    newUsersPrev7,
    totalPosts,
    posts7,
    totalFacultyPosts,
    facultyPosts7,
    totalListings,
    totalChats,
    totalMessages,
    openFeedback,
    totalFeedback,
    openReports,
    authUsers,
    signupsDaily,
    postsDaily,
    facultyCounts,
  ] = await Promise.all([
    count(users),
    count(users.where("createdAt", ">=", daysAgo(7))),
    count(users.where("createdAt", ">=", daysAgo(14)).where("createdAt", "<", daysAgo(7))),
    count(db.collection("posts")),
    count(db.collection("posts").where("created_date", ">=", daysAgo(7))),
    count(db.collection("faculty_posts")),
    count(db.collection("faculty_posts").where("created_at", ">=", daysAgo(7))),
    count(db.collection("listings")),
    count(db.collection("chats")),
    count(db.collectionGroup("messages")),
    count(db.collection("feedback").where("status", "==", "open")),
    count(db.collection("feedback")),
    count(db.collection("reports").where("status", "==", "open")),
    listAllAuthUsers().catch((e) => {
      console.warn("[data] Auth kullanıcıları listelenemedi:", e.message);
      return [] as UserRecord[];
    }),
    dailyCounts([{ collection: "users", field: "createdAt" }], 30),
    dailyCounts(
      [
        { collection: "posts", field: "created_date" },
        { collection: "faculty_posts", field: "created_at" },
      ],
      30
    ),
    Promise.all(FACULTIES.map((f) => count(users.where("faculty", "==", f)))),
  ]);

  const now = Date.now();
  const activeWithin = (days: number) =>
    authUsers.filter((u) => {
      const t = Date.parse(u.metadata.lastRefreshTime ?? u.metadata.lastSignInTime ?? "");
      return !Number.isNaN(t) && now - t <= days * DAY;
    }).length;

  const byFaculty = FACULTIES.map((name, i) => ({ name, value: facultyCounts[i] }));
  const assigned = facultyCounts.reduce((a, b) => a + b, 0);
  if (totalUsers - assigned > 0) byFaculty.push({ name: "Belirtilmemiş", value: totalUsers - assigned });
  byFaculty.sort((a, b) => b.value - a.value);

  return {
    totalUsers,
    newUsers7,
    newUsersPrev7,
    active7: activeWithin(7),
    active30: activeWithin(30),
    verifiedUsers: authUsers.filter((u) => u.emailVerified).length,
    totalPosts,
    posts7,
    totalFacultyPosts,
    facultyPosts7,
    totalListings,
    totalChats,
    totalMessages,
    openFeedback,
    totalFeedback,
    openReports,
    signupsDaily,
    postsDaily,
    byFaculty,
  };
}

/* ========== KULLANICILAR ========== */

export type UserRow = {
  uid: string;
  username: string;
  /** Ad soyad (uygulamada ilk girişte bir kez girilir; boşsa henüz girilmemiş) */
  fullName: string;
  /** "pending": ad soyad e-postayla uyuşmuyor, admin incelemesi bekliyor */
  nameReview: string | null;
  email: string;
  faculty: string;
  photoUrl: string | null;
  createdAt: Date | null;
};

const toUserRow = (uid: string, d: FirebaseFirestore.DocumentData): UserRow => ({
  uid,
  username: d.username ?? "",
  fullName: d.full_name ?? "",
  nameReview: d.name_review ?? null,
  email: d.email ?? "",
  faculty: d.faculty ?? "",
  photoUrl: d.photo_url ?? null,
  createdAt: toDate(d.createdAt),
});

/** Hesap durumu: e-posta onayı ve hesap durumu Firebase Auth'tan gelir. */
export type UserStatus = "verified" | "unverified" | "disabled" | "deleted";
export const USER_STATUSES: { key: UserStatus; label: string }[] = [
  { key: "verified", label: "Onaylanmış" },
  { key: "unverified", label: "Onaylanmamış" },
  { key: "disabled", label: "Devre dışı" },
  { key: "deleted", label: "Hesap silinmiş" },
];
/** Fakültesi boş olan kullanıcılar için filtre değeri */
export const NO_FACULTY = "__none";

export type UserFilters = { q?: string; domain?: string; faculty?: string; status?: string };
type Facet = { value: string; label: string; count: number };

/**
 * Arama, filtre ve sayfalama bellekte yapılır (Firestore "içerir" araması
 * desteklemez; onay durumu Auth'ta olduğu için zaten birleştirmek gerekiyor).
 * Filtre seçeneklerinin sayıları, o filtre dışındaki seçimlere göre hesaplanır.
 */
export async function listUsers({ page, pageSize = 50, ...f }: UserFilters & { page: number; pageSize?: number }) {
  await requireAdmin();
  const [snap, authUsers, configSnap] = await Promise.all([
    adminDb().collection("users").select("username", "full_name", "name_review", "email", "faculty", "photo_url", "createdAt", "email_domain").get(),
    listAllAuthUsers().catch((e) => {
      console.warn("[data] Auth kullanıcıları listelenemedi:", e.message);
      return null;
    }),
    adminDb().collection("app_config").doc("access").get(),
  ]);
  const authMap = new Map((authUsers ?? []).map((u) => [u.uid, u]));
  const domainLabels = new Map<string, string>(
    ((configSnap.get("domains") ?? []) as { domain: string; label?: string }[])
      .filter((d) => d.label)
      .map((d) => [d.domain, d.label!])
  );

  const all = snap.docs.map((d) => {
    const r = toUserRow(d.id, d.data());
    const a = authMap.get(r.uid);
    const email = r.email || a?.email || "";
    const domain = (d.get("email_domain") as string) || email.slice(email.lastIndexOf("@") + 1).toLowerCase();
    // Auth listesi alınamadıysa durumu bilinmiyor; "silinmiş" demeyelim.
    const status: UserStatus | null = !authUsers
      ? null
      : !a
        ? "deleted"
        : a.disabled
          ? "disabled"
          : a.emailVerified
            ? "verified"
            : "unverified";
    return {
      ...r,
      email,
      domain,
      university: domainLabels.get(domain) ?? "",
      status,
      lastSignIn: a?.metadata.lastSignInTime ? new Date(a.metadata.lastSignInTime) : null,
    };
  });
  type Row = (typeof all)[number];

  const term = (f.q ?? "").trim().toLocaleLowerCase("tr-TR");
  const test = {
    q: (r: Row) =>
      !term ||
      [r.username, r.fullName, r.email, r.faculty, r.uid, r.university].some((v) => v.toLocaleLowerCase("tr-TR").includes(term)),
    domain: (r: Row) => !f.domain || r.domain === f.domain,
    faculty: (r: Row) => !f.faculty || (f.faculty === NO_FACULTY ? !r.faculty : r.faculty === f.faculty),
    status: (r: Row) => !f.status || r.status === f.status,
  };
  const keys = Object.keys(test) as (keyof typeof test)[];
  const matchExcept = (r: Row, skip?: keyof typeof test) => keys.every((k) => k === skip || test[k](r));

  const facet = (skip: keyof typeof test, valueOf: (r: Row) => string, labelOf: (v: string) => string): Facet[] => {
    const counts = new Map<string, number>();
    all.filter((r) => matchExcept(r, skip)).forEach((r) => counts.set(valueOf(r), (counts.get(valueOf(r)) ?? 0) + 1));
    return [...counts.entries()]
      .map(([value, count]) => ({ value, label: labelOf(value), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "tr"));
  };

  const facets = {
    domain: facet(
      "domain",
      (r) => r.domain,
      (v) => (domainLabels.get(v) ? `${domainLabels.get(v)} (@${v})` : v ? `@${v}` : "Bilinmiyor")
    ),
    faculty: facet(
      "faculty",
      (r) => r.faculty || NO_FACULTY,
      (v) => (v === NO_FACULTY ? "Belirtilmemiş" : v)
    ),
    status: USER_STATUSES.map((s) => ({
      value: s.key,
      label: s.label,
      count: all.filter((r) => matchExcept(r, "status") && r.status === s.key).length,
    })),
  };

  const rows = all.filter((r) => matchExcept(r));
  rows.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));

  return {
    total: rows.length,
    overall: all.length,
    authAvailable: !!authUsers,
    facets,
    rows: rows.slice((page - 1) * pageSize, page * pageSize),
  };
}

export async function getUserDetail(uid: string) {
  await requireAdmin();
  const db = adminDb();
  const [profileSnap, authUser] = await Promise.all([
    db.collection("users").doc(uid).get(),
    adminAuth()
      .getUser(uid)
      .catch(() => null),
  ]);
  if (!profileSnap.exists && !authUser) return null;

  const recent = async (collection: string, userField: string, dateField: string) => {
    try {
      const snap = await db.collection(collection).where(userField, "==", uid).get();
      return snap.docs
        .map((d) => ({ id: d.id, ...d.data(), _date: toDate(d.get(dateField)) }) as Record<string, any>)
        .sort((a, b) => (b._date?.getTime() ?? 0) - (a._date?.getTime() ?? 0));
    } catch (e) {
      console.warn(`[data] ${collection} okunamadı:`, (e as Error).message);
      return [];
    }
  };

  const [posts, facultyPosts, listings, feedback, requests, reportsAgainst, reportsBy, blockedBy] =
    await Promise.all([
      recent("posts", "user_id", "created_date"),
      recent("faculty_posts", "user_id", "created_at"),
      recent("listings", "uid", "createdAt"),
      recent("feedback", "user_id", "created_at"),
      recent("account_requests", "user_id", "created_at"),
      count(db.collection("reports").where("post_owner_id", "==", uid)),
      count(db.collection("reports").where("reporter_id", "==", uid)),
      count(db.collection("blocks").where("blocked_id", "==", uid)),
    ]);

  const p = profileSnap.data() ?? {};
  return {
    uid,
    profile: {
      username: p.username ?? "",
      fullName: p.full_name ?? "",
      nameReview: (p.name_review as string) ?? null,
      email: p.email ?? authUser?.email ?? "",
      faculty: p.faculty ?? "",
      bio: p.bio ?? "",
      photoUrl: p.photo_url ?? null,
      createdAt: toDate(p.createdAt) ?? (authUser ? new Date(authUser.metadata.creationTime) : null),
      hasProfile: profileSnap.exists,
    },
    auth: authUser
      ? {
          email: authUser.email ?? null,
          emailVerified: authUser.emailVerified,
          disabled: authUser.disabled,
          lastSignIn: authUser.metadata.lastSignInTime ? new Date(authUser.metadata.lastSignInTime) : null,
          isAdmin: authUser.customClaims?.admin === true,
        }
      : null,
    posts,
    facultyPosts,
    listings,
    feedback,
    requests,
    reportsAgainst,
    reportsBy,
    blockedBy,
  };
}

/* ========== ÖNERİ VE ŞİKAYETLER ========== */

export type FeedbackStatus = "open" | "resolved";

export async function listFeedback({ type, status }: { type?: string; status?: string }) {
  await requireAdmin();
  const snap = await adminDb().collection("feedback").orderBy("created_at", "desc").limit(500).get();
  let items = snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      userId: x.user_id as string,
      email: (x.email as string) ?? "",
      type: x.type as "suggestion" | "complaint",
      category: (x.category as string) ?? "",
      message: (x.message as string) ?? "",
      status: ((x.status as string) ?? "open") as FeedbackStatus,
      platform: (x.platform as string) ?? "",
      appVersion: (x.app_version as string) ?? "",
      createdAt: toDate(x.created_at),
    };
  });

  const counts = {
    all: items.length,
    suggestion: items.filter((i) => i.type === "suggestion").length,
    complaint: items.filter((i) => i.type === "complaint").length,
    open: items.filter((i) => i.status === "open").length,
  };

  if (type === "suggestion" || type === "complaint") items = items.filter((i) => i.type === type);
  if (status === "open" || status === "resolved") items = items.filter((i) => i.status === status);

  // Gönderenlerin profil bilgileri (kullanıcı adı, fakülte)
  const uids = [...new Set(items.map((i) => i.userId).filter(Boolean))];
  const profiles = new Map<string, { username: string; faculty: string; photoUrl: string | null }>();
  if (uids.length) {
    const refs = uids.map((u) => adminDb().collection("users").doc(u));
    const docs = await adminDb().getAll(...refs, { fieldMask: ["username", "faculty", "photo_url"] });
    docs.forEach((d) => {
      if (d.exists) {
        profiles.set(d.id, {
          username: d.get("username") ?? "",
          faculty: d.get("faculty") ?? "",
          photoUrl: d.get("photo_url") ?? null,
        });
      }
    });
  }

  return {
    counts,
    items: items.map((i) => ({ ...i, user: profiles.get(i.userId) ?? null })),
  };
}

export async function setFeedbackStatus(id: string, status: FeedbackStatus, adminUid: string) {
  await requireAdmin();
  await adminDb().collection("feedback").doc(id).update({
    status,
    resolved_by: status === "resolved" ? adminUid : null,
    updated_at: Timestamp.now(),
  });
}

/* ========== TALEPLER ========== */

export type PublicRequestStatus = "open" | "resolved";
export type AccountRequestStatus = "pending" | "in_progress" | "completed" | "rejected";

/** Giriş ekranından (oturumsuz) gelen talepler */
export async function listPublicRequests() {
  await requireAdmin();
  const snap = await adminDb().collection("public_requests").orderBy("created_at", "desc").limit(500).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      type: (x.type as string) ?? "other",
      contactEmail: (x.contact_email as string) ?? "",
      university: (x.university as string) ?? "",
      message: (x.message as string) ?? "",
      status: ((x.status as string) ?? "open") as PublicRequestStatus,
      platform: (x.platform as string) ?? "",
      createdAt: toDate(x.created_at),
    };
  });
}

export async function setPublicRequestStatus(id: string, status: PublicRequestStatus, adminUid: string) {
  await requireAdmin();
  await adminDb().collection("public_requests").doc(id).update({
    status,
    resolved_by: status === "resolved" ? adminUid : null,
    updated_at: Timestamp.now(),
  });
}

/** Uygulamadaki "Taleplerim" ekranından gelen hesap talepleri */
export async function listAccountRequests() {
  await requireAdmin();
  const snap = await adminDb().collection("account_requests").orderBy("created_at", "desc").limit(500).get();
  const items = snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      userId: x.user_id as string,
      email: (x.email as string) ?? "",
      type: (x.type as string) ?? "other",
      newEmail: (x.new_email as string) ?? "",
      requestedName: [x.requested_first_name, x.requested_last_name].filter(Boolean).join(" "),
      nameChangeError: (x.name_change_error as string) ?? "",
      appliedUsername: (x.applied_username as string) ?? "",
      message: (x.message as string) ?? "",
      adminNote: (x.admin_note as string) ?? "",
      status: ((x.status as string) ?? "pending") as AccountRequestStatus,
      createdAt: toDate(x.created_at),
    };
  });
  const uids = [...new Set(items.map((i) => i.userId).filter(Boolean))];
  const names = new Map<string, string>();
  if (uids.length) {
    const docs = await adminDb().getAll(...uids.map((u) => adminDb().collection("users").doc(u)), {
      fieldMask: ["username"],
    });
    docs.forEach((d) => d.exists && names.set(d.id, d.get("username") ?? ""));
  }
  return items.map((i) => ({ ...i, username: names.get(i.userId) ?? "" }));
}

/**
 * Ad soyad e-postayla uyuşmadığı için incelemeye düşen kullanıcıyı onaylar.
 * (İsmi düzeltmek için kullanıcının "Ad soyad düzeltme" talebi "Tamamlandı" yapılır;
 * Cloud Function applyNameChangeRequest ismi ve kullanıcı adını yeniden yazar.)
 */
export async function approveUserName(uid: string, adminUid: string) {
  await requireAdmin();
  await adminDb().collection("users").doc(uid).update({
    name_review: "approved",
    name_reviewed_by: adminUid,
    name_reviewed_at: Timestamp.now(),
  });
}

/** Not kullanıcıya uygulamadaki "Taleplerim" ekranında görünür. */
export async function setAccountRequestStatus(
  id: string,
  status: AccountRequestStatus,
  adminNote: string,
  adminUid: string
) {
  await requireAdmin();
  await adminDb().collection("account_requests").doc(id).update({
    status,
    admin_note: adminNote || null,
    handled_by: adminUid,
    updated_at: Timestamp.now(),
  });
}

/* ========== ENGELLENEN İÇERİKLER (İTİRAZLAR) ========== */

/*
 * moderation_appeals: AI moderasyonunun engellediği ve sahibinin "Bize Bildir" dediği
 * paylaşım/yorumlar (functions/src/appeals.ts yazar).
 *   type: "post" | "comment", collection: "posts" | "faculty_posts" | "comments",
 *   post_id (yorumda üst gönderi), user_id, user_snapshot, payload (yayınlanacak alanlar),
 *   text, file_urls, ai_reason(s), user_note, status: "pending" | "approved", created_at
 * "Onayla ve Yayınla" içeriği yazar; "Engeli Koru" itirazı siler (dosyaları ve kullanıcı
 * bildirimini functions → onAppealWritten halleder).
 */

export type AppealType = "post" | "comment";
export type AppealStatus = "pending" | "approved";

export async function listAppeals({ type, status }: { type: AppealType; status: AppealStatus }) {
  await requireAdmin();
  const appeals = adminDb().collection("moderation_appeals");
  // Bileşik indeks: type + status + created_at desc (firestore.indexes.json).
  const [snap, postCount, commentCount] = await Promise.all([
    appeals
      .where("type", "==", type)
      .where("status", "==", status)
      .orderBy("created_at", "desc")
      .limit(200)
      .get(),
    count(appeals.where("type", "==", "post").where("status", "==", "pending")),
    count(appeals.where("type", "==", "comment").where("status", "==", "pending")),
  ]);
  const items = snap.docs.map((d) => {
    const x = d.data();
    const payload = (x.payload ?? {}) as Record<string, unknown>;
    return {
      id: d.id,
      type: (x.type === "comment" ? "comment" : "post") as AppealType,
      collection: String(x.collection ?? ""),
      postId: (x.post_id as string | null) ?? null,
      userId: String(x.user_id ?? ""),
      snapshot: (x.user_snapshot ?? {}) as { username?: string; photo_url?: string },
      text: String(x.text ?? ""),
      imageUrl: typeof payload.image_url === "string" && payload.image_url ? payload.image_url : null,
      fileName: typeof payload.file_name === "string" ? payload.file_name : "",
      fileUrl: typeof payload.file_url === "string" ? payload.file_url : "",
      faculty: typeof payload.faculty === "string" ? payload.faculty : "",
      aiReason: String(x.ai_reason ?? ""),
      aiReasons: (Array.isArray(x.ai_reasons) ? x.ai_reasons : []) as string[],
      userNote: String(x.user_note ?? ""),
      source: String(x.source ?? ""),
      status: (x.status === "approved" ? "approved" : "pending") as AppealStatus,
      createdAt: toDate(x.created_at),
      reviewedAt: toDate(x.reviewed_at),
      publishedPath: (x.published_path as string | null) ?? null,
    };
  });

  const counts = { post: postCount, comment: commentCount };

  // Güncel profil (kullanıcı adı değişmiş olabilir); yoksa itiraz anındaki kopya.
  const uids = [...new Set(items.map((i) => i.userId).filter(Boolean))];
  const profiles = new Map<string, { username: string; email: string; photoUrl: string | null }>();
  if (uids.length) {
    const refs = uids.map((u) => adminDb().collection("users").doc(u));
    const docs = await adminDb().getAll(...refs, { fieldMask: ["username", "email", "photo_url"] });
    docs.forEach((d) => {
      if (d.exists) {
        profiles.set(d.id, {
          username: d.get("username") ?? "",
          email: d.get("email") ?? "",
          photoUrl: d.get("photo_url") ?? null,
        });
      }
    });
  }

  return {
    counts,
    items: items.map((i) => {
      const p = profiles.get(i.userId);
      return {
        ...i,
        user: {
          username: p?.username || i.snapshot.username || "",
          email: p?.email ?? "",
          photoUrl: p?.photoUrl ?? i.snapshot.photo_url ?? null,
          deleted: !p,
        },
      };
    }),
  };
}

export type AppealResult = "ok" | "missing" | "already" | "parent-missing";

/** "Onayla ve Yayınla": içeriği yazar, moderasyon tetikleyicisi onu tekrar denetlemez. */
export async function approveAppeal(id: string, adminUid: string): Promise<AppealResult> {
  await requireAdmin();
  const db = adminDb();
  const appealRef = db.collection("moderation_appeals").doc(id);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(appealRef);
    if (!snap.exists) return "missing";
    const a = snap.data()!;
    if (a.status !== "pending") return "already";

    const collection = String(a.collection);
    // Eski tarih ve istemci alanları atılır; tarih onay anı olur.
    const { created_date, created_at, moderation: _m, ...payload } = (a.payload ?? {}) as Record<
      string,
      unknown
    >;

    let target;
    if (collection === "comments") {
      const parentRef = db.collection("posts").doc(String(a.post_id ?? ""));
      const parent = await tx.get(parentRef);
      if (!parent.exists) return "parent-missing";
      target = parentRef.collection("comments").doc();
    } else if (collection === "posts" || collection === "faculty_posts") {
      target = db.collection(collection).doc();
    } else {
      return "missing";
    }

    const now = FieldValue.serverTimestamp();
    // Anketin süresi incelemede geçmesin: bitiş zamanı onay anından yeniden başlar.
    const pollDuration = payload.poll_duration_ms;
    tx.create(target, {
      ...payload,
      ...(typeof pollDuration === "number" && pollDuration > 0
        ? { poll_end_at: new Date(Date.now() + pollDuration) }
        : {}),
      user_id: a.user_id,
      ...(collection === "posts" ? { is_active: true } : {}),
      ...(collection === "comments" ? {} : { comment_count: 0 }),
      [collection === "faculty_posts" ? "created_at" : "created_date"]: now,
      original_created_at: created_date ?? created_at ?? a.created_at ?? null,
      // override: functions/src/triggers.ts bu belgeyi tekrar denetlemez.
      moderation: {
        status: "approved",
        override: true,
        reason: "",
        reasons: [],
        content_hash: "",
        checked_at: now,
        reviewed_by: adminUid,
        appeal_id: id,
      },
    });
    tx.update(appealRef, {
      status: "approved",
      reviewed_at: now,
      reviewed_by: adminUid,
      published_path: target.path,
    });
    return "ok";
  });
}

/** "Engeli Koru": itiraz kaydı hemen silinir; dosyalar ve bildirim functions'ta. */
export async function rejectAppeal(id: string): Promise<AppealResult> {
  await requireAdmin();
  const db = adminDb();
  const ref = db.collection("moderation_appeals").doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "missing";
    if (snap.get("status") !== "pending") return "already";
    tx.delete(ref);
    return "ok";
  });
}
