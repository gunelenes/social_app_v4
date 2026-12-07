import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { requireAdmin } from "./auth";
import { adminAuth, adminDb } from "./firebaseAdmin";

/*
 * Erişim yapılandırması — mobil uygulamadaki src/firebase/access.ts ile aynı belge:
 *   app_config/access { domains, allowed_domains, share_groups, updated_at }
 * Belge yoksa uygulama varsayılan olarak yalnızca ogr.deu.edu.tr'ye izin verir;
 * panel de ilk değişiklikte bu varsayılandan başlar.
 */

export type AccessSection = "feed" | "faculty" | "market" | "people";

export const ACCESS_SECTIONS: { key: AccessSection; label: string; description: string }[] = [
  { key: "feed", label: "Akış", description: "Ana sayfadaki paylaşımlar" },
  { key: "faculty", label: "Fakültem", description: "Aynı fakültedeki paylaşımlar" },
  { key: "market", label: "İlanlar", description: "Ticaret / ikinci el ilanları" },
  { key: "people", label: "Kullanıcı arama ve mesajlaşma", description: "Kimin kimi bulup yazabileceği" },
];

export type AllowedDomain = { domain: string; label?: string };
export type ShareGroup = { id: string; section: AccessSection; domains: string[]; label?: string };
export type AccessConfig = { domains: AllowedDomain[]; shareGroups: ShareGroup[]; exists: boolean };

const DEFAULT_DOMAINS: AllowedDomain[] = [{ domain: "ogr.deu.edu.tr", label: "Dokuz Eylül Üniversitesi" }];

const configRef = () => adminDb().collection("app_config").doc("access");

const parse = (data: FirebaseFirestore.DocumentData | undefined): AccessConfig =>
  data
    ? {
        domains: Array.isArray(data.domains) ? data.domains : [],
        shareGroups: Array.isArray(data.share_groups) ? data.share_groups : [],
        exists: true,
      }
    : { domains: DEFAULT_DOMAINS, shareGroups: [], exists: false };

