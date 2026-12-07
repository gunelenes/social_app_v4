import type { WordlistResult } from "./wordlist-tr.js";

/*
 * Moderasyon kararı (hafiften serte):
 *   allow     → yayınla
 *   sensitive → yayınla, akışta "hassas içerik" perdesiyle göster (küfür, argo, alkol/tütün, gri alan)
 *               Yorumlarda küfür/argo perdelenmez, doğrudan engellenir (THRESHOLDS.text.profanityBlockSurfaces).
 *   review    → gizle + incelemeye al (yalnızca teknik belirsizlik: görsel taranamadı, Gemini emin değil)
 *   block     → yayınlama (tehdit, nefret, şiddet, uyuşturucu, silah, cinsel istismar, açık cinsel içerik, ifşa)
 * Bütün eşikler burada. İlk haftaların moderation_queue kayıtlarına bakarak ayarla.
 */

export type Verdict = "allow" | "sensitive" | "review" | "block";

export const LIKELIHOODS = [
  "UNKNOWN",
  "VERY_UNLIKELY",
  "UNLIKELY",
  "POSSIBLE",
  "LIKELY",
  "VERY_LIKELY",
] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];

export type SafeSearchScores = {
  adult: Likelihood;
  violence: Likelihood;
  racy: Likelihood;
  medical: Likelihood;
  spoof: Likelihood;
};

/** İçeriğin nerede yayınlanacağı. Yüzeye göre bazı kurallar sertleşir. */
export type Surface = "post" | "comment" | "listing" | "profile";
export const SURFACES: readonly Surface[] = ["post", "comment", "listing", "profile"];

export type TextSeverity = "none" | "sensitive" | "severe";
export type TextCategory =
  | "profanity"
  | "insult"
  | "alcohol_tobacco"
  | "hate"
  | "threat"
  | "sexual"
  | "sexual_abuse"
  | "violence"
  | "drugs"
  | "weapons"
  | "doxxing"
  | "none";

export type TextAiResult = {
  severity: TextSeverity;
  category: TextCategory;
  confidence: number;
  reason: string;
};

type ImageRule = { sensitive: Likelihood | null; block: Likelihood | null };

export const THRESHOLDS = {
  image: {
    // Müstehcenlik ve şiddet LIKELY seviyesinde de doğrudan engellenir.
    adult: { sensitive: null, block: "LIKELY" },
    violence: { sensitive: null, block: "LIKELY" },
    // Açık giyim engellenmez, hassas perdeyle gösterilir.
    racy: { sensitive: "LIKELY", block: null },
    // medical ve spoof bilerek yok: tıp öğrencilerinin anatomi görselleri engellenmesin.
  } satisfies Record<string, ImageRule>,
  text: {
    /** Gemini "severe" dese bile güveni bunun altındaysa engel yerine incelemeye alınır. */
    severeMinConfidence: 0.7,
    /** Bu yüzeylerde küfür/argo perdelenmez, doğrudan engellenir. */
    profanityBlockSurfaces: ["comment"] as readonly Surface[],
  },
};

export type PartDecision = { verdict: Verdict; reasons: string[] };

const rank = (l: Likelihood) => LIKELIHOODS.indexOf(l);
const VERDICT_RANK: Record<Verdict, number> = { allow: 0, sensitive: 1, review: 2, block: 3 };

export const stricter = (a: Verdict, b: Verdict): Verdict =>
  VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b;

export function decideImage(scores: SafeSearchScores): PartDecision {
  let verdict: Verdict = "allow";
  const reasons: string[] = [];
  for (const [category, rule] of Object.entries(THRESHOLDS.image) as [
    keyof typeof THRESHOLDS.image,
    ImageRule,
  ][]) {
    const level = scores[category];
    if (rule.block && rank(level) >= rank(rule.block)) {
      verdict = stricter(verdict, "block");
      reasons.push(`image.${category}=${level}`);
    } else if (rule.sensitive && rank(level) >= rank(rule.sensitive)) {
      verdict = stricter(verdict, "sensitive");
      reasons.push(`image.${category}=${level}`);
    }
  }
  return { verdict, reasons };
}

/** Görsel taranamadıysa (dosya yok, Vision hatası) içerik gizlenir, insan bakar. */
export const IMAGE_ERROR_DECISION = (code: string): PartDecision => ({
  verdict: "review",
  reasons: [`image.error=${code}`],
});

