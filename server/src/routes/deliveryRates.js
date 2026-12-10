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

const rateCreate = z.object({
  delivery_id: z.number().int().positive(),
  courier_id: z.number().int().positive(),
  state_id: z.number().int().positive().optional(),
  start_date: dateField,
  end_date: dateField,
  rate_per_kg: z.number().min(0).max(1000000),
  min_rate: z.number().min(0).max(1000000),
});

const SELECT = `SELECT m.id, m.delivery_id, m.courier_id, m.state_id,
  DATE_FORMAT(m.start_date, '%Y-%m-%d') AS start_date,
  DATE_FORMAT(m.end_date, '%Y-%m-%d') AS end_date,
  m.rate_per_kg, m.min_rate,
  d.code AS delivery_code, d.delivery_type,
  c.code AS courier_code, c.name AS courier_name,
  s.code AS state_code, s.name AS state_name
  FROM delivery_courier_rates m
  JOIN deliveries d ON d.id = m.delivery_id
  JOIN couriers c ON c.id = m.courier_id
  JOIN states s ON s.id = m.state_id`;

const tidy = (r) => ({
  ...r,
  rate_per_kg: Number(r.rate_per_kg),
  min_rate: Number(r.min_rate),
});

// Checks the rules. Returns { fail: {status, error} } or { state_id }.
async function check(d, excludeId = 0) {
  if (d.end_date < d.start_date)
    return { fail: { status: 400, error: "End date cannot be before the start date" } };

  const [[del]] = await pool.query(
    "SELECT state_id FROM deliveries WHERE id = ?",
    [d.delivery_id],
  );
  if (!del) return { fail: { status: 400, error: "Choose a valid delivery" } };

  if (d.state_id !== undefined && d.state_id !== del.state_id)
    return {
      fail: { status: 400, error: "The state must match the delivery's state" },
    };

  const [[cour]] = await pool.query("SELECT id FROM couriers WHERE id = ?", [
    d.courier_id,
  ]);
  if (!cour) return { fail: { status: 400, error: "Choose a valid courier" } };

  const [clash] = await pool.query(
    `SELECT id FROM delivery_courier_rates
     WHERE delivery_id = ? AND courier_id = ? AND state_id = ?
       AND id <> ? AND start_date <= ? AND end_date >= ? LIMIT 1`,
    [d.delivery_id, d.courier_id, del.state_id, excludeId, d.end_date, d.start_date],
  );
  if (clash.length)
    return {
      fail: {
        status: 409,
        error:
          "A rate for this delivery, courier and state already covers some of these dates",
      },
    };
  return { state_id: del.state_id };
}

router.get("/", async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `${SELECT} ORDER BY m.start_date DESC, d.code, c.code`,
    );
    res.json(rows.map(tidy));
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = rateCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const c = await check(d);
    if (c.fail) return res.status(c.fail.status).json({ error: c.fail.error });
    const [r] = await pool.query(
      `INSERT INTO delivery_courier_rates
       (delivery_id, courier_id, state_id, start_date, end_date, rate_per_kg, min_rate)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [d.delivery_id, d.courier_id, c.state_id, d.start_date, d.end_date, d.rate_per_kg, d.min_rate],
    );
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const [rows] = await pool.query(`${SELECT} WHERE m.id = ?`, [id]);
    if (!rows.length) return res.status(404).json({ error: "Mapping not found" });
    const old = tidy(rows[0]);

    // Saved values plus the changes sent.
    const merged = {
      delivery_id: old.delivery_id,
      courier_id: old.courier_id,
      start_date: old.start_date,
      end_date: old.end_date,
      rate_per_kg: old.rate_per_kg,
      min_rate: old.min_rate,
      ...req.body,
    };
    const parsed = rateCreate.safeParse(merged);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const c = await check(d, id);
    if (c.fail) return res.status(c.fail.status).json({ error: c.fail.error });
    await pool.query(
      `UPDATE delivery_courier_rates
       SET delivery_id = ?, courier_id = ?, state_id = ?, start_date = ?, end_date = ?,
           rate_per_kg = ?, min_rate = ?
       WHERE id = ?`,
      [d.delivery_id, d.courier_id, c.state_id, d.start_date, d.end_date, d.rate_per_kg, d.min_rate, id],
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const [r] = await pool.query(
      "DELETE FROM delivery_courier_rates WHERE id = ?",
      [id],
    );
    if (!r.affectedRows)
      return res.status(404).json({ error: "Mapping not found" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;