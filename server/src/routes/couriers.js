import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const bad = (res) =>
  res.status(400).json({ error: "Please check the details you entered" });

const courierCreate = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/),
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().min(5).max(300),
  state_id: z.number().int().positive(),
});
const courierUpdate = courierCreate.partial();

const dup = (res) =>
  res.status(409).json({ error: "That courier code already exists" });
const badState = (res) =>
  res.status(400).json({ error: "Choose a valid state" });

router.get("/", async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.*, s.code AS state_code, s.name AS state_name
       FROM couriers c JOIN states s ON s.id = c.state_id
       ORDER BY c.name`,
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = courierCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const [r] = await pool.query(
      "INSERT INTO couriers (code, name, address, state_id) VALUES (?, ?, ?, ?)",
      [d.code, d.name, d.address, d.state_id],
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
    const parsed = courierUpdate.safeParse(req.body);
    if (!parsed.success || !id) return bad(res);
    const keys = Object.keys(parsed.data);
    if (!keys.length) return res.json({ ok: true });
    const [r] = await pool.query(
      `UPDATE couriers SET ${keys.map((k) => `\`${k}\` = ?`).join(", ")} WHERE id = ?`,
      [...keys.map((k) => parsed.data[k]), id],
    );
    if (!r.affectedRows)
      return res.status(404).json({ error: "Courier not found" });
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
    const [r] = await pool.query("DELETE FROM couriers WHERE id = ?", [id]);
    if (!r.affectedRows)
      return res.status(404).json({ error: "Courier not found" });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_ROW_IS_REFERENCED_2")
      return res
        .status(409)
        .json({ error: "This courier is in use, so it cannot be deleted" });
    next(err);
  }
});

export default router;