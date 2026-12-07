"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { approveUserName } from "@/lib/data";

/** "İsim incelemede" işaretini kaldırır (ad soyad uygun bulundu). */
export async function approveNameAction(formData: FormData) {
  const admin = await requireAdmin();
  const uid = String(formData.get("uid") ?? "");
  if (!uid) return;
  await approveUserName(uid, admin.uid);
  revalidatePath(`/users/${uid}`);
  revalidatePath("/users");
}
