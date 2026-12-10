import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { computeQuote, QuoteError } from "../pricing.js";

const router = Router();
router.use(requireAuth);

const quoteSchema = z.object({
  lines: z
    .array(
      z.object({
        slug: z.string().max(120),
        size: z.number().positive().max(1000),
        qty: z.number().int().min(1).max(1000),
      }),
    )
    .min(1)
    .max(50),
  stateId: z.number().int().positive(),
  couponCode: z.string().trim().max(30).optional(),
  rateId: z.number().int().positive().optional(),
});

router.post("/", async (req, res, next) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success)
    return res
      .status(400)
      .json({ error: "Please check your cart and delivery details" });
  try {
    const q = await computeQuote(pool, parsed.data);
    res.json({
      weightKg: q.weightKg,
      subtotalPaise: q.subtotalPaise,
      discountPaise: q.discountPaise,
      coupon: q.coupon,
      couponError: q.couponError,
      serviceable: q.serviceable,
      options: q.options.map((o) => ({
        rateId: o.rateId,
        deliveryType: o.deliveryType,
        courierName: o.courierName,
        chargePaise: o.chargePaise,
      })),
      selectedRateId: q.selected ? q.selected.rateId : null,
      shippingPaise: q.shippingPaise,
      totalPaise: q.totalPaise,
    });
  } catch (err) {
    if (err instanceof QuoteError)
      return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

export default router;