import { createNativeStackNavigator } from "@react-navigation/native-stack";

import TabNavigator from "./TabNavigator";

import PostModalScreen from "../screens/PostModalScreen";
import CommentsScreen from "../screens/CommentsScreen";
import PostDetailScreen from "../screens/PostDetailScreen";
import UserSearchScreen from "../screens/UserSearchScreen";
import ChatScreen from "../screens/ChatScreen";
import ListingDetailScreen from "../screens/ListingDetailScreen";
import EditListingScreen from "../screens/EditListingScreen";
import CreateListingScreen from "../screens/CreateListingScreen";
import UserDetailScreen from "../screens/UserDetailScreen";
import FacultyFeedScreen from "../screens/FacultyFeedScreen";
import FacultyCreatePostScreen from "../screens/FacultyCreatePostScreen";
import SettingsScreen from "../screens/SettingsScreen";
import BlockedUsersScreen from "../screens/BlockedUsersScreen";
import MutedUsersScreen from "../screens/MutedUsersScreen";
import HiddenPostsScreen from "../screens/HiddenPostsScreen";
import DeleteAccountScreen from "../screens/DeleteAccountScreen";
import FeedbackScreen from "../screens/FeedbackScreen";
import AccountRequestsScreen from "../screens/AccountRequestsScreen";
import { SafetyProvider } from "../context/SafetyContext";
import { FavoritesProvider } from "../context/FavoritesContext";
import FavoriteListingsScreen from "../screens/FavoriteListingsScreen";
import FavoriteFacultyPostsScreen from "../screens/FavoriteFacultyPostsScreen";
import { AccessProvider } from "../context/AccessContext";
import { auth } from "../firebase/firebaseConfig";
import { usePushRegistration } from "../notifications/push";
import { MyProfileProvider, useMyProfile } from "../context/MyProfileContext";
import NameSetupScreen from "../screens/NameSetupScreen";
import { LoadingState } from "../components/EmptyState";
import BlockedNoticeScreen from "../screens/BlockedNoticeScreen";
const Stack = createNativeStackNavigator();

export default function RootNavigator() {
  // Giriş sonrası push token'ı users/{uid}/private/push altına kaydedilir
  usePushRegistration(auth.currentUser?.uid);

  return (
    <MyProfileProvider>
      <NameGate />
    </MyProfileProvider>
  );
}

/**
 * İsim kapısı: ad soyad girilmemişse (yeni kayıt veya eski hesap) uygulama yerine
 * yalnızca NameSetupScreen gösterilir. Kullanıcı adı ad soyaddan sunucuda üretilir.
 */
function NameGate() {
  const { profile, loaded } = useMyProfile();
  if (!loaded) return <LoadingState text="Hesabın hazırlanıyor..." />;
  if (!profile?.full_name) return <NameSetupScreen />;
  return <AppStack />;
}

function AppStack() {
  return (
    <AccessProvider>
    <SafetyProvider>
    <FavoritesProvider>
    {/* Üstüne ekran açılan ekranlar (akış, Fakültem…) arka planda render etmez. */}
    <Stack.Navigator screenOptions={{ freezeOnBlur: true }}>
    
    
      {/* ---------------- MAIN TABS ---------------- */}
      <Stack.Screen
        name="MainTabs"
        component={TabNavigator}
        options={{ headerShown: false }}
      />
          {/* ---------------- FACULTY FEED ---------------- */}
      <Stack.Screen
        name="FacultyFeed"
        component={FacultyFeedScreen}
        options={{headerShown: false
        }}
      />
      <Stack.Screen name="FacultyCreatePost" component={FacultyCreatePostScreen} />
      {/* Engellenen içerik uyarısı ("Bize Bildir"). Şeffaf modal: PostModal gibi açık
          modal ekranların da üstünde görünür (src/firebase/appeals.ts açar). */}
      <Stack.Screen
        name="BlockedNotice"
        component={BlockedNoticeScreen}
        options={{
          presentation: "transparentModal",
          animation: "fade",
          headerShown: false,
          gestureEnabled: false,
        }}
      />
      {/* ---------------- MODALS ---------------- */}
      <Stack.Screen
        name="PostModal"
        component={PostModalScreen}
        options={{
          presentation: "modal",
          headerShown: false,
        }}
      />

      {/* ---------------- SEARCH ---------------- */}
      <Stack.Screen
        name="UserSearch"
        component={UserSearchScreen}
        options={{ title: "Kullanıcı Ara" }}
      />

      {/* ---------------- CHAT ---------------- */}
      <Stack.Screen
        name="Chat"
        component={ChatScreen}
        options={{ title: "Mesajlaşma" }}
      />

      {/* ---------------- COMMENTS ---------------- */}
      <Stack.Screen
        name="Comments"
        component={CommentsScreen}
        options={{
          title: "Yorumlar",
          headerBackTitle: "Geri",
        }}
      />

      {/* ---------------- TEK PAYLAŞIM (bildirimden açılır) ---------------- */}
      <Stack.Screen
        name="PostDetail"
        component={PostDetailScreen}
        options={{ title: "Paylaşım", headerBackTitle: "Geri" }}
      />

      {/* ---------------- USER PROFILE (READ ONLY) ---------------- */}
      <Stack.Screen
        name="UserDetail"
        component={UserDetailScreen}
        options={{
          headerShown: false,
        }}
      />

      {/* ---------------- LISTINGS ---------------- */}
      <Stack.Screen
        name="ListingDetail"
        component={ListingDetailScreen}
        options={{ title: "İlan Detayı" }}
      />

      <Stack.Screen
        name="CreateListing"
        component={CreateListingScreen}
        options={{ title: "İlan Oluştur" }}
      />

      <Stack.Screen
        name="EditListing"
        component={EditListingScreen}
        options={{ title: "İlanı Düzenle" }}
      />

      {/* ---------------- SETTINGS ---------------- */}
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="BlockedUsers" component={BlockedUsersScreen} />
      <Stack.Screen name="MutedUsers" component={MutedUsersScreen} />
      <Stack.Screen name="HiddenPosts" component={HiddenPostsScreen} />
      <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
      <Stack.Screen name="Feedback" component={FeedbackScreen} />
      <Stack.Screen name="AccountRequests" component={AccountRequestsScreen} />

      {/* ---------------- FAVORİLER ---------------- */}
      <Stack.Screen name="MarketFavorites" component={FavoriteListingsScreen} />
      <Stack.Screen name="FacultyFavorites" component={FavoriteFacultyPostsScreen} />
    </Stack.Navigator>
    </FavoritesProvider>
    </SafetyProvider>
    </AccessProvider>
  );
}
