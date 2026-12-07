import { createHash } from "node:crypto";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";
import { classifyText } from "./gemini.js";
import type { StorageRef } from "./paths.js";
import {
  IMAGE_ERROR_DECISION,
  blocksProfanity,
  combine,
  decideImage,
  decideText,
  shortReason,
  userMessage,
  type PartDecision,
  type SafeSearchScores,
  type Surface,
  type TextAiResult,
  type Verdict,
} from "./policy.js";
import { safeSearch } from "./vision.js";
import { checkWordlist } from "./wordlist-tr.js";

/*
 * Ortak moderasyon çekirdeği: hem callable hem tetikleyiciler bunu kullanır.
 * Sonuçlar moderation_cache'e yazılır; uygulamanın yazmadan önce yaptığı kontrol
 * ile tetikleyicinin kontrolü aynı metin/görsel için iki kez ücret ödetmez.
 */

export type ModerationInput = {
  texts: string[];
  images: StorageRef[];
  /** Yayın yüzeyi; verilmezse "post" kuralları geçerlidir. */
  surface?: Surface;
};

export type ModerationOutcome = {
  verdict: Verdict;
  reasons: string[];
  /** Kullanıcıya gösterilen uzun açıklama */
  message: string;
  /** Belgeye yazılan kısa sebep ("küfür/argo", "alkol/tütün"…) */
  reason: string;
  text: PartDecision | null;
  images: { ref: StorageRef; decision: PartDecision }[];
};

export type ModerationOptions = { apiKey: string; model: string };

const CACHE = "moderation_cache";
/** Gemini yanıt şeması (severity/category) değişince artır. */
const TEXT_SCHEMA_VERSION = "v2";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function moderate(
  input: ModerationInput,
  opts: ModerationOptions
): Promise<ModerationOutcome> {
  const texts = input.texts.map((t) => (typeof t === "string" ? t.trim() : "")).filter(Boolean);

  const [text, images] = await Promise.all([
    texts.length > 0 ? moderateTexts(texts, input.surface ?? "post", opts) : Promise.resolve(null),
    Promise.all(
      input.images.map(async (ref) => ({ ref, decision: await moderateImage(ref) }))
    ),
  ]);

  const overall = combine([...(text ? [text] : []), ...images.map((i) => i.decision)]);
  return { ...overall, message: userMessage(overall), reason: shortReason(overall), text, images };
}

/* ---------------- METİN ---------------- */

async function moderateTexts(
  texts: string[],
  surface: Surface,
  opts: ModerationOptions
): Promise<PartDecision> {
  const profanity = new Set<string>();
  const threat = new Set<string>();
  const mild = new Set<string>();
  for (const t of texts) {
    const r = checkWordlist(t);
    r.profanity.forEach((w) => profanity.add(w));
    r.threat.forEach((w) => threat.add(w));
    r.mild.forEach((w) => mild.add(w));
  }
  const wordlist = { profanity: [...profanity], threat: [...threat], mild: [...mild] };

  // Tehdit kalıbı zaten engelliyorsa Gemini kotası harcanmaz. Küfür isabetinde (perdeli
  // yüzeylerde) Gemini yine çağrılır: küfürlü metin ayrıca tehdit/nefret içeriyorsa engellenmeli.
  if (wordlist.threat.length > 0) {
    return { verdict: "block", reasons: ["text.wordlist=threat"] };
  }
  // Küfürün engellendiği yüzeyde (yorum) kelime listesi isabeti yeterli, Gemini çağrılmaz.
  if (wordlist.profanity.length > 0 && blocksProfanity(surface)) {
    return { verdict: "block", reasons: ["text.wordlist=profanity"] };
  }

  // Anahtardaki sürüm, Gemini şeması değişince eski önbellek sonuçlarını geçersiz kılar.
  const key = `t_${TEXT_SCHEMA_VERSION}_` + sha256(`${opts.model}\n${texts.join("\u0000")}`);
  const cacheRef = getFirestore().collection(CACHE).doc(key);

  let ai: TextAiResult | null = null;
  try {
    const cached = await cacheRef.get();
    if (cached.exists) ai = (cached.data()?.ai as TextAiResult) ?? null;
  } catch (e: any) {
    logger.warn("[moderation] metin cache okunamadı", e?.message);
  }

  if (!ai) {
    ai = await classifyText({
      apiKey: opts.apiKey,
      model: opts.model,
      texts,
      hints: [...wordlist.profanity, ...wordlist.mild],
    });
    if (ai) {
      cacheRef
        .set({ kind: "text", ai, model: opts.model, checked_at: FieldValue.serverTimestamp() })
        .catch((e) => logger.warn("[moderation] metin cache yazılamadı", e?.message));
    }
  }

  return decideText(wordlist, ai, surface);
}

/* ---------------- GÖRSEL ---------------- */

async function moderateImage(ref: StorageRef): Promise<PartDecision> {
  let generation: string;
  try {
    const [meta] = await getStorage().bucket(ref.bucket).file(ref.path).getMetadata();
    generation = String(meta.generation ?? "");
  } catch (e: any) {
    const code = e?.code === 404 ? "not-found" : "metadata";
    logger.warn("[moderation] görsel bilgisi alınamadı", { path: ref.path, code, message: e?.message });
    return IMAGE_ERROR_DECISION(code);
  }

  // Aynı path'e yeni dosya yüklenirse generation değişir, eski sonuç kullanılmaz.
  const key = "i_" + sha256(`${ref.bucket}/${ref.path}#${generation}`);
  const cacheRef = getFirestore().collection(CACHE).doc(key);

  try {
    const cached = await cacheRef.get();
    const scores = cached.data()?.scores as SafeSearchScores | undefined;
    if (scores) return decideImage(scores);
  } catch (e: any) {
    logger.warn("[moderation] görsel cache okunamadı", e?.message);
  }

  try {
    const scores = await safeSearch(ref.bucket, ref.path);
    cacheRef
      .set({
        kind: "image",
        bucket: ref.bucket,
        path: ref.path,
        generation,
        scores,
        checked_at: FieldValue.serverTimestamp(),
      })
      .catch((e) => logger.warn("[moderation] görsel cache yazılamadı", e?.message));
    return decideImage(scores);
  } catch (e: any) {
    logger.error("[moderation] SafeSearch başarısız", { path: ref.path, message: e?.message });
    return IMAGE_ERROR_DECISION("vision");
  }
}

/** Tetikleyicilerin "içerik değişti mi" kontrolü için. */
export const contentHash = (texts: string[], imageUrls: string[]) =>
  sha256(JSON.stringify({ t: texts.map((t) => (t ?? "").trim()), i: imageUrls }));
