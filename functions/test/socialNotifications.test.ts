import { describe, expect, it } from "vitest";
import {
  COMMENT_WINDOW_MS,
  GLOBAL_MAX,
  GLOBAL_WINDOW_MS,
  POLL_WINDOW_MS,
  becameVisible,
  buildSocialMessages,
  decideGlobal,
  decideKey,
  isVisibleComment,
  newVoterIds,
  wantsNotification,
} from "../src/socialNotifications";

describe("yorum görünürlüğü", () => {
  it("allowed / approved görünür; pending, eski sensitive ve kararsız değil", () => {
    expect(isVisibleComment({ moderation: { status: "allowed" } })).toBe(true);
    expect(isVisibleComment({ moderation: { status: "sensitive" } })).toBe(false);
    expect(isVisibleComment({ moderation: { status: "approved" } })).toBe(true);
    expect(isVisibleComment({ moderation: { status: "pending" } })).toBe(false);
    expect(isVisibleComment({ text: "selam" })).toBe(false);
    expect(isVisibleComment(undefined)).toBe(false);
  });

  it("yalnızca görünmezden görünüre geçişte true", () => {
    const none = { text: "x" };
    const allowed = { text: "x", moderation: { status: "allowed" } };
    const pending = { text: "x", moderation: { status: "pending" } };
    const approved = { text: "x", moderation: { status: "approved" } };
    expect(becameVisible(undefined, none)).toBe(false); // henüz denetlenmedi
    expect(becameVisible(none, allowed)).toBe(true); // ilk karar
    expect(becameVisible(pending, approved)).toBe(true); // admin onayı
    expect(becameVisible(allowed, allowed)).toBe(false); // tekrar yok
    expect(becameVisible(allowed, approved)).toBe(false);
    expect(becameVisible(none, pending)).toBe(false);
  });
});

describe("newVoterIds", () => {
  it("yeni eklenen oy verenleri döner, oy değiştirmeyi saymaz", () => {
    const before = [{ user_id: "a", option_id: "0" }];
    expect(newVoterIds(before, [{ user_id: "a", option_id: "1" }])).toEqual([]);
    expect(newVoterIds(before, [...before, { user_id: "b", option_id: "0" }])).toEqual(["b"]);
    expect(newVoterIds(undefined, [{ user_id: "c" }])).toEqual(["c"]);
    expect(newVoterIds(before, "bozuk")).toEqual([]);
  });
});

describe("wantsNotification", () => {
  it("alan yoksa açık, false ise kapalı", () => {
    expect(wantsNotification(undefined, "comment")).toBe(true);
    expect(wantsNotification({ comments: false }, "comment")).toBe(false);
    expect(wantsNotification({ comments: false }, "poll_vote")).toBe(true);
    expect(wantsNotification({ polls: false }, "poll_vote")).toBe(false);
  });
});

describe("decideKey", () => {
  const now = 1_000_000_000;
  it("ilk etkileşim hemen gönderilir", () => {
    expect(decideKey(undefined, now, POLL_WINDOW_MS)).toEqual({ send: true, count: 1 });
  });
  it("pencere içinde birikir, pencere dolunca özet sayısıyla gönderilir", () => {
    const sent = { last_sent_ms: now, pending: 0 };
    expect(decideKey(sent, now + 1000, POLL_WINDOW_MS)).toEqual({ send: false, count: 1 });
    const waiting = { last_sent_ms: now, pending: 11 };
    expect(decideKey(waiting, now + POLL_WINDOW_MS, POLL_WINDOW_MS)).toEqual({ send: true, count: 12 });
  });
  it("yorumda 10 dakika sınırı", () => {
    const sent = { last_sent_ms: now, pending: 0 };
    expect(decideKey(sent, now + COMMENT_WINDOW_MS - 1, COMMENT_WINDOW_MS).send).toBe(false);
    expect(decideKey(sent, now + COMMENT_WINDOW_MS, COMMENT_WINDOW_MS).send).toBe(true);
  });
});

describe("decideGlobal", () => {
  const now = 2_000_000_000;
  it("saatte en fazla GLOBAL_MAX bildirim", () => {
    expect(decideGlobal(undefined, now)).toEqual({ allow: true, windowStart: now, count: 0 });
    expect(decideGlobal({ window_start_ms: now, count: GLOBAL_MAX - 1 }, now + 10).allow).toBe(true);
    expect(decideGlobal({ window_start_ms: now, count: GLOBAL_MAX }, now + 10).allow).toBe(false);
  });
  it("saat dolunca sayaç sıfırlanır", () => {
    const d = decideGlobal({ window_start_ms: now, count: GLOBAL_MAX }, now + GLOBAL_WINDOW_MS);
    expect(d).toEqual({ allow: true, windowStart: now + GLOBAL_WINDOW_MS, count: 0 });
  });
});

describe("buildSocialMessages", () => {
  const base = { collection: "posts" as const, postId: "p1", actorName: "ali" };

  it("yorum metnini kısaltır, geçersiz token'ları atar, gönderi verisini ekler", () => {
    const msgs = buildSocialMessages(["ExpoPushToken[x]", "junk"], {
      ...base,
      kind: "comment",
      text: "harika  paylaşım",
    });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toBe("@ali gönderine yorum yaptı: harika paylaşım");
    expect(msgs[0].channelId).toBe("social");
    expect(msgs[0].data).toEqual({ type: "comment", collection: "posts", postId: "p1" });
  });

  it("hassas yorumda metni göstermez", () => {
    const [m] = buildSocialMessages(["ExpoPushToken[x]"], {
      ...base,
      kind: "comment",
      text: "gizli",
      hideText: true,
    });
    expect(m.body).toBe("@ali gönderine yorum yaptı");
  });

  it("anket özeti", () => {
    const [one] = buildSocialMessages(["ExpoPushToken[x]"], { ...base, kind: "poll_vote", count: 1 });
    expect(one.body).toBe("@ali anketine oy verdi");
    const [many] = buildSocialMessages(["ExpoPushToken[x]"], { ...base, kind: "poll_vote", count: 5 });
    expect(many.body).toBe("@ali ve 4 kişi daha anketine oy verdi");
  });
});
