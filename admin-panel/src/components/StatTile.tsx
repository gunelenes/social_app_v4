import { compact } from "@/lib/format";

/** Etiket · değer · (isteğe bağlı) önceki döneme göre değişim ya da açıklama */
export default function StatTile({
  label,
  value,
  delta,
  hint,
}: {
  label: string;
  value: number;
  delta?: { value: number; period: string };
  hint?: string;
}) {
  const up = (delta?.value ?? 0) > 0;
  const down = (delta?.value ?? 0) < 0;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">{compact(value)}</p>
      {delta && (
        <p className="mt-1 text-xs text-slate-500">
          <span className={up ? "font-semibold text-green-700" : down ? "font-semibold text-red-700" : ""}>
            {up ? "▲ +" : down ? "▼ " : ""}
            {delta.value}
          </span>{" "}
          {delta.period}
        </p>
      )}
      {hint && !delta && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
