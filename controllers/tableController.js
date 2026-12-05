import Table from "../models/Table.js";
import Booking from "../models/Booking.js";
import ApiError from "../utils/apiError.js";
import { PRICING, EXTRAS, TYPE_NAMES, isOffPeak, tableRates } from "../config/pricing.js";

// status: "free" | "reserved" | "playing". Admin also gets the live session.
export const getTables = async (req, res, next) => {
  try {
    const admin = req.user.role === "admin";
    const offPeakNow = isOffPeak(new Date());

    const [tables, active] = await Promise.all([
      Table.find(admin ? {} : { isActive: true }).sort({ tableNumber: 1 }).lean(),
      Booking.find({
        $or: [
          { status: "Playing" },
          { status: "Booked", scheduledStart: { $exists: false } }
        ]
      }).select("table status customerName players actualStart extras").lean()
    ]);

    const live = new Map();
    for (const b of active) {
      const key = String(b.table);
      if (b.status === "Playing" || !live.has(key)) live.set(key, b);
    }

    res.json({
      success: true,
      pricing: {
        offPeakNow,
      offPeakStartHour: PRICING.offPeak?.startHour,
offPeakEndHour: PRICING.offPeak?.endHour,
        minMinutes: PRICING.minMinutes
      },
      extras: EXTRAS,
      types: TYPE_NAMES,
      tables: tables.map(t => {
        const info = PRICING.types[t.type] || {};
        const perPerson = info.mode === "person";
        const s = live.get(String(t._id));

        return {
          ...t,
          category: info.category || "snooker",
          perPerson,
          multiRate: perPerson ? info.multiRate : undefined,
          maxPlayers: info.maxPlayers || 8,
          status: !s ? "free" : s.status === "Playing" ? "playing" : "reserved",
          currentRate: perPerson
            ? info.rate
            : offPeakNow && t.offPeakRate > 0 ? t.offPeakRate : t.hourlyRate,
          session: admin && s ? {
            id: s._id,
            customerName: s.customerName,
            players: s.players || 1,
            actualStart: s.actualStart,
            status: s.status,
            extras: s.extras || []
          } : undefined
        };
      })
    });
  } catch (error) {
    next(error);
  }
};

export const createTable = async (req, res, next) => {
  try {
    const tableNumber = String(req.body.tableNumber || "").trim();
    const { type } = req.body;

    if (!tableNumber || !PRICING.types[type]) {
      throw new ApiError(400, "Valid table number and type are required");
    }

    const table = await Table.create({ tableNumber, type, ...tableRates(type) });
    res.status(201).json({ success: true, table });
  } catch (error) {
    next(error);
  }
};
