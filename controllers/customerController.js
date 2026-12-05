
import Booking from "../models/Booking.js";

// Completed + Pending payment
const isUnpaid = {
  $and: [
    { $eq: ["$status", "Completed"] },
    { $eq: ["$paymentStatus", "Pending"] },
  ],
};

// Completed + Paid payment
const isPaid = {
  $and: [
    { $eq: ["$status", "Completed"] },
    { $eq: ["$paymentStatus", "Paid"] },
  ],
};

// Customer summary
const summarize = (match = {}) =>
  Booking.aggregate([
    {
      $match: {
        status: { $ne: "Cancelled" },
        customerKey: { $exists: true, $ne: null },
        ...match,
      },
    },
    {
      $sort: { createdAt: 1 },
    },
    {
      $group: {
        _id: "$customerKey",

        name: { $last: "$customerName" },
        phone: { $max: "$phone" },

        // Total bookings excluding cancelled
        sessions: { $sum: 1 },

        // Completed booking total
        billed: {
          $sum: {
            $cond: [
              { $eq: ["$status", "Completed"] },
              { $ifNull: ["$totalAmount", 0] },
              0,
            ],
          },
        },

        // Paid amount
        paid: {
          $sum: {
            $cond: [
              isPaid,
              { $ifNull: ["$totalAmount", 0] },
              0,
            ],
          },
        },

        // Pending amount
        unpaid: {
          $sum: {
            $cond: [
              isUnpaid,
              { $ifNull: ["$totalAmount", 0] },
              0,
            ],
          },
        },

        // Pending bill count
        unpaidCount: {
          $sum: {
            $cond: [isUnpaid, 1, 0],
          },
        },

        lastVisit: { $max: "$bookingDate" },
      },
    },
    {
      $sort: {
        unpaid: -1,
        lastVisit: -1,
      },
    },
    {
      $limit: 300,
    },
  ]);

// Get customer booking history
const getBookingHistory = async (customerKeys) => {
  if (!customerKeys.length) return [];

  const bookings = await Booking.find({
    customerKey: { $in: customerKeys },
    status: { $ne: "Cancelled" },
  })
    .populate("table", "name tableNumber tableType type")
    .sort({
      bookingDate: -1,
      createdAt: -1,
    })
    .lean();

  return bookings.map((booking) => {
    const totalAmount = Number(booking.totalAmount) || 0;

    const isCompleted = booking.status === "Completed";
    const isPaymentDone = booking.paymentStatus === "Paid";

    const paidAmount =
      isCompleted && isPaymentDone ? totalAmount : 0;

    const pendingAmount =
      isCompleted && !isPaymentDone ? totalAmount : 0;

    return {
      _id: booking._id,
      customerKey: booking.customerKey,

      // Customer information
      customerName: booking.customerName || "Unknown Customer",
      phone: booking.phone || "",

      // Table information
      table: booking.table || null,
      tableType: booking.tableType || booking.table?.tableType || "",
      category: booking.category || booking.table?.type || "",

      // Booking date and time
      bookingDate: booking.bookingDate || null,
      bookingTime: booking.bookingTime || "",

      // Scheduled session
      scheduledStart: booking.scheduledStart || null,
      scheduledEnd: booking.scheduledEnd || null,

      // Actual session
      actualStart: booking.actualStart || null,
      actualEnd: booking.actualEnd || null,

      // Duration
      durationHours: Number(booking.durationHours) || 0,
      durationMinutes: Number(booking.durationMinutes) || 0,

      // Billing
      timeCharge: Number(booking.timeCharge) || 0,
      extras: booking.extras || [],
      totalAmount,

      // Payment information
      paymentStatus: booking.paymentStatus || "Pending",
      paidAt: booking.paidAt || null,
      paymentMethod: booking.paymentMethod || "",

      paidAmount,
      pendingAmount,

      // Booking status
      status: booking.status || "Booked",
      createdAt: booking.createdAt || null,
    };
  });
};

// Format customer response
const shape = (customer, bookings = []) => ({
  key: customer._id,

  name: customer.name || "Unknown Customer",
  phone: customer.phone || "",

  sessions: Number(customer.sessions) || 0,

  billed: Number(customer.billed) || 0,
  paid: Number(customer.paid) || 0,
  unpaid: Number(customer.unpaid) || 0,

  unpaidCount: Number(customer.unpaidCount) || 0,
  lastVisit: customer.lastVisit || null,

  bookings,
});

// Create booking history map
const createHistoryMap = (bookingHistory) => {
  const historyMap = new Map();

  bookingHistory.forEach((booking) => {
    const key = String(booking.customerKey);

    if (!historyMap.has(key)) {
      historyMap.set(key, []);
    }

    historyMap.get(key).push(booking);
  });

  return historyMap;
};

// GET /customers
export const listCustomers = async (req, res, next) => {
  try {
    const rows = await summarize({});

    const customerKeys = rows.map((row) => row._id);

    const bookingHistory = await getBookingHistory(customerKeys);

    const historyMap = createHistoryMap(bookingHistory);

    const customers = rows.map((row) =>
      shape(
        row,
        historyMap.get(String(row._id)) || []
      )
    );

    res.json({
      success: true,
      customers,
    });
  } catch (error) {
    next(error);
  }
};

// GET /customers/lookup?q=...
// Customer search for admin booking form
export const lookupCustomers = async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();

    if (q.length < 2) {
      return res.json({
        success: true,
        customers: [],
      });
    }

    // Escape special regex characters
    const escapedQuery = q.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&"
    );

    const rx = new RegExp(escapedQuery, "i");

    const keys = (
      await Booking.distinct("customerKey", {
        status: { $ne: "Cancelled" },
        customerKey: { $exists: true, $ne: null },
        $or: [
          { customerName: rx },
          { phone: rx },
        ],
      })
    ).slice(0, 8);

    if (!keys.length) {
      return res.json({
        success: true,
        customers: [],
      });
    }

    const rows = await summarize({
      customerKey: { $in: keys },
    });

    const bookingHistory = await getBookingHistory(keys);

    const historyMap = createHistoryMap(bookingHistory);

    const customers = rows.map((row) =>
      shape(
        row,
        historyMap.get(String(row._id)) || []
      )
    );

    res.json({
      success: true,
      customers,
    });
  } catch (error) {
    next(error);
  }
};
