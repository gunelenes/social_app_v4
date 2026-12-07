"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

type Facet = { value: string; label: string; count: number };

const STATUS_TONE: Record<string, string> = {
  verified: "bg-green-500",
  unverified: "bg-amber-500",
  disabled: "bg-red-500",
  deleted: "bg-slate-400",
};

/** Üniversite, fakülte ve onay durumu filtreleri. Her değişiklik URL'ye yazılır, sayfa 1'e döner. */
export default function UserFilters({
  facets,
  authAvailable,
}: {
  facets: { domain: Facet[]; faculty: Facet[]; status: Facet[] };
  authAvailable: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const current = {
    domain: params.get("domain") ?? "",
    faculty: params.get("faculty") ?? "",
    status: params.get("status") ?? "",
  };
  const active = Object.values(current).some(Boolean) || !!params.get("q");

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    startTransition(() => router.push(`${pathname}?${next}`));
  };

  const select =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  // Seçili değer başka filtreler yüzünden listede yoksa yine de görünsün.
  const withCurrent = (list: Facet[], value: string, fallback: string) =>
    value && !list.some((f) => f.value === value) ? [{ value, label: fallback, count: 0 }, ...list] : list;

  return (
    <div className={`mt-5 rounded-2xl border border-slate-200 bg-white p-4 transition-opacity ${pending ? "opacity-60" : ""}`}>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-xs font-medium text-slate-500">
          Üniversite
          <select className={`${select} mt-1`} value={current.domain} onChange={(e) => set("domain", e.target.value)}>
            <option value="">Tüm üniversiteler</option>
            {withCurrent(facets.domain, current.domain, `@${current.domain}`).map((f) => (
              <option key={f.value} value={f.value}>
                {f.label} · {f.count}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-500">
          Fakülte
          <select className={`${select} mt-1`} value={current.faculty} onChange={(e) => set("faculty", e.target.value)}>
            <option value="">Tüm fakülteler</option>
            {withCurrent(facets.faculty, current.faculty, current.faculty).map((f) => (
              <option key={f.value} value={f.value}>
                {f.label} · {f.count}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs font-medium text-slate-500">Durum</span>
        <Chip on={!current.status} onClick={() => set("status", "")}>
          Tümü
        </Chip>
        {facets.status.map((s) => (
          <Chip key={s.value} on={current.status === s.value} onClick={() => set("status", current.status === s.value ? "" : s.value)} disabled={!authAvailable}>
            <span className={`h-2 w-2 rounded-full ${STATUS_TONE[s.value]}`} />
            {s.label}
            <span className="tabular-nums opacity-70">{s.count}</span>
          </Chip>
        ))}
        {active && (
          <button
            onClick={() => startTransition(() => router.push(pathname))}
            className="ml-auto text-xs font-semibold text-slate-500 hover:text-indigo-700"
          >
            Filtreleri temizle
          </button>
        )}
      </div>
      {!authAvailable && (
        <p className="mt-2 text-xs text-amber-700">Firebase Auth bilgisi alınamadı; durum filtresi şu an kullanılamıyor.</p>
      )}
    </div>
  );
}

function Chip({
  on,
  onClick,
  disabled,
  children,
}: {
  on: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm disabled:opacity-40 ${
        on ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      {children}
    </button>
  );
}
