import Link from "next/link";
import Avatar from "@/components/Avatar";
import { listFeedback } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { toggleFeedbackStatus } from "./actions";

export const metadata = { title: "Öneri ve şikayetler · Admin paneli" };

const CATEGORIES: Record<string, string> = {
  app: "Uygulama / hata",
  content: "İçerik",
  user: "Kullanıcı",
  account: "Hesap",
  other: "Diğer",
};

export default async function FeedbackPage({ searchParams }: PageProps<"/feedback">) {
  const sp = await searchParams;
  const type = typeof sp.type === "string" ? sp.type : "";
  const status = typeof sp.status === "string" ? sp.status : "";
  const { counts, items } = await listFeedback({ type, status });

  const href = (next: { type?: string; status?: string }) => {
    const p = new URLSearchParams();
    const t = next.type ?? type;
    const s = next.status ?? status;
    if (t) p.set("type", t);
    if (s) p.set("status", s);
    const qs = p.toString();
    return qs ? `/feedback?${qs}` : "/feedback";
  };

  const Pill = ({ active, to, children }: { active: boolean; to: string; children: React.ReactNode }) => (
    <Link
      href={to}
      className={`rounded-full border px-3 py-1 text-sm ${
        active ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      {children}
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Öneri ve şikayetler</h1>
        <p className="text-sm text-slate-500">
          {counts.all} kayıt · {counts.open} açık
        </p>
      </header>

      {/* Filtreler tek satırda */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Pill active={!type} to={href({ type: "" })}>Tümü {counts.all}</Pill>
        <Pill active={type === "suggestion"} to={href({ type: "suggestion" })}>Öneri {counts.suggestion}</Pill>
        <Pill active={type === "complaint"} to={href({ type: "complaint" })}>Şikayet {counts.complaint}</Pill>
        <span className="mx-2 h-5 w-px bg-slate-300" />
        <Pill active={!status} to={href({ status: "" })}>Her durum</Pill>
        <Pill active={status === "open"} to={href({ status: "open" })}>Açık</Pill>
        <Pill active={status === "resolved"} to={href({ status: "resolved" })}>Çözüldü</Pill>
      </div>

      <ul className="mt-5 space-y-3">
        {items.map((f) => {
          const name = f.user?.username || f.email || "Silinmiş kullanıcı";
          const resolved = f.status === "resolved";
          return (
            <li
              key={f.id}
              className={`rounded-2xl border bg-white p-5 ${resolved ? "border-slate-200 opacity-70" : "border-slate-200"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Link href={`/users/${f.userId}`} className="group flex items-center gap-3">
                  <Avatar url={f.user?.photoUrl ?? null} name={name} size={40} />
                  <div>
                    <p className="font-semibold text-slate-900 group-hover:text-indigo-700">{name}</p>
                    <p className="text-xs text-slate-500">
                      {f.email}
                      {f.user?.faculty && ` · ${f.user.faculty}`}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      f.type === "complaint" ? "bg-red-50 text-red-700" : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {f.type === "complaint" ? "Şikayet" : "Öneri"}
                  </span>
                  {f.category && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      {CATEGORIES[f.category] ?? f.category}
                    </span>
                  )}
                </div>
              </div>

              <p className="mt-3 whitespace-pre-wrap text-sm text-slate-800">{f.message}</p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <p className="text-xs text-slate-500">
                  {formatDate(f.createdAt, true)}
                  {f.platform && ` · ${f.platform}`}
                  {f.appVersion && ` · v${f.appVersion}`}
                </p>
                <form action={toggleFeedbackStatus}>
                  <input type="hidden" name="id" value={f.id} />
                  <input type="hidden" name="status" value={resolved ? "open" : "resolved"} />
                  <button
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      resolved
                        ? "border border-slate-300 text-slate-600 hover:bg-slate-50"
                        : "bg-green-600 text-white hover:bg-green-700"
                    }`}
                  >
                    {resolved ? "✓ Çözüldü · yeniden aç" : "Çözüldü olarak işaretle"}
                  </button>
                </form>
              </div>
            </li>
          );
        })}
        {items.length === 0 && (
          <li className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
            Bu filtreye uyan kayıt yok.
          </li>
        )}
      </ul>
    </div>
  );
}
