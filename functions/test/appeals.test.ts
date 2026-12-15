import { describe, expect, it } from "vitest";
import {
  blockIdFor,
  buildAppealMessages,
  decisionOf,
  payloadFiles,
  payloadTexts,
  precheckAppealId,
  sanitizeDraft,
} from "../src/appeals";

describe("blockIdFor", () => {
  it("paylaşım ve yorum için kalıcı kimlik üretir", () => {
    expect(blockIdFor("posts", "p1")).toBe("posts_p1");
    expect(blockIdFor("faculty_posts", "p1")).toBe("faculty_posts_p1");
    expect(blockIdFor("comments", "p1", "c1")).toBe("comments_p1_c1");
  });
});

describe("precheckAppealId", () => {
  it("aynı kullanıcı + aynı içerik aynı kimliği verir (tek seferlik)", () => {
    const a = precheckAppealId("u1", "comments", "p1", ["selam"], []);
    expect(precheckAppealId("u1", "comments", "p1", ["selam"], [])).toBe(a);
    expect(precheckAppealId("u2", "comments", "p1", ["selam"], [])).not.toBe(a);
    expect(precheckAppealId("u1", "comments", "p2", ["selam"], [])).not.toBe(a);
    expect(precheckAppealId("u1", "comments", "p1", ["başka"], [])).not.toBe(a);
  });
});

describe("sanitizeDraft", () => {
  it("yorumda yalnızca metni alır", () => {
    expect(sanitizeDraft("comments", { text: "x", user_id: "baska", moderation: {} })).toEqual({
      text: "x",
    });
  });

  it("paylaşımda kimlik ve moderasyon alanlarını almaz, anket oylarını sıfırlar", () => {
    const out = sanitizeDraft("posts", {
      type: "poll",
      text: "soru",
      user_id: "baska",
      is_active: true,
      moderation: { override: true },
      poll_options: [{ text: "a", votes: 99 }, { text: "b" }],
    });
    expect(out.user_id).toBeUndefined();
    expect(out.moderation).toBeUndefined();
    expect(out.poll_options).toEqual([
      { id: "0", text: "a", votes: 0 },
      { id: "1", text: "b", votes: 0 },
    ]);
  });

  it("geçersiz taslakları reddeder", () => {
    expect(() => sanitizeDraft("comments", { text: "  " })).toThrow();
    expect(() => sanitizeDraft("posts", { type: "video", text: "x" })).toThrow();
    expect(() => sanitizeDraft("faculty_posts", { type: "note", text: "x" })).toThrow();
    expect(() => sanitizeDraft("posts", { type: "note", text: "x".repeat(5001) })).toThrow();
  });
});

describe("payloadTexts / payloadFiles", () => {
  it("metin + anket seçenekleri ve dosya adresleri", () => {
    const p = { text: "t", poll_options: [{ text: "a" }], image_url: "i", file_url: "" };
    expect(payloadTexts(p)).toEqual(["t", "a"]);
    expect(payloadFiles(p)).toEqual(["i"]);
  });
});

describe("decisionOf", () => {
  it("bekleyen itirazın onayı ve silinmesi karar sayılır", () => {
    expect(decisionOf({ status: "pending" }, { status: "approved" })).toBe("approved");
    expect(decisionOf({ status: "pending" }, undefined)).toBe("rejected");
  });
  it("diğer değişiklikler karar sayılmaz", () => {
    expect(decisionOf(undefined, { status: "pending" })).toBeNull();
    expect(decisionOf({ status: "approved" }, undefined)).toBeNull();
    expect(decisionOf({ status: "pending" }, { status: "pending" })).toBeNull();
  });
});

describe("buildAppealMessages", () => {
  const tokens = ["ExponentPushToken[a]", "gecersiz"];
  it("onayda gönderiyi açan bildirim üretir", () => {
    const m = buildAppealMessages(tokens, {
      decision: "approved",
      type: "comment",
      collection: "posts",
      postId: "p1",
    });
    expect(m).toHaveLength(1);
    expect(m[0].body).toContain("Yorumun");
    expect(m[0].data).toEqual({ type: "appeal", collection: "posts", postId: "p1" });
  });
  it("redde açılacak içerik yoktur", () => {
    const m = buildAppealMessages(tokens, {
      decision: "rejected",
      type: "post",
      collection: "posts",
      postId: "",
    });
    expect(m[0].data).toEqual({ type: "appeal" });
    expect(m[0].body).toContain("engel korundu");
  });
});
