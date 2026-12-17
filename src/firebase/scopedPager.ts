import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentSnapshot,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

/*
 * Akışlar için imleçli (startAfter) canlı sayfalama.
 *
 * Her sayfanın kendi dinleyicisi vardır: yeni sayfa açılınca öncekiler yeniden okunmaz,
 * ama eski sayfalardaki tepki, oy ve silmeler de canlı kalır.
 *
 * Yeni bir paylaşım gelince ilk sayfanın son belgesi limitin dışına itilir. Sonraki sayfa
 * sabit imleçten başladığı için bu belge hiçbir sayfada kalmaz; `retained` içinde tek belge
 * olarak dinlenmeye devam eder, böylece sayfalar arasında boşluk oluşmaz.
 */

/** Akışlarda bir sayfadaki paylaşım sayısı. */
export const FEED_PAGE_SIZE = 15;

export type PagerState = { docs: any[]; hasMore: boolean; loadingMore: boolean };
export type ScopedPager = { loadMore: () => void; stop: () => void };

type Page = {
  unsub: () => void;
  docs: QueryDocumentSnapshot[];
  /** En az bir snapshot geldi */
  ready: boolean;
  /** Son snapshot sunucuyla eşleşiyor (yalnızca önbellekten değil) */
  synced: boolean;
};

/** Sorguyla aynı sıra: tarih azalan, eşitlikte belge id azalan. Negatifse `a` daha yeni. */
const compareNewestFirst = (field: string) => (a: DocumentSnapshot, b: DocumentSnapshot) => {
  const ta = a.get(field, { serverTimestamps: "estimate" });
  const tb = b.get(field, { serverTimestamps: "estimate" });
  return (
    (tb?.seconds ?? 0) - (ta?.seconds ?? 0) ||
    (tb?.nanoseconds ?? 0) - (ta?.nanoseconds ?? 0) ||
    (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)
  );
};

/**
 * Koleksiyonu görünür uzantılarla sınırlayıp sayfa sayfa dinler.
 *
 * `subscribeScoped` gibi, `email_domain` bileşik indeksi eksikse istemci filtresine düşer.
 * Değişmeyen belgeler önceki nesnesini korur (memo'lu kartlar yeniden çizilmez).
 */
