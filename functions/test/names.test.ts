import { describe, expect, it } from "vitest";
import {
  emailNameMatch,
  formatNamePart,
  handleBase,
  normalizeTr,
  validateName,
} from "../src/names";

describe("normalizeTr", () => {
  it("Türkçe harfleri sadeleştirir", () => {
    expect(normalizeTr("Çağrı Işıl Öğüt Şen İnce")).toBe("cagri isil ogut sen ince");
  });
});

describe("formatNamePart", () => {
  it("büyük/küçük harfi düzenler, boşlukları sadeleştirir", () => {
    expect(formatNamePart("  eNeS  ")).toBe("Enes");
    expect(formatNamePart("ali   can")).toBe("Ali Can");
    expect(formatNamePart("ışık")).toBe("Işık");
    expect(formatNamePart("iLKER")).toBe("İlker");
    expect(formatNamePart("ayşe-nur")).toBe("Ayşe-Nur");
  });
});

describe("validateName", () => {
  it("normal isimleri kabul eder", () => {
    expect(validateName("Enes", "Günel")).toBeNull();
    expect(validateName("Ahmet Can", "Yılmaz")).toBeNull();
    expect(validateName("Ayşe-Nur", "O'Brien")).toBeNull();
    expect(validateName("Resmiye", "Kaya")).toBeNull(); // "resmi" tam kelime değil
  });

  it("rakam, kısa, sembollü ve tekrarlı isimleri reddeder", () => {
    expect(validateName("2021123456", "Günel")).toMatch(/rakam/);
    expect(validateName("E", "Günel")).toMatch(/en az 2/);
    expect(validateName("Enes", "G")).toMatch(/en az 2/);
    expect(validateName("Enes!", "Günel")).toMatch(/yalnızca harf/);
    expect(validateName("aaaa", "Günel")).toMatch(/gerçek bir isim/);
    expect(validateName("Enes", "x".repeat(31))).toMatch(/en fazla 30/);
  });

  it("resmi hesap izlenimi veren kelimeleri reddeder", () => {
    expect(validateName("Admin", "Hesabı")).toMatch(/resmi/);
    expect(validateName("Rektör", "Bey")).toMatch(/resmi/);
    expect(validateName("Hops", "Destek")).toMatch(/resmi/);
  });
});

describe("handleBase", () => {
  it("ad soyaddan kullanıcı adı üretir", () => {
    expect(handleBase("Enes", "Günel")).toBe("enes.gunel");
    expect(handleBase("Ahmet Can", "Yılmaz")).toBe("ahmet.can.yilmaz");
    expect(handleBase("Ayşe-Nur", "O'Brien")).toBe("ayse.nur.o.brien");
  });

  it("aynı isimden her zaman aynı kullanıcı adı çıkar (rakam eklenmez)", () => {
    expect(handleBase("enes", "GÜNEL")).toBe(handleBase("Enes", "Günel"));
  });

  it("24 karakteri aşmaz, kelime sınırında keser", () => {
    const h = handleBase("Muhammed Mustafa Kemal", "Karadenizlioğlu");
    expect(h.length).toBeLessThanOrEqual(24);
    expect(h).toBe("muhammed.mustafa.kemal");
    expect(handleBase("A".repeat(30), "B".repeat(30)).length).toBeLessThanOrEqual(24);
  });
});

describe("emailNameMatch", () => {
  it("okul numarasıyla başlayan e-postada karşılaştırma yapmaz", () => {
    expect(emailNameMatch("2021123456", "Enes", "Günel")).toBe("unknown");
    expect(emailNameMatch("o2021123456", "Enes", "Günel")).toBe("unknown");
  });

  it("ad.soyad ve baş harf biçimlerini eşleşme sayar", () => {
    expect(emailNameMatch("enes.gunel", "Enes", "Günel")).toBe("match");
    expect(emailNameMatch("enesgunel97", "Enes", "Günel")).toBe("match");
    expect(emailNameMatch("egunel", "Enes", "Günel")).toBe("match");
    expect(emailNameMatch("enesg", "Enes", "Günel")).toBe("match");
    expect(emailNameMatch("cagri.isik", "Çağrı", "Işık")).toBe("match");
  });

  it("farklı isimde uyuşmazlık döner", () => {
    expect(emailNameMatch("mehmet.kaya", "Enes", "Günel")).toBe("mismatch");
  });
});
