import { describe, expect, it } from "vitest";
import { commentCountDelta, isOwnedFile } from "../src/postCleanup";

describe("commentCountDelta", () => {
  it("oluşturma +1, silme -1, güncelleme 0", () => {
    expect(commentCountDelta(false, true)).toBe(1);
    expect(commentCountDelta(true, false)).toBe(-1);
    expect(commentCountDelta(true, true)).toBe(0);
    expect(commentCountDelta(false, false)).toBe(0);
  });
});

describe("isOwnedFile", () => {
  const bucket = "proj.appspot.com";
  const ref = (path: string, b = bucket) => ({ bucket: b, path });

  it("sahibinin kendi klasöründeki dosyayı kabul eder", () => {
    expect(isOwnedFile(ref("images/u1/a.jpg"), "posts", "u1", bucket)).toBe(true);
    expect(isOwnedFile(ref("files/u1/a.pdf"), "posts", "u1", bucket)).toBe(true);
    expect(isOwnedFile(ref("faculty_images/u1/a.jpg"), "faculty_posts", "u1", bucket)).toBe(true);
    expect(isOwnedFile(ref("faculty_files/u1/a.pdf"), "faculty_posts", "u1", bucket)).toBe(true);
  });

  it("başkasının dosyasını, yanlış klasörü, başka bucket'ı ve bozuk yolu reddeder", () => {
    expect(isOwnedFile(ref("images/u2/a.jpg"), "posts", "u1", bucket)).toBe(false);
    expect(isOwnedFile(ref("images/u10/a.jpg"), "posts", "u1", bucket)).toBe(false);
    expect(isOwnedFile(ref("listings/a.jpg"), "posts", "u1", bucket)).toBe(false);
    expect(isOwnedFile(ref("faculty_images/u1/a.jpg"), "posts", "u1", bucket)).toBe(false);
    expect(isOwnedFile(ref("images/u1/a.jpg", "baska"), "posts", "u1", bucket)).toBe(false);
    expect(isOwnedFile(ref("images/u1/../u2/a.jpg"), "posts", "u1", bucket)).toBe(false);
    expect(isOwnedFile(ref("images/u1/a.jpg"), "posts", "", bucket)).toBe(false);
    expect(isOwnedFile(null, "posts", "u1", bucket)).toBe(false);
  });
});
