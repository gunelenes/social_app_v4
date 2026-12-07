import Link from "next/link";
import { listAccountRequests, listPublicRequests } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { togglePublicRequestAction, updateAccountRequestAction } from "./actions";

export const metadata = { title: "Talepler · Admin paneli" };

const PUBLIC_TYPES: Record<string, string> = {
  new_university: "Üniversitemde görmek istiyorum",
  partnership: "İş birliği / topluluk",
  other: "Diğer",
};
const ACCOUNT_TYPES: Record<string, string> = {
  email_change: "E-posta değişikliği",
  password_reset: "Şifre değişikliği",
  name_change: "Ad soyad düzeltme",
  other: "Diğer",
};
const ACCOUNT_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Bekliyor", cls: "bg-amber-50 text-amber-700" },
  in_progress: { label: "İşleniyor", cls: "bg-sky-50 text-sky-700" },
  completed: { label: "Tamamlandı", cls: "bg-green-50 text-green-700" },
  rejected: { label: "Reddedildi", cls: "bg-red-50 text-red-700" },
};

export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  const sp = await searchParams;
  const tab = sp.tab === "account" ? "account" : "public";
  const [publicReqs, accountReqs] = await Promise.all([listPublicRequests(), listAccountRequests()]);
  const openPublic = publicReqs.filter((r) => r.status === "open").length;
  const openAccount = accountReqs.filter((r) => r.status === "pending" || r.status === "in_progress").length;

  const Tab = ({ id, label, count }: { id: string; label: string; count: number }) => (
    <Link
      href={id === "public" ? "/requests" : "/requests?tab=account"}
      className={`rounded-full border px-3 py-1 text-sm ${
        tab === id ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      {label} {count > 0 && <b>· {count} açık</b>}
    </Link>
  );

  return (
    <div className="mx-auto max-w-5xl">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Talepler</h1>
        <p className="text-sm text-slate-500">
          Giriş ekranından gelen talepler ve kullanıcıların hesap talepleri.
        </p>
      </header>

      <div className="mt-5 flex flex-wrap gap-2">
        <Tab id="public" label="Giriş ekranı talepleri" count={openPublic} />
        <Tab id="account" label="Hesap talepleri" count={openAccount} />
      </div>

      {tab === "public" ? (
        <ul className="mt-5 space-y-3">
          {publicReqs.map((r) => {
            const resolved = r.status === "resolved";
            return (
              <li key={r.id} className={`rounded-2xl border border-slate-200 bg-white p-5 ${resolved ? "opacity-70" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{PUBLIC_TYPES[r.type] ?? r.type}</p>
                    <a href={`mailto:${r.contactEmail}`} className="text-sm text-indigo-700 hover:underline">
                      {r.contactEmail}
                    </a>
                  </div>
                  {r.university && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {r.university}
                    </span>
                  )}
                </div>
                {r.message && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-800">{r.message}</p>}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-500">
                    {formatDate(r.createdAt, true)}
                    {r.platform && ` · ${r.platform}`}
                  </p>
                  <form action={togglePublicRequestAction}>
                    <input type="hidden" name="id" value={r.id} />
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
          {publicReqs.length === 0 && (
            <li className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
              Henüz talep yok.
            </li>
          )}
        </ul>
      ) : (
        <ul className="mt-5 space-y-3">
          {accountReqs.map((r) => {
            const st = ACCOUNT_STATUS[r.status] ?? ACCOUNT_STATUS.pending;
            return (
              <li key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {ACCOUNT_TYPES[r.type] ?? r.type}
                      {r.newEmail && <span className="font-normal text-slate-600"> → {r.newEmail}</span>}
                      {r.requestedName && <span className="font-normal text-slate-600"> → {r.requestedName}</span>}
                    </p>
                    <Link href={`/users/${r.userId}`} className="text-sm text-indigo-700 hover:underline">
                      {r.username || r.email} {r.username && <span className="text-slate-500">({r.email})</span>}
                    </Link>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                </div>
                {r.message && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-800">{r.message}</p>}
                {r.type === "name_change" && r.status !== "completed" && (
                  <p className="mt-2 text-xs text-slate-500">
                    &quot;Tamamlandı&quot; yapınca ad soyad ve kullanıcı adı otomatik güncellenir.
                  </p>
                )}
                {r.appliedUsername && !r.nameChangeError && (
                  <p className="mt-2 text-xs font-medium text-green-700">Uygulandı: @{r.appliedUsername}</p>
                )}
                {r.nameChangeError && (
                  <p className="mt-2 text-xs font-medium text-red-700">Uygulanamadı: {r.nameChangeError}</p>
                )}
                <p className="mt-2 text-xs text-slate-500">{formatDate(r.createdAt, true)}</p>

                <form action={updateAccountRequestAction} className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <input type="hidden" name="id" value={r.id} />
                  <input
                    name="admin_note"
                    defaultValue={r.adminNote}
                    placeholder="Kullanıcıya not (uygulamada görünür)"
                    className="min-w-64 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                  />
                  <select
                    name="status"
                    defaultValue={r.status}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  >
                    {Object.entries(ACCOUNT_STATUS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <button className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                    Kaydet
                  </button>
                </form>
              </li>
            );
          })}
          {accountReqs.length === 0 && (
            <li className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
              Henüz hesap talebi yok.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
