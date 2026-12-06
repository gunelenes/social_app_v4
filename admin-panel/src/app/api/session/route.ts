import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebaseAdmin";
import { SESSION_COOKIE, SESSION_MAX_AGE_MS } from "@/lib/auth";

/** Giriş: istemcinin Firebase ID token'ını doğrular, admin ise oturum çerezi verir. */
export async function POST(request: Request) {
  const { idToken } = (await request.json().catch(() => ({}))) as { idToken?: string };
  if (!idToken) return NextResponse.json({ error: "missing-token" }, { status: 400 });

  try {
    const decoded = await adminAuth().verifyIdToken(idToken, true);
    if (decoded.admin !== true) {
      return NextResponse.json({ error: "not-admin" }, { status: 403 });
    }
    // Yalnızca son 5 dakikada yapılmış girişler için çerez oluşturulur.
    if (Date.now() / 1000 - decoded.auth_time > 5 * 60) {
      return NextResponse.json({ error: "recent-login-required" }, { status: 401 });
    }

    const sessionCookie = await adminAuth().createSessionCookie(idToken, {
      expiresIn: SESSION_MAX_AGE_MS,
    });
    (await cookies()).set(SESSION_COOKIE, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_MS / 1000,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[session] giriş doğrulanamadı:", e);
    return NextResponse.json({ error: "invalid-token" }, { status: 401 });
  }
}

/** Çıkış */
export async function DELETE() {
  (await cookies()).delete(SESSION_COOKIE);
  return NextResponse.json({ ok: true });
}
