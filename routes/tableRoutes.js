import express from "express";
import { getTables, createTable } from "../controllers/tableController.js";
import { protect, adminOnly } from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

router.get("/", getTables);
router.post("/", adminOnly, createTable);

export default router;
