/** Yatay çubuklar; her satırda ad ve değer doğrudan yazılı (renge bağlı değil). */
export default function HBars({ data, unit }: { data: { name: string; value: number }[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  return (
    <ul className="space-y-2.5">
      {data.map((d) => (
        <li key={d.name} title={`${d.name}: ${d.value} ${unit}`}>
          <div className="flex justify-between text-sm">
            <span className="truncate text-[var(--text-primary)]">{d.name}</span>
            <span className="ml-3 shrink-0 tabular-nums text-[var(--text-secondary)]">
              {d.value} · %{Math.round((d.value / total) * 100)}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100">
            <div
              className="h-2 rounded-full bg-[var(--series-1)]"
              style={{ width: `${(d.value / max) * 100}%`, minWidth: d.value ? 4 : 0 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
