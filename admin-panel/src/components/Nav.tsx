"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  { href: "/", label: "Genel bakış" },
  { href: "/users", label: "Kullanıcılar" },
  { href: "/feedback", label: "Öneri ve şikayetler" },
  { href: "/moderation", label: "Engellenen İçerikler" },
  { href: "/requests", label: "Talepler" },
  { href: "/access", label: "Mail uzantıları" },
];

export default function Nav({
  email,
  badges,
}: {
  email: string | null;
  /** Bağlantı → açık kayıt sayısı */
  badges: Record<string, number>;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const logout = async () => {
    await fetch("/api/session", { method: "DELETE" });
    router.replace("/login");
    router.refresh();
  };

  return (
    <aside className="flex w-full flex-col border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-60 md:border-b-0 md:border-r">
      <div className="px-5 py-5">
        <p className="text-lg font-bold text-slate-900">Admin paneli</p>
        <p className="truncate text-xs text-slate-500">{email}</p>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
        {LINKS.map((l) => {
          const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`flex items-center justify-between whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
                active ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {l.label}
              {(badges[l.href] ?? 0) > 0 && (
                <span className="ml-2 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {badges[l.href]}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden p-3 md:block">
        <button
          onClick={logout}
          className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-50"
        >
          Çıkış yap
        </button>
      </div>
    </aside>
  );
}
