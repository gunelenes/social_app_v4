import Link from "next/link";
import { notFound } from "next/navigation";
import Avatar from "@/components/Avatar";
import { getUserDetail } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { approveNameAction } from "./actions";

export const metadata = { title: "Kullanıcı · Admin paneli" };

const REQUEST_TYPES: Record<string, string> = {
  email_change: "E-posta değişikliği",
  password_reset: "Şifre değişikliği",
  name_change: "Ad soyad düzeltme",
  other: "Diğer",
};
const REQUEST_STATUS: Record<string, string> = {
  pending: "Bekliyor",
  in_progress: "İşleniyor",
  completed: "Tamamlandı",
  rejected: "Reddedildi",
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-all text-sm text-slate-900">{children || "—"}</dd>
    </div>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">
        {title}
        {count !== undefined && <span className="ml-2 text-sm font-normal text-slate-500">{count}</span>}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const Empty = ({ text }: { text: string }) => <p className="text-sm text-slate-500">{text}</p>;

export default async function UserDetailPage({ params }: PageProps<"/users/[uid]">) {
  const { uid } = await params;
  const u = await getUserDetail(uid);
  if (!u) notFound();

  const allPosts: Record<string, any>[] = [
    ...u.posts.map((p) => ({ ...p, _where: "Akış" })),
    ...u.facultyPosts.map((p) => ({ ...p, _where: p.faculty ?? "Fakülte" })),
  ].sort((a: Record<string, any>, b: Record<string, any>) => (b._date?.getTime() ?? 0) - (a._date?.getTime() ?? 0));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/users" className="text-sm text-indigo-700 hover:underline">
        ← Kullanıcılar
      </Link>

      <section className="flex flex-wrap items-center gap-5 rounded-2xl border border-slate-200 bg-white p-6">
        <Avatar url={u.profile.photoUrl} name={u.profile.username} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-slate-900">
            {u.profile.fullName || u.profile.username || "(adsız)"}
          </h1>
          {u.profile.fullName && <p className="text-sm font-medium text-slate-500">@{u.profile.username}</p>}
          {!u.profile.fullName && (
            <p className="text-sm text-amber-700">Ad soyad henüz girilmedi (uygulamaya girince istenecek)</p>
          )}
          <p className="text-slate-600">{u.profile.email}</p>
          {u.profile.nameReview === "pending" && (
            <form action={approveNameAction} className="mt-2 flex flex-wrap items-center gap-2">
              <input type="hidden" name="uid" value={u.uid} />
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                İsim incelemede: e-postayla uyuşmuyor
              </span>
              <button className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700">
                İsim uygun
              </button>
            </form>
          )}
          {u.profile.bio && <p className="mt-2 text-sm text-slate-600">{u.profile.bio}</p>}
        </div>
        {u.auth?.isAdmin && (
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">Admin</span>
        )}
      </section>

      <Section title="Hesap bilgileri">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Kullanıcı ID">
            <code className="text-xs">{u.uid}</code>
          </Field>
          <Field label="Giriş e-postası (Auth)">{u.auth?.email}</Field>
          <Field label="Fakülte">{u.profile.faculty}</Field>
          <Field label="Kayıt tarihi">{formatDate(u.profile.createdAt, true)}</Field>
          <Field label="Son giriş">{formatDate(u.auth?.lastSignIn, true)}</Field>
          <Field label="Durum">
            {!u.auth
              ? "Auth hesabı yok (silinmiş)"
              : u.auth.disabled
                ? "Devre dışı"
                : u.auth.emailVerified
                  ? "Aktif · e-posta doğrulanmış"
                  : "Aktif · e-posta doğrulanmamış"}
          </Field>
          <Field label="Paylaşımları şikayet edilme">{u.reportsAgainst}</Field>
          <Field label="Yaptığı paylaşım şikayeti">{u.reportsBy}</Field>
          <Field label="Engelleyen kişi sayısı">{u.blockedBy}</Field>
        </dl>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Öneri ve şikayetleri" count={u.feedback.length}>
          {u.feedback.length === 0 ? (
            <Empty text="Henüz göndermemiş." />
          ) : (
            <ul className="space-y-3">
              {u.feedback.map((f) => (
                <li key={f.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                  <p className="text-xs text-slate-500">
                    {f.type === "complaint" ? "Şikayet" : "Öneri"} · {formatDate(f._date)} ·{" "}
                    {f.status === "resolved" ? "Çözüldü" : "Açık"}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{f.message}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Hesap talepleri" count={u.requests.length}>
          {u.requests.length === 0 ? (
            <Empty text="Talep yok." />
          ) : (
            <ul className="space-y-3">
              {u.requests.map((r) => (
                <li key={r.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                  <p className="text-sm font-medium text-slate-900">
                    {REQUEST_TYPES[r.type] ?? r.type}
                    {r.new_email && <span className="font-normal text-slate-600"> → {r.new_email}</span>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(r._date)} · {REQUEST_STATUS[r.status] ?? r.status}
                  </p>
                  {r.message && <p className="mt-1 text-sm text-slate-700">{r.message}</p>}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="Paylaşımları" count={allPosts.length}>
        {allPosts.length === 0 ? (
          <Empty text="Paylaşımı yok." />
        ) : (
          <ul className="space-y-3">
            {allPosts.slice(0, 20).map((p) => (
              <li key={p.id} className="border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                <p className="text-xs text-slate-500">
                  {p._where} · {p.type ?? "paylaşım"} · {formatDate(p._date, true)}
                </p>
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-slate-800">
                  {p.text || <span className="text-slate-400">(metin yok)</span>}
                </p>
              </li>
            ))}
            {allPosts.length > 20 && <p className="text-xs text-slate-500">İlk 20 paylaşım gösteriliyor.</p>}
          </ul>
        )}
      </Section>

      <Section title="İlanları" count={u.listings.length}>
        {u.listings.length === 0 ? (
          <Empty text="İlanı yok." />
        ) : (
          <ul className="space-y-2">
            {u.listings.map((l) => (
              <li key={l.id} className="flex justify-between gap-4 text-sm">
                <span className="text-slate-800">{l.shortText || "(başlıksız)"}</span>
                <span className="shrink-0 text-slate-500">{formatDate(l._date)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
