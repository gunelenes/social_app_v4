import Link from "next/link";
import { ACCESS_SECTIONS, getAccessConfig, getDomainStats, type AccessSection } from "@/lib/access";
import { addDomainAction, backfillAction, removeDomainAction } from "./actions";
import ShareForest from "./ShareForest";

export const metadata = { title: "Mail uzantıları · Admin paneli" };

const ICONS: Record<AccessSection, string> = { feed: "🏠", faculty: "🎓", market: "🛍️", people: "💬" };

type Tab = "domains" | AccessSection | "maintenance";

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
  const tabs: Tab[] = ["domains", ...ACCESS_SECTIONS.map((s) => s.key), "maintenance"];
  const tab: Tab = tabs.includes(sp.tab as Tab) ? (sp.tab as Tab) : "domains";

  const config = await getAccessConfig();
  const allowed = config.domains.map((d) => d.domain);
  const stats = await getDomainStats(allowed);
  const labelOf = (d: string) => config.domains.find((x) => x.domain === d)?.label;
  const missingTotal =
    stats.missing.users + stats.missing.posts + stats.missing.facultyPosts + stats.missing.listings;
  const treeCount = (s: AccessSection) => config.shareGroups.filter((g) => g.section === s).length;

  const menu: { id: Tab; icon: string; label: string; hint: string }[] = [
    { id: "domains", icon: "✉️", label: "Kayıt", hint: `${allowed.length} uzantı açık` },
    ...ACCESS_SECTIONS.map((s) => ({
      id: s.key as Tab,
      icon: ICONS[s.key],
      label: s.key === "people" ? "Kişiler" : s.label,
      hint: treeCount(s.key) ? `${treeCount(s.key)} ağaç` : "Paylaşım yok",
    })),
    { id: "maintenance", icon: "🧰", label: "Bakım", hint: missingTotal ? `${missingTotal} eksik kayıt` : "Her şey tamam" },
  ];
  const section = ACCESS_SECTIONS.find((s) => s.key === tab);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Mail uzantıları</h1>
        <p className="text-sm text-slate-500">
          Kimlerin kayıt olabileceğini ve hangi kurumların hangi bölümü ortak kullanacağını buradan yönet. Değişiklikler
          uygulamada anında geçerli olur.
        </p>
      </header>

      {/* ---------- modül menüsü ---------- */}
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {menu.map((m) => {
          const active = m.id === tab;
          return (
            <Link
              key={m.id}
              href={m.id === "domains" ? "/access" : `/access?tab=${m.id}`}
              className={`group rounded-2xl border px-4 py-3 transition ${
                active
                  ? "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-200"
                  : "border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-sm"
              }`}
            >
              <span className="text-xl">{m.icon}</span>
              <p className="mt-1 text-sm font-semibold">{m.label}</p>
              <p className={`text-xs ${active ? "text-indigo-100" : "text-slate-500"}`}>{m.hint}</p>
            </Link>
          );
        })}
      </nav>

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

      {section && (
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {ICONS[section.key]} {section.label} ağaçları
            </h2>
            <p className="text-sm text-slate-500">
              {section.description}. Her ağaç, içindeki kurumların bu bölümü birlikte kullanmasını sağlar. Bir kurum
              birden çok ağaçta olabilir; farklı ağaçlardaki kurumlar birbirini görmez. Ağacı kaldırmak veri silmez, sadece
              görünürlüğü daraltır.
            </p>
          </div>
          <ShareForest
            key={section.key + JSON.stringify(config.shareGroups)}
            section={section.key}
            sectionLabel={section.label}
            institutions={stats.perDomain
              .map((p) => ({ ...p, label: labelOf(p.domain) }))
              .sort((a, b) => a.domain.localeCompare(b.domain))}
            trees={config.shareGroups
              .filter((g) => g.section === section.key)
              .map((g) => ({ id: g.id, domains: g.domains, label: g.label }))}
          />
        </div>
      )}

      {tab === "domains" && (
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
                <form action={p.allowed ? removeDomainAction : addDomainAction}>
                  <input type="hidden" name="domain" value={p.domain} />
                  <button
                    className={`rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 ${
                      p.allowed ? "hover:bg-red-50 hover:text-red-700" : "hover:bg-slate-50"
                    }`}
                  >
                    {p.allowed ? "Kayda kapat" : "Kayda aç"}
                  </button>
                </form>
              </li>
            ))}
            {stats.perDomain.length === 0 && <li className="py-3 text-sm text-slate-500">Hiç uzantı yok.</li>}
          </ul>

          <form action={addDomainAction} className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <input name="domain" required placeholder="ogr.deu.edu.tr" className={`${input} w-56`} />
            <input name="label" placeholder="Kurum adı (örn. Dokuz Eylül)" className={`${input} min-w-64 flex-1`} />
            <button className={primaryBtn}>Uzantı ekle</button>
          </form>
        </Card>
      )}

      {tab === "maintenance" && (
        <Card
          title="Eski kayıtların uzantı bilgisi"
          subtitle="Uzantı filtresi eklenmeden önce oluşturulan kullanıcı, paylaşım ve ilanlarda uzantı bilgisi yok. Bu kayıtlar doldurulana kadar uygulamada görünmez."
        >
          <p className="text-sm text-slate-700">
            Eksik: <b>{stats.missing.users}</b> kullanıcı, <b>{stats.missing.posts}</b> akış paylaşımı,{" "}
            <b>{stats.missing.facultyPosts}</b> fakülte paylaşımı, <b>{stats.missing.listings}</b> ilan.
          </p>
          <form action={backfillAction} className="mt-3">
            <button
              className={
                missingTotal
                  ? primaryBtn
                  : "rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              }
            >
              Eksik uzantıları doldur
            </button>
          </form>
        </Card>
      )}
    </div>
  );
}
