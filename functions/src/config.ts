import { defineSecret, defineString } from "firebase-functions/params";

/**
 * Fonksiyonların bölgesi. Firestore tetikleyicileri veritabanıyla aynı bölgede
 * olmalıdır: Firebase Console → Firestore → veritabanı konumunu kontrol et.
 *   eur3 (çoklu bölge) → "europe-west1", nam5 → "us-central1",
 *   tek bölge ise aynısı (ör. "europe-west3").
 * Mobil uygulamadaki FUNCTIONS_REGION (src/firebase/firebaseConfig.ts) ile aynı tutulmalı.
 */
export const REGION = "europe-west1";

/** Google AI Studio API anahtarı: `firebase functions:secrets:set GEMINI_API_KEY` */
export const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

/**
 * Metin sınıflandırmada kullanılacak Gemini modeli. Ücretsiz katmandaki modeller
 * sık değişiyor; deploy sırasında `functions/.env` içinde GEMINI_MODEL=... ile değiştirilebilir.
 */
export const GEMINI_MODEL = defineString("GEMINI_MODEL", {
  default: "gemini-flash-lite-latest",
});
