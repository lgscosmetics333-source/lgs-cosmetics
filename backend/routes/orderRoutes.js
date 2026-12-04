import { emailConfigured } from "../services/orderEmailService.js";
import { Router } from "express";
import { Op } from "sequelize";
import { Order, OrderItem, OrderEvent, OrderEmail } from "../models/index.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { deleteOrder, orderDeletionBlockReason, updateOrder } from "../services/orderService.js";

export const orderRoutes = Router();

orderRoutes.use(requireAuth, requireAdmin);
const include = [{ model: OrderItem, as: "items" }, { model: OrderEvent, as: "events" }, { model: OrderEmail, as: "emails", attributes: ["id", "eventId", "status", "attempts", "sentAt", "lastError"] }];
orderRoutes.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1), limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const q = String(req.query.q || "").trim();
    const canDeleteOrders = req.user.role === "Super Admin";
    const archived = req.query.archived === "true";
    if (archived && !canDeleteOrders) {
      return res.status(403).json({ success: false, message: "Only a Super Admin can view archived orders." });
    }
    const where = { archivedAt: archived ? { [Op.ne]: null } : null };
    if (q) where[Op.or] = ["orderNumber", "customerName", "email", "phone"].map((field) => ({ [field]: { [Op.like]: `%${q}%` } }));
    const { rows, count } = await Order.findAndCountAll({ where, include, distinct: true, limit, offset: (page - 1) * limit, order: [["createdAt", "DESC"], [{ model: OrderEvent, as: "events" }, "id", "ASC"]] });
    const deletableOrderIds = [];
    const deletionBlockReasons = {};
    if (canDeleteOrders) {
      for (const order of rows) {
        const reason = orderDeletionBlockReason(order);
        if (reason) deletionBlockReasons[order.id] = reason;
        else deletableOrderIds.push(order.id);
      }
    }
    res.json({ success: true, data: rows, pagination: { page, limit, total: count, totalPages: Math.max(1, Math.ceil(count / limit)) }, notifications: { configured: emailConfigured() }, canDeleteOrders, deletableOrderIds, deletionBlockReasons });
  } catch (error) { next(error); }
});
orderRoutes.patch("/archive", async (req, res, next) => {
  if (req.user.role !== "Super Admin") {
    return res.status(403).json({ success: false, message: "Only a Super Admin can archive or restore orders." });
  }
  const { ids, archived } = req.body ?? {};
  if (typeof archived !== "boolean" || !Array.isArray(ids) || ids.length === 0 || ids.length > 100 ||
      !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
    return res.status(400).json({ success: false, message: "Select up to 100 valid orders." });
  }
  try {
    await Order.update({ archivedAt: archived ? new Date() : null }, {
      where: { id: { [Op.in]: ids }, archivedAt: archived ? null : { [Op.ne]: null } },
      silent: true,
    });
    res.json({ success: true });
  } catch (error) { next(error); }
});
orderRoutes.get("/:id", async (req, res, next) => {
  try {
    const order = await Order.findByPk(req.params.id, { include });
    if (!order) return res.status(404).json({ success: false, message: "Order not found." });
    res.json({ success: true, data: order });
  } catch (error) { next(error); }
});
orderRoutes.put("/:id", async (req, res, next) => {
  try { await updateOrder(req.params.id, req.body); res.json({ success: true, data: await Order.findByPk(req.params.id, { include }) }); }
  catch (error) { next(error); }
});
orderRoutes.delete("/:id", async (req, res, next) => {
  if (req.user.role !== "Super Admin") {
    return res.status(403).json({ success: false, message: "Only a Super Admin can delete orders." });
  }
  try {
    await deleteOrder(req.params.id);
    res.json({ success: true });
  } catch (error) { next(error); }
});
