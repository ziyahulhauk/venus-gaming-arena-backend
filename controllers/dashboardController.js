import Booking from "../models/Booking.js";
import Payment from "../models/Payment.js";
import { dayStart, monthStart } from "../config/pricing.js";

const revenueSince = async since => {
  const [row] = await Payment.aggregate([
    { $match: { status: "Paid", paidAt: { $gte: since } } },
    { $group: { _id: null, total: { $sum: "$amount" } } }
  ]);
  return row?.total || 0;
};

export const getDashboard = async (req, res, next) => {
  try {
    const today = dayStart();
    const month = monthStart();

    const [totalBookings, activeGames, todayBookings, todayRevenue, monthlyRevenue, [owed]] =
      await Promise.all([
        Booking.countDocuments(),
        Booking.countDocuments({ status: "Playing" }),
        Booking.countDocuments({ createdAt: { $gte: today } }),
        revenueSince(today),
        revenueSince(month),
        Booking.aggregate([
          { $match: { status: "Completed", paymentStatus: "Pending" } },
          { $group: { _id: null, amount: { $sum: "$totalAmount" }, count: { $sum: 1 } } }
        ])
      ]);

    res.json({
      success: true,
      totalBookings, activeGames, todayBookings, todayRevenue, monthlyRevenue,
      outstandingAmount: owed?.amount || 0,
      outstandingCount: owed?.count || 0
    });
  } catch (error) {
    next(error);
  }
};
