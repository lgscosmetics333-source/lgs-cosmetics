import { Router } from "express";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { Product, SiteSetting } from "../models/index.js";
import { catalogOfferKey, readCatalogOffer } from "../services/catalogOfferService.js";

export const catalogOfferRoutes = Router();
catalogOfferRoutes.use(requireAuth, (req, res, next) => {
  if (req.user.role === "Offer Manager") return next();
  return requireAdmin(req, res, next);
});

catalogOfferRoutes.get("/", async (_req, res, next) => {
  try {
    const [offer, products] = await Promise.all([
      readCatalogOffer(),
      Product.findAll({ attributes: ["id", "name", "sku", "status"], order: [["name", "ASC"], ["id", "ASC"]] }),
    ]);
    const productIds = new Set(products.map((product) => String(product.id)));
    const overrides = Object.fromEntries(Object.entries(offer.overrides).filter(([id]) => productIds.has(id)));
    res.json({ success: true, data: { offer: { ...offer, overrides }, products } });
  } catch (error) {
    next(error);
  }
});

const validPercent = (value) => Number.isInteger(value) && value >= 0 && value <= 100;

catalogOfferRoutes.put("/", async (req, res, next) => {
  try {
    const { enabled, percent, overrides } = req.body ?? {};
    if (typeof enabled !== "boolean" || !validPercent(percent) ||
      !overrides || typeof overrides !== "object" || Array.isArray(overrides) ||
      Object.entries(overrides).some(([id, value]) => !/^[1-9]\d{0,9}$/.test(id) || !validPercent(value))) {
      return res.status(400).json({ success: false, message: "Enter whole discounts between 0 and 100%." });
    }

    const ids = Object.keys(overrides).map(Number);
    if (ids.length) {
      const count = await Product.count({ where: { id: ids } });
      if (count !== ids.length) {
        return res.status(400).json({ success: false, message: "An exception refers to a missing product. Reload the offer and try again." });
      }
    }

    const offer = { enabled, percent, overrides };
    await SiteSetting.upsert({ key: catalogOfferKey, value: offer });
    res.json({ success: true, data: offer });
  } catch (error) {
    next(error);
  }
});
