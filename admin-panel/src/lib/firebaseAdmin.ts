import "server-only";
import { readFileSync } from "node:fs";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

/*
 * Firebase Admin SDK — sadece sunucuda çalışır, güvenlik kurallarını atlar.
 *
 * Kimlik bilgisi FIREBASE_SERVICE_ACCOUNT ortam değişkeninden okunur:
 * Firebase Console → Proje ayarları → Hizmet hesapları → "Yeni özel anahtar oluştur"
 * ile inen JSON dosyasının içeriği (düz JSON ya da base64) veya yerelde dosyanın yolu.
 */

function loadServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT tanımlı değil. Hizmet hesabı JSON'unu bu ortam değişkenine koy."
    );
  }
  const value = raw.trim();
  // Yerelde: dosya yolu da verilebilir (anahtar repoya kopyalanmasın diye).
  const text = value.startsWith("{")
    ? value
    : value.toLowerCase().endsWith(".json")
      ? readFileSync(value, "utf8")
      : Buffer.from(value, "base64").toString("utf8");
  const json = JSON.parse(text);
  return {
    projectId: json.project_id,
    clientEmail: json.client_email,
    // Bazı ortamlar \n'leri kaçışlı saklar.
    privateKey: String(json.private_key).replace(/\\n/g, "\n"),
  };
}

function getAdminApp(): App {
  return getApps()[0] ?? initializeApp({ credential: cert(loadServiceAccount()) });
}

export const adminAuth = () => getAuth(getAdminApp());
export const adminDb = () => getFirestore(getAdminApp());
