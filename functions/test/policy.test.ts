import { describe, expect, it } from "vitest";
import { storageRefFromUrl } from "../src/moderation/paths";
import {
  combine,
  decideImage,
  decideText,
  shortReason,
  stricter,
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

const noWords = { profanity: [], threat: [], mild: [] };

describe("görsel eşikleri", () => {
  it.each([
    [{ adult: "POSSIBLE" }, "allow"],
    [{ adult: "LIKELY" }, "block"],
    [{ adult: "VERY_LIKELY" }, "block"],
    [{ violence: "POSSIBLE" }, "allow"],
    [{ violence: "LIKELY" }, "block"],
    [{ violence: "VERY_LIKELY" }, "block"],
    [{ racy: "POSSIBLE" }, "allow"],
    [{ racy: "LIKELY" }, "sensitive"],
    [{ racy: "VERY_LIKELY" }, "sensitive"],
    [{ medical: "VERY_LIKELY" }, "allow"],
    [{ spoof: "VERY_LIKELY" }, "allow"],
  ] as const)("%o → %s", (over, expected) => {
    expect(decideImage(scores(over)).verdict).toBe(expected);
  });
});

describe("metin kararı", () => {
  it("kelime listesindeki küfür hassas olarak işaretlenir, engellenmez", () => {
    expect(decideText({ profanity: ["amk"], threat: [], mild: [] }, null).verdict).toBe("sensitive");
  });

  it("kelime listesindeki tehdit kalıbı engeller", () => {
    expect(decideText({ profanity: [], threat: ["oldurecegim"], mild: [] }, null).verdict).toBe("block");
  });

  it("küfürlü metinde Gemini ağır bir unsur bulursa engellenir", () => {
    const d = decideText(
      { profanity: ["amk"], threat: [], mild: [] },
      { severity: "severe", category: "hate", confidence: 0.9, reason: "" }
    );
    expect(d.verdict).toBe("block");
  });

  it("Gemini severe + yüksek güven engeller", () => {
    const d = decideText(noWords, { severity: "severe", category: "hate", confidence: 0.9, reason: "" });
    expect(d.verdict).toBe("block");
  });

  it("Gemini severe + düşük güven incelemeye alır", () => {
    const d = decideText(noWords, { severity: "severe", category: "insult", confidence: 0.5, reason: "" });
    expect(d.verdict).toBe("review");
  });

  it("Gemini sensitive hassas olarak işaretler", () => {
    const d = decideText(noWords, { severity: "sensitive", category: "alcohol_tobacco", confidence: 0.8, reason: "" });
    expect(d.verdict).toBe("sensitive");
    expect(shortReason(d)).toBe("alkol/tütün");
  });

  it.each(["drugs", "weapons", "sexual_abuse", "threat", "violence"] as const)(
    "Gemini severe:%s engeller",
    (category) => {
      const d = decideText(noWords, { severity: "severe", category, confidence: 0.9, reason: "" });
      expect(d.verdict).toBe("block");
    }
  );

  it("yorumda kelime listesindeki küfür doğrudan engellenir", () => {
    const d = decideText({ profanity: ["amk"], threat: [], mild: [] }, null, "comment");
    expect(d.verdict).toBe("block");
    expect(shortReason(d)).toBe("küfür/argo");
    expect(userMessage(d)).toContain("yayınlanmadı");
  });

  it("yorumda Gemini sensitive:profanity (argo) engellenir", () => {
    const d = decideText(
      noWords,
      { severity: "sensitive", category: "profanity", confidence: 0.8, reason: "" },
      "comment"
    );
    expect(d.verdict).toBe("block");
  });

  it("yorumda küfür dışındaki hassas içerik perdeli kalır", () => {
    const d = decideText(
      noWords,
      { severity: "sensitive", category: "alcohol_tobacco", confidence: 0.8, reason: "" },
      "comment"
    );
    expect(d.verdict).toBe("sensitive");
  });

  it.each(["post", "listing", "profile"] as const)("%s yüzeyinde küfür hassas kalır", (surface) => {
    expect(decideText({ profanity: ["amk"], threat: [], mild: [] }, null, surface).verdict).toBe(
      "sensitive"
    );
    const d = decideText(
      noWords,
      { severity: "sensitive", category: "profanity", confidence: 0.8, reason: "" },
      surface
    );
    expect(d.verdict).toBe("sensitive");
  });

  it("Gemini yoksa yalnızca kelime listesi geçerlidir", () => {
    expect(decideText(noWords, null).verdict).toBe("allow");
  });
});

describe("birleştirme ve mesaj", () => {
  it("sıralama: allow < sensitive < review < block", () => {
    expect(stricter("allow", "sensitive")).toBe("sensitive");
    expect(stricter("sensitive", "review")).toBe("review");
    expect(stricter("review", "block")).toBe("block");
    expect(stricter("sensitive", "allow")).toBe("sensitive");
  });

  it("taranamayan görsel hassas metni incelemeye çeker", () => {
    const d = combine([
      { verdict: "sensitive", reasons: ["text.wordlist=profanity"] },
      { verdict: "review", reasons: ["image.error=vision"] },
    ]);
    expect(d.verdict).toBe("review");
  });

  it("sensitive mesajı perdeden bahseder", () => {
    const d = { verdict: "sensitive" as const, reasons: ["text.wordlist=profanity"] };
    expect(userMessage(d)).toContain("hassas");
    expect(shortReason(d)).toBe("küfür/argo");
  });

  it("allow için kısa sebep boştur", () => {
    expect(shortReason({ verdict: "allow", reasons: [] })).toBe("");
  });

  it("en sert sonuç geçerlidir", () => {
    const d = combine([
      { verdict: "allow", reasons: [] },
      { verdict: "review", reasons: ["image.racy=LIKELY"] },
      { verdict: "block", reasons: ["text.wordlist=threat"] },
    ]);
    expect(d.verdict).toBe("block");
    expect(userMessage(d)).toContain("yayınlanmadı");
    expect(userMessage(d)).toContain("tehdit");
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
