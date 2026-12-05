import express from "express";
import { getBills, getCollections, payBill } from "../controllers/billingController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", getBills);
router.get("/collections", getCollections);
router.patch("/:id/pay", payBill);

export default router;
