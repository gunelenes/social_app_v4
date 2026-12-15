import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Notifications from "expo-notifications";
import { formatBadge, useUnreadTotal } from "../hooks/useUnreadTotal";

import FeedScreen from "../screens/FeedScreen";
import MessagesScreen from "../screens/MessagesScreen";
import ProfileScreen from "../screens/ProfileScreen";
import ListingsFeedScreen from "../screens/ListingsFeedScreen";

const Tab = createBottomTabNavigator();

export default function TabNavigator() {
  const unread = useUnreadTotal();

  // Uygulama ikonundaki rozet de aynı sayıyı göstersin
  useEffect(() => {
    Notifications.setBadgeCountAsync(unread).catch(() => {});
  }, [unread]);

  return (
    <Tab.Navigator
      // Arka plandaki sekmeler render etmez (dinleyicileri açık kalır, ekran dondurulur).
      screenOptions={{ headerShown: false, freezeOnBlur: true }}
      tabBar={({ state, navigation }) => (
        <View style={styles.tabBar}>
          {/* FEED */}
          <TouchableOpacity onPress={() => navigation.navigate("Feed")}>
            <Ionicons
              name={state.index === 0 ? "home" : "home-outline"}
              size={28}
              color={state.index === 0 ? "#667eea" : "#999"}
            />
          </TouchableOpacity>

          {/* 🏷️ LISTINGS */}
          <TouchableOpacity onPress={() => navigation.navigate("Listings")}>
            <Ionicons
              name={
                state.index === 1
                  ? "pricetag"
                  : "pricetag-outline"
              }
              size={26}
              color={state.index === 1 ? "#667eea" : "#999"}
            />
          </TouchableOpacity>

          {/* ➕ POST MODAL */}
          <TouchableOpacity
            style={styles.addButtonWrapper}
            onPress={() => navigation.navigate("PostModal")}
          >
            <LinearGradient
              colors={["#667eea", "#764ba2"]}
              style={styles.addButton}
            >
              <Ionicons name="add" size={32} color="#fff" />
            </LinearGradient>
          </TouchableOpacity>

          {/* 💬 MESSAGES */}
          <TouchableOpacity onPress={() => navigation.navigate("Messages")}>
            <Ionicons
              name={
                state.index === 2
                  ? "chatbubble"
                  : "chatbubble-outline"
              }
              size={28}
              color={state.index === 2 ? "#667eea" : "#999"}
            />
            {unread > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{formatBadge(unread)}</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* 👤 PROFILE */}
          <TouchableOpacity onPress={() => navigation.navigate("Profile")}>
            <Ionicons
              name={
                state.index === 3
                  ? "person"
                  : "person-outline"
              }
              size={28}
              color={state.index === 3 ? "#667eea" : "#999"}
            />
          </TouchableOpacity>
        </View>
      )}
    >
      <Tab.Screen name="Feed" component={FeedScreen} />
      <Tab.Screen name="Listings" component={ListingsFeedScreen} />
      <Tab.Screen name="Messages" component={MessagesScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    height: 70,
    backgroundColor: "#fff",
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: "#eee",
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  badgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
  },
  addButtonWrapper: {
    marginTop: -30,
  },
  addButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 4,
    borderColor: "#fff",
  },
});
