import React from "react";
import { LayoutGrid, Loader2, X, SquareDashed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CalcInput } from "@/components/ui/calc-input";
import { tr } from "@/lib/i18n";

// Панель «Заполнить» (модель и рисунок): голубой — что раскладываем (с
// количеством; пусто — сколько поместится), фиолетовый — куда (несколько основ
// заполняются по очереди). Роли — кнопками в строке или из выделения на листе.
// Для каких деталей перемычки: [значение, подпись, подсказка].
const BRIDGE_MODES = [
  ["nest", "Разложенные", "Все детали, разложенные «Заполнить»"],
  ["selected", "Отмеченные", "Только копии деталей, отмеченных в таблице (колонка «П»)"],
  ["all", "Все + рамка", "Все детали (внутри основы, если она выбрана) и рамка вокруг них с отступом, как зазор: детали держатся и за рамку"],
];

export default function NestPanel({ items, roles, counts, onRole, onCount, onMarkSelected, selectedCount, selectedIds = [], onPick, gap, onGap, bridges = { count: "1", width: "0.5" }, onBridges, bridgeItems = {}, onBridgeItem, busy, error, onRun, onStop, session = null, caps = {}, capsBusy = false, onClose, area = null, areaPick = false, onAreaPick, onAreaClear, clean = false, onClean, numbers = true, onNumbers, label = { fig: false, serial: true, group: false }, onLabel, hasFigNo = false, qty = { mode: "manual", each: "" }, onQty, capsOn = false, onCapsOn, stats = null, autoSheets = true, onAutoSheets, sheetNo = 0, unfit = [], plane = null }) {
  const sources = items.filter((it) => roles[it.id] === "source");
  const targets = items.filter((it) => roles[it.id] === "target");
  const rows = items; // уже по площади, большие сверху
  const pickBridges = Number(String(gap).replace(",", ".")) > 0 && (bridges.mode || "nest") === "selected";
  const roleBtn = (it, role) => {
    const on = roles[it.id] === role;
    const cls = role === "source"
      ? (on ? "border-sky-500 bg-sky-500 text-white" : "border-sky-300 text-sky-700 hover:bg-sky-50")
      : (on ? "border-purple-600 bg-purple-600 text-white" : "border-purple-300 text-purple-700 hover:bg-purple-50");
    return (
      <button type="button" onClick={() => onRole(it.id, on ? null : role)} className={`rounded-full border px-2 py-0.5 text-[10px] ${cls}`}
        title={role === "source" ? tr("Что раскладывать") : tr("Куда раскладывать")}>
        {role === "source" ? tr("Что") : tr("Куда")}
      </button>
    );
  };
  return (
    <div className="absolute right-3 top-3 z-30 flex max-h-[calc(100%-24px)] w-96 max-w-[calc(100%-24px)] flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2">
        <LayoutGrid className="h-4 w-4" />
        <span className="flex-1 font-semibold">{tr("Заполнить")}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Закрыть")}><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-2 overflow-auto px-3 py-2">
        <p className="text-[11px] leading-snug text-zinc-500">
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-sky-500 align-middle" />{tr("голубой — что раскладывать")} ·{" "}
          <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-purple-600 align-middle" />{tr("фиолетовый — куда")}.{" "}
          {tr("Количество пусто — сколько поместится.")}{" "}
          {tr("«Куда» не выбрано — свободное место рабочей плоскости.")}
        </p>
        <div className="flex gap-1.5">
          <button type="button" disabled={!selectedCount} onClick={() => onMarkSelected("source")} className="flex-1 rounded-md border border-sky-300 px-2 py-1 text-[11px] text-sky-700 hover:bg-sky-50 disabled:opacity-40">{tr("Что ← выделенные")}</button>
          <button type="button" disabled={!selectedCount} onClick={() => onMarkSelected("target")} className="flex-1 rounded-md border border-purple-300 px-2 py-1 text-[11px] text-purple-700 hover:bg-purple-50 disabled:opacity-40">{tr("Куда ← выделенные")}</button>
        </div>
        {onAreaPick && (
          <button type="button" onClick={onAreaPick} aria-pressed={areaPick}
            className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${areaPick ? "border-purple-600 bg-purple-600 text-white" : "border-dashed border-purple-400 text-purple-700 hover:bg-purple-50"}`}
            title={tr("Обведите на листе область, куда раскладывать: левой кнопкой — прямоугольник, с нажатой правой — лассо")}>
            <SquareDashed className="h-3.5 w-3.5" />
            {areaPick ? tr("Обведите область: ЛКМ — прямоугольник, ПКМ — лассо (Esc — отмена)") : tr("Куда ← обвести область")}
          </button>
        )}
        {!targets.length && area && (
          <p className="flex items-center gap-1 rounded-md bg-purple-50 px-2 py-1 text-[11px] text-purple-800">
            <span className="flex-1">{tr("Куда: обведённая область (свободное место в ней)")}</span>
            <button type="button" onClick={onAreaClear} className="rounded p-0.5 text-purple-500 hover:bg-purple-100" aria-label={tr("Убрать область")} title={tr("Убрать область")}><X className="h-3.5 w-3.5" /></button>
          </p>
        )}
        {!targets.length && !area && sources.length > 0 && (
          <p className="rounded-md bg-purple-50 px-2 py-1 text-[11px] text-purple-800">{clean ? tr("Куда: весь лист (фигуры уйдут за его край)") : tr("Куда: свободное место рабочей плоскости")}</p>
        )}
        {onClean && !targets.length && !area && (
          <label className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-[11px] cursor-pointer" title={tr("Фигуры листа переносятся за его правый край и служат образцами; лист заполняется с нуля")}>
            <input type="checkbox" checked={clean} onChange={(e) => onClean(e.target.checked)} />
            {tr("На чистом листе — фигуры за край листа, заполнить весь лист")}
          </label>
        )}
        {onAutoSheets && !targets.length && !area && (
          <label className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-[11px] cursor-pointer" title={tr("Если заданное количество не помещается, остаток раскладывается на новых листах этой книги (того же размера). Без количества («макс.») заполняется только текущий лист.")}>
            <input type="checkbox" checked={autoSheets} onChange={(e) => onAutoSheets(e.target.checked)} />
            {tr("Добавлять листы, если не хватило места")}
          </label>
        )}
        {onNumbers && (
          <label className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-[11px] cursor-pointer" title={tr("Разложенные копии получают номер своей детали (тот же размер и место на детали)")}>
            <input type="checkbox" checked={numbers} onChange={(e) => onNumbers(e.target.checked)} />
            {tr("Нумеровать разложенные детали")}
          </label>
        )}
        {onNumbers && numbers && onLabel && (
          <div className="space-y-1 rounded-md border border-zinc-200 px-2 py-1.5 text-[11px]" title={tr("Метка собирается из отмеченных частей через «-»: фигура-порядковый-группа, например 25-3-1. Часть, не заданную при делении, можно добавить здесь.")}>
            <div className="font-medium text-zinc-700">{tr("Метка детали")}</div>
            <label className={`flex items-center gap-1.5 ${hasFigNo ? "cursor-pointer" : "opacity-60"}`} title={hasFigNo ? tr("Постоянный номер фигуры (клеймо) — из «Свойств»") : tr("У этих фигур нет номера: они созданы раньше.")}>
              <input type="checkbox" checked={!!label.fig && hasFigNo} disabled={!hasFigNo} onChange={(e) => onLabel({ fig: e.target.checked })} />
              {tr("Номер фигуры")}
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={!!label.serial} onChange={(e) => onLabel({ serial: e.target.checked })} />
              {tr("Порядковый номер")}
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer" title={tr("Одинаковые детали (повёрнутые копии) входят в одну группу; зеркальные пары — разные группы")}>
              <input type="checkbox" checked={!!label.group} onChange={(e) => onLabel({ group: e.target.checked })} />
              {tr("Группа одинаковых деталей")}
            </label>
            {/* Те же настройки, что в «Создать детали». */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <span className="text-zinc-500" title={tr("От линии реза (конца детали) до метки; цифры идут вдоль линий детали")}>{tr("от края")}</span>
              <CalcInput aria-label={tr("Метка: от края, мм")} className="h-6 w-14 px-1 text-right text-[11px]" value={label.edge ?? 10} onChange={(e) => onLabel({ edge: e.target.value })} />
              <span className="text-zinc-500">{tr("мм")}</span>
              <span className="ml-auto text-zinc-500" title={tr("Размер цифр: 100% — подобранный по ширине детали")}>{tr("Масштаб")}</span>
              <CalcInput aria-label={tr("Метка: масштаб, %")} className="h-6 w-14 px-1 text-right text-[11px]" value={label.scale ?? 100} onChange={(e) => onLabel({ scale: e.target.value })} />
              <span className="text-zinc-500">%</span>
            </div>
          </div>
        )}
        {onCapsOn && (
          <label className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-1 text-[11px] cursor-pointer" title={tr("Сколько ещё поместится каждой детали — считается после каждого изменения; выключено — раскладка без лишних расчётов")}>
            <input type="checkbox" checked={capsOn} onChange={(e) => onCapsOn(e.target.checked)} />
            {tr("Считать «Влезет»")}
          </label>
        )}
        {onQty && (
          <div className="rounded-md border border-zinc-200 p-1.5 space-y-1.5">
            <div className="grid grid-cols-3 gap-1 text-[11px]">
              {[["manual", tr("Как указано"), tr("Количество каждой детали — в столбце «Кол-во» (пусто — сколько поместится)")],
                ["each", tr("Каждого по…"), tr("Одинаковое количество всех «Что»")],
                ["even", tr("Пропорционально"), tr("Всех «Что» поровну — по N каждой, N наибольшее, что помещается на листе")]].map(([m, label, hint]) => (
                <button key={m} type="button" title={hint} onClick={() => onQty({ mode: m })}
                  className={`rounded border px-0.5 py-1 text-[10px] ${qty.mode === m ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 hover:bg-zinc-50"}`}>{label}</button>
              ))}
            </div>
            {qty.mode === "each" && (
              <label className="flex items-center justify-between gap-2 text-[11px]">
                {tr("Каждой детали, шт")}
                <input type="text" inputMode="decimal" className="h-7 w-20 rounded border border-zinc-300 px-2 text-right text-xs" value={qty.each ?? ""} onChange={(e) => onQty({ each: e.target.value })} />
              </label>
            )}
            {qty.mode === "even" && <div className="text-[10px] text-zinc-500">{tr("Каждой детали одинаковое количество — сколько поместится (по 5, по 6, по 10…). «Кол-во» ограничивает деталь, пусто — без ограничения.")}</div>}
          </div>
        )}
        <div className="flex justify-end gap-1.5 px-2 text-[10px] text-zinc-400">
          <span className="w-16 text-right">{tr("Кол-во")}</span>
          {pickBridges && <span className="w-4 text-center" title={tr("Перемычки у разложенных копий этой детали")}>П</span>}
          {capsOn && <span className="w-10 text-right" title={tr("Ещё поместится в свободное место (с учётом количеств остальных «Что»)")}>{tr("Влезет")}</span>}
        </div>
        <div className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {rows.map((it) => (
            <div key={it.id} className={`flex items-center gap-1.5 px-2 py-1 ${selectedIds.includes(it.id) ? "bg-amber-50" : ""}`}>
              {/* Щелчок по названию — фигура выделяется на столе (Ctrl — добавить к выделению). */}
              <button
                type="button" onClick={(e) => onPick?.(it.id, e.ctrlKey || e.metaKey || e.shiftKey)}
                className={`min-w-0 flex-1 truncate rounded px-1 text-left hover:bg-zinc-100 ${selectedIds.includes(it.id) ? "font-semibold text-amber-800" : ""}`}
                title={tr("Показать на столе: {0}", it.name)}
              >{it.name}</button>
              {roleBtn(it, "source")}
              {roleBtn(it, "target")}
              {roles[it.id] === "source" ? (
                <CalcInput
                  aria-label={tr("Количество: {0}", it.name)}
                  placeholder={tr("макс.")}
                  value={counts[it.id] ?? ""}
                  onChange={(e) => onCount(it.id, e.target.value)}
                  className="h-6 w-16 px-1 text-right text-[11px]"
                />
              ) : <span className="w-16" />}
              {pickBridges && (roles[it.id] === "target" ? <span className="w-4" /> : (
                <input
                  type="checkbox" className="h-3.5 w-3.5 shrink-0" checked={!!bridgeItems[it.id]}
                  onChange={(e) => onBridgeItem?.(it.id, e.target.checked)}
                  aria-label={tr("Перемычки: {0}", it.name)} title={tr("Перемычки у разложенных копий этой детали")}
                />
              ))}
              {/* Аналитика: сколько ещё поместится в свободное место. */}
              {capsOn && <span
                className={`w-10 shrink-0 text-right text-[11px] tabular-nums ${capsBusy ? "text-zinc-300" : "text-emerald-700"}`}
                title={tr("Ещё поместится в свободное место (с учётом количеств остальных «Что»)")}
              >{roles[it.id] === "target" ? "" : caps[it.id] == null ? (capsBusy ? "…" : "") : `≤${caps[it.id]}`}</span>}
            </div>
          ))}
          {!rows.length && <p className="px-2 py-3 text-center text-zinc-400">{tr("Нет замкнутых контуров.")}</p>}
        </div>
        <label className="flex items-center justify-between gap-2">
          <span className="text-zinc-500">{tr("Зазор между деталями, мм")}</span>
          <CalcInput value={gap} onChange={(e) => onGap(e.target.value)} className="h-7 w-20 text-right text-xs" />
        </label>
        {Number(String(gap).replace(",", ".")) > 0 && onBridges && (
          <div className="space-y-1 rounded-md border border-zinc-200 p-2" title={tr("Полоска шириной N через зазор соединяет соседние детали: всё режется одним контуром, детали не проваливаются")}>
            <div className="text-[11px] font-medium text-zinc-700">{tr("Перемычки между деталями")}</div>
            <div className="flex overflow-hidden rounded-md border border-zinc-300">
              {BRIDGE_MODES.map(([v, label, hint]) => (
                <button
                  key={v} type="button" title={tr(hint)} onClick={() => onBridges({ ...bridges, mode: v })}
                  className={`flex-1 border-l border-zinc-300 px-1 py-0.5 text-[10px] first:border-l-0 ${(bridges.mode || "nest") === v ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}
                >{tr(label)}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="flex flex-1 items-center justify-between gap-1">
                <span className="text-zinc-500" title={tr("Перемычек на каждую деталь — с разных сторон")}>{tr("На деталь")}</span>
                <CalcInput aria-label={tr("Количество перемычек")} placeholder="0" value={bridges.count} onChange={(e) => onBridges({ ...bridges, count: e.target.value })} className="h-7 w-14 text-right text-xs" />
              </label>
              <label className="flex flex-1 items-center justify-between gap-1">
                <span className="text-zinc-500">{tr("Ширина, мм")}</span>
                <CalcInput aria-label={tr("Ширина перемычки, мм")} value={bridges.width} onChange={(e) => onBridges({ ...bridges, width: e.target.value })} className="h-7 w-14 text-right text-xs" />
              </label>
            </div>
            <p className="text-[10px] leading-snug text-zinc-400">{tr("Сначала все детали связываются в одно целое, затем каждая добирает перемычки с других сторон. 0 — без перемычек. В DXF/PLT — общий контур в слое фигуры.")}</p>
          </div>
        )}
        {error && <p role="alert" className="text-[11px] text-destructive">{error}</p>}
      </div>
      <div className="space-y-1.5 border-t border-zinc-100 px-3 py-2">
        {/* Новый лист не поможет: деталь больше самого листа. Остаётся на виду. */}
        {unfit.length > 0 && (
          <div role="alert" data-nest-unfit className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-900">
            <div className="font-medium">{tr("Не помещаются даже на пустой лист {0} × {1} мм:", Math.round(plane?.width || 0), Math.round(plane?.height || 0))}</div>
            <ul className="max-h-24 overflow-auto">
              {unfit.map((u) => (
                <li key={u.id}>
                  <button type="button" className="w-full truncate text-left hover:underline" onClick={() => onPick?.(u.id, false)} title={tr("Показать на столе: {0}", u.name)}>
                    <b>{tr("{0} × {1} мм", u.w, u.h)}</b> · {tr("{0} шт", u.left)} · {u.name}
                  </button>
                </li>
              ))}
            </ul>
            <div>{tr("Новый лист не добавлен: разделите эти детали ещё раз или возьмите лист больше.")}</div>
          </div>
        )}
        {(() => {
          const blocked = busy || !sources.length;
          const busyText = sheetNo > 0 ? tr("Раскладка… доп. лист {0}", sheetNo) : tr("Раскладка…");
          const label = !sources.length ? tr("Отметьте, что раскладывать") : null;
          const where = targets.length ? String(targets.length) : area ? tr("область") : tr("рабочая плоскость");
          // Идёт раскладка (в фоновом потоке) — можно остановить.
          const stop = busy && onStop ? (
            <Button variant="outline" className="w-full gap-1.5" onClick={onStop} title={tr("Прервать расчёт раскладки")}>
              {tr("Остановить")}
            </Button>
          ) : null;
          if (!session) {
            return (
              <>
                <Button className="w-full gap-1.5" disabled={blocked} onClick={() => onRun("continue")}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busy ? busyText : label || tr("Заполнить ({0} → {1})", sources.length, where)}
                </Button>
                {stop}
              </>
            );
          }
          // После раскладки: продолжить в свободное место или пересчитать всё заново.
          return (
            <>
              {stats && stats.count > 0 && (() => {
                const m2 = (mm2) => (mm2 / 1e6).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const m = (mm) => (mm / 1000).toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const pct = stats.fill == null ? null : (stats.fill * 100).toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
                return (
                  <div className="rounded-md border border-zinc-200 bg-zinc-50 p-2 text-[11px] space-y-1" data-nest-stats>
                    <div className="font-medium text-zinc-700">{tr("Статистика заполнения")}</div>
                    {stats.base && (
                      <div className="flex justify-between gap-2">
                        <span>{stats.base.width ? `${tr("Контур «Куда»: {0} × {1} мм", Math.round(stats.base.width), Math.round(stats.base.height))}${stats.base.sheets > 1 ? ` · ${tr("листов: {0}", stats.base.sheets)}` : ""}` : tr("Контур «Куда»")}</span>
                        <span className="tabular-nums">{tr("{0} м²", m2(stats.base.area))}</span>
                      </div>
                    )}
                    <div className="flex justify-between gap-2"><span>{tr("Размещено деталей")}</span><span className="tabular-nums">{stats.count}</span></div>
                    <div className="flex justify-between gap-2"><span>{tr("Площадь деталей")}</span><span className="tabular-nums">{tr("{0} м²", m2(stats.partsArea))}{pct != null ? ` · ${pct} %` : ""}</span></div>
                    <div className="flex justify-between gap-2" title={tr("Сумма периметров деталей (наружные контуры и вырезы)")}><span>{tr("Погонные метры реза")}</span><span className="tabular-nums">{tr("{0} м", m(stats.perimeter))}</span></div>
                    {stats.rows.length > 0 && (
                      <table className="w-full text-[10px] text-zinc-600">
                        <thead><tr className="text-zinc-400"><th className="text-left font-normal">{tr("Деталь")}</th><th className="text-right font-normal">{tr("шт")}</th><th className="text-right font-normal">{tr("периметр, мм")}</th><th className="text-right font-normal">{tr("итого, м")}</th></tr></thead>
                        <tbody>
                          {stats.rows.map((r) => (
                            <tr key={r.id} title={tr("{0} × {1} мм · площадь {2} мм²", Math.round(r.width), Math.round(r.height), Math.round(r.area))}>
                              <td className="max-w-[110px] truncate">{r.name}</td>
                              <td className="text-right tabular-nums">{r.count}</td>
                              <td className="text-right tabular-nums">{Math.round(r.perimeter)}</td>
                              <td className="text-right tabular-nums">{m(r.perimeter * r.count)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                );
              })()}
              <p className="text-[11px] text-zinc-500">{tr("Разложено: {0}. Измените значения или добавьте модель:", session.placed)}</p>
              <Button className="w-full gap-1.5" disabled={blocked} onClick={() => onRun("continue")} title={tr("Разложенное остаётся, новые детали ложатся в свободное место")}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {busy ? busyText : label || tr("Продолжить с места остановки")}
              </Button>
              <Button variant="outline" className="w-full gap-1.5" disabled={blocked} onClick={() => onRun("redo")} title={tr("Разложенное этой панелью убирается, всё раскладывается заново с текущими значениями")}>
                {tr("Пересчитать всё заново")}
              </Button>
              {stop}
            </>
          );
        })()}
      </div>
    </div>
  );
}
