"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  ACCESS_SECTIONS,
  addDomain,
  addShareGroup,
  backfillEmailDomains,
  normalizeDomain,
  removeDomain,
  removeShareGroup,
  updateShareGroup,
  type AccessSection,
} from "@/lib/access";

// Her fonksiyon lib/access içinde requireAdmin() çağırır.

/** Mesajla birlikte aynı menü sekmesine döner. */
const back = (msg: string, tone: "ok" | "error" = "ok", tab?: string): never => {
  revalidatePath("/access");
  const params = new URLSearchParams({ msg, tone });
  if (tab) params.set("tab", tab);
  redirect(`/access?${params}`);
};

const sectionOf = (formData: FormData): AccessSection | undefined => {
  const s = String(formData.get("section") ?? "");
  return ACCESS_SECTIONS.some((x) => x.key === s) ? (s as AccessSection) : undefined;
};

/* ========== KAYIT UZANTILARI ========== */

export async function addDomainAction(formData: FormData) {
  const domain = normalizeDomain(String(formData.get("domain") ?? ""));
  const label = String(formData.get("label") ?? "").trim().slice(0, 120);
  if (!domain) back("Geçerli bir uzantı yaz (örn. ogr.deu.edu.tr).", "error");
  await addDomain(domain!, label);
  back(`@${domain} eklendi. Bu uzantıyla kayıt olunabilir.`);
}

export async function removeDomainAction(formData: FormData) {
  const domain = String(formData.get("domain") ?? "");
  await removeDomain(domain);
  back(`@${domain} listeden çıkarıldı. Yeni kayıtlar durdu; mevcut kullanıcılar etkilenmez.`);
}

/* ========== PAYLAŞIM AĞAÇLARI ========== */

export async function addShareGroupAction(formData: FormData) {
  const section = sectionOf(formData);
  if (!section) back("Bölüm seç.", "error");
  const domains = formData.getAll("domains").map(String);
  const label = String(formData.get("label") ?? "").trim().slice(0, 120);
  try {
    await addShareGroup(section!, domains, label);
  } catch (e) {
    back((e as Error).message, "error", section);
  }
  back("Ağaçlar birleştirildi. Seçilen kurumlar bu bölümü artık birlikte görüyor.", "ok", section);
}

export async function updateShareGroupAction(formData: FormData) {
  const section = sectionOf(formData);
  const id = String(formData.get("id") ?? "");
  const domains = formData.getAll("domains").map(String);
  const label = String(formData.get("label") ?? "").trim().slice(0, 120);
  let outcome;
  try {
    outcome = await updateShareGroup(id, { domains, label });
  } catch (e) {
    back((e as Error).message, "error", section);
  }
  if (outcome === "removed") back("Ağaçta tek kurum kaldığı için ağaç kaldırıldı.", "ok", section);
  if (outcome === "missing") back("Ağaç bulunamadı; başka bir admin silmiş olabilir.", "error", section);
  back("Ağaç güncellendi.", "ok", section);
}

export async function removeShareGroupAction(formData: FormData) {
  const section = sectionOf(formData);
  await removeShareGroup(String(formData.get("id") ?? ""));
  back("Ağaç kaldırıldı. Bu kurumlar bu bölümde yeniden yalnızca kendilerini görür.", "ok", section);
}

/* ========== BAKIM ========== */

export async function backfillAction() {
  const r = await backfillEmailDomains();
  back(
    `Tamamlandı: ${r.users} kullanıcı, ${r.posts} akış paylaşımı, ${r.facultyPosts} fakülte paylaşımı, ${r.listings} ilan güncellendi` +
      (r.skipped ? ` (${r.skipped} kaydın sahibi bulunamadı).` : "."),
    "ok",
    "maintenance"
  );
}
