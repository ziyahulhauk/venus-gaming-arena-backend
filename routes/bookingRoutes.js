
import express from "express";

import {
  getBookings,
  getMySummary,
  getAvailableSlots,
  createBooking,
  startBooking,
  stopBooking,
  cancelBooking,
  adjustExtras,
    deleteCancelledBooking,
} from "../controllers/bookingController.js";

import {
  protect,
  adminOnly
} from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(protect);

// Customer + Admin
router.get("/", getBookings);
router.get("/summary", getMySummary);
router.get("/availability", getAvailableSlots);
router.post("/", createBooking);
router.patch("/:id/cancel", cancelBooking);
router.delete("/:id", deleteCancelledBooking);

// Admin only
router.patch("/:id/start", adminOnly, startBooking);
router.patch("/:id/stop", adminOnly, stopBooking);
router.patch("/:id/extras", adminOnly, adjustExtras);

export default router;
