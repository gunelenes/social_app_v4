import Link from "next/link";
import Avatar from "@/components/Avatar";
import { listAppeals, type AppealStatus, type AppealType } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { approveAppealAction, rejectAppealAction } from "./actions";

export const metadata = { title: "Engellenen İçerikler · Admin paneli" };

const ERRORS: Record<string, string> = {
  missing: "Bu kayıt artık yok (kullanıcı silmiş ya da başka bir admin karar vermiş olabilir).",
  already: "Bu kayıt için zaten karar verilmiş.",
  "parent-missing": "Yorumun yapıldığı gönderi silinmiş; yorum yayınlanamaz. Engeli koruyabilirsin.",
};

const COLLECTION_LABEL: Record<string, string> = {
  posts: "Akış",
  faculty_posts: "Fakültem",
  comments: "Yorum",
};

export default async function ModerationPage({ searchParams }: PageProps<"/moderation">) {
  const sp = await searchParams;
  const tab = sp.tab === "comments" ? "comments" : "posts";
  const status: AppealStatus = sp.status === "approved" ? "approved" : "pending";
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const type: AppealType = tab === "comments" ? "comment" : "post";
  const { counts, items } = await listAppeals({ type, status });

  const href = (next: { tab?: string; status?: string }) => {
    const p = new URLSearchParams();
    p.set("tab", next.tab ?? tab);
    const s = next.status ?? status;
    if (s === "approved") p.set("status", s);
    return `/moderation?${p.toString()}`;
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

  const Tab = ({ value, label, count }: { value: "posts" | "comments"; label: string; count: number }) => (
    <Link
      href={href({ tab: value, status: "pending" })}
      className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-semibold ${
        tab === value ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"
      }`}
    >
      {label}
      {count > 0 && (
        <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-semibold text-white">{count}</span>
      )}
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Engellenen İçerikler</h1>
        <p className="text-sm text-slate-500">
          AI moderasyonunun engellediği ve sahibinin &quot;Bize Bildir&quot; dediği içerikler.
        </p>
      </header>

      <div className="mt-5 flex border-b border-slate-200">
        <Tab value="posts" label="Gönderiler" count={counts.post} />
        <Tab value="comments" label="Yorumlar" count={counts.comment} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Pill active={status === "pending"} to={href({ status: "pending" })}>Bekleyen</Pill>
        <Pill active={status === "approved"} to={href({ status: "approved" })}>Yayınlananlar</Pill>
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p>
      )}

      <ul className="mt-5 space-y-3">
        {items.map((a) => {
          const name = a.user.username || a.user.email || "Silinmiş kullanıcı";
          return (
            <li key={a.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Link href={`/users/${a.userId}`} className="group flex items-center gap-3">
                  <Avatar url={a.user.photoUrl} name={name} size={40} />
                  <div>
                    <p className="font-semibold text-slate-900 group-hover:text-indigo-700">{name}</p>
                    <p className="text-xs text-slate-500">
                      {a.user.email}
                      {a.user.deleted && " (hesap silinmiş)"}
                    </p>
                  </div>
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {COLLECTION_LABEL[a.collection] ?? a.collection}
                    {a.faculty && ` · ${a.faculty}`}
                  </span>
                  {a.aiReason && (
                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                      {a.aiReason}
                    </span>
                  )}
                </div>
              </div>

              {/* İçerik */}
              <div className="mt-4 rounded-xl bg-slate-50 p-4">
                {a.text ? (
                  <p className="whitespace-pre-wrap text-sm text-slate-800">{a.text}</p>
                ) : (
                  <p className="text-sm italic text-slate-400">Metin yok</p>
                )}
                {a.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={a.imageUrl}
                    alt="Engellenen görsel"
                    className="mt-3 max-h-80 rounded-lg border border-slate-200 object-contain"
                  />
                )}
                {a.fileUrl && (
                  <a
                    href={a.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-block text-sm font-medium text-indigo-700 hover:underline"
                  >
                    📎 {a.fileName || "Ek dosya"}
                  </a>
                )}
                {a.type === "comment" && a.postId && (
                  <p className="mt-3 text-xs text-slate-500">Gönderi: {a.postId}</p>
                )}
              </div>

              {/* Sebep */}
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">AI engel sebebi</dt>
                  <dd className="text-slate-700">
                    {a.aiReason || "—"}
                    {a.aiReasons.length > 0 && (
                      <span className="block font-mono text-xs text-slate-400">{a.aiReasons.join(", ")}</span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">Kullanıcının açıklaması</dt>
                  <dd className="whitespace-pre-wrap text-slate-700">{a.userNote || "—"}</dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <p className="text-xs text-slate-500">
                  Bildirildi: {formatDate(a.createdAt, true)}
                  {a.reviewedAt && ` · Karar: ${formatDate(a.reviewedAt, true)}`}
                </p>
                {a.status === "pending" ? (
                  <div className="flex gap-2">
                    <form action={rejectAppealAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="tab" value={tab} />
                      <button className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50">
                        Engeli Koru
                      </button>
                    </form>
                    <form action={approveAppealAction}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="tab" value={tab} />
                      <button className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                        Onayla ve Yayınla
                      </button>
                    </form>
                  </div>
                ) : (
                  <span className="rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700">
                    ✓ Yayınlandı
                  </span>
                )}
              </div>
            </li>
          );
        })}
        {items.length === 0 && (
          <li className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
            {status === "pending" ? "Bekleyen bildirim yok." : "Henüz yayınlanan içerik yok."}
          </li>
        )}
      </ul>
    </div>
  );
}
