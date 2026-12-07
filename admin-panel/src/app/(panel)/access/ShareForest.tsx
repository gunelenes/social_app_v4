"use client";

import { useMemo, useState } from "react";
import { addShareGroupAction, removeShareGroupAction, updateShareGroupAction } from "./actions";

/*
 * Bir bölümün paylaşım ağaçları. Kurumlar çember üzerinde düğüm, her ağaç
 * (paylaşım grubu) ortada renkli bir gövde; gövdeden üyelere dal çıkar.
 *
 * Görünürlük geçişli değildir (uygulamadaki visibleDomains ile aynı kural):
 * bir kurum kendisini ve içinde bulunduğu ağaçların üyelerini görür.
 * Marmara+Boğaziçi ve Marmara+İstanbul ağaçları varsa Boğaziçi İstanbul'u görmez.
 */

export type Institution = { domain: string; label?: string; users: number; allowed: boolean };
export type Tree = { id: string; domains: string[]; label?: string };

// Kategorik palet (dataviz referans paleti, açık tema), sabit sırayla. 8'den sonrası gri.
const PALETTE = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const OVERFLOW = "#94a3b8";
const color = (treeIndex: number) => PALETTE[treeIndex] ?? OVERFLOW;
const MAX_VISIBLE = 30; // uygulamadaki `in` sorgusu sınırı

const W = 720;
const H = 470;
const CX = W / 2;
const CY = H / 2 - 5;

