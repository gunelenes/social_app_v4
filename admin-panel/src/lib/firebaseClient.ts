"use client";

import { getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

// Mobil uygulamayla aynı Firebase projesi. Bu değerler herkese açıktır (gizli değil).
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "AIzaSyDbagyOd6xBwAXbyIQnthz9uJdCMEHE1Kc",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "uni-social-4c698.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "uni-social-4c698",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "1:762143824545:web:feee6d3dbbac91728a6ee0",
};

const app = getApps()[0] ?? initializeApp(firebaseConfig);

export const clientAuth = getAuth(app);
