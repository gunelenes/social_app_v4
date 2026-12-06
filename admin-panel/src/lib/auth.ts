import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminAuth } from "./firebaseAdmin";

export const SESSION_COOKIE = "__session";
export const SESSION_MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000; // 5 gün

export type Admin = { uid: string; email: string | null };

/** Oturum çerezini doğrular; admin değilse giriş sayfasına yönlendirir. */
export async function requireAdmin(): Promise<Admin> {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!cookie) redirect("/login");

  let decoded;
  try {
    // checkRevoked: şifre değişince / yetki kaldırılınca oturum hemen düşer.
    decoded = await adminAuth().verifySessionCookie(cookie, true);
  } catch {
    redirect("/login");
  }
  if (decoded.admin !== true) redirect("/login?error=not-admin");

  return { uid: decoded.uid, email: decoded.email ?? null };
}
