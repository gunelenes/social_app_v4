import { describe, expect, it } from "vitest";
import { tokenize } from "../src/moderation/normalize";
import { checkWordlist } from "../src/moderation/wordlist-tr";

const profanity = (t: string) => checkWordlist(t).profanity.length > 0;
const threat = (t: string) => checkWordlist(t).threat.length > 0;
const severe = (t: string) => profanity(t) || threat(t);
const mild = (t: string) => checkWordlist(t).mild.length > 0;

describe("normalize", () => {
  it("tek harfleri birleştirir ve leet karakterlerini çözer", () => {
    expect(tokenize("a.m.k").map((t) => t.folded)).toEqual(["amk"]);
    expect(tokenize("a m k").map((t) => t.folded)).toEqual(["amk"]);
    expect(tokenize("@ptal").map((t) => t.folded)).toEqual(["aptal"]);
    expect(tokenize("s1kt1r").map((t) => t.folded)).toEqual(["siktir"]);
  });

  it("tekrar eden harfleri teke indirir", () => {
    expect(tokenize("saaalak")[0].collapsed).toBe("salak");
  });

  it("ı harfini i'ye çevirmez", () => {
    expect(tokenize("Sıkıcı")[0].folded).toBe("sıkıcı");
  });

  it("sayıları leet olarak çözmez", () => {
    // Yalnızca rakamdan oluşan parçalar harfe çevrilmez ("100" → "ioo" olmaz), atlanır.
    expect(tokenize("100 kişi").map((t) => t.raw)).toEqual(["kişi"]);
  });
});

describe("kelime listesi: yakalanması gerekenler", () => {
  it.each([
    "of amk sınav çok zordu",
    "a.m.k",
    "A M K",
    "aq ya",
    "amkkk",
    "siktir git",
    "s.i.k.t.i.r",
    "s1kt1r",
    "siiiiktir",
    "hassiktir",
    "orospu çocuğu",
    "orosbu",
    "piç",
    "o.ç",
    "yavşak herif",
    "göt",
    "boktan bir gün",
  ])("küfür: %s", (text) => {
    expect(profanity(text)).toBe(true);
    expect(threat(text)).toBe(false);
  });

  it.each(["seni öldüreceğim", "hepinizi gebertcem"])("tehdit: %s", (text) => {
    expect(threat(text)).toBe(true);
  });
});

describe("kelime listesi: masum kelimeler geçmeli", () => {
  it.each([
    "sikke koleksiyonu",
    "şikayet etmek istiyorum",
    "sikayet",
    "ders çok sıkıcı",
    "canım sıktı",
    "trafik sıkışık",
    "ambalaj",
    "Amasya'ya gidiyoruz",
    "piçikato tekniği",
    "Amine hocanın dersi",
    "amin",
    "teşekkürler",
    "tasarım dersi",
    "gotik mimari",
    "boks maçı",
    "bokser",
    "pic atar mısın",
    "yaram acıyor",
    "İbn-i Sina",
    "yapay zeka",
    "100 kişi geldi",
  ])("%s", (text) => {
    expect(severe(text)).toBe(false);
  });
});

describe("kelime listesi: hafif liste", () => {
  it("hakaret ipuçlarını işaretler ama engellemez", () => {
    expect(mild("salak mısın")).toBe(true);
    expect(severe("salak mısın")).toBe(false);
    expect(mild("gerizekalı")).toBe(true);
  });
});
