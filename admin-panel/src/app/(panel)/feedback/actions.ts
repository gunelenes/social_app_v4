"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { setFeedbackStatus } from "@/lib/data";

export async function toggleFeedbackStatus(formData: FormData) {
  // Server Action'lar doğrudan çağrılabilir; yetki burada da kontrol edilir.
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const next = formData.get("status") === "resolved" ? "resolved" : "open";
  if (!id) return;
  await setFeedbackStatus(id, next, admin.uid);
  revalidatePath("/feedback");
}
