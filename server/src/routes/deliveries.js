import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const bad = (res) =>
  res.status(400).json({ error: "Please check the details you entered" });

// A real calendar date written as YYYY-MM-DD.
const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const dateField = z.string().refine(isDate);

const deliveryCreate = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/),
  start_date: dateField,
  end_date: dateField,
  state_id: z.number().int().positive(),
  delivery_type: z.enum(["Air", "Road"]),
});
const deliveryUpdate = deliveryCreate.partial();

const dup = (res) =>
  res.status(409).json({ error: "That delivery code already exists" });
const badState = (res) =>
  res.status(400).json({ error: "Choose a valid state" });
const badPeriod = (res) =>
  res.status(400).json({ error: "End date cannot be before the start date" });

const SELECT = `SELECT d.id, d.code, d.delivery_type, d.state_id,
  DATE_FORMAT(d.start_date, '%Y-%m-%d') AS start_date,
  DATE_FORMAT(d.end_date, '%Y-%m-%d') AS end_date,
  s.code AS state_code, s.name AS state_name
  FROM deliveries d JOIN states s ON s.id = d.state_id`;

router.get("/", async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `${SELECT} ORDER BY d.start_date DESC, d.code`,
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = deliveryCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    if (d.end_date < d.start_date) return badPeriod(res);
    const [r] = await pool.query(
      `INSERT INTO deliveries (code, start_date, end_date, state_id, delivery_type)
       VALUES (?, ?, ?, ?, ?)`,
      [d.code, d.start_date, d.end_date, d.state_id, d.delivery_type],
    );
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
    if (err.code === "ER_NO_REFERENCED_ROW_2") return badState(res);
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const parsed = deliveryUpdate.safeParse(req.body);
    if (!parsed.success || !id) return bad(res);
    const keys = Object.keys(parsed.data);
    if (!keys.length) return res.json({ ok: true });

    // Check the period using the saved values plus the changes.
    const [rows] = await pool.query(`${SELECT} WHERE d.id = ?`, [id]);
    if (!rows.length)
      return res.status(404).json({ error: "Delivery not found" });
    const merged = { ...rows[0], ...parsed.data };
    if (merged.end_date < merged.start_date) return badPeriod(res);

    await pool.query(
      `UPDATE deliveries SET ${keys.map((k) => `\`${k}\` = ?`).join(", ")} WHERE id = ?`,
      [...keys.map((k) => parsed.data[k]), id],
    );
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") return dup(res);
    if (err.code === "ER_NO_REFERENCED_ROW_2") return badState(res);
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const [r] = await pool.query("DELETE FROM deliveries WHERE id = ?", [id]);
    if (!r.affectedRows)
      return res.status(404).json({ error: "Delivery not found" });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_ROW_IS_REFERENCED_2")
      return res
        .status(409)
        .json({ error: "This delivery is in use, so it cannot be deleted" });
    next(err);
  }
});

export default router;