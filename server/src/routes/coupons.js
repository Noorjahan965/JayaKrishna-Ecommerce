import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const bad = (res) =>
  res.status(400).json({ error: "Please check the details you entered" });

const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const dateField = z.string().refine(isDate);

const couponCreate = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,30}$/),
  product_id: z.number().int().positive().nullable().optional(),
  size_kg: z.number().positive().max(1000).nullable().optional(),
  state_id: z.number().int().positive(),
  start_date: dateField,
  end_date: dateField,
  discount_type: z.enum(["percent", "fixed"]),
  amount: z.number().gt(0).max(1000000),
}).transform((d) => ({
  ...d,
  product_id: d.product_id ?? null,
  // a size only makes sense together with a product
  size_kg: d.product_id ? (d.size_kg ?? null) : null,
}));

const SELECT = `SELECT k.id, k.code, k.product_id, k.size_kg, k.state_id, k.discount_type, k.amount, k.created_at,
  DATE_FORMAT(k.start_date, '%Y-%m-%d') AS start_date,
  DATE_FORMAT(k.end_date, '%Y-%m-%d') AS end_date,
  p.name AS product_name,
  s.code AS state_code, s.name AS state_name
  FROM special_coupons k
  LEFT JOIN products p ON p.id = k.product_id
  JOIN states s ON s.id = k.state_id`;

const tidy = (r) => ({
  ...r,
  amount: Number(r.amount),
  size_kg: r.size_kg == null ? null : Number(r.size_kg),
});

// Rules that need more than the field types. Returns an error text or null.
function rules(d) {
  if (d.end_date < d.start_date) return "End date cannot be before the start date";
  if (d.discount_type === "percent" && d.amount > 100)
    return "A percentage discount cannot be more than 100";
  return null;
}

const dup = (res) =>
  res.status(409).json({ error: "That coupon code already exists" });
const badRef = (res) =>
  res.status(400).json({ error: "Choose a valid product and state" });

router.get("/", async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `${SELECT} ORDER BY k.start_date DESC, k.code`,
    );
    res.json(rows.map(tidy));
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = couponCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const problem = rules(d);
    if (problem) return res.status(400).json({ error: problem });
    const [r] = await pool.query(
      `INSERT INTO special_coupons
      (code, product_id, size_kg, state_id, start_date, end_date, discount_type, amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [d.code, d.product_id, d.size_kg, d.state_id, d.start_date, d.end_date, d.discount_type, d.amount],
    );
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
    if (err.code === "ER_NO_REFERENCED_ROW_2") return badRef(res);
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const [rows] = await pool.query(`${SELECT} WHERE k.id = ?`, [id]);
    if (!rows.length) return res.status(404).json({ error: "Coupon not found" });
    const old = tidy(rows[0]);

    // Saved values plus the changes sent.
    const merged = {
      code: old.code,
      product_id: old.product_id,
      size_kg: old.size_kg,
      state_id: old.state_id,
      start_date: old.start_date,
      end_date: old.end_date,
      discount_type: old.discount_type,
      amount: old.amount,
      ...req.body,
    };
    const parsed = couponCreate.safeParse(merged);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const problem = rules(d);
    if (problem) return res.status(400).json({ error: problem });
    await pool.query(
      `UPDATE special_coupons
      SET code = ?, product_id = ?, size_kg = ?, state_id = ?, start_date = ?, end_date = ?,
      discount_type = ?, amount = ?
       WHERE id = ?`,
      [d.code, d.product_id, d.size_kg, d.state_id, d.start_date, d.end_date, d.discount_type, d.amount, id],
    );
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
    if (err.code === "ER_NO_REFERENCED_ROW_2") return badRef(res);
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const [r] = await pool.query("DELETE FROM special_coupons WHERE id = ?", [id]);
    if (!r.affectedRows)
      return res.status(404).json({ error: "Coupon not found" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
