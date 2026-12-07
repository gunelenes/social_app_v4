import { describe, expect, it } from "vitest";
import {
  buildMessages,
  deadTokens,
  isExpoToken,
  pickReceiver,
  truncate,
} from "../src/notifications";

describe("pickReceiver", () => {
  it("gönderen olmayan kullanıcıyı döner", () => {
    expect(pickReceiver(["a", "b"], "a")).toBe("b");
    expect(pickReceiver(["a", "b"], "b")).toBe("a");
  });
  it("gönderen sohbette değilse veya veri bozuksa null", () => {
    expect(pickReceiver(["a", "b"], "c")).toBeNull();
    expect(pickReceiver(["a"], "a")).toBeNull();
    expect(pickReceiver(["a", "a"], "a")).toBeNull();
    expect(pickReceiver(undefined, "a")).toBeNull();
    expect(pickReceiver(["a", "b"], "")).toBeNull();
  });
});

describe("truncate", () => {
  it("kısa metni olduğu gibi bırakır, boşlukları sadeleştirir", () => {
    expect(truncate("  selam\n\nnasılsın  ")).toBe("selam nasılsın");
  });
  it("uzun metni keser", () => {
    const out = truncate("x".repeat(300));
    expect(out.length).toBe(100);
    expect(out.endsWith("…")).toBe(true);
  });
});

describe("buildMessages", () => {
  const p = { chatId: "a_b", senderId: "a", senderName: "ali", text: "merhaba" };

  it("geçersiz token'ları atar ve dm verisini ekler", () => {
    const msgs = buildMessages(["ExpoPushToken[x]", "junk", ""], p);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatchObject({
      to: "ExpoPushToken[x]",
      title: "ali",
      body: "merhaba",
      channelId: "messages",
      data: { type: "dm", chatId: "a_b", otherUserId: "a", otherUsername: "ali" },
    });
  });

  it("boş metinde varsayılan gövde kullanır", () => {
    expect(buildMessages(["ExpoPushToken[x]"], { ...p, text: "  " })[0].body).toBe("Yeni mesaj");
  });
});

describe("isExpoToken", () => {
  it("Expo token biçimini tanır", () => {
    expect(isExpoToken("ExpoPushToken[abc]")).toBe(true);
    expect(isExpoToken("ExponentPushToken[abc]")).toBe(true);
    expect(isExpoToken("fcm-token")).toBe(false);
    expect(isExpoToken(42)).toBe(false);
  });
});

describe("deadTokens", () => {
  it("yalnızca DeviceNotRegistered hatalı token'ları döner", () => {
    const msgs = buildMessages(["ExpoPushToken[1]", "ExpoPushToken[2]", "ExpoPushToken[3]"], {
      chatId: "c",
      senderId: "s",
      senderName: "n",
      text: "t",
    });
    const tickets = [
      { status: "ok" as const },
      { status: "error" as const, details: { error: "DeviceNotRegistered" } },
      { status: "error" as const, details: { error: "MessageRateExceeded" } },
    ];
    expect(deadTokens(msgs, tickets)).toEqual(["ExpoPushToken[2]"]);
  });
});
