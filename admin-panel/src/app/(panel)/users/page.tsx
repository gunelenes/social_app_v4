import Link from "next/link";
import Avatar from "@/components/Avatar";
import { Suspense } from "react";
import { listUsers } from "@/lib/data";
import { formatDate } from "@/lib/format";
import UserFilters from "./UserFilters";

export const metadata = { title: "Kullanıcılar · Admin paneli" };

const PAGE_SIZE = 50;

export default async function UsersPage({ searchParams }: PageProps<"/users">) {
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const filters = { q: str(sp.q), domain: str(sp.domain), faculty: str(sp.faculty), status: str(sp.status) };
  const q = filters.q;
  const page = Math.max(1, Number(sp.page) || 1);
  const { total, overall, rows, facets, authAvailable } = await listUsers({ ...filters, page, pageSize: PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageHref = (p: number) => {
    const next = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    next.set("page", String(p));
    return `/users?${next}`;
  };

  return (
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Kullanıcılar</h1>
          <p className="text-sm text-slate-500">
            {total === overall ? `${total} kullanıcı` : `${total} / ${overall} kullanıcı`}
            {q && ` · "${q}" araması`}
          </p>
        </div>
        <form className="flex gap-2" action="/users">
          {(["domain", "faculty", "status"] as const).map(
            (k) => filters[k] && <input key={k} type="hidden" name={k} value={filters[k]} />
          )}
          <input
            name="q"
            defaultValue={q}
            placeholder="Kullanıcı adı, e-posta, fakülte…"
            className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          />
          <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Ara
          </button>
        </form>
      </header>

      <Suspense>
        <UserFilters facets={facets} authAvailable={authAvailable} />
      </Suspense>

      <div className="mt-5 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3">Kullanıcı</th>
              <th className="px-4 py-3">E-posta</th>
              <th className="px-4 py-3">Üniversite</th>
              <th className="px-4 py-3">Fakülte</th>
              <th className="px-4 py-3">Kayıt</th>
              <th className="px-4 py-3">Son giriş</th>
              <th className="px-4 py-3">Durum</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.uid} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link href={`/users/${u.uid}`} className="flex items-center gap-3 font-medium text-slate-900 hover:text-indigo-700">
                    <Avatar url={u.photoUrl} name={u.username} size={32} />
                    <span>
                      {u.fullName || u.username || <span className="text-slate-400">(adsız)</span>}
                      {u.fullName && <span className="block text-xs font-normal text-slate-500">@{u.username}</span>}
                      {u.nameReview === "pending" && (
                        <span className="mt-0.5 block text-xs font-semibold text-amber-700">İsim incelemede</span>
                      )}
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3 text-slate-600">{u.email}</td>
                <td className="px-4 py-3 text-slate-600">{u.university || (u.domain ? `@${u.domain}` : "—")}</td>
                <td className="px-4 py-3 text-slate-600">{u.faculty || "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(u.createdAt)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(u.lastSignIn)}</td>
                <td className="px-4 py-3">
                  {u.status === "deleted" ? (
                    <Badge tone="gray">Hesap silinmiş</Badge>
                  ) : u.status === "disabled" ? (
                    <Badge tone="red">Devre dışı</Badge>
                  ) : u.status === "verified" ? (
                    <Badge tone="green">Onaylanmış</Badge>
                  ) : u.status === "unverified" ? (
                    <Badge tone="amber">Onaylanmamış</Badge>
                  ) : (
                    <Badge tone="gray">Bilinmiyor</Badge>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  Bu filtrelere uyan kullanıcı yok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-slate-500">
            Sayfa {page} / {pages}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link href={pageHref(page - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50">
                ← Önceki
              </Link>
            )}
            {page < pages && (
              <Link href={pageHref(page + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50">
                Sonraki →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Badge({ tone, children }: { tone: "green" | "amber" | "red" | "gray"; children: React.ReactNode }) {
  const cls = {
    green: "bg-green-50 text-green-700",
    amber: "bg-amber-50 text-amber-700",
    red: "bg-red-50 text-red-700",
    gray: "bg-slate-100 text-slate-600",
  }[tone];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{children}</span>;
}
