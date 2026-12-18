import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const bad = (res) =>
  res.status(400).json({ error: "Please check the details you entered" });

// The first three digits of an Indian pincode, for example 625.
const pincodeCreate = z.object({
  prefix: z.string().trim().regex(/^[0-9]{3}$/),
  state_id: z.number().int().positive(),
  area: z.string().trim().max(100).optional(),
});
const pincodeUpdate = pincodeCreate.partial();

const dup = (res) =>
  res.status(409).json({ error: "That pincode prefix already exists" });
const badState = (res) =>
  res.status(400).json({ error: "Choose a valid state" });

router.get("/", async (_req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.id, p.prefix, p.state_id, p.area, s.name AS state_name
       FROM pincode_prefixes p JOIN states s ON s.id = p.state_id
       ORDER BY p.prefix`,
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = pincodeCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const d = parsed.data;
    const [r] = await pool.query(
      "INSERT INTO pincode_prefixes (prefix, state_id, area) VALUES (?, ?, ?)",
      [d.prefix, d.state_id, d.area || null],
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
    const parsed = pincodeUpdate.safeParse(req.body);
    if (!parsed.success || !id) return bad(res);
    const data = { ...parsed.data };
    if (data.area !== undefined) data.area = data.area || null;
    const keys = Object.keys(data);
    if (!keys.length) return res.json({ ok: true });
    const [r] = await pool.query(
      `UPDATE pincode_prefixes SET ${keys.map((k) => `\`${k}\` = ?`).join(", ")} WHERE id = ?`,
      [...keys.map((k) => data[k]), id],
    );
    if (!r.affectedRows)
      return res.status(404).json({ error: "Pincode prefix not found" });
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
    const [r] = await pool.query("DELETE FROM pincode_prefixes WHERE id = ?", [id]);
    if (!r.affectedRows)
      return res.status(404).json({ error: "Pincode prefix not found" });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;