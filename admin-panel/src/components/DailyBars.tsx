import { shortDay } from "@/lib/format";

/**
 * Tek serili günlük çubuk grafik. Fareyle üzerine gelince gün ve değer görünür.
 * Altında erişilebilirlik için tablo görünümü (details) var.
 */
export default function DailyBars({
  data,
  unit,
}: {
  data: { day: string; value: number }[];
  unit: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((a, d) => a + d.value, 0);
  const ticks = [0, Math.ceil(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <div>
      <div className="flex gap-2">
        {/* y ekseni */}
        <div className="relative h-44 w-8 shrink-0 text-right text-[11px] text-[var(--text-secondary)]">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0" style={{ bottom: `${(t / max) * 100}%`, transform: "translateY(50%)" }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative h-44 flex-1">
          {ticks.map((t) => (
            <div
              key={t}
              className="absolute inset-x-0 border-t border-[var(--grid)]"
              style={{ bottom: `${(t / max) * 100}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((d) => (
              <div key={d.day} className="group relative flex h-full flex-1 items-end">
                <div
                  className="w-full rounded-t-[4px] bg-[var(--series-1)] group-hover:opacity-80"
                  style={{ height: d.value ? `${(d.value / max) * 100}%` : 0 }}
                />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow group-hover:block">
                  {shortDay(d.day)} · <b>{d.value}</b> {unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {/* x ekseni: ilk, orta, son gün */}
      <div className="ml-10 mt-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
        <span>{shortDay(data[0]?.day ?? "")}</span>
        <span>{shortDay(data[Math.floor(data.length / 2)]?.day ?? "")}</span>
        <span>{shortDay(data[data.length - 1]?.day ?? "")}</span>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs text-slate-500">
          Tablo olarak göster (toplam {total} {unit})
        </summary>
        <table className="mt-2 w-full text-left text-xs">
          <tbody>
            {data
              .filter((d) => d.value > 0)
              .map((d) => (
                <tr key={d.day} className="border-t border-slate-100">
                  <td className="py-1 text-slate-600">{shortDay(d.day)}</td>
                  <td className="py-1 text-right font-medium text-slate-900">{d.value}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