const shortName = (i: Institution) => i.label || i.domain.split(".")[0];
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export default function ShareForest({
  section,
  sectionLabel,
  institutions,
  trees,
}: {
  section: string;
  sectionLabel: string;
  institutions: Institution[];
  trees: Tree[];
}) {
  /** null: yeni ağaç; id: o ağaç düzenleniyor */
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<string[]>([]);
  const [hover, setHover] = useState<string | null>(null);
  const [hoverTree, setHoverTree] = useState<string | null>(null);

  const byDomain = useMemo(() => new Map(institutions.map((i) => [i.domain, i])), [institutions]);
  const nameOf = (d: string) => (byDomain.get(d) ? shortName(byDomain.get(d)!) : d);

  /* ---------- yerleşim ---------- */
  const nodes = useMemo(() => {
    const n = institutions.length;
    const r = n <= 1 ? 0 : Math.min(190, 70 + n * 18);
    return institutions.map((inst, i) => {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(n, 1);
      return { ...inst, x: CX + r * Math.cos(a), y: CY + r * Math.sin(a), angle: a };
    });
  }, [institutions]);
  const pos = useMemo(() => new Map(nodes.map((n) => [n.domain, n])), [nodes]);

  const hubs = useMemo(() => {
    const placed: { x: number; y: number }[] = [];
    return trees.map((t, ti) => {
      const pts = t.domains.map((d) => pos.get(d)).filter(Boolean) as { x: number; y: number }[];
      let x = CX;
      let y = CY;
      if (pts.length) {
        x = CX + (pts.reduce((s, p) => s + p.x, 0) / pts.length - CX) * 0.62;
        y = CY + (pts.reduce((s, p) => s + p.y, 0) / pts.length - CY) * 0.62;
      }
      // Gövdeler üst üste binmesin
      for (let k = 0; k < 12 && placed.some((p) => Math.hypot(p.x - x, p.y - y) < 30); k++) {
        const a = ti * 2.4 + k;
        x += 26 * Math.cos(a);
        y += 26 * Math.sin(a);
      }
      placed.push({ x, y });
      return { ...t, x, y, color: color(ti), index: ti };
    });
  }, [trees, pos]);

  /* ---------- görünürlük ---------- */
  const sees = useMemo(() => {
    const m = new Map<string, Map<string, number[]>>(); // kurum → (gördüğü kurum → ağaç indeksleri)
    institutions.forEach((i) => m.set(i.domain, new Map()));
    trees.forEach((t, ti) =>
      t.domains.forEach((d) => {
        const row = m.get(d) ?? new Map<string, number[]>();
        m.set(d, row);
        t.domains.forEach((o) => {
          if (o !== d) row.set(o, [...(row.get(o) ?? []), ti]);
        });
      })
    );
    return m;
  }, [institutions, trees]);

  const focus = hover;
  const focusSees = focus ? sees.get(focus) : undefined;
  const lit = (d: string) => {
    if (hoverTree) return trees.find((t) => t.id === hoverTree)?.domains.includes(d) ?? false;
    if (!focus) return true;
    return d === focus || (focusSees?.has(d) ?? false);
  };
  const treeLit = (t: Tree) => {
    if (hoverTree) return t.id === hoverTree;
    if (!focus) return true;
    return t.domains.includes(focus);
  };

  /* ---------- düzenleme ---------- */
  const editingTree = trees.find((t) => t.id === editing);
  const toggle = (d: string) => setDraft((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));
  const startEdit = (t: Tree) => {
    setEditing(t.id);
    setDraft(t.domains);
  };
  const reset = () => {
    setEditing(null);
    setDraft([]);
  };
  const duplicate = trees.find((t) => t.id !== editing && sameSet(t.domains, draft));
  const unchanged = editingTree && sameSet(editingTree.domains, draft);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        {/* ---------- orman ---------- */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-[radial-gradient(circle_at_center,#f8fafc,white_70%)]">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none" role="img" aria-label={`${sectionLabel} paylaşım ağaçları`}>
            {/* zemin halkası */}
            <circle cx={CX} cy={CY} r={Math.min(190, 70 + institutions.length * 18)} fill="none" stroke="#e2e8f0" strokeDasharray="3 6" />

            {/* dallar */}
            {hubs.map((h) =>
              h.domains.map((d) => {
                const p = pos.get(d);
                if (!p) return null;
                const mx = (h.x + p.x) / 2 + (CY - p.y) * 0.08;
                const my = (h.y + p.y) / 2 + (p.x - CX) * 0.08;
                return (
                  <path
                    key={h.id + d}
                    d={`M${h.x},${h.y} Q${mx},${my} ${p.x},${p.y}`}
                    fill="none"
                    stroke={h.color}
                    strokeWidth={treeLit(h) ? 3 : 2}
                    strokeLinecap="round"
                    opacity={treeLit(h) ? 0.9 : 0.12}
                    className="transition-opacity"
                  />
                );
              })
            )}

            {/* gövdeler */}
            {hubs.map((h) => (
              <g
                key={h.id}
                className="cursor-pointer"
                opacity={treeLit(h) ? 1 : 0.25}
                onMouseEnter={() => setHoverTree(h.id)}
                onMouseLeave={() => setHoverTree(null)}
                onClick={() => startEdit(h)}
              >
                <circle cx={h.x} cy={h.y} r={22} fill="transparent" />
                <circle cx={h.x} cy={h.y} r={editing === h.id ? 15 : 12} fill={h.color} stroke="white" strokeWidth={2} />
                <text x={h.x} y={h.y + 4} textAnchor="middle" className="fill-white text-[11px] font-bold">
                  {h.domains.length}
                </text>
                <title>{`${h.label || "Adsız ağaç"} · ${h.domains.map(nameOf).join(", ")} — düzenlemek için tıkla`}</title>
              </g>
            ))}

            {/* kurumlar */}
            {nodes.map((n) => {
              const inDraft = draft.includes(n.domain);
              const on = lit(n.domain);
              const lx = n.x + Math.cos(n.angle) * 40;
              const ly = n.y + Math.sin(n.angle) * 40 + 4;
              const anchor = Math.abs(Math.cos(n.angle)) < 0.3 ? "middle" : Math.cos(n.angle) > 0 ? "start" : "end";
              return (
                <g
                  key={n.domain}
                  className="cursor-pointer"
                  opacity={on ? 1 : 0.25}
                  onMouseEnter={() => setHover(n.domain)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => toggle(n.domain)}
                >
                  <circle cx={n.x} cy={n.y} r={32} fill="transparent" />
                  {inDraft && <circle cx={n.x} cy={n.y} r={29} fill="none" stroke="#4f46e5" strokeWidth={3} strokeDasharray="5 3" />}
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={23}
                    fill={inDraft ? "#eef2ff" : "white"}
                    stroke={focus === n.domain ? "#0f172a" : "#cbd5e1"}
                    strokeWidth={2}
                  />
                  <text x={n.x} y={n.y + 5} textAnchor="middle" className="fill-slate-700 text-[13px] font-bold">
                    {shortName(n).slice(0, 2).toLocaleUpperCase("tr")}
                  </text>
                  <text x={lx} y={ly} textAnchor={anchor} className="fill-slate-900 text-[13px] font-semibold">
                    {shortName(n)}
                  </text>
                  <text x={lx} y={ly + 15} textAnchor={anchor} className="fill-slate-500 text-[11px]">
                    @{n.domain} · {n.users} kişi{n.allowed ? "" : " · kayda kapalı"}
                  </text>
                </g>
              );
            })}

            {institutions.length === 0 && (
              <text x={CX} y={CY} textAnchor="middle" className="fill-slate-500 text-sm">
                Henüz kurum yok. Önce Kayıt menüsünden uzantı ekle.
              </text>
            )}
          </svg>

          {/* odak bilgisi */}
          <div className="pointer-events-none absolute left-3 top-3 max-w-[60%] rounded-xl bg-white/90 px-3 py-2 text-xs text-slate-600 shadow-sm ring-1 ring-slate-200">
            {focus ? (
              <>
                <b className="text-slate-900">{nameOf(focus)}</b>, {sectionLabel} bölümünde{" "}
                {focusSees && focusSees.size > 0 ? (
                  <>
                    kendisiyle birlikte <b>{focusSees.size + 1}</b> kurumu görür.
                  </>
                ) : (
                  "yalnızca kendini görür."
                )}
              </>
            ) : hoverTree ? (
              <>Ağacı düzenlemek için gövdeye tıkla.</>
            ) : (
              <>Bir kurumun üzerine gel, kimleri gördüğünü vurgulayalım. Kuruma tıklayınca seçilir.</>
            )}
          </div>
        </div>

        {/* ---------- düzenleme paneli ---------- */}
        <aside className="rounded-2xl border border-slate-200 bg-white p-4">
          {editingTree ? (
            <form action={updateShareGroupAction} className="flex h-full flex-col gap-3">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: color(trees.indexOf(editingTree)) }} />
                <p className="font-semibold text-slate-900">Ağacı düzenle</p>
              </div>
              <p className="text-xs text-slate-500">Haritadaki kurumlara tıklayarak dal ekle ya da kes.</p>
              <input type="hidden" name="section" value={section} />
              <input type="hidden" name="id" value={editingTree.id} />
              <input
                name="label"
                defaultValue={editingTree.label}
                placeholder="Ağaç adı (örn. İzmir ilanları)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              <DraftChips draft={draft} nameOf={nameOf} onRemove={toggle} original={editingTree.domains} />
              {draft.length < 2 && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Ağaçta {draft.length} kurum kaldı. Kaydedersen ağaç kaldırılır.
                </p>
              )}
              {duplicate && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">Aynı kurumlardan oluşan bir ağaç zaten var.</p>
              )}
              <div className="mt-auto flex gap-2 pt-2">
                <button
                  disabled={!!duplicate}
                  className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  {unchanged ? "Adı kaydet" : "Kaydet"}
                </button>
                <button type="button" onClick={reset} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
                  Vazgeç
                </button>
              </div>
            </form>
          ) : (
            <form action={addShareGroupAction} className="flex h-full flex-col gap-3">
              <p className="font-semibold text-slate-900">Ağaçları birleştir</p>
              <p className="text-xs text-slate-500">
                Haritadan en az iki kurum seç. Birleşen kurumlar <b>{sectionLabel}</b> bölümünü birlikte görür; diğer
                ağaçlardaki kurumlar birbirini görmez.
              </p>
              <input type="hidden" name="section" value={section} />
              <DraftChips draft={draft} nameOf={nameOf} onRemove={toggle} />
              <input
                name="label"
                placeholder="Ağaç adı (isteğe bağlı)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
              {duplicate && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Bu kurumlar zaten {duplicate.label ? `“${duplicate.label}”` : "bir"} ağaçta birlikte.
                </p>
              )}
              <div className="mt-auto flex gap-2 pt-2">
                <button
                  disabled={draft.length < 2 || !!duplicate}
                  className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  🌳 Birleştir
                </button>
                {draft.length > 0 && (
                  <button type="button" onClick={reset} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
                    Temizle
                  </button>
                )}
              </div>
            </form>
          )}
        </aside>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ---------- ağaçlar ---------- */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">Bu bölümdeki ağaçlar</h3>
          {trees.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Hiç ağaç yok. Her kurum yalnızca kendini görüyor.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {trees.map((t, ti) => (
                <li
                  key={t.id}
                  onMouseEnter={() => setHoverTree(t.id)}
                  onMouseLeave={() => setHoverTree(null)}
                  className={`rounded-xl border px-3 py-2 ${editing === t.id ? "border-indigo-400 bg-indigo-50/40" : "border-slate-200"}`}
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-1.5 h-3 w-3 shrink-0 rounded-full" style={{ background: color(ti) }} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900">{t.label || "Adsız ağaç"}</p>
                      <p className="text-xs text-slate-600">{t.domains.map(nameOf).join(" · ")}</p>
                    </div>
                    <button onClick={() => startEdit(t)} className="text-xs font-semibold text-indigo-700 hover:underline">
                      Düzenle
                    </button>
                    <form action={removeShareGroupAction}>
                      <input type="hidden" name="section" value={section} />
                      <input type="hidden" name="id" value={t.id} />
                      <button className="text-xs font-semibold text-slate-500 hover:text-red-700">Kaldır</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ---------- kim kimi görüyor ---------- */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-semibold text-slate-900">Kim kimi görüyor?</h3>
          <p className="text-xs text-slate-500">Her kurumun {sectionLabel} sayfasında görünen kurumlar.</p>
          <ul className="mt-3 space-y-2 font-mono text-[13px]">
            {institutions.map((i) => {
              const row = [...(sees.get(i.domain)?.entries() ?? [])];
              const total = row.length + 1;
              return (
                <li
                  key={i.domain}
                  onMouseEnter={() => setHover(i.domain)}
                  onMouseLeave={() => setHover(null)}
                  className={`rounded-lg px-2 py-1 ${hover === i.domain ? "bg-slate-50" : ""}`}
                >
                  <p className="font-sans text-sm font-semibold text-slate-900">
                    {shortName(i)}
                    {total > MAX_VISIBLE && (
                      <span className="ml-2 rounded bg-red-50 px-1.5 text-xs font-medium text-red-700">
                        {total} kurum: uygulama ilk {MAX_VISIBLE}’unu gösterir
                      </span>
                    )}
                  </p>
                  {row.length === 0 ? (
                    <p className="pl-2 text-slate-400">└─ yalnızca kendisi</p>
                  ) : (
                    row.map(([d, via], k) => (
                      <p key={d} className="flex items-center gap-1.5 pl-2 text-slate-700">
                        <span className="text-slate-400">{k === row.length - 1 ? "└─" : "├─"}</span>
                        {nameOf(d)}
                        {via.map((ti) => (
                          <span key={ti} className="h-2 w-2 rounded-full" style={{ background: color(ti) }} title={trees[ti].label || "Adsız ağaç"} />
                        ))}
                      </p>
                    ))
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function DraftChips({
  draft,
  nameOf,
  onRemove,
  original,
}: {
  draft: string[];
  nameOf: (d: string) => string;
  onRemove: (d: string) => void;
  original?: string[];
}) {
  const removed = original?.filter((d) => !draft.includes(d)) ?? [];
  if (draft.length === 0 && removed.length === 0)
    return <p className="rounded-lg border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-400">Henüz kurum seçilmedi</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {draft.map((d) => {
        const added = original && !original.includes(d);
        return (
          <span
            key={d}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
              added ? "bg-green-50 text-green-800 ring-1 ring-green-200" : "bg-indigo-50 text-indigo-700"
            }`}
          >
            <input type="hidden" name="domains" value={d} />
            {added && "+ "}
            {nameOf(d)}
            <button type="button" onClick={() => onRemove(d)} className="ml-0.5 text-current/60 hover:text-red-700" aria-label={`${nameOf(d)} çıkar`}>
              ×
            </button>
          </span>
        );
      })}
      {removed.map((d) => (
        <span key={d} className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 line-through">
          {nameOf(d)}
        </span>
      ))}
    </div>
  );
}
