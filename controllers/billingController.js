
import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import ApiError from "../utils/apiError.js";
import { EXTRAS, dayStart, monthStart } from "../config/pricing.js";

// ==========================================
// GET BILLS
// Completed bookings + Pending payment summary
// ==========================================
export const getBills = async (req, res, next) => {
  try {
    const [bills, [owed]] = await Promise.all([
      Booking.find({ status: "Completed" })
        .populate("table", "tableNumber name type")
        .sort({ actualEnd: -1 })
        .limit(300)
        .lean(),

      Booking.aggregate([
        {
          $match: {
            status: "Completed",
            paymentStatus: "Pending",
          },
        },
        {
          $group: {
            _id: null,
            amount: { $sum: "$totalAmount" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    res.json({
      success: true,

      bills: bills.map((b) => ({
        ...b,
        customerName: b.customerName || "Unknown Customer",
        phone: b.phone || "",
        actualStart: b.actualStart || null,
        actualEnd: b.actualEnd || null,
        durationMinutes: Number(b.durationMinutes || 0),
        players: Number(b.players || 1),
        paymentStatus: b.paymentStatus || "Pending",
        paymentMethod: b.paymentMethod || "",
        paidAt: b.paidAt || null,
        totalAmount: Number(b.totalAmount || 0),
        extras: Array.isArray(b.extras) ? b.extras : [],
      })),

      extras: EXTRAS,

      outstanding: {
        amount: Number(owed?.amount || 0),
        count: Number(owed?.count || 0),
      },
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// GET COLLECTIONS
// Paid payments: Today / Last 7 days / Month
// ==========================================
export const getCollections = async (req, res, next) => {
  try {
    const range = ["today", "week", "month"].includes(req.query.range)
      ? req.query.range
      : "today";

    const since =
      range === "month"
        ? monthStart()
        : range === "week"
          ? new Date(dayStart().getTime() - 6 * 86400000)
          : dayStart();

    const payments = await Payment.find({
      status: "Paid",
      paidAt: { $gte: since },
    })
      .sort({ paidAt: -1 })
      .limit(500)
      .populate({
        path: "booking",
        select:
          "customerName phone players table actualStart actualEnd durationMinutes paymentStatus",
        populate: {
          path: "table",
          select: "tableNumber name type",
        },
      })
      .lean();

    const totals = {
      total: 0,
      cash: 0,
      upi: 0,
      count: payments.length,
    };

    for (const p of payments) {
      const amount = Number(p.amount || 0);

      totals.total += amount;

      if (p.method === "Cash") {
        totals.cash += amount;
      }

      if (p.method === "UPI") {
        totals.upi += amount;
      }
    }

    res.json({
      success: true,
      range,
      totals,

      payments: payments.map((p) => ({
        id: p._id,
        amount: Number(p.amount || 0),
        method: p.method || "",
        paidAt: p.paidAt || null,

        customerName:
          p.booking?.customerName || "Unknown Customer",

        phone: p.booking?.phone || "",
        players: Number(p.booking?.players || 1),

        station:
          p.booking?.table?.tableNumber ||
          p.booking?.table?.name ||
          "",

        actualStart: p.booking?.actualStart || null,
        actualEnd: p.booking?.actualEnd || null,

        durationMinutes: Number(
          p.booking?.durationMinutes || 0
        ),

        paymentStatus: "Paid",
      })),
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// PAY BILL
// Cash / UPI
// ==========================================
export const payBill = async (req, res, next) => {
  try {
    const { method } = req.body;

    if (!["Cash", "UPI"].includes(method)) {
      throw new ApiError(400, "Invalid payment method");
    }

    const booking = await Booking.findOne({
      _id: req.params.id,
      status: "Completed",
    });

    if (!booking) {
      throw new ApiError(400, "Bill not ready");
    }

    if (booking.paymentStatus === "Paid") {
      throw new ApiError(409, "Already paid");
    }

    let payment;

    try {
      payment = await Payment.create({
        booking: booking._id,
        amount: booking.totalAmount,
        method,
        status: "Paid",
        paidAt: new Date(),
      });
    } catch (err) {
      if (err.code === 11000) {
        throw new ApiError(409, "Already paid");
      }

      throw err;
    }

    booking.paymentStatus = "Paid";
    booking.paidAt = payment.paidAt;
    booking.paymentMethod = method;

    await booking.save();

    res.json({
      success: true,
      booking,
      payment,
    });
  } catch (error) {
    next(error);
  }
};
