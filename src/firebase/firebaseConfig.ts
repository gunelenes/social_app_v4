import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

/** functions/src/config.ts içindeki REGION ile aynı olmalı. */
export const FUNCTIONS_REGION = "europe-west1";

const firebaseConfig = {
  apiKey: "AIzaSyDbagyOd6xBwAXbyIQnthz9uJdCMEHE1Kc",
  authDomain: "uni-social-4c698.firebaseapp.com",
  projectId: "uni-social-4c698",
  storageBucket: "uni-social-4c698.firebasestorage.app",
  messagingSenderId: "762143824545",
  appId: "1:762143824545:web:feee6d3dbbac91728a6ee0",
  measurementId: "G-5NP94JFD00",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, FUNCTIONS_REGION);

console.log("🔥 Firebase initialized");
console.log("📦 Storage bucket:", firebaseConfig.storageBucket);
