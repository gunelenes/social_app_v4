import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { auth } from "../firebase/firebaseConfig";
import {
  AccessConfig,
  AccessSection,
  emailDomain,
  subscribeAccessConfig,
  visibleDomains,
} from "../firebase/access";

/**
 * Erişim yapılandırmasını (izinli uzantılar, paylaşım grupları) uygulama genelinde
 * canlı tutar. Admin bir paylaşım grubu ekleyip sildiğinde ekranlar kendiliğinden
 * yeniden sorgular. Yalnızca giriş yapılmış ağacın (RootNavigator) içinde kullanılır.
 */
type AccessState = {
  config: AccessConfig | null;
  myDomain: string;
  /** Bölüm için görünür uzantılar; yapılandırma yüklenene kadar boş dizi. */
  domainsFor: (section: AccessSection) => string[];
};

const AccessContext = createContext<AccessState | null>(null);

export function AccessProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AccessConfig | null>(null);
  const myDomain = emailDomain(auth.currentUser?.email);

  useEffect(() => subscribeAccessConfig(setConfig), []);

  const domainsFor = useCallback(
    (section: AccessSection) => (config ? visibleDomains(config, myDomain, section) : []),
    [config, myDomain]
  );

  const value = useMemo(() => ({ config, myDomain, domainsFor }), [config, myDomain, domainsFor]);
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess(): AccessState {
  const ctx = useContext(AccessContext);
  if (!ctx) throw new Error("useAccess, AccessProvider içinde kullanılmalı");
  return ctx;
}

/**
 * Bir bölümün görünür uzantıları + useEffect bağımlılığı olarak kullanılabilecek
 * kararlı bir anahtar (dizi her render'da yeniden oluşmasın diye).
 */
export function useSectionDomains(section: AccessSection) {
  const { domainsFor, config } = useAccess();
  const domains = domainsFor(section);
  const key = domains.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => domains, [key]);
  return { domains: stable, key, ready: config !== null };
}
