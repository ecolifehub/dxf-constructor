export function computeFlux(data) {
  const efficacy = Number(data.efficacy_lm_w) || 0;
  const power = Number(data.power_w) || 0;
  const lengthM = (Number(data.length_mm) || 0) / 1000;
  const total = Math.round(efficacy * power);
  const perMeter = lengthM > 0 ? Math.round(total / lengthM) : 0;
  return { efficacy, power, lengthM, total, perMeter };
}

export function buildArticle(d) {
  const width = String(d.width_mm ?? "").padStart(2, "0");
  const length = String(d.length_mm ?? "");
  const watts = String(d.power_w ?? "").padStart(2, "0");
  const kelvin = d.color_temp_k ? String(d.color_temp_k).slice(0, 2) : "";
  const color = d.body_color ? d.body_color.charAt(0).toUpperCase() : "";
  const em = d.emergency_brand ? "E" : "";
  const smartMap = { DALI: "D", TUYA: "T", ZIGBEE: "Z", CASAMBI: "C", BLE: "B", WIFI: "W" };
  const smart = d.smart_system && d.smart_system !== "none" ? (smartMap[d.smart_system] || "") : "";
  const t = d.construction_type;
  let faces = 0;
  if (t === "polygon") faces = Number(d.faces) || (Array.isArray(d.side_lengths) ? d.side_lengths.length : 0) || 0;
  else if (t === "linear") faces = 1;
  return `LDL ${width}${length}${watts}${kelvin}${color}${em}${smart} - ${faces}`;
}