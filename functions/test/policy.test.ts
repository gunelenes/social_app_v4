import { describe, expect, it } from "vitest";
import { storageRefFromUrl } from "../src/moderation/paths";
import {
  combine,
  decideImage,
  decideText,
  userMessage,
  type SafeSearchScores,
} from "../src/moderation/policy";

const scores = (over: Partial<SafeSearchScores>): SafeSearchScores => ({
  adult: "VERY_UNLIKELY",
  violence: "VERY_UNLIKELY",
  racy: "VERY_UNLIKELY",
  medical: "VERY_UNLIKELY",
  spoof: "VERY_UNLIKELY",
  ...over,
});

const noWords = { severe: [], mild: [] };

describe("görsel eşikleri", () => {
  it.each([
    [{ adult: "POSSIBLE" }, "allow"],
    [{ adult: "LIKELY" }, "review"],
    [{ adult: "VERY_LIKELY" }, "block"],
    [{ violence: "LIKELY" }, "review"],
    [{ violence: "VERY_LIKELY" }, "block"],
    [{ racy: "POSSIBLE" }, "allow"],
    [{ racy: "LIKELY" }, "review"],
    [{ racy: "VERY_LIKELY" }, "review"],
    [{ medical: "VERY_LIKELY" }, "allow"],
    [{ spoof: "VERY_LIKELY" }, "allow"],
  ] as const)("%o → %s", (over, expected) => {
    expect(decideImage(scores(over)).verdict).toBe(expected);
  });
});

describe("metin kararı", () => {
  it("kelime listesi isabeti engeller", () => {
    expect(decideText({ severe: ["amk"], mild: [] }, null).verdict).toBe("block");
  });

  it("Gemini severe + yüksek güven engeller", () => {
    const d = decideText(noWords, { severity: "severe", category: "hate", confidence: 0.9, reason: "" });
    expect(d.verdict).toBe("block");
  });

  it("Gemini severe + düşük güven incelemeye alır", () => {
    const d = decideText(noWords, { severity: "severe", category: "insult", confidence: 0.5, reason: "" });
    expect(d.verdict).toBe("review");
  });

  it("Gemini borderline incelemeye alır", () => {
    const d = decideText(noWords, { severity: "borderline", category: "insult", confidence: 0.8, reason: "" });
    expect(d.verdict).toBe("review");
  });

  it("Gemini yoksa yalnızca kelime listesi geçerlidir", () => {
    expect(decideText(noWords, null).verdict).toBe("allow");
  });
});

describe("birleştirme ve mesaj", () => {
  it("en sert sonuç geçerlidir", () => {
    const d = combine([
      { verdict: "allow", reasons: [] },
      { verdict: "review", reasons: ["image.racy=LIKELY"] },
      { verdict: "block", reasons: ["text.wordlist=severe"] },
    ]);
    expect(d.verdict).toBe("block");
    expect(userMessage(d)).toContain("yayınlanmadı");
    expect(userMessage(d)).toContain("küfür");
  });

  it("review mesajı incelemeden bahseder", () => {
    expect(userMessage({ verdict: "review", reasons: ["image.racy=LIKELY"] })).toContain("incelemeye");
  });
});

describe("download URL → storage path", () => {
  it("Firebase download URL'sini çözer", () => {
    const url =
      "https://firebasestorage.googleapis.com/v0/b/uni-social-4c698.firebasestorage.app/o/images%2Fabc%2F123_foto.jpg?alt=media&token=x";
    expect(storageRefFromUrl(url)).toEqual({
      bucket: "uni-social-4c698.firebasestorage.app",
      path: "images/abc/123_foto.jpg",
    });
  });

  it("gs:// adresini çözer", () => {
    expect(storageRefFromUrl("gs://b/listings/x/1")).toEqual({ bucket: "b", path: "listings/x/1" });
  });

  it("tanınmayan adreste null döner", () => {
    expect(storageRefFromUrl("https://example.com/a.jpg")).toBeNull();
    expect(storageRefFromUrl("")).toBeNull();
    expect(storageRefFromUrl(undefined)).toBeNull();
  });
});
