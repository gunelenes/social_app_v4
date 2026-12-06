import DailyBars from "@/components/DailyBars";
import HBars from "@/components/HBars";
import StatTile from "@/components/StatTile";
import { getKpis } from "@/lib/data";

export const metadata = { title: "Genel bakış · Admin paneli" };

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function OverviewPage() {
  const k = await getKpis();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Genel bakış</h1>
        <p className="text-sm text-slate-500">Uygulamanın anlık durumu. Sayfayı yenileyince güncellenir.</p>
      </header>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Kullanıcılar</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Toplam kullanıcı" value={k.totalUsers} hint={`${k.verifiedUsers} doğrulanmış e-posta`} />
          <StatTile
            label="Yeni kullanıcı (7 gün)"
            value={k.newUsers7}
            delta={{ value: k.newUsers7 - k.newUsersPrev7, period: "önceki 7 güne göre" }}
          />
          <StatTile label="Aktif kullanıcı (7 gün)" value={k.active7} hint="Son 7 günde uygulamayı açanlar" />
          <StatTile label="Aktif kullanıcı (30 gün)" value={k.active30} hint="Son 30 günde uygulamayı açanlar" />
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">İçerik ve etkileşim</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Akış paylaşımı" value={k.totalPosts} hint={`Son 7 günde ${k.posts7}`} />
          <StatTile label="Fakülte paylaşımı" value={k.totalFacultyPosts} hint={`Son 7 günde ${k.facultyPosts7}`} />
          <StatTile label="İlan" value={k.totalListings} />
          <StatTile label="Mesaj" value={k.totalMessages} hint={`${k.totalChats} sohbet`} />
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Destek ve moderasyon</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="Açık öneri / şikayet" value={k.openFeedback} hint={`Toplam ${k.totalFeedback}`} />
          <StatTile label="Açık paylaşım şikayeti" value={k.openReports} hint="Kullanıcıların şikayet ettiği paylaşımlar" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Günlük yeni kullanıcı" subtitle="Son 30 gün">
          <DailyBars data={k.signupsDaily} unit="kayıt" />
        </Card>
        <Card title="Günlük paylaşım" subtitle="Son 30 gün · akış + fakülte">
          <DailyBars data={k.postsDaily} unit="paylaşım" />
        </Card>
      </div>

      <Card title="Fakültelere göre kullanıcılar">
        <HBars data={k.byFaculty} unit="kullanıcı" />
      </Card>
    </div>
  );
}
