import { useEffect, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { onAuthStateChanged, User } from "firebase/auth";

import { auth } from "./src/firebase/firebaseConfig";
import LoginScreen from "./src/screens/LoginScreen";
import RegisterScreen from "./src/screens/RegisterScreen";
import PublicRequestScreen from "./src/screens/PublicRequestScreen";
import RootNavigator from "./src/navigation/RootNavigator";
import { createUserIfNotExists } from "./src/firebase/user";
import { navigationRef } from "./src/navigation/navigationRef";
import { useNotificationNavigation } from "./src/notifications/push";
import BlockedNoticeHost from "./src/components/BlockedNoticeHost";
import ImageViewerHost from "./src/components/ImageViewer";

const Stack = createNativeStackNavigator();

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [navReady, setNavReady] = useState(false);

  // Bildirime dokunulunca ilgili sohbeti aç (giriş yapılmış ve navigasyon hazırken)
  useNotificationNavigation(!!user && navReady);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser && firebaseUser.emailVerified) {
        await createUserIfNotExists(firebaseUser, "");
        setUser(firebaseUser);
      } else {
        setUser(null);
      }
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  if (loading) return null;

  return (
    <NavigationContainer ref={navigationRef} onReady={() => setNavReady(true)}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {user ? (
          // 🔓 Giriş yapılmış → TAB + MODAL
          <Stack.Screen name="Root" component={RootNavigator} />
        ) : (
          // 🔐 Auth ekranları
          <>
            <Stack.Screen
              name="Login"
              component={LoginScreen}
              // options={{ headerShown: true, title: "Giriş Yap" }}
            />
            <Stack.Screen
              name="Register"
              component={RegisterScreen}
              options={{ headerShown: true, title: "Kayıt Ol" }}
            />
            <Stack.Screen name="PublicRequest" component={PublicRequestScreen} />
          </>
        )}
      </Stack.Navigator>
      {/* Engellenen paylaşım/yorum için "Bize Bildir" uyarısı */}
      {user && <BlockedNoticeHost uid={user.uid} navReady={navReady} />}
      {/* Fotoğraflara dokununca açılan tam ekran görüntüleyici (openImageViewer) */}
      {user && <ImageViewerHost />}
    </NavigationContainer>
  );
}
