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

// Works out items, discount and delivery options. All money is in paise (whole numbers).
// `db` can be the pool or a connection.
export async function computeQuote(db, { lines, stateId, couponCode, rateId }) {
  const today = todayIST();

  // Combine duplicate lines.
  const merged = new Map();
  for (const l of lines) {
    const key = `${l.slug}:${l.size}`;
    merged.set(key, { ...l, qty: (merged.get(key)?.qty || 0) + l.qty });
  }

  // Items, with prices taken from the database only.
  const items = [];
  for (const l of merged.values()) {
    const [rows] = await db.query(
      `SELECT k.id AS pack_id, k.sku, k.price, k.stock, p.id AS product_id, p.name
       FROM product_packs k JOIN products p ON p.id = k.product_id
       WHERE p.slug = ? AND k.size_kg = ? AND p.is_active = 1 AND k.is_active = 1`,
      [l.slug, l.size],
    );
    const r = rows[0];
    if (!r)
      throw new QuoteError(400, "An item in your cart is no longer available");
    if (r.price == null)
      throw new QuoteError(
        400,
        `${r.name} ${l.size} kg cannot be ordered online yet`,
      );
    if (r.stock < l.qty)
      throw new QuoteError(409, `Only ${r.stock} left of ${r.name} ${l.size} kg`);
    items.push({
      ...r,
      size: l.size,
      qty: l.qty,
      unitPaise: Math.round(Number(r.price) * 100),
    });
  }

  const subtotalPaise = items.reduce((n, i) => n + i.unitPaise * i.qty, 0);
  const weightKg = items.reduce((n, i) => n + i.size * i.qty, 0);

  const [[state]] = await db.query(
    "SELECT id, code, name FROM states WHERE id = ?",
    [stateId],
  );
  if (!state) throw new QuoteError(400, "Choose a valid state");

  // Coupon: must match the code, the state and today's date, and apply only to its product.
  let discountPaise = 0;
  let coupon = null;
  let couponError = null;
  const code = (couponCode || "").trim().toUpperCase();
  if (code) {
    const [[k]] = await db.query(
      `SELECT id, code, product_id, discount_type, amount FROM special_coupons
       WHERE code = ? AND state_id = ? AND ? BETWEEN start_date AND end_date`,
      [code, state.id, today],
    );
    if (!k) {
      couponError = "This coupon is not valid for your state or today's date";
    } else {
      const eligiblePaise = items
        .filter((i) => i.product_id === k.product_id)
        .reduce((n, i) => n + i.unitPaise * i.qty, 0);
      if (!eligiblePaise) {
        couponError = "This coupon does not apply to any item in your cart";
      } else {
        const amount = Number(k.amount);
        const raw =
          k.discount_type === "percent"
            ? Math.round((eligiblePaise * amount) / 100)
            : Math.round(amount * 100);
        discountPaise = Math.min(raw, eligiblePaise); // never more than the eligible items
        coupon = { code: k.code, discountType: k.discount_type, amount };
      }
    }
  }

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
    // The larger of the minimum rate and (weight x rate per kg).
    chargePaise: Math.max(
      Math.round(Number(r.min_rate) * 100),
      Math.round(weightKg * Number(r.rate_per_kg) * 100),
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
    coupon,
    couponError,
    serviceable: options.length > 0,
    options,
    selected,
    shippingPaise,
    totalPaise,
  };
}