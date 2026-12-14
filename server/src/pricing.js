import { pool } from "./db.js";

export class QuoteError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Today's date in India as YYYY-MM-DD, so coupon and delivery dates match Indian time.
export const todayIST = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// A size in kg written for people: 0.5 becomes "500 g", 25 becomes "25 kg".
export const sizeText = (kg) => {
  const g = Math.round(Number(kg) * 1000);
  return g < 1000 ? `${g} g` : `${g / 1000} kg`;
};

const NOT_APPLICABLE =
  "This coupon is not applicable to this product or package size.";

// Does this coupon cover this cart item? No product = all products. No size = all sizes of that product.
const couponCovers = (k, item) =>
  (k.product_id == null || item.product_id === k.product_id) &&
  (k.size_kg == null ||
    Math.round(item.size * 1000) === Math.round(Number(k.size_kg) * 1000));

// Discount for ONE pack, in paise. Never more than the price of that pack.
const perPackDiscountPaise = (k, unitPaise) => {
  const raw =
    k.discount_type === "percent"
      ? Math.round((unitPaise * Number(k.amount)) / 100)
      : Math.round(Number(k.amount) * 100);
  return Math.min(raw, unitPaise);
};

// Works out items, coupons, discount and delivery options. All money is in paise (whole numbers).
// `db` can be the pool or a connection.
// Each coupon code applies to the packs it is assigned to. Each cart line takes the coupon that
// gives it the biggest discount. The discount is per pack and is multiplied by the quantity.
export async function computeQuote(db, { lines, stateId, rateId }) {
  const today = todayIST();

  // Combine duplicate lines.
  const merged = new Map();
  for (const l of lines) {
    const key = `${l.slug}:${l.size}`;
    merged.set(key, {
      ...l,
      qty: (merged.get(key)?.qty || 0) + l.qty,
      couponCode: merged.get(key)?.couponCode || l.couponCode,
    });
  }

  // Items, with prices taken from the database only.
  const items = [];
  for (const l of merged.values()) {
    const [rows] = await db.query(
      `SELECT k.id AS pack_id, k.size_kg, k.sku, k.price, k.stock, p.id AS product_id, p.name
       FROM product_packs k JOIN products p ON p.id = k.product_id
       WHERE p.slug = ? AND ROUND(k.size_kg * 1000) = ? AND p.is_active = 1 AND k.is_active = 1`,
      [l.slug, Math.round(l.size * 1000)],
    );
    const r = rows[0];
    if (!r)
      throw new QuoteError(400, "An item in your cart is no longer available");
    if (r.price == null)
      throw new QuoteError(
        400,
        `${r.name} ${sizeText(l.size)} cannot be ordered online yet`,
      );
    if (r.stock < l.qty)
      throw new QuoteError(
        409,
        `Only ${r.stock} left of ${r.name} ${sizeText(l.size)}`,
      );
    items.push({
      ...r,
      slug: l.slug,
      requestedCoupon: (l.couponCode || "").trim().toUpperCase() || null,
      size: Number(r.size_kg),
      qty: l.qty,
      unitPaise: Math.round(Number(r.price) * 100),
    });
  }

  const subtotalPaise = items.reduce((n, i) => n + i.unitPaise * i.qty, 0);
  // Weight is added up in whole grams, so sizes like 250 g never pick up rounding errors.
  const weightG = items.reduce(
    (n, i) => n + Math.round(i.size * 1000) * i.qty,
    0,
  );
  const weightKg = weightG / 1000;

  const [[state]] = await db.query(
    "SELECT id, code, name FROM states WHERE id = ?",
    [stateId],
  );
  if (!state) throw new QuoteError(400, "Choose a valid state");

  // Coupons. A cart line can take one coupon, and only one assigned to that exact product and
  // pack size, for this state and today. Each coupon is used on one line only. Checked here, on the
  // server, every time a quote or an order is made. Client amounts and codes are never trusted.
  // Only the codes the customer typed are looked up. Coupons the customer did not enter are never
  // loaded, listed or returned, so a coupon's existence is not revealed.
  const wanted = [...new Set(items.map((i) => i.requestedCoupon).filter(Boolean))];
  let couponRows = [];
  if (wanted.length) {
    [couponRows] = await db.query(
      `SELECT id, code, product_id, size_kg, discount_type, amount FROM special_coupons
       WHERE code IN (?) AND state_id = ? AND ? BETWEEN start_date AND end_date`,
      [wanted, state.id, today],
    );
  }
  const coupons = couponRows.map((k) => ({ ...k, amount: Number(k.amount) }));
  const couponErrors = [];
  const usedCodes = new Set();
  for (const item of items) {
    item.couponCode = null;
    item.discountPerPackPaise = 0;
    item.discountPaise = 0;
    if (!item.requestedCoupon) continue;

    const requested = item.requestedCoupon;
    const k = coupons.find((c) => c.code === requested);
    let message = null;
    if (!k) message = "This coupon is not valid for your state or today's date";
    else if (!couponCovers(k, item)) message = NOT_APPLICABLE;
    else if (usedCodes.has(k.code))
      message = "This coupon is already used on another item in your cart";
    if (message) {
      couponErrors.push({ code: requested, slug: item.slug, size: item.size, message });
      continue;
    }
    usedCodes.add(k.code);
    item.couponCode = k.code;
    item.discountPerPackPaise = perPackDiscountPaise(k, item.unitPaise);
    item.discountPaise = item.discountPerPackPaise * item.qty;
  }
  const appliedCoupons = items
    .filter((i) => i.couponCode)
    .map((i) => ({
      code: i.couponCode,
      slug: i.slug,
      size: i.size,
      discountPerPackPaise: i.discountPerPackPaise,
      discountPaise: i.discountPaise,
    }));
  const discountPaise = items.reduce((n, i) => n + i.discountPaise, 0);

  // Delivery options for this state, active today.
  const [rateRows] = await db.query(
    `SELECT m.id AS rate_id, m.delivery_id, m.courier_id, m.rate_per_kg, m.min_rate,
            d.code AS delivery_code, d.delivery_type, c.code AS courier_code, c.name AS courier_name
     FROM delivery_courier_rates m
     JOIN deliveries d ON d.id = m.delivery_id
     JOIN couriers c ON c.id = m.courier_id
     WHERE m.state_id = ? AND ? BETWEEN m.start_date AND m.end_date
       AND ? BETWEEN d.start_date AND d.end_date
     ORDER BY d.delivery_type, c.name`,
    [state.id, today, today],
  );
  const options = rateRows.map((r) => ({
    rateId: r.rate_id,
    deliveryId: r.delivery_id,
    courierId: r.courier_id,
    deliveryCode: r.delivery_code,
    deliveryType: r.delivery_type,
    courierCode: r.courier_code,
    courierName: r.courier_name,
    // The larger of the minimum rate and (weight x rate per kg), worked out in grams and paise.
    chargePaise: Math.max(
      Math.round(Number(r.min_rate) * 100),
      Math.round((weightG * Math.round(Number(r.rate_per_kg) * 100)) / 1000),
    ),
  }));

  const selected = rateId ? options.find((o) => o.rateId === rateId) || null : null;
  const shippingPaise = selected ? selected.chargePaise : null;
  const totalPaise = selected
    ? subtotalPaise - discountPaise + shippingPaise
    : null;

  return {
    items,
    state,
    weightKg,
    subtotalPaise,
    discountPaise,
    coupons: appliedCoupons,
    couponErrors,
    serviceable: options.length > 0,
    options,
    selected,
    shippingPaise,
    totalPaise,
  };
}