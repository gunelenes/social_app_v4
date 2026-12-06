"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { clientAuth } from "@/lib/firebaseClient";

const ERRORS: Record<string, string> = {
  "not-admin": "Bu hesabın admin yetkisi yok.",
  "invalid-token": "Oturum doğrulanamadı, tekrar dene.",
  "recent-login-required": "Oturum süresi doldu, tekrar giriş yap.",
  "auth/invalid-credential": "E-posta veya şifre hatalı.",
  "auth/too-many-requests": "Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.",
  "auth/network-request-failed": "Sunucuya ulaşılamadı.",
};

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("error") ? ERRORS[params.get("error")!] ?? null : null
  );

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const cred = await signInWithEmailAndPassword(clientAuth, email.trim(), password);
      const idToken = await cred.user.getIdToken(true);
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      // Oturum artık sunucu çerezinde; tarayıcıdaki Firebase oturumu gerekmez.
      await signOut(clientAuth);
      if (!res.ok) {
        const { error: code } = await res.json().catch(() => ({ error: "invalid-token" }));
        setError(ERRORS[code] ?? "Giriş yapılamadı.");
        return;
      }
      router.replace("/");
      router.refresh();
    } catch (err: any) {
      setError(ERRORS[err?.code] ?? `Giriş yapılamadı (${err?.code ?? "bilinmeyen hata"}).`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
      >
        <h1 className="text-xl font-bold text-slate-900">Admin paneli</h1>
        <p className="mt-1 text-sm text-slate-500">Admin yetkili Firebase hesabınla giriş yap.</p>

        <label className="mt-6 block text-sm font-semibold text-slate-700" htmlFor="email">
          E-posta
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />

        <label className="mt-4 block text-sm font-semibold text-slate-700" htmlFor="password">
          Şifre
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />

        {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="mt-6 w-full rounded-lg bg-indigo-600 py-2.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {loading ? "Giriş yapılıyor…" : "Giriş yap"}
        </button>
      </form>
    </main>
  );
}