/** Küfür/argo bu yüzeyde engellenir mi? */
export const blocksProfanity = (surface: Surface) =>
  THRESHOLDS.text.profanityBlockSurfaces.includes(surface);

export function decideText(
  wordlist: WordlistResult,
  ai: TextAiResult | null,
  surface: Surface = "post"
): PartDecision {
  let verdict: Verdict = "allow";
  const reasons: string[] = [];
  const profanityVerdict: Verdict = blocksProfanity(surface) ? "block" : "sensitive";

  if (wordlist.threat.length > 0) {
    verdict = "block";
    reasons.push("text.wordlist=threat");
  }
  if (wordlist.profanity.length > 0) {
    verdict = stricter(verdict, profanityVerdict);
    reasons.push("text.wordlist=profanity");
  }

  if (ai) {
    const tag = `text.gemini=${ai.severity}:${ai.category}(${ai.confidence.toFixed(2)})`;
    if (ai.severity === "severe") {
      const v = ai.confidence >= THRESHOLDS.text.severeMinConfidence ? "block" : "review";
      verdict = stricter(verdict, v);
      reasons.push(tag);
    } else if (ai.severity === "sensitive") {
      verdict = stricter(verdict, ai.category === "profanity" ? profanityVerdict : "sensitive");
      reasons.push(tag);
    }
  } else {
    reasons.push("text.gemini=unavailable");
  }

  return { verdict, reasons };
}

export function combine(decisions: PartDecision[]): PartDecision {
  let verdict: Verdict = "allow";
  const reasons: string[] = [];
  for (const d of decisions) {
    verdict = stricter(verdict, d.verdict);
    reasons.push(...d.reasons);
  }
  return { verdict, reasons };
}

/** Sebep kodlarından Türkçe etiketler ("küfür/argo", "alkol/tütün"…). */
function reasonLabels(reasons: string[]): string[] {
  const r = reasons.join(" ");
  const parts: string[] = [];

  if (/text\.wordlist=profanity|gemini=\w+:profanity/.test(r)) parts.push("küfür/argo");
  if (/gemini=\w+:insult/.test(r)) parts.push("hakaret");
  if (/gemini=\w+:alcohol_tobacco/.test(r)) parts.push("alkol/tütün");
  if (/gemini=\w+:hate/.test(r)) parts.push("nefret söylemi");
  if (/text\.wordlist=threat|gemini=\w+:threat/.test(r)) parts.push("tehdit");
  if (/gemini=\w+:sexual_abuse/.test(r)) parts.push("cinsel istismar");
  if (/gemini=\w+:sexual\(|image\.(adult|racy)/.test(r)) parts.push("müstehcen içerik");
  if (/gemini=\w+:violence|image\.violence/.test(r)) parts.push("şiddet içeren içerik");
  if (/gemini=\w+:drugs/.test(r)) parts.push("uyuşturucu");
  if (/gemini=\w+:weapons/.test(r)) parts.push("silah");
  if (/gemini=\w+:doxxing/.test(r)) parts.push("kişisel bilgi paylaşımı");

  return [...new Set(parts)];
}

/** Belgeye yazılan ve kartta gösterilen kısa sebep. allow için boş. */
export function shortReason(decision: PartDecision): string {
  if (decision.verdict === "allow") return "";
  const labels = reasonLabels(decision.reasons);
  return labels.length > 0 ? labels.join(", ") : "topluluk kurallarına aykırı olabilir";
}

/** Kullanıcıya gösterilecek Türkçe açıklama. */
export function userMessage(decision: PartDecision): string {
  if (decision.verdict === "allow") return "";
  const labels = reasonLabels(decision.reasons);
  const what = labels.length > 0 ? labels.join(", ") : "topluluk kurallarına aykırı içerik";

  if (decision.verdict === "block") {
    return `İçeriğin ${what} barındırdığı için yayınlanmadı. Topluluk kurallarını Ayarlar → Topluluk kuralları bölümünden okuyabilirsin.`;
  }
  if (decision.verdict === "sensitive") {
    return `İçeriğin yayınlandı ama hassas içerik olarak işaretlendi (${what}). Diğer kullanıcılar onu bir uyarı perdesiyle görecek.`;
  }
  return `İçeriğin incelemeye alındı (${what} olabilir). Onaylanana kadar yalnızca sen görebilirsin.`;
}
