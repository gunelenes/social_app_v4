import { ACCESS_SECTIONS, getAccessConfig, getDomainStats } from "@/lib/access";
import {
  addDomainAction,
  addShareGroupAction,
  backfillAction,
  removeDomainAction,
  removeShareGroupAction,
} from "./actions";

export const metadata = { title: "Mail uzantıları · Admin paneli" };

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const input =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const primaryBtn = "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700";

export default async function AccessPage({ searchParams }: PageProps<"/access">) {
  const sp = await searchParams;
  const msg = typeof sp.msg === "string" ? sp.msg : "";
  const tone = sp.tone === "error" ? "error" : "ok";

  const config = await getAccessConfig();
  const allowed = config.domains.map((d) => d.domain);
  const stats = await getDomainStats(allowed);
  const labelOf = (d: string) => config.domains.find((x) => x.domain === d)?.label;
  const missingTotal =
    stats.missing.users + stats.missing.posts + stats.missing.facultyPosts + stats.missing.listings;
  // Grup oluştururken seçilebilecek uzantılar: izinliler + kullanıcısı olan diğerleri
  const selectable = stats.perDomain.map((p) => p.domain).sort();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Mail uzantıları</h1>
        <p className="text-sm text-slate-500">
          Kimlerin kayıt olabileceğini ve hangi uzantıların hangi bölümleri ortak kullanacağını buradan yönet.
          Değişiklikler uygulamada anında geçerli olur.
        </p>
      </header>

      {msg && (
        <p
          className={`rounded-lg px-4 py-3 text-sm ${
            tone === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"
          }`}
        >
          {msg}
        </p>
      )}

      {!config.exists && (
        <p className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Henüz bir ayar kaydedilmedi; uygulama varsayılan olarak yalnızca <b>@ogr.deu.edu.tr</b> ile kayda izin
          veriyor. İlk değişiklikte bu ayar kaydedilecek.
        </p>
      )}

      <Card
        title="Kayıt olabilecek uzantılar"
        subtitle="Listede olmayan bir e-posta ile kayıt olmak isteyen kişi uyarı görür ve talep oluşturabilir. Çıkarılan uzantının mevcut kullanıcıları etkilenmez."
      >
        <ul className="divide-y divide-slate-100">
          {stats.perDomain.map((p) => (
            <li key={p.domain} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium text-slate-900">
                  @{p.domain}
                  {!p.allowed && (
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                      Kayda kapalı
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {labelOf(p.domain) ? `${labelOf(p.domain)} · ` : ""}
                  {p.users} kullanıcı
                </p>
              </div>
              {p.allowed ? (
                <form action={removeDomainAction}>
                  <input type="hidden" name="domain" value={p.domain} />
                  <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700">
                    Kayda kapat
                  </button>
                </form>
              ) : (
                <form action={addDomainAction}>
                  <input type="hidden" name="domain" value={p.domain} />
                  <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    Kayda aç
                  </button>
                </form>
              )}
            </li>
          ))}
          {stats.perDomain.length === 0 && <li className="py-3 text-sm text-slate-500">Hiç uzantı yok.</li>}
        </ul>

        <form action={addDomainAction} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <input name="domain" required placeholder="ogr.deu.edu.tr" className={`${input} w-56`} />
          <input name="label" placeholder="Açıklama (örn. Dokuz Eylül – öğrenci)" className={`${input} min-w-64 flex-1`} />
          <button className={primaryBtn}>Uzantı ekle</button>
        </form>
      </Card>

      <Card
        title="Paylaşım grupları"
        subtitle="Varsayılan olarak herkes yalnızca kendi uzantısındaki kişileri ve içerikleri görür. Bir grup, seçtiğin bölümü birden fazla uzantıya açar. Grubu silmek hiçbir veriyi silmez; sadece o bölümdeki görünürlüğü yeniden daraltır."
      >
        <div className="space-y-4">
          {ACCESS_SECTIONS.map((s) => {
            const groups = config.shareGroups.filter((g) => g.section === s.key);
            return (
              <div key={s.key}>
                <p className="text-sm font-semibold text-slate-800">
                  {s.label} <span className="font-normal text-slate-500">· {s.description}</span>
                </p>
                {groups.length === 0 ? (
                  <p className="mt-1 text-sm text-slate-500">Paylaşım yok, her uzantı yalnızca kendini görür.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {groups.map((g) => (
                      <li
                        key={g.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {g.label && <span className="mr-1 text-sm font-medium text-slate-800">{g.label}:</span>}
                          {g.domains.map((d) => (
                            <span key={d} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                              @{d}
                            </span>
                          ))}
                        </div>
                        <form action={removeShareGroupAction}>
                          <input type="hidden" name="id" value={g.id} />
                          <button className="text-xs font-semibold text-slate-500 hover:text-red-700">Kaldır</button>
                        </form>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        <form action={addShareGroupAction} className="mt-5 space-y-3 border-t border-slate-100 pt-4">
          <p className="text-sm font-semibold text-slate-800">Yeni paylaşım grubu</p>
          <div className="flex flex-wrap gap-2">
            <select name="section" required className={input} defaultValue="">
              <option value="" disabled>
                Bölüm seç
              </option>
              {ACCESS_SECTIONS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <input name="label" placeholder="Grup adı (isteğe bağlı)" className={`${input} min-w-56 flex-1`} />
          </div>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-xs text-slate-500">Bu bölümü ortak kullanacak uzantılar (en az 2)</legend>
            {selectable.map((d) => (
              <label
                key={d}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-300 px-3 py-1 text-sm has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-700"
              >
                <input type="checkbox" name="domains" value={d} className="accent-indigo-600" />@{d}
              </label>
            ))}
          </fieldset>
          <button className={primaryBtn}>Grubu ekle</button>
        </form>
      </Card>

      <Card
        title="Eski kayıtların uzantı bilgisi"
        subtitle="Uzantı filtresi eklenmeden önce oluşturulan kullanıcı, paylaşım ve ilanlarda uzantı bilgisi yok. Bu kayıtlar doldurulana kadar uygulamada görünmez."
      >
        <p className="text-sm text-slate-700">
          Eksik: <b>{stats.missing.users}</b> kullanıcı, <b>{stats.missing.posts}</b> akış paylaşımı,{" "}
          <b>{stats.missing.facultyPosts}</b> fakülte paylaşımı, <b>{stats.missing.listings}</b> ilan.
        </p>
        <form action={backfillAction} className="mt-3">
          <button className={missingTotal ? primaryBtn : "rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"}>
            Eksik uzantıları doldur
          </button>
        </form>
      </Card>
    </div>
  );
}
