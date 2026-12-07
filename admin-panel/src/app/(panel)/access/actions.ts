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
  type AccessSection,
} from "@/lib/access";

// Her fonksiyon lib/access içinde requireAdmin() çağırır.

const back = (msg: string, tone: "ok" | "error" = "ok"): never => {
  revalidatePath("/access");
  redirect(`/access?${new URLSearchParams({ msg, tone })}`);
};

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

export async function addShareGroupAction(formData: FormData) {
  const section = String(formData.get("section") ?? "") as AccessSection;
  if (!ACCESS_SECTIONS.some((s) => s.key === section)) back("Bölüm seç.", "error");
  const domains = formData.getAll("domains").map(String);
  const label = String(formData.get("label") ?? "").trim().slice(0, 120);
  try {
    await addShareGroup(section, domains, label);
  } catch (e) {
    back((e as Error).message, "error");
  }
  back("Paylaşım grubu eklendi.");
}

export async function removeShareGroupAction(formData: FormData) {
  await removeShareGroup(String(formData.get("id") ?? ""));
  back("Paylaşım grubu kaldırıldı. Bu bölümde uzantılar yeniden yalnızca kendilerini görür.");
}

export async function backfillAction() {
  const r = await backfillEmailDomains();
  back(
    `Tamamlandı: ${r.users} kullanıcı, ${r.posts} akış paylaşımı, ${r.facultyPosts} fakülte paylaşımı, ${r.listings} ilan güncellendi` +
      (r.skipped ? ` (${r.skipped} kaydın sahibi bulunamadı).` : ".")
  );
}