/** "@OGR.deu.edu.tr " → "ogr.deu.edu.tr"; geçersizse null */
export function normalizeDomain(input: string): string | null {
  const d = input.trim().toLowerCase().replace(/^@+/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

export const domainOf = (email?: string | null) => {
  const at = (email ?? "").lastIndexOf("@");
  return at === -1 ? "" : (email as string).slice(at + 1).trim().toLowerCase();
};

export async function getAccessConfig(): Promise<AccessConfig> {
  await requireAdmin();
  return parse((await configRef().get()).data());
}

/** Oku-değiştir-yaz; eşzamanlı iki admin birbirinin değişikliğini ezmesin. */
async function mutate(fn: (c: AccessConfig) => AccessConfig) {
  await requireAdmin();
  await adminDb().runTransaction(async (tx) => {
    const current = parse((await tx.get(configRef())).data());
    const next = fn(current);
    tx.set(configRef(), {
      domains: next.domains,
      allowed_domains: next.domains.map((d) => d.domain),
      share_groups: next.shareGroups,
      updated_at: FieldValue.serverTimestamp(),
    });
  });
}

export async function addDomain(domain: string, label: string) {
  await mutate((c) => {
    if (c.domains.some((d) => d.domain === domain)) return c;
    return { ...c, domains: [...c.domains, { domain, label: label || undefined }].map(clean) };
  });
}

/**
 * Uzantıyı izin listesinden çıkarır → yeni kayıtlar durur. Mevcut kullanıcılar
 * ve paylaşım grupları olduğu gibi kalır (erişimleri bozulmaz).
 */
export async function removeDomain(domain: string) {
  await mutate((c) => ({ ...c, domains: c.domains.filter((d) => d.domain !== domain) }));
}

export async function addShareGroup(section: AccessSection, domains: string[], label: string) {
  const unique = [...new Set(domains)].sort();
  if (unique.length < 2) throw new Error("Bir paylaşım grubu en az iki uzantı içermeli.");
  if (unique.length > 30) throw new Error("Bir grup en fazla 30 uzantı içerebilir.");
  await mutate((c) => {
    const dup = c.shareGroups.some(
      (g) => g.section === section && g.domains.slice().sort().join(",") === unique.join(",")
    );
    if (dup) return c;
    const group: ShareGroup = { id: randomUUID(), section, domains: unique };
    if (label) group.label = label;
    return { ...c, shareGroups: [...c.shareGroups, group] };
  });
}

/** Grubu siler: o bölümde uzantılar yeniden yalnızca kendilerini görür. */
export async function removeShareGroup(id: string) {
  await mutate((c) => ({ ...c, shareGroups: c.shareGroups.filter((g) => g.id !== id) }));
}

/**
 * Ağacın dallarını (uzantılarını) ve adını değiştirir. İkiden az uzantı kalırsa
 * ağaç kaldırılır; aynı bölümde aynı üyelerle başka bir ağaç varsa değişiklik reddedilir.
 */
export async function updateShareGroup(id: string, patch: { domains?: string[]; label?: string }) {
  const unique = patch.domains ? [...new Set(patch.domains)].sort() : undefined;
  if (unique && unique.length > 30) throw new Error("Bir ağaç en fazla 30 uzantı içerebilir.");
  // Kapanış içinde atanıyor; TS daraltmasın diye `as`.
  let outcome = "missing" as "updated" | "removed" | "missing";
  await mutate((c) => {
    const group = c.shareGroups.find((g) => g.id === id);
    if (!group) return c;
    if (unique && unique.length < 2) {
      outcome = "removed";
      return { ...c, shareGroups: c.shareGroups.filter((g) => g.id !== id) };
    }
    if (unique) {
      const key = unique.join(",");
      const dup = c.shareGroups.some(
        (g) => g.id !== id && g.section === group.section && g.domains.slice().sort().join(",") === key
      );
      if (dup) throw new Error("Bu bölümde aynı kurumlardan oluşan bir ağaç zaten var.");
    }
    const next: ShareGroup = { id, section: group.section, domains: unique ?? group.domains };
    const label = patch.label !== undefined ? patch.label : group.label;
    if (label) next.label = label;
    outcome = "updated";
    return { ...c, shareGroups: c.shareGroups.map((g) => (g.id === id ? next : g)) };
  });
  return outcome;
}

// Firestore undefined kabul etmez.
const clean = (d: AllowedDomain): AllowedDomain => (d.label ? d : { domain: d.domain });

/* ========== İSTATİSTİK ========== */

/** Uzantı başına kullanıcı sayısı + uzantı alanı eksik kayıt sayıları */
export async function getDomainStats(domains: string[]) {
  await requireAdmin();
  const db = adminDb();
  const usersSnap = await db.collection("users").select("email_domain").get();
  const perDomain = new Map<string, number>();
  let missingUsers = 0;
  usersSnap.docs.forEach((d) => {
    const v = d.get("email_domain");
    if (!v) missingUsers++;
    else perDomain.set(v, (perDomain.get(v) ?? 0) + 1);
  });

  const missingIn = async (collection: string) => {
    const snap = await db.collection(collection).select("email_domain").get();
    return snap.docs.filter((d) => !d.get("email_domain")).length;
  };
  const [posts, facultyPosts, listings] = await Promise.all([
    missingIn("posts"),
    missingIn("faculty_posts"),
    missingIn("listings"),
  ]);

  // Listede olmayan ama kullanıcısı olan uzantılar da görünsün.
  const all = new Set([...domains, ...perDomain.keys()]);
  return {
    perDomain: [...all].map((d) => ({ domain: d, users: perDomain.get(d) ?? 0, allowed: domains.includes(d) })),
    missing: { users: missingUsers, posts, facultyPosts, listings },
  };
}

/* ========== ESKİ VERİYİ DOLDURMA ========== */

/**
 * `email_domain` alanı olmayan kullanıcı, paylaşım ve ilanlara yazanın uzantısını
 * yazar. Uzantı filtresi eklenmeden önce oluşturulmuş içerikler bu olmadan akışta
 * görünmez. Tekrar çalıştırmak güvenlidir; yalnızca eksik alanları doldurur.
 */
export async function backfillEmailDomains() {
  await requireAdmin();
  const db = adminDb();

  // uid → uzantı (önce Auth, yoksa profil belgesindeki e-posta)
  const uidDomain = new Map<string, string>();
  let pageToken: string | undefined;
  do {
    const page = await adminAuth().listUsers(1000, pageToken);
    page.users.forEach((u) => u.email && uidDomain.set(u.uid, domainOf(u.email)));
    pageToken = page.pageToken;
  } while (pageToken);

  const usersSnap = await db.collection("users").select("email", "email_domain").get();
  usersSnap.docs.forEach((d) => {
    if (!uidDomain.has(d.id) && d.get("email")) uidDomain.set(d.id, domainOf(d.get("email")));
  });

  const updates: { ref: DocumentReference; domain: string }[] = [];
  usersSnap.docs.forEach((d) => {
    const dom = uidDomain.get(d.id);
    if (dom && d.get("email_domain") !== dom) updates.push({ ref: d.ref, domain: dom });
  });

  const result = { users: updates.length, posts: 0, facultyPosts: 0, listings: 0, skipped: 0 };

  const collect = async (collection: string, ownerField: string, key: "posts" | "facultyPosts" | "listings") => {
    const snap = await db.collection(collection).select(ownerField, "email_domain").get();
    for (const d of snap.docs) {
      if (d.get("email_domain")) continue;
      const dom = uidDomain.get(d.get(ownerField));
      if (dom) {
        updates.push({ ref: d.ref, domain: dom });
        result[key]++;
      } else {
        result.skipped++; // sahibi silinmiş
      }
    }
  };
  await collect("posts", "user_id", "posts");
  await collect("faculty_posts", "user_id", "facultyPosts");
  await collect("listings", "uid", "listings");

  for (let i = 0; i < updates.length; i += 450) {
    const batch = db.batch();
    updates.slice(i, i + 450).forEach((u) => batch.update(u.ref, { email_domain: u.domain }));
    await batch.commit();
  }
  return result;
}
