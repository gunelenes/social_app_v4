import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { GEMINI_API_KEY, GEMINI_MODEL } from "./config.js";
import { moderate } from "./moderation/moderate.js";
import { SURFACES, type Surface } from "./moderation/policy.js";

/*
 * Uygulama içerik yazmadan önce bunu çağırır; kullanıcı engellenirse sebebini
 * hemen görür. Asıl güvence tetikleyicilerdedir (triggers.ts): bu fonksiyonu
 * atlayan bir istemci de tetikleyiciye takılır.
 */

const MAX_TEXTS = 10;
const MAX_TEXT_LENGTH = 5000;
const MAX_IMAGES = 6;

export const moderateContent = onCall(
  { secrets: [GEMINI_API_KEY], timeoutSeconds: 30 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Giriş yapmalısın.");

    const data = (request.data ?? {}) as {
      texts?: unknown;
      imagePaths?: unknown;
      surface?: unknown;
    };
    // Eski istemciler surface göndermez; "post" kuralları geçerli olur.
    const surface: Surface = SURFACES.includes(data.surface as Surface)
      ? (data.surface as Surface)
      : "post";
    const texts = Array.isArray(data.texts) ? data.texts : [];
    const imagePaths = Array.isArray(data.imagePaths) ? data.imagePaths : [];

    if (texts.length > MAX_TEXTS || imagePaths.length > MAX_IMAGES) {
      throw new HttpsError("invalid-argument", "Çok fazla öğe gönderildi.");
    }
    if (texts.some((t) => typeof t !== "string" || t.length > MAX_TEXT_LENGTH)) {
      throw new HttpsError("invalid-argument", "Metin geçersiz veya çok uzun.");
    }

    const allowedPrefixes = [`images/${uid}/`, `faculty_images/${uid}/`, "listings/"];
    for (const p of imagePaths) {
      if (
        typeof p !== "string" ||
        p.includes("..") ||
        !allowedPrefixes.some((prefix) => p.startsWith(prefix))
      ) {
        throw new HttpsError("permission-denied", "Bu görsel denetlenemez.");
      }
    }

    const bucket = getStorage().bucket().name;
    const outcome = await moderate(
      {
        texts: texts as string[],
        images: (imagePaths as string[]).map((path) => ({ bucket, path })),
        surface,
      },
      { apiKey: GEMINI_API_KEY.value(), model: GEMINI_MODEL.value() }
    );

    return { verdict: outcome.verdict, reasons: outcome.reasons, message: outcome.message };
  }
);
