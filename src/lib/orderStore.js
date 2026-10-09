// Хранилище заказов в базе данных (сущность Order)
// Администратор видит все заказы, обычный пользователь — только свои (RLS)
import { base44 } from "@/api/base44Client";
import { getDefaultFields, buildTechDescFromFields } from "@/lib/techDescFields";

export async function getOrders() {
  return await base44.entities.Order.list("-created_date", 200);
}

export async function getActiveOrder() {
  const orders = await base44.entities.Order.filter(
    { status: "draft" },
    "-created_date",
    1
  );
  return orders[0] || null;
}

export async function nextOrderNumber() {
  const orders = await base44.entities.Order.list("-created_date", 200);
  const max = orders.reduce((m, o) => {
    const n = parseInt((o.number || "").replace(/\D/g, ""), 10);
    return isNaN(n) ? m : Math.max(m, n);
  }, 0);
  return `ORD-${String(max + 1).padStart(4, "0")}`;
}

export async function createOrder() {
  const number = await nextOrderNumber();
  const today = new Date().toISOString().slice(0, 10);
  return await base44.entities.Order.create({
    number,
    description: "",
    items: [],
    status: "draft",
    total_power: 0,
    total_flux: 0,
    total_sum: 0,
    total_items: 0,
    company_name: "GRANDTEK MMC",
    service_phone: "+99410 2624848",
    manager_name: "",
    manager_phone: "",
    order_date: today,
    has_vat: true,
    vat_rate: 18,
    watermark_opacity: 15,
  });
}

export async function addItem(datasheet, quantity, price) {
  let order = await getActiveOrder();
  if (!order) {
    order = await createOrder();
  }
  const item = {
    id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    model: datasheet.model || "",
    article: datasheet.article || "",
    name: datasheet.name || "",
    width_mm: Number(datasheet.width_mm) || 0,
    height_mm: Number(datasheet.height_mm) || 0,
    length_mm: Number(datasheet.length_mm) || 0,
    power_w: Number(datasheet.power_w) || 0,
    luminous_flux_lm: Number(datasheet.luminous_flux_lm) || 0,
    color_temp_k: Number(datasheet.color_temp_k) || 0,
    cri: Number(datasheet.cri) || 0,
    beam_angle: Number(datasheet.beam_angle) || 0,
    ip_rating: datasheet.ip_rating || "",
    voltage: datasheet.voltage || "",
    material: datasheet.material || "",
    body_color: datasheet.body_color || "",
    diffuser: datasheet.diffuser || "",
    driver_brand: datasheet.driver_brand || "",
    driver_model: datasheet.driver_model || "",
    led_brand: datasheet.led_brand || "",
    led_model: datasheet.led_model || "",
    warranty_years: Number(datasheet.warranty_years) || 0,
    profile_type: datasheet.profile_type || "rectangular",
    construction_type: datasheet.construction_type || "linear",
    side_lengths: datasheet.side_lengths || [],
    angles: datasheet.angles || [],
    ring_radius_mm: Number(datasheet.ring_radius_mm) || 0,
    light_direction: datasheet.light_direction || "down",
    rounded_corners: !!datasheet.rounded_corners,
    corner_radius_mm: Number(datasheet.corner_radius_mm) || 0,
    filled: !!datasheet.filled,
    view_angle: datasheet.view_angle || "iso",
    quantity: Number(quantity) || 1,
    price: Number(price) || 0,
    description_disabled: !!datasheet.description_disabled,
  };
  item.tech_desc = buildTechDescFromFields(item, item.quantity, getDefaultFields());
  const items = [...(order.items || []), item];
  const totals = computeTotals({ items });
  return await base44.entities.Order.update(order.id, {
    items,
    ...totals,
  });
}

export async function saveOrder(orderId, data) {
  const totals = computeTotals({ items: data.items });
  return await base44.entities.Order.update(orderId, {
    ...data,
    ...totals,
  });
}

export async function removeItem(orderId, itemId) {
  const orders = await base44.entities.Order.list("-created_date", 200);
  const order = orders.find((o) => o.id === orderId);
  if (!order) return;
  const items = (order.items || []).filter((i) => i.id !== itemId);
  const totals = computeTotals({ items });
  return await base44.entities.Order.update(orderId, {
    items,
    ...totals,
  });
}

export async function removeOrder(orderId) {
  return await base44.entities.Order.delete(orderId);
}

export function computeTotals(order) {
  if (!order) return { totalPower: 0, totalFlux: 0, totalItems: 0, totalSum: 0, vatAmount: 0, totalWithVat: 0, hasVat: false, vatRate: 0 };
  const totals = (order.items || []).reduce(
    (acc, i) => {
      acc.totalPower += (i.power_w || 0) * (i.quantity || 0);
      acc.totalFlux += (i.luminous_flux_lm || 0) * (i.quantity || 0);
      acc.totalItems += i.quantity || 0;
      acc.totalSum += (i.price || 0) * (i.quantity || 0);
      return acc;
    },
    { totalPower: 0, totalFlux: 0, totalItems: 0, totalSum: 0 }
  );
  totals.hasVat = order.has_vat !== false;
  totals.vatRate = Number(order.vat_rate) || 18;
  totals.vatAmount = totals.hasVat ? (totals.totalSum * totals.vatRate) / 100 : 0;
  totals.totalWithVat = totals.totalSum + totals.vatAmount;
  return totals;
}

export function subscribe(cb) {
  const unsubscribe = base44.entities.Order.subscribe((event) => cb());
  return unsubscribe;
}