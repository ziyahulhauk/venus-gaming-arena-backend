import express from "express";
import { listCustomers, lookupCustomers } from "../controllers/customerController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect, adminOnly);

router.get("/", listCustomers);
router.get("/lookup", lookupCustomers);

export default router;
