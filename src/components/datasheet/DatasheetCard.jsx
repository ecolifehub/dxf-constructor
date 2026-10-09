import React, { forwardRef } from "react";
import ContourDrawing from "./ContourDrawing";
import LightDiagram from "./LightDiagram";
import { computeFlux, buildArticle } from "@/lib/luminaire";
import { computeLinearMeters } from "@/lib/construction";
import { t, PROFILE_LABELS, CONSTRUCTION_LABELS, CORNER_JOINT_LABELS, MOUNTING_LABELS, formatWarranty, UNITS, lv, SUBTITLE_MAP } from "@/lib/datasheetI18n";
import { getTypeDef, getVisibleFields, getFieldLabel, renderField } from "@/lib/luminaireTypes";

const ECOLIFE_LOGO = "https://media.base44.com/images/public/6a5cd23a1e56f9275599e261/e07ae3915_ecolife_logo_main.png";

function defaultDescription(d, lang) {
  const model = d.model || "светильник";
  const texts = {
    ru: `${model} — высокотехнологичное световое решение для офисов, торговых помещений и учебных заведений. Современный дизайн, высокая энергоэффективность и долговечность обеспечивают комфортное освещение и низкие эксплуатационные расходы. Производится в Азербайджане.`,
    en: `${model} is a high-tech lighting solution for offices, retail spaces and educational institutions. Modern design, high energy efficiency and long service life provide comfortable lighting and low maintenance costs. Manufactured in Azerbaijan.`,
    az: `${model} — ofislər, ticarət obyektləri və təhsil müəssisələri üçün yüksək texnologiyalı işıq həllidir. Müasir dizayn, yüksək enerji səmərəliliyi və uzun ömür rahat işıqlandırma və aşağı istismar xərcləri təmin edir. Azərbaycanda istehsal olunur.`,
    tr: `${model} — ofisler, perakende alanları ve eğitim kurumları için yüksek teknolojili aydınlatma çözümüdür. Modern tasarım, yüksek enerji verimliliği ve uzun ömür konforlu aydınlatma ve düşük bakım maliyetleri sağlar. Azerbaycan'da üretilmektedir.`,
  };
  return texts[lang] || texts.ru;
}

function SpecRow({ label, value }) {
  return (
    <div className="flex justify-between gap-4 py-2 border-b border-zinc-200/70 last:border-0">
      <span className="text-xs text-zinc-400">{label}</span>
      <span className="text-xs font-medium text-zinc-800 text-right">{value ?? "—"}</span>
    </div>
  );
}

function TechSpec({ label, value }) {
    return (
      <div className="flex flex-col" style={{ minHeight: 34, paddingBottom: 4 }}>
        <span className="text-[9px] uppercase tracking-wide text-zinc-400 leading-snug">{label}</span>
        <span className="text-[11px] font-medium text-zinc-800 leading-snug mt-1.5 whitespace-pre-line">{value ?? "—"}</span>
      </div>
    );
  }

