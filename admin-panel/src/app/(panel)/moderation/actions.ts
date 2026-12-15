"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { approveAppeal, rejectAppeal, type AppealResult } from "@/lib/data";

const back = (tab: string, result: AppealResult) => {
  revalidatePath("/moderation");
  revalidatePath("/", "layout"); // menüdeki bekleyen sayısı
  const t = tab === "comments" ? "comments" : "posts";
  redirect(result === "ok" ? `/moderation?tab=${t}` : `/moderation?tab=${t}&error=${result}`);
};

export async function approveAppealAction(formData: FormData) {
  // Server Action'lar doğrudan çağrılabilir; yetki burada da kontrol edilir.
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const tab = String(formData.get("tab") ?? "");
  if (!id) return;
  back(tab, await approveAppeal(id, admin.uid));
}

export async function rejectAppealAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const tab = String(formData.get("tab") ?? "");
  if (!id) return;
  back(tab, await rejectAppeal(id));
}
