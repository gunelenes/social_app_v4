import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";

/*
 * Giriş yapan kullanıcının kendi users/{uid} belgesi (canlı).
 * RootNavigator bununla isim kapısını uygular: full_name yoksa NameSetupScreen gösterilir.
 */

export type MyProfile = {
  uid: string;
  email?: string;
  email_domain?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  faculty?: string;
  bio?: string;
  photo_url?: string;
  name_locked?: boolean;
};

type MyProfileState = { profile: MyProfile | null; loaded: boolean };

const MyProfileContext = createContext<MyProfileState>({ profile: null, loaded: false });

export function MyProfileProvider({ children }: { children: ReactNode }) {
  const uid = auth.currentUser?.uid;
  const [state, setState] = useState<MyProfileState>({ profile: null, loaded: false });

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, "users", uid),
      (snap) =>
        setState({
          profile: snap.exists() ? ({ uid, ...snap.data() } as MyProfile) : null,
          loaded: true,
        }),
      (e) => {
        console.warn("[profile] kullanıcı belgesi dinlenemedi:", e?.code ?? e);
        setState((s) => ({ ...s, loaded: true }));
      }
    );
  }, [uid]);

  return <MyProfileContext.Provider value={state}>{children}</MyProfileContext.Provider>;
}

export const useMyProfile = () => useContext(MyProfileContext);
