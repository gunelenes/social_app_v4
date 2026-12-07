import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Alert } from "react-native";
import {
  addFavorite,
  describeFavoriteError,
  Favorite,
  FavoriteKind,
  removeFavorite,
  subscribeFavorites,
} from "../firebase/favorites";

/*
 * Market ve Fakülte favorileri. RootNavigator'da SafetyProvider'ın altında,
 * giriş yapılmışken bir kez abone olunur.
 * toggleFavorite iyimser çalışır: ikon hemen değişir, yazma başarısız olursa geri döner.
 */

type FavoritesState = {
  marketList: Favorite[];
  facultyList: Favorite[];
  /** İlk anlık görüntü geldi mi (boş ekran / yükleniyor ayrımı için) */
  marketLoaded: boolean;
  facultyLoaded: boolean;
  isFavorite: (kind: FavoriteKind, id?: string | null) => boolean;
  toggleFavorite: (kind: FavoriteKind, id: string) => Promise<void>;
};

const FavoritesContext = createContext<FavoritesState | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [marketList, setMarketList] = useState<Favorite[]>([]);
  const [facultyList, setFacultyList] = useState<Favorite[]>([]);
  const [marketLoaded, setMarketLoaded] = useState(false);
  const [facultyLoaded, setFacultyLoaded] = useState(false);
  // Yazma sürerken gösterilecek geçici durum: id → favori mi
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

  useEffect(
    () =>
      subscribeFavorites("market", (list) => {
        setMarketList(list);
        setMarketLoaded(true);
      }),
    []
  );
  useEffect(
    () =>
      subscribeFavorites("faculty", (list) => {
        setFacultyList(list);
        setFacultyLoaded(true);
      }),
    []
  );

  const marketIds = useMemo(() => new Set(marketList.map((f) => f.id)), [marketList]);
  const facultyIds = useMemo(() => new Set(facultyList.map((f) => f.id)), [facultyList]);

  const isFavorite = useCallback(
    (kind: FavoriteKind, id?: string | null) => {
      if (!id) return false;
      const key = `${kind}:${id}`;
      if (key in optimistic) return optimistic[key];
      return (kind === "market" ? marketIds : facultyIds).has(id);
    },
    [optimistic, marketIds, facultyIds]
  );

  const toggleFavorite = useCallback(
    async (kind: FavoriteKind, id: string) => {
      const key = `${kind}:${id}`;
      const next = !isFavorite(kind, id);
      setOptimistic((o) => ({ ...o, [key]: next }));
      try {
        await (next ? addFavorite(kind, id) : removeFavorite(kind, id));
      } catch (e: any) {
        Alert.alert(
          next ? "Favorilere eklenemedi" : "Favorilerden çıkarılamadı",
          describeFavoriteError(e)
        );
      } finally {
        // Başarılıysa abonelik zaten güncel; değilse gerçek duruma dön
        setOptimistic(({ [key]: _, ...rest }) => rest);
      }
    },
    [isFavorite]
  );

  const value = useMemo(
    () => ({ marketList, facultyList, marketLoaded, facultyLoaded, isFavorite, toggleFavorite }),
    [marketList, facultyList, marketLoaded, facultyLoaded, isFavorite, toggleFavorite]
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error("useFavorites, FavoritesProvider içinde kullanılmalı");
  return ctx;
}
