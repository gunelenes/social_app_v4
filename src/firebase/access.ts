import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type QueryConstraint,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

/*
 * Erişim yapılandırması: kim kayıt olabilir, kim kimi görür.
 *
 * Admin panelinden yönetilen tek belge:  app_config/access
 *   domains         → kayıt olabilecek uzantılar  [{ domain: "ogr.deu.edu.tr", label }]
 *   allowed_domains → aynı listenin düz hali (güvenlik kuralları için)
 *   share_groups    → bir bölümü ortak kullanan uzantı grupları
 *                     [{ id, section: "market", domains: ["ogr.deu.edu.tr", "dem.edu.tr"] }]
 *
 * Varsayılan: herkes yalnızca kendi uzantısındaki kişileri ve içerikleri görür.
 * Paylaşım grubu eklemek görünürlüğü genişletir, silmek yalnızca daraltır.
 *
 * İçerik belgeleri (posts, faculty_posts, listings, users) yazanın uzantısını
 * `email_domain` alanında taşır; sorgular bu alana göre filtrelenir.
 */

export type AccessSection = "feed" | "faculty" | "market" | "people";

export const ACCESS_SECTIONS: { key: AccessSection; label: string }[] = [
  { key: "feed", label: "Akış" },
  { key: "faculty", label: "Fakültem" },
  { key: "market", label: "İlanlar" },
  { key: "people", label: "Kullanıcı arama ve mesajlaşma" },
];

export type AllowedDomain = { domain: string; label?: string };

export type ShareGroup = {
  id: string;
  section: AccessSection;
  domains: string[];
  label?: string;
};

export type AccessConfig = {
  domains: AllowedDomain[];
  shareGroups: ShareGroup[];
};

/** Belge hiç oluşturulmadıysa (admin henüz ayar yapmadıysa) mevcut davranış korunur. */
const DEFAULT_CONFIG: AccessConfig = {
  domains: [{ domain: "ogr.deu.edu.tr", label: "Dokuz Eylül Üniversitesi" }],
  shareGroups: [],
};

const configRef = () => doc(db, "app_config", "access");

const parseConfig = (data: any | undefined): AccessConfig => {
  if (!data) return DEFAULT_CONFIG;
  return {
    domains: Array.isArray(data.domains) ? data.domains : [],
    shareGroups: Array.isArray(data.share_groups) ? data.share_groups : [],
  };
};

/** "Ali@OGR.deu.edu.tr" → "ogr.deu.edu.tr" */
export const emailDomain = (email?: string | null): string => {
  const at = (email ?? "").lastIndexOf("@");
  return at === -1 ? "" : (email as string).slice(at + 1).trim().toLowerCase();
};

export const isEmailAllowed = (config: AccessConfig, email: string): boolean => {
  const d = emailDomain(email);
  return !!d && config.domains.some((x) => x.domain === d);
};

/**
 * Bir bölümde görülebilecek uzantılar: kendi uzantım + o bölümde benim de
 * bulunduğum paylaşım gruplarındaki uzantılar. Firestore `in` en fazla 30 değer alır.
 */
export const visibleDomains = (
  config: AccessConfig,
  myDomain: string,
  section: AccessSection
): string[] => {
  if (!myDomain) return [];
  const set = new Set([myDomain]);
  for (const g of config.shareGroups) {
    if (g.section === section && g.domains.includes(myDomain)) {
      g.domains.forEach((d) => set.add(d));
    }
  }
  return [...set].slice(0, 30);
};

/** Kayıt ekranı için tek seferlik okuma (giriş yapılmadan da okunabilir). */
export const fetchAccessConfig = async (): Promise<AccessConfig> => {
  const snap = await getDoc(configRef());
  return parseConfig(snap.exists() ? snap.data() : undefined);
};

export const subscribeAccessConfig = (callback: (config: AccessConfig) => void) =>
  onSnapshot(
    configRef(),
    (snap) => callback(parseConfig(snap.exists() ? snap.data() : undefined)),
    (error) => {
      console.warn("[access] app_config/access okunamadı:", error?.code, error?.message);
      callback(DEFAULT_CONFIG);
    }
  );

/**
 * Bir koleksiyonu görünür uzantılarla sınırlayarak canlı dinler.
 *
 * Önce sunucuda `email_domain in [...]` ile sorgular. Bu sorgu için Firestore'da
 * bileşik indeks gerekir; indeks yoksa (failed-precondition) uyarı loglanır ve
 * indeks oluşturulana kadar uzantı filtresi istemcide uygulanır — akış bozulmaz.
 *
 * `pageSize` verilirse sorgu o kadar belgeyle sınırlanır (sayfalama: ekran limiti büyütüp
 * yeniden abone olur). `meta.hasMore` daha fazla belge olabileceğini söyler.
 * Değişmeyen belgeler önceki snapshot'taki nesneyi korur; böylece memo'lu kartlar yalnızca
 * gerçekten değişen paylaşım için yeniden çizilir.
 */
export type ScopedMeta = { hasMore: boolean };

export function subscribeScoped(
  collectionName: string,
  constraints: QueryConstraint[],
  orderField: string,
  domains: string[],
  callback: (docs: any[], meta: ScopedMeta) => void,
  pageSize?: number
): () => void {
  if (domains.length === 0) {
    callback([], { hasMore: false });
    return () => {};
  }

  // Belge id → son nesne. Yalnızca eklenen/değişen belgeler yeni nesne alır.
  const cache = new Map<string, any>();
  const toList = (snap: any) => {
    for (const ch of snap.docChanges()) {
      if (ch.type === "removed") cache.delete(ch.doc.id);
      else cache.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() });
    }
    return snap.docs.map((d: any) => cache.get(d.id) ?? { id: d.id, ...d.data() });
  };
  const hasMore = (snap: any, size: number) => !!size && snap.size >= size;
  const allowed = new Set(domains);
  // İndeks yokken istemcide filtrelendiği için yedek sorgu daha geniş tutulur.
  const fallbackSize = pageSize ? pageSize * 3 : undefined;
  let unsub: () => void = () => {};
  let stopped = false;

  const fallback = () => {
    cache.clear();
    unsub = onSnapshot(
      query(
        collection(db, collectionName),
        ...constraints,
        orderBy(orderField, "desc"),
        ...(fallbackSize ? [limit(fallbackSize)] : [])
      ),
      (snap) =>
        callback(
          toList(snap).filter((x: any) => allowed.has(x.email_domain)),
          { hasMore: hasMore(snap, fallbackSize ?? 0) }
        ),
      (error) => console.warn(`[access] ${collectionName} dinlenemedi:`, error?.code, error?.message)
    );
  };

  unsub = onSnapshot(
    query(
      collection(db, collectionName),
      ...constraints,
      where("email_domain", "in", domains),
      orderBy(orderField, "desc"),
      ...(pageSize ? [limit(pageSize)] : [])
    ),
    (snap) => callback(toList(snap), { hasMore: hasMore(snap, pageSize ?? 0) }),
    (error) => {
      if (stopped) return;
      if (error?.code === "failed-precondition") {
        // Mesajdaki bağlantı indeksi Firebase Console'da tek tıkla oluşturur.
        console.warn(`[access] ${collectionName} için indeks eksik, istemci filtresine geçildi:`, error.message);
        fallback();
      } else {
        console.warn(`[access] ${collectionName} dinlenemedi:`, error?.code, error?.message);
      }
    }
  );

  return () => {
    stopped = true;
    unsub();
  };
}
