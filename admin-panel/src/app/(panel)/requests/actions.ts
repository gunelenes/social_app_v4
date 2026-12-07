"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { setAccountRequestStatus, setPublicRequestStatus, type AccountRequestStatus } from "@/lib/data";

export async function togglePublicRequestAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "resolved" ? "resolved" : "open";
  if (id) await setPublicRequestStatus(id, status, admin.uid);
  revalidatePath("/requests");
}

const ACCOUNT_STATUSES: AccountRequestStatus[] = ["pending", "in_progress", "completed", "rejected"];

export async function updateAccountRequestAction(formData: FormData) {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as AccountRequestStatus;
  const note = String(formData.get("admin_note") ?? "").trim().slice(0, 500);
  if (!id || !ACCOUNT_STATUSES.includes(status)) return;
  await setAccountRequestStatus(id, status, note, admin.uid);
  revalidatePath("/requests");
}
