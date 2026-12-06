// Bir Firebase hesabına admin yetkisi verir / kaldırır.
//
//   node scripts/set-admin.mjs <eposta> <hizmet-hesabi.json>          → admin yap
//   node scripts/set-admin.mjs <eposta> <hizmet-hesabi.json> --remove → yetkiyi kaldır
//
// Hesap önce mobil uygulamadan (ya da Firebase Console'dan) oluşturulmuş olmalı.
import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [email, keyPath, flag] = process.argv.slice(2);
if (!email || !keyPath) {
  console.error("Kullanım: node scripts/set-admin.mjs <eposta> <hizmet-hesabi.json> [--remove]");
  process.exit(1);
}

initializeApp({ credential: cert(JSON.parse(readFileSync(keyPath, "utf8"))) });
const auth = getAuth();
const user = await auth.getUserByEmail(email);
const remove = flag === "--remove";
const claims = { ...(user.customClaims ?? {}) };
if (remove) delete claims.admin;
else claims.admin = true;

await auth.setCustomUserClaims(user.uid, claims);
// Açık oturumlar yeni yetkiyi hemen alsın / kaybetsin.
await auth.revokeRefreshTokens(user.uid);
console.log(`${email} (${user.uid}) → admin ${remove ? "yetkisi kaldırıldı" : "yapıldı"}.`);
