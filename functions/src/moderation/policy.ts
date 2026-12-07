import type { WordlistResult } from "./wordlist-tr.js";

/*
 * Moderasyon kararı: allow (yayınla) / review (gizle + incelemeye al) / block (yayınlama).
 * Bütün eşikler burada. İlk haftaların moderation_queue kayıtlarına bakarak ayarla.
 */

export type Verdict = "allow" | "review" | "block";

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

export type TextSeverity = "none" | "borderline" | "severe";
export type TextCategory =
  | "profanity"
  | "insult"
  | "hate"
  | "threat"
  | "sexual"
  | "violence"
  | "doxxing"
  | "none";

export type TextAiResult = {
  severity: TextSeverity;
  category: TextCategory;
  confidence: number;
  reason: string;
};

type ImageRule = { review: Likelihood | null; block: Likelihood | null };

export const THRESHOLDS = {
  image: {
    adult: { review: "LIKELY", block: "VERY_LIKELY" },
    violence: { review: "LIKELY", block: "VERY_LIKELY" },
    // Kullanıcı kararı: açık giyim LIKELY seviyesinde de incelemeye düşer, engellenmez.
    racy: { review: "LIKELY", block: null },
    // medical ve spoof bilerek yok: tıp öğrencilerinin anatomi görselleri engellenmesin.
  } satisfies Record<string, ImageRule>,
  text: {
    /** Gemini "severe" dese bile güveni bunun altındaysa engel yerine incelemeye alınır. */
    severeMinConfidence: 0.7,
  },
};

export type PartDecision = { verdict: Verdict; reasons: string[] };

const rank = (l: Likelihood) => LIKELIHOODS.indexOf(l);
const VERDICT_RANK: Record<Verdict, number> = { allow: 0, review: 1, block: 2 };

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
    } else if (rule.review && rank(level) >= rank(rule.review)) {
      verdict = stricter(verdict, "review");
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

export function decideText(wordlist: WordlistResult, ai: TextAiResult | null): PartDecision {
  let verdict: Verdict = "allow";
  const reasons: string[] = [];

  if (wordlist.severe.length > 0) {
    verdict = "block";
    reasons.push("text.wordlist=severe");
  }

  if (ai) {
    const tag = `text.gemini=${ai.severity}:${ai.category}(${ai.confidence.toFixed(2)})`;
    if (ai.severity === "severe") {
      const v = ai.confidence >= THRESHOLDS.text.severeMinConfidence ? "block" : "review";
      verdict = stricter(verdict, v);
      reasons.push(tag);
    } else if (ai.severity === "borderline") {
      verdict = stricter(verdict, "review");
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

/** Kullanıcıya gösterilecek Türkçe açıklama. */
export function userMessage(decision: PartDecision): string {
  if (decision.verdict === "allow") return "";
  const r = decision.reasons.join(" ");
  const parts: string[] = [];

  if (/text\.wordlist=severe|gemini=severe:profanity/.test(r)) parts.push("küfür");
  if (/gemini=\w+:(insult)/.test(r)) parts.push("hakaret");
  if (/gemini=\w+:hate/.test(r)) parts.push("nefret söylemi");
  if (/gemini=\w+:threat/.test(r)) parts.push("tehdit");
  if (/gemini=\w+:(sexual)|image\.(adult|racy)/.test(r)) parts.push("müstehcen içerik");
  if (/gemini=\w+:violence|image\.violence/.test(r)) parts.push("şiddet içeren içerik");
  if (/gemini=\w+:doxxing/.test(r)) parts.push("kişisel bilgi paylaşımı");

  const what = parts.length > 0 ? [...new Set(parts)].join(", ") : "topluluk kurallarına aykırı içerik";

  if (decision.verdict === "block") {
    return `İçeriğin ${what} barındırdığı için yayınlanmadı. Topluluk kurallarını Ayarlar → Topluluk kuralları bölümünden okuyabilirsin.`;
  }
  return `İçeriğin incelemeye alındı (${what} olabilir). Onaylanana kadar yalnızca sen görebilirsin.`;
}
