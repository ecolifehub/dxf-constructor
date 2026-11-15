import React from "react";
import { Scissors } from "lucide-react";
import { tr } from "@/lib/i18n";
import { KNIVES, grooveD, knifeSummary } from "@/lib/cutTools";

// «Нож»: чем режется новый контур. Цвет объекта = цвет ножа, в DXF — слой ножа.
export default function KnifePanel({ knife, onChange, objects = [], selectedCount = 0, onApply, unassigned = 0, onAssignUnassigned, onBackToModel }) {
  const set = (patch) => onChange({ ...knife, ...patch });
  const sum = knifeSummary(objects);
  const num = (key, label, unit) => (
    <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-600">{tr(label)}
      <span className="flex items-center gap-1">
        <input value={knife[key]} inputMode="decimal" onChange={(e) => { const n = Number(String(e.target.value).replace(",", ".")); set({ [key]: Number.isFinite(n) ? n : knife[key] }); }} className="w-14 rounded border border-zinc-300 px-1.5 py-0.5 text-right font-mono text-xs" />
        <span className="w-4 text-zinc-400">{unit}</span>
      </span>
    </label>
  );
  return (
    <div className="space-y-2 rounded-md border border-zinc-200 bg-white p-2">
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400"><Scissors className="h-3 w-3" />{tr("Нож")}</div>
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => set({ tool: "" })} className={`rounded border px-1.5 py-0.5 text-[11px] ${!knife.tool ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 text-zinc-600 hover:border-zinc-300"}`}>{tr("Обычный")}</button>
        {KNIVES.map((k) => (
          <button key={k.id} type="button" onClick={() => set({ tool: k.id })} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${knife.tool === k.id ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 text-zinc-600 hover:border-zinc-300"}`}>
            <i className="inline-block h-2 w-2 rounded-full" style={{ background: k.color }} />{tr(k.label)}
          </button>
        ))}
      </div>
      {knife.tool === "bevel" && num("angle", "Угол реза", "°")}
      {knife.tool === "vgroove" && (
        <>
          {num("t", "Толщина панели", tr("мм"))}
          {num("r", "Остаток шарнира", tr("мм"))}
          <div className="text-[10px] text-zinc-500">{tr("Паз: две линии по {0} мм от оси, глубина {0} мм", grooveD(knife.t, knife.r))}</div>
        </>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-zinc-500">{tr("Новые объекты режутся этим ножом")}</span>
        <button type="button" disabled={!selectedCount} onClick={onApply} className="rounded border border-zinc-300 px-1.5 py-0.5 text-[11px] text-zinc-700 enabled:hover:border-zinc-500 disabled:opacity-40">{tr("Выбранным ({0})", selectedCount)}</button>
      </div>
      {unassigned > 0 && (
        <div className="flex items-center justify-between gap-2 rounded bg-amber-50 px-1.5 py-1 text-[10px] text-amber-800">
          <span>{tr("Без ножа: {0}. Задайте, чем резать.", unassigned)}</span>
          <button type="button" disabled={!knife.tool} onClick={onAssignUnassigned} className="shrink-0 rounded border border-amber-300 px-1.5 py-0.5 text-[11px] enabled:hover:border-amber-500 disabled:opacity-40">{tr("Назначить всем")}</button>
        </div>
      )}
      {onBackToModel && (
        <button type="button" onClick={onBackToModel} className="w-full rounded border border-zinc-900 bg-zinc-900 px-2 py-1 text-[11px] text-white hover:bg-zinc-700">{tr("← Вернуться в модель раскроя")}</button>
      )}
      {(sum.straight || sum.bevel || sum.vgroove) > 0 && (
        <div className="text-[10px] text-zinc-500">{tr("Резать: прямой {0} мм · косой {1} мм · паз {2} мм (проходов ×2)", sum.straight, sum.bevel, sum.vgroove)}</div>
      )}
    </div>
  );
}
