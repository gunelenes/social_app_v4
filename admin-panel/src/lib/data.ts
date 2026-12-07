import "server-only";
import { Timestamp, type Query } from "firebase-admin/firestore";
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
  email: string;
  faculty: string;
  photoUrl: string | null;
  createdAt: Date | null;
};

const toUserRow = (uid: string, d: FirebaseFirestore.DocumentData): UserRow => ({
  uid,
  username: d.username ?? "",
  email: d.email ?? "",
  faculty: d.faculty ?? "",
  photoUrl: d.photo_url ?? null,
  createdAt: toDate(d.createdAt),
});

/** Arama ve sayfalama bellekte yapılır (Firestore "içerir" araması desteklemez). */
export async function listUsers({ q, page, pageSize = 50 }: { q?: string; page: number; pageSize?: number }) {
  await requireAdmin();
  const snap = await adminDb()
    .collection("users")
    .select("username", "email", "faculty", "photo_url", "createdAt")
    .get();
  let rows = snap.docs.map((d) => toUserRow(d.id, d.data()));

  const term = (q ?? "").trim().toLocaleLowerCase("tr-TR");
  if (term) {
    rows = rows.filter((r) =>
      [r.username, r.email, r.faculty, r.uid].some((v) => v.toLocaleLowerCase("tr-TR").includes(term))
    );
  }
  rows.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));

  const total = rows.length;
  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);

  // Son giriş ve hesap durumu Firebase Auth'ta.
  const authMap = new Map<string, UserRecord>();
  if (pageRows.length) {
    try {
      const res = await adminAuth().getUsers(pageRows.map((r) => ({ uid: r.uid })));
      res.users.forEach((u) => authMap.set(u.uid, u));
    } catch (e) {
      console.warn("[data] Auth bilgisi alınamadı:", (e as Error).message);
    }
  }

  return {
    total,
    rows: pageRows.map((r) => {
      const a = authMap.get(r.uid);
      return {
        ...r,
        lastSignIn: a?.metadata.lastSignInTime ? new Date(a.metadata.lastSignInTime) : null,
        emailVerified: a?.emailVerified ?? null,
        disabled: a?.disabled ?? false,
        inAuth: !!a,
      };
    }),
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
