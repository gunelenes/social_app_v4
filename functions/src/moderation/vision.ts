import { ImageAnnotatorClient } from "@google-cloud/vision";
import { LIKELIHOODS, type Likelihood, type SafeSearchScores } from "./policy.js";

let client: ImageAnnotatorClient | null = null;
const getClient = () => (client ??= new ImageAnnotatorClient());

const toLikelihood = (v: unknown): Likelihood => {
  if (typeof v === "number") return LIKELIHOODS[v] ?? "UNKNOWN";
  if (typeof v === "string" && (LIKELIHOODS as readonly string[]).includes(v)) {
    return v as Likelihood;
  }
  return "UNKNOWN";
};

/** Cloud Vision SafeSearch. Hata durumunda exception fırlatır. */
export async function safeSearch(bucket: string, path: string): Promise<SafeSearchScores> {
  const [result] = await getClient().safeSearchDetection(`gs://${bucket}/${path}`);
  if (result.error?.message) {
    throw Object.assign(new Error(result.error.message), { code: "vision-error" });
  }
  const a = result.safeSearchAnnotation;
  if (!a) throw Object.assign(new Error("SafeSearch sonucu boş"), { code: "vision-empty" });
  return {
    adult: toLikelihood(a.adult),
    violence: toLikelihood(a.violence),
    racy: toLikelihood(a.racy),
    medical: toLikelihood(a.medical),
    spoof: toLikelihood(a.spoof),
  };
}
