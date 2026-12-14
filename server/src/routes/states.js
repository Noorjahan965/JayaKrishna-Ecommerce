import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const bad = (res) =>
  res.status(400).json({ error: "Please check the details you entered" });

const stateCreate = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/),
  name: z.string().trim().min(2).max(100),
});
const stateUpdate = stateCreate.partial();

router.get("/", async (_req, res, next) => {
  try {
    const [rows] = await pool.query("SELECT * FROM states ORDER BY name");
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = stateCreate.safeParse(req.body);
    if (!parsed.success) return bad(res);
    const [r] = await pool.query(
      "INSERT INTO states (code, name) VALUES (?, ?)",
      [parsed.data.code, parsed.data.name],
    );
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY")
      return res.status(409).json({ error: "That state code already exists" });
    next(err);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const parsed = stateUpdate.safeParse(req.body);
    if (!parsed.success || !id) return bad(res);
    const keys = Object.keys(parsed.data);
    if (!keys.length) return res.json({ ok: true });
    const [r] = await pool.query(
      `UPDATE states SET ${keys.map((k) => `\`${k}\` = ?`).join(", ")} WHERE id = ?`,
      [...keys.map((k) => parsed.data[k]), id],
    );
    if (!r.affectedRows)
      return res.status(404).json({ error: "State not found" });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY")
      return res.status(409).json({ error: "That state code already exists" });
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return bad(res);
    const [r] = await pool.query("DELETE FROM states WHERE id = ?", [id]);
    if (!r.affectedRows)
      return res.status(404).json({ error: "State not found" });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === "ER_ROW_IS_REFERENCED_2")
      return res
        .status(409)
        .json({ error: "This state is in use, so it cannot be deleted" });
    next(err);
  }
});

export default router;