export function createScopedPager(
  collectionName: string,
  constraints: QueryConstraint[],
  orderField: string,
  domains: string[],
  pageSize: number,
  callback: (state: PagerState) => void
): ScopedPager {
  if (domains.length === 0) {
    callback({ docs: [], hasMore: false, loadingMore: false });
    return { loadMore: () => {}, stop: () => {} };
  }

  const compare = compareNewestFirst(orderField);
  const allowed = new Set(domains);
  const retained = new Map<string, { snap: DocumentSnapshot; unsub: () => void }>();
  let objects = new Map<string, any>();
  let pages: Page[] = [];
  let list: any[] = [];
  let last: PagerState | null = null;
  let clientFilter = false;
  let broken = false; // sonraki sayfa kalıcı hata verdi: yeniden deneme döngüsüne girme
  let wanted = false; // sunucu yanıtı beklenirken istenen sayfa
  let stopped = false;

  // İndeks yokken istemcide filtrelendiği için sayfalar daha geniş tutulur.
  const size = () => (clientFilter ? pageSize * 3 : pageSize);
  const isFull = (p: Page) => p.docs.length >= size();
  const inAnyPage = (id: string) => pages.some((p) => p.docs.some((d) => d.id === id));

  const release = (id: string) => {
    retained.get(id)?.unsub();
    retained.delete(id);
  };

  const closeAll = () => {
    pages.forEach((p) => p.unsub());
    pages = [];
    [...retained.keys()].forEach(release);
  };

  const rebuild = () => {
    const byId = new Map<string, DocumentSnapshot>();
    retained.forEach((r, id) => byId.set(id, r.snap));
    pages.forEach((p) => p.docs.forEach((d) => byId.set(d.id, d)));

    const next = new Map<string, any>();
    byId.forEach((d, id) => next.set(id, objects.get(id) ?? { id, ...d.data() }));
    objects = next;

    list = [...byId.values()].sort(compare).map((d) => next.get(d.id));
    if (clientFilter) list = list.filter((x) => allowed.has(x.email_domain));
  };

  const emit = () => {
    if (stopped || !pages[0]?.ready) return;
    const tail = pages[pages.length - 1];
    const loadingMore = !tail.ready;
    const hasMore = !broken && (loadingMore || isFull(tail));
    if (last && last.docs === list && last.hasMore === hasMore && last.loadingMore === loadingMore) return;
    last = { docs: list, hasMore, loadingMore };
    callback(last);
  };

  /** Limitin dışına itilen belgeyi tek başına dinlemeye devam eder. */
  const retain = (snap: DocumentSnapshot) => {
    if (retained.has(snap.id)) return;
    const entry = { snap, unsub: () => {} };
    retained.set(snap.id, entry);
    entry.unsub = onSnapshot(
      doc(db, collectionName, snap.id),
      (s) => {
        if (stopped || retained.get(s.id) !== entry) return;
        if (!s.exists() || s.get("is_active") === false) {
          release(s.id);
        } else {
          entry.snap = s;
          objects.set(s.id, { id: s.id, ...s.data() });
        }
        rebuild();
        emit();
      },
      (e) => console.warn(`[pager] ${collectionName}/${snap.id} dinlenemedi:`, e?.code)
    );
  };

  const openPage = (cursor?: QueryDocumentSnapshot) => {
    const page: Page = { unsub: () => {}, docs: [], ready: false, synced: false };
    pages.push(page);

    page.unsub = onSnapshot(
      query(
        collection(db, collectionName),
        ...constraints,
        ...(clientFilter ? [] : [where("email_domain", "in", domains)]),
        orderBy(orderField, "desc"),
        ...(cursor ? [startAfter(cursor)] : []),
        limit(size())
      ),
      // Önbellekten gelen eksik sayfanın sonundan imleç almamak için meta değişiklikleri de gerekir.
      { includeMetadataChanges: true },
      (snap) => {
        if (stopped || !pages.includes(page)) return;
        const first = !page.ready;
        const changes = snap.docChanges();
        page.docs = snap.docs;
        page.ready = true;
        page.synced = !snap.metadata.fromCache;

        const tail = page.docs[page.docs.length - 1];
        const hasNextPage = pages[pages.length - 1] !== page;
        for (const ch of changes) {
          const id = ch.doc.id;
          if (ch.type !== "removed") {
            objects.set(id, { id, ...ch.doc.data() });
            release(id);
          } else if (!inAnyPage(id)) {
            // Sayfa hâlâ dolu ve belge sondakinden eskiyse silinmedi, limitin dışına itildi.
            // Son sayfadaysa gerek yok: sonraki sayfanın imleci onu zaten kapsar.
            if (hasNextPage && isFull(page) && compare(tail, ch.doc) < 0) retain(ch.doc);
            else release(id);
          }
        }

        if (first || changes.length > 0) rebuild();
        if (wanted && page.synced) loadMore();
        emit();
      },
      (error) => {
        if (stopped || !pages.includes(page)) return;
        if (error?.code === "failed-precondition" && !clientFilter) {
          // Mesajdaki bağlantı indeksi Firebase Console'da tek tıkla oluşturur.
          console.warn(`[pager] ${collectionName} için indeks eksik, istemci filtresine geçildi:`, error.message);
          closeAll();
          clientFilter = true;
          openPage();
          return;
        }
        console.warn(`[pager] ${collectionName} dinlenemedi:`, error?.code, error?.message);
        if (!page.ready && pages.length > 1) {
          pages = pages.filter((p) => p !== page);
          broken = true;
          emit();
        }
      }
    );
  };

  const loadMore = () => {
    const tail = pages[pages.length - 1];
    if (stopped || broken || !tail) return;
    if (!tail.synced) {
      // Henüz yüklenmemiş sayfa zaten yolda; yalnızca önbellekten gelmişse yanıtı bekle.
      wanted = tail.ready;
      return;
    }
    wanted = false;
    if (!isFull(tail)) return;
    openPage(tail.docs[tail.docs.length - 1]);
    emit();
  };

  openPage();

  return {
    loadMore,
    stop: () => {
      stopped = true;
      closeAll();
    },
  };
}
