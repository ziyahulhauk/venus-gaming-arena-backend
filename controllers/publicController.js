import Table from "../models/Table.js";
import Booking from "../models/Booking.js";
import { PRICING, EXTRAS, isOffPeak } from "../config/pricing.js";

// Public website: prices and live availability. No customer data.
export const getPublicInfo = async (req, res, next) => {
  try {
    const [tables, active] = await Promise.all([
      Table.find({ isActive: true }).select("type").lean(),
      Booking.find({
        $or: [
          { status: "Playing" },
          { status: "Booked", scheduledStart: { $exists: false } }
        ]
      }).select("table").lean()
    ]);

    const busy = new Set(active.map(b => String(b.table)));
    const counts = {};
    for (const t of await Table.find({ isActive: true }).select("type").lean()) {
      counts[t.type] ||= { count: 0, free: 0 };
      counts[t.type].count++;
      if (!busy.has(String(t._id))) counts[t.type].free++;
    }

    res.json({
      success: true,
      offPeak: { ...PRICING.offPeak, now: isOffPeak(new Date()) },
      minMinutes: PRICING.minMinutes,
      extras: EXTRAS,
      stations: Object.entries(PRICING.types)
        .filter(([type]) => counts[type])
        .map(([type, info]) => ({
          type,
          category: info.category,
          mode: info.mode,
          peak: info.peak,
          offPeak: info.offPeak,
          rate: info.rate,
          multiRate: info.multiRate,
          maxPlayers: info.maxPlayers,
          count: counts[type].count,
          free: counts[type].free
        }))
    });
  } catch (error) {
    next(error);
  }
};
