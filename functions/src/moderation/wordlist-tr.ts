import { normalizedPhrase, tokenize } from "./normalize.js";

/*
 * Türkçe kelime listesi.
 *
 * Kalıplar normalize edilmiş kelimelere uygulanır (bkz. normalize.ts):
 *   - RAW_*:       küçük harf, Türkçe harfler korunmuş ("göt", "piç")
 *   - FOLDED_*:    ç ğ ö ş ü sadeleştirilmiş, ı korunmuş; ayrıca tekrar eden
 *                  harfleri teke indirilmiş hali de denenir ("siiiktir" → "siktir")
 *
 * SEVERE: küfür isabeti → içerik "hassas" (sensitive) olarak işaretlenir, engellenmez.
 * PHRASE_SEVERE: tehdit kalıbı → içerik engellenir.
 * MILD:   tek başına karar vermez, Gemini'ye ipucu olarak gider.
 *
 * Yeni kalıp eklerken test/wordlist.test.ts içindeki masum kelime listesine
 * (sikke, şikayet, sıkıcı, ambalaj, piçikato...) takılmadığını kontrol et.
 */

const RAW_SEVERE: RegExp[] = [
  /^göt(ü|ün|e|ler|veren|lek|oş)?$/,
  /^piç(ler|in|i|lik|kurusu)?$/,
  /^oç$/,
  /^puşt/,
];

const FOLDED_SEVERE: RegExp[] = [
  /^amk$/,
  /^amq$/,
  /^aq$/,
  /^am[iı]na/,
  /^am[iı]n[iı]$/,
  /^amc[iı]k/,
  /^s[iı]kt[iı]r/,
  /^hasikt[iı]r/,
  /^sik(ey|er|ik|ec)/,
  /^oro?s[bp]u/,
  /^pic(ler|lik|kurusu)$/,
  /^oc$/,
  /^yavsak/,
  /^kahpe/,
  /^kaltak/,
  /^surtuk/,
  /^pezeven/,
  /^gavat/,
  /^kanc[iı]k/,
  /^yarak/,
  /^yarag/,
  /^dalyarak/,
  /^tasak/,
  /^got(veren|lek)$/,
  /^ibne/,
  /^pust$/,
  /^bok(tan|lu|u|a)?$/,
];

/** Ölüm/şiddet tehdidi kalıpları; tüm metnin sadeleştirilmiş haline uygulanır. */
const PHRASE_SEVERE: RegExp[] = [
  /\boldur(ecegim|ecem|ucem|cem)\b/,
  /\bgebert(ecegim|ecem|icem|cem)\b/,
  /\b(seni|sizi|onu|hepinizi)\s+(\S+\s+)?(kesecegim|kesicem|vuracag[iı]m|vurcam)\b/,
];

const FOLDED_MILD: RegExp[] = [
  /^salak/,
  /^aptal/,
  /^gerizekal[iı]/,
  /^ahmak/,
  /^dangalak/,
  /^embesil/,
  /^mal$/,
  /^serefsiz/,
  /^haysiyetsiz/,
  /^ezik$/,
  /^lavuk/,
  /^beyinsiz/,
];

export type WordlistResult = {
  /** Küfür isabetleri: içerik hassas olarak işaretlenir */
  profanity: string[];
  /** Tehdit kalıbı isabetleri: içerik engellenir */
  threat: string[];
  /** Gemini'ye ipucu olarak gidecek hafif isabetler */
  mild: string[];
};

export function checkWordlist(text: string): WordlistResult {
  const severe = new Set<string>();
  const threat = new Set<string>();
  const mild = new Set<string>();

  for (const t of tokenize(text)) {
    if (RAW_SEVERE.some((re) => re.test(t.raw))) {
      severe.add(t.raw);
      continue;
    }
    if (FOLDED_SEVERE.some((re) => re.test(t.folded) || re.test(t.collapsed))) {
      severe.add(t.raw);
      continue;
    }
    if (FOLDED_MILD.some((re) => re.test(t.folded) || re.test(t.collapsed))) {
      mild.add(t.raw);
    }
  }

  const phrase = normalizedPhrase(text);
  for (const re of PHRASE_SEVERE) {
    const m = phrase.match(re);
    if (m) threat.add(m[0]);
  }

  return { profanity: [...severe], threat: [...threat], mild: [...mild] };
}

/**
 * Bir içeriğin tüm metinlerini (anket sorusu + şıklar, ilan başlığı + açıklaması) hem ayrı
 * ayrı hem birleştirilmiş olarak denetler: "seni" / "öldüreceğim" ya da "A" / "M" / "K" gibi
 * şıklara bölünmüş ifadeler yalnızca birleşik metinde yakalanır.
 */
export function checkWordlistAll(texts: string[]): WordlistResult {
  const results = (texts.length > 1 ? [...texts, texts.join(" ")] : texts).map(checkWordlist);
  const merge = (k: keyof WordlistResult) => [...new Set(results.flatMap((r) => r[k]))];
  return { profanity: merge("profanity"), threat: merge("threat"), mild: merge("mild") };
}
