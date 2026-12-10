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
  product_id: z.number().int().positive(),
  state_id: z.number().int().positive(),
  start_date: dateField,
  end_date: dateField,
  discount_type: z.enum(["percent", "fixed"]),
  amount: z.number().gt(0).max(1000000),
});

const SELECT = `SELECT k.id, k.code, k.product_id, k.pack_id, k.state_id, k.discount_type, k.amount, k.is_active,
  DATE_FORMAT(k.start_date, '%Y-%m-%d') AS start_date,
  DATE_FORMAT(k.end_date, '%Y-%m-%d') AS end_date,
  p.name AS product_name,
  s.code AS state_code, s.name AS state_name
  FROM special_coupons k
  JOIN products p ON p.id = k.product_id
  LEFT JOIN states s ON s.id = k.state_id`;

const tidy = (r) => ({ ...r, amount: Number(r.amount), is_active: !!r.is_active });

// Per-package coupons: a rupee discount on one package. State and dates are left empty.
const packageCreate = z.object({
  pack_id: z.number().int().positive(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/),
  amount: z.number().gt(0).max(1000000),
});
const packageUpdate = z.object({
  code: packageCreate.shape.code.optional(),
  amount: packageCreate.shape.amount.optional(),
  is_active: z.boolean().optional(),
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
       (code, product_id, state_id, start_date, end_date, discount_type, amount)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [d.code, d.product_id, d.state_id, d.start_date, d.end_date, d.discount_type, d.amount],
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
       SET code = ?, product_id = ?, state_id = ?, start_date = ?, end_date = ?,
           discount_type = ?, amount = ?
       WHERE id = ?`,
      [d.code, d.product_id, d.state_id, d.start_date, d.end_date, d.discount_type, d.amount, id],
    );
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
    if (err.code === "ER_NO_REFERENCED_ROW_2") return badRef(res);
    next(err);
  }
});

router.post("/packages", async (req, res, next) => {
  try {
    const parsed = packageCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const [[pack]] = await pool.query(
      "SELECT id, product_id, price FROM product_packs WHERE id = ?",
      [d.pack_id],
    );
    if (!pack) return badRef(res);
    if (pack.price == null)
      return res.status(400).json({ error: "Set a price for this package before adding a coupon" });
    if (d.amount > Number(pack.price))
      return res.status(400).json({ error: "The discount cannot be more than the package price" });
    const [existing] = await pool.query(
      "SELECT id FROM special_coupons WHERE pack_id = ?",
      [pack.id],
    );
    if (existing.length)
      return res.status(409).json({ error: "This package already has a coupon" });
    const [r] = await pool.query(
      `INSERT INTO special_coupons
       (code, product_id, pack_id, state_id, start_date, end_date, discount_type, amount, is_active)
       VALUES (?, ?, ?, NULL, NULL, NULL, 'fixed', ?, 1)`,
      [d.code, pack.product_id, pack.id, d.amount],
    );
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
    next(err);
  }
});

router.patch("/packages/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const parsed = packageUpdate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    // Inner join: only package coupons can be changed here.
    const [[row]] = await pool.query(
      `SELECT k.id, k.amount, p.price FROM special_coupons k
       JOIN product_packs p ON p.id = k.pack_id WHERE k.id = ?`,
      [id],
    );
    if (!row) return res.status(404).json({ error: "Coupon not found" });
    const amount = d.amount ?? Number(row.amount);
    if (row.price != null && amount > Number(row.price))
      return res.status(400).json({ error: "The discount cannot be more than the package price" });
    await pool.query(
      `UPDATE special_coupons
       SET code = COALESCE(?, code), amount = ?, is_active = COALESCE(?, is_active)
       WHERE id = ?`,
      [d.code ?? null, amount, d.is_active === undefined ? null : d.is_active ? 1 : 0, id],
    );
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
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