const DatasheetCard = forwardRef(function DatasheetCard({ data, modelImage }, ref) {
  const d = data;
  const flux = computeFlux(d);
  const lang = d.language || "ru";
  const L = t[lang];
  const P = PROFILE_LABELS[lang];
  const C = CONSTRUCTION_LABELS[lang];
  const CJ = CORNER_JOINT_LABELS[lang];
  const M = MOUNTING_LABELS[lang];
  const U = UNITS[lang];
  const loc = lang === "ru" ? "ru-RU" : "en-US";
  const linM = computeLinearMeters(d);
  const truncMode = d.truncation_mode || "angle";
  const truncField = `truncation_${truncMode}`;
  const truncLabelKey = truncMode === "angle" ? "truncationAngle" : truncMode === "chord" ? "truncationChord" : "truncationArc";
  const truncValue = d[truncField] ? (truncMode === "angle" ? `${d[truncField]}°` : `${d[truncField]} ${U.mm}`) : null;
  const luminaireType = d.luminaire_type || "linear";
  const typeDef = getTypeDef(luminaireType);
  const isLinear = luminaireType === "linear";
  const ctx = { flux, lang, U, loc, lv, formatWarranty };
  const visibleFields = getVisibleFields(d, typeDef);
  const subtitleType = isLinear
    ? ((SUBTITLE_MAP[lang] && SUBTITLE_MAP[lang][d.construction_type]) || SUBTITLE_MAP[lang].linear)
    : typeDef.label.ru;
  const subtitle = `${subtitleType} · Datasheet`;

  return (
    <div ref={ref} className="bg-white text-zinc-900 w-[800px] p-10 shadow-xl border-[3px] border-[#FFD500]" id="datasheet-print">
      <div className="flex items-start justify-between border-b-[3px] border-[#b8860b] pb-4">
        <div className="flex items-center gap-3">
          <img src={ECOLIFE_LOGO} alt="ecolife" className="h-11 w-auto rounded" />
          <div>
            <div className="text-[11px] uppercase tracking-[0.3em] text-zinc-400">{subtitle}</div>
            <h2 className="text-2xl font-semibold mt-0.5">{d.model || "—"}</h2>
            <div className="text-sm text-zinc-500 mt-0.5">
              {d.manufacturer ? `${d.manufacturer} · ` : ""}{L.article} {buildArticle(d) || "—"}
            </div>
          </div>
        </div>
        <div className="text-right text-[11px] space-y-1">
          <div className="text-zinc-700 font-medium">{d.company_phone || "—"}</div>
          <div className="text-zinc-700">{d.company_email || "—"}</div>
          <div className="text-zinc-400 mt-2">{L.profile}: {P[d.profile_type] || "—"}</div>
          <div className="text-zinc-400">{L.constructionType}: {C[d.construction_type] || "—"}</div>
          <div className="text-zinc-400">{d.construction_type === "linear"
            ? (d.length_mm ? `${d.length_mm} × ${d.width_mm} × ${d.height_mm} ${U.mm}` : "—")
            : (linM ? `${linM.toFixed(2)} ${U.m}` : "—")}</div>
        </div>
      </div>

      <div className={`grid ${isLinear ? "grid-cols-3" : "grid-cols-2"} gap-4 mt-4`}>
        {isLinear && (
          <div>
            <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 mb-2">{L.crossSection}</div>
            <div className="border border-zinc-200 rounded-md p-2 aspect-[3/2] bg-white">
              <ContourDrawing width_mm={d.width_mm} height_mm={d.height_mm} profile_type={d.profile_type} />
            </div>
            <div className="text-[10px] text-zinc-400 mt-2 text-center">{L.drawingNote}</div>
          </div>
        )}
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 mb-2">{L.lightDiagram}</div>
          <div className="border border-zinc-200 rounded-md p-2 aspect-[3/2] bg-white">
            <LightDiagram beam_angle={d.beam_angle} />
          </div>
          <div className="text-[10px] text-zinc-400 mt-2 text-center">{L.diagramNote}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 mb-2">{isLinear ? L.model3d : "Изображение"}</div>
          <div className="border border-zinc-200 rounded-md p-1 bg-white aspect-[3/2] flex items-center justify-center overflow-hidden">
            {(isLinear ? modelImage : d.custom_image_url) ? (
              <img src={isLinear ? modelImage : d.custom_image_url} alt="preview" className="w-full h-full object-contain" />
            ) : (
              <span className="text-[10px] text-zinc-300">—</span>
            )}
          </div>
        </div>
      </div>

      {(!d.description_disabled || d.description) && (
        <div className="mt-5 pt-4 border-t border-zinc-200">
          <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 mb-1">{L.description}</div>
          <p className="text-xs text-zinc-600 leading-relaxed whitespace-pre-line">{d.description || defaultDescription(d, lang)}</p>
        </div>
      )}

      <div className="mt-4 border border-zinc-200 rounded-md bg-zinc-50/50">
        <div className="grid grid-cols-4 gap-x-4 gap-y-3 p-4">
          {isLinear ? (
            <>
              <TechSpec label={L.power} value={flux.power ? `${flux.power} ${U.w}` : null} />
              <TechSpec label={L.fluxTotal} value={flux.total ? `${flux.total.toLocaleString(loc)} ${U.lm}` : null} />
              <TechSpec label={L.efficacy} value={flux.efficacy ? `${flux.efficacy} ${U.lmW}` : null} />
              <TechSpec label={L.colorTemp} value={d.color_temp_k ? `${d.color_temp_k} ${U.k}` : null} />
              <TechSpec label={L.cri} value={d.cri} />
              <TechSpec label={L.beamAngle} value={d.beam_angle ? `${d.beam_angle}°` : null} />
              <TechSpec label="UGR" value={d.ugr || null} />
              <TechSpec label={L.ipRating} value={d.ip_rating} />
              <TechSpec label={L.voltage} value={d.voltage} />
              <TechSpec label={L.driver} value={[d.driver_brand, d.driver_model].filter(Boolean).join("\n") || null} />
              <TechSpec label={L.led} value={[d.led_brand, d.led_model].filter(Boolean).join("\n") || null} />
              <TechSpec label={L.chipType} value={d.chip_type || null} />
              <TechSpec label={L.body} value={lv(d.material, lang)} />
              <TechSpec label={L.warranty} value={d.warranty_years ? formatWarranty(d.warranty_years, lang) : null} />
            </>
          ) : (
            visibleFields.map((key) => (
              <TechSpec key={key} label={getFieldLabel(key, lang, d)} value={renderField(key, d, ctx)} />
            ))
          )}
        </div>
        <div style={{ height: 6 }} />
      </div>

      {isLinear && (
      <div className="grid grid-cols-2 gap-8 mt-6">
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 mb-2">{L.optical}</div>
          <SpecRow label={L.efficacy} value={flux.efficacy ? `${flux.efficacy} ${U.lmW}` : null} />
          <SpecRow label={L.fluxTotal} value={flux.total ? `${flux.total.toLocaleString(loc)} ${U.lm}` : null} />
          <SpecRow label={L.fluxPerMeter} value={flux.perMeter ? `${flux.perMeter.toLocaleString(loc)} ${U.lmM}` : null} />
          <SpecRow label={L.power} value={flux.power ? `${flux.power} ${U.w}` : null} />
          <SpecRow label={L.colorTemp} value={d.color_temp_k ? `${d.color_temp_k} ${U.k}` : null} />
          <SpecRow label={L.cri} value={d.cri} />
          <SpecRow label={L.beamAngle} value={d.beam_angle ? `${d.beam_angle}°` : null} />
          <SpecRow label="UGR" value={d.ugr || null} />
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 mb-2">{L.construction}</div>
          <SpecRow label={L.linearMeters} value={linM ? `${linM.toFixed(2)} ${U.m}` : null} />
          {(d.construction_type === "ring" || d.construction_type === "circle") && <SpecRow label={L.radius} value={d.ring_radius_mm ? `${d.ring_radius_mm} ${U.mm}` : null} />}
          {d.construction_type === "circle" && <SpecRow label={L.ringWidth} value={d.width_mm ? `${d.width_mm} ${U.mm}` : null} />}
          {d.construction_type === "circle" && d.circle_truncated && <SpecRow label={L.truncated} value={lang === "ru" ? "Да" : "Yes"} />}
          {d.construction_type === "circle" && d.circle_truncated && <SpecRow label={L[truncLabelKey]} value={truncValue} />}
          {d.construction_type === "circle" && d.circle_truncated && d.truncation_round && <SpecRow label={L.truncationRound} value={lang === "ru" ? "Да" : "Yes"} />}
          {d.construction_type === "circle" && d.circle_truncated && d.truncation_round && <SpecRow label={L.cornerRadius} value={d.truncation_round_radius ? `${d.truncation_round_radius} ${U.mm}` : null} />}
          {d.construction_type === "polygon" && <SpecRow label={L.faces} value={d.faces || null} />}
          {d.construction_type === "polygon" && <SpecRow label={L.filled} value={d.filled ? (lang === "ru" ? "Да" : "Yes") : (lang === "ru" ? "Нет" : "No")} />}
          {d.construction_type === "polygon" && <SpecRow label={L.roundedCorners} value={d.rounded_corners ? (lang === "ru" ? "Да" : "Yes") : (lang === "ru" ? "Нет" : "No")} />}
          {d.construction_type === "polygon" && d.rounded_corners && <SpecRow label={L.cornerRadius} value={d.corner_radius_mm ? `${d.corner_radius_mm} ${U.mm}` : null} />}
          {d.construction_type !== "linear" && d.construction_type !== "ring" && d.construction_type !== "circle" && <SpecRow label={L.segments} value={(d.side_lengths || []).length || null} />}
          {d.construction_type !== "linear" && d.construction_type !== "circle" && <SpecRow label={L.cornerJoint} value={CJ[d.corner_joint] || null} />}
          {d.construction_type !== "linear" && d.construction_type !== "circle" && <SpecRow label={L.mounting} value={M[d.mounting] || null} />}
          <SpecRow label={L.ipRating} value={d.ip_rating} />
          <SpecRow label={L.voltage} value={d.voltage} />
          <SpecRow label={L.body} value={lv(d.material, lang)} />
          <SpecRow label={L.diffuser} value={lv(d.diffuser, lang)} />
          <SpecRow label={L.driver} value={[d.driver_brand, d.driver_model].filter(Boolean).join(" — ") || null} />
          <SpecRow label={L.led} value={[d.led_brand, d.led_model].filter(Boolean).join(" — ") || null} />
          <SpecRow label={L.chipType} value={d.chip_type || null} />
          <SpecRow label={L.emergency} value={[d.emergency_brand, d.emergency_model].filter(Boolean).join(" — ") || null} />
          <SpecRow label={L.smartSystem} value={(d.smart_system && d.smart_system !== "none") ? d.smart_system : null} />
          <SpecRow label={L.warranty} value={d.warranty_years ? formatWarranty(d.warranty_years, lang) : null} />
          <SpecRow label={L.lifetime} value={d.lifetime_h ? `${d.lifetime_h} ${U.h}` : null} />
          <SpecRow label={L.weight} value={d.weight_kg ? `${d.weight_kg} ${U.kg}/${U.m}` : null} />
          <SpecRow label={L.totalWeight} value={(d.weight_kg && linM) ? `${(d.weight_kg * linM).toFixed(2)} ${U.kg}` : null} />
        </div>
      </div>
      )}

      {(d.order_manager || d.contact_phone) && (
        <div className="mt-6 pt-3 border-t border-zinc-200 flex gap-6 text-xs">
          {d.order_manager && <span className="text-zinc-500">{L.managerShort}: <b className="text-zinc-800">{d.order_manager}</b></span>}
          {d.contact_phone && <span className="text-zinc-500">{L.phoneShort}: <b className="text-zinc-800">{d.contact_phone}</b></span>}
        </div>
      )}

      <div className="mt-6 pt-3 border-t border-zinc-200 flex justify-end items-center text-[10px] text-zinc-400">
        <span>{new Date().toLocaleDateString(loc)}</span>
      </div>
      <div className="mt-2 flex justify-between items-center text-[10px] text-zinc-500">
        <span>© {new Date().getFullYear()} {d.manufacturer || "EcoLife"} · {L.rightsReserved}</span>
        <span>{L.patent}: {d.patent_number || "—"}{d.patent_date ? ` · ${d.patent_date}` : ""}</span>
      </div>
    </div>
  );
});

export default DatasheetCard;