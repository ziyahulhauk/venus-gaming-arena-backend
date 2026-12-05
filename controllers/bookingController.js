
import mongoose from "mongoose";

import Booking from "../models/Booking.js";
import Table from "../models/Table.js";
import ApiError from "../utils/apiError.js";
import { calculateBill } from "../utils/calculateBill.js";
import { customerKeyFor, hasPhone } from "../utils/customerKey.js";
import { extrasTotal, round2 } from "../utils/extras.js";
import { EXTRAS, ratesFor } from "../config/pricing.js";

const isAdmin = (req) => req.user?.role === "admin";

const ACTIVE_STATUSES = ["Booked", "Playing"];

const sendError = (res, error) => {
  const status = error.statusCode || error.status || 500;

  return res.status(status).json({
    success: false,
    message: error.message || "Something went wrong",
  });
};

// Convert club-local IST date/time into UTC Date.
const makeISTDate = (dateString, timeString) => {
  if (!validDate(dateString)) {
    throw new ApiError(400, "Invalid booking date.");
  }

  if (timeString === "24:00") {
    const [year, month, day] = dateString.split("-").map(Number);

    return new Date(
      Date.UTC(year, month - 1, day + 1, -5, -30)
    );
  }

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeString)) {
    throw new ApiError(400, "Invalid booking time.");
  }

  const [year, month, day] = dateString.split("-").map(Number);
  const [hours, minutes] = timeString.split(":").map(Number);

  return new Date(
    Date.UTC(year, month - 1, day, hours - 5, minutes - 30)
  );
};

const validDate = (value) => {
  if (typeof value !== "string") return false;

  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 2020 || year > 2100) return false;
  if (month < 1 || month > 12) return false;

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const validateBookingDate = (bookingDate) => {
  if (!validDate(bookingDate)) {
    throw new ApiError(400, "Please select a valid booking date.");
  }
};

const validateBookingTime = (bookingTime) => {
  if (
    !bookingTime ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(bookingTime)
  ) {
    throw new ApiError(400, "Please select a valid booking time.");
  }

  const [hours, minutes] = bookingTime.split(":").map(Number);

  if (hours < 11) {
    throw new ApiError(
      400,
      "Bookings are available from 11:00 AM to midnight."
    );
  }

  if (hours === 23 && minutes > 0) {
    throw new ApiError(400, "The club closes at midnight.");
  }
};

const validateDuration = (value) => {
  const duration = Number(value);

  if (
    !Number.isFinite(duration) ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 8
  ) {
    throw new ApiError(
      400,
      "Booking duration must be between 1 and 8 hours."
    );
  }

  return duration;
};

const validatePlayers = (value) => {
  const players = Number(value);

  if (
    !Number.isInteger(players) ||
    players < 1 ||
    players > 10
  ) {
    throw new ApiError(400, "Please select a valid number of players.");
  }

  return players;
};

const normalizeTableIds = (body) => {
  const raw =
    body.tableIds ||
    (body.tableId ? [body.tableId] : []);

  if (!Array.isArray(raw)) {
    throw new ApiError(400, "Invalid table selection.");
  }

  const ids = [...new Set(raw.map(String))];

  if (!ids.length) {
    throw new ApiError(400, "Please select a table.");
  }

  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    throw new ApiError(400, "Invalid table selected.");
  }

  return ids;
};

const getDayRange = (dateString) => {
  const start = makeISTDate(dateString, "00:00");
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return { start, end };
};

const getScheduledTimes = (
  bookingDate,
  bookingTime,
  durationHours
) => {
  const start = makeISTDate(bookingDate, bookingTime);

  const end = new Date(
    start.getTime() + durationHours * 60 * 60 * 1000
  );

  return { start, end };
};

const findTableConflict = async ({
  tableId,
  scheduledStart,
  scheduledEnd,
  excludeBookingId,
}) => {
  const query = {
    table: tableId,
    status: { $in: ACTIVE_STATUSES },
    $or: [
      {
        scheduledStart: { $lt: scheduledEnd },
        scheduledEnd: { $gt: scheduledStart },
      },
      {
        scheduledStart: { $exists: false },
        status: "Playing",
      },
    ],
  };

  if (excludeBookingId) {
    query._id = { $ne: excludeBookingId };
  }

  return Booking.findOne(query);
};

const getTableRates = (table, players = 1) => {
  const type =
    table.tableType ||
    table.type ||
    table.category;

  let configuredRates;

  try {
    configuredRates = ratesFor(type, players);
  } catch (error) {
    throw new ApiError(
      400,
      `Pricing is not configured for table type: ${type}.`
    );
  }

  return {
    pricingMode:
      configuredRates.ratePerPerson > 0
        ? "per-person"
        : "hourly",

    ratePerPerson: Number(
      configuredRates.ratePerPerson || 0
    ),

    hourlyRate: Number(
      configuredRates.hourlyRate || 0
    ),

    offPeakRate: Number(
      configuredRates.offPeakRate || 0
    ),
  };
};

const getBookingOwnerQuery = (req) => {
  if (isAdmin(req)) return {};

  return { customer: req.user._id };
};

/*
|--------------------------------------------------------------------------
| GET BOOKINGS
|--------------------------------------------------------------------------
*/
export const getBookings = async (req, res) => {
  try {
    const bookings = await Booking.find(getBookingOwnerQuery(req))
      .populate("table", "tableNumber tableType type category status")
      .populate("customer", "name email")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    return res.json({
      success: true,
      bookings,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| GET MY SUMMARY
|--------------------------------------------------------------------------
*/
export const getMySummary = async (req, res) => {
  try {
    const unpaidBookings = await Booking.find({
      customer: req.user._id,
      status: { $ne: "Cancelled" },
      paymentStatus: { $ne: "Paid" },
    }).select("totalAmount");

    const pendingAmount = round2(
      unpaidBookings.reduce(
        (total, booking) =>
          total + Number(booking.totalAmount || 0),
        0
      )
    );

    return res.json({
      success: true,
      pendingAmount,
      pendingCount: unpaidBookings.length,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| GET AVAILABLE SLOTS
|--------------------------------------------------------------------------
*/
export const getAvailableSlots = async (req, res) => {
  try {
    const tableIds = normalizeTableIds(req.query);

    const bookingDate = String(
      req.query.bookingDate || ""
    );

    const durationHours = validateDuration(
      req.query.durationHours
    );

    validateBookingDate(bookingDate);

    const tables = await Table.find({
      _id: { $in: tableIds },
      isActive: { $ne: false },
    });

    if (tables.length !== tableIds.length) {
      throw new ApiError(
        404,
        "One or more selected tables were not found."
      );
    }

    const { start: dayStart, end: dayEnd } =
      getDayRange(bookingDate);

    const existingBookings = await Booking.find({
      table: { $in: tableIds },
      status: { $in: ACTIVE_STATUSES },
      scheduledStart: { $lt: dayEnd },
      scheduledEnd: { $gt: dayStart },
    }).select(
      "table scheduledStart scheduledEnd status"
    );

    const now = new Date();
    const slots = [];

    for (let hour = 11; hour < 24; hour++) {
      const bookingTime =
        `${String(hour).padStart(2, "0")}:00`;

      const { start, end } = getScheduledTimes(
        bookingDate,
        bookingTime,
        durationHours
      );

      const closingTime = makeISTDate(
        bookingDate,
        "24:00"
      );

      const isWithinClosingTime = end <= closingTime;
      const isFuture = start > now;

      const conflicts = tables.filter((table) =>
        existingBookings.some((booking) => {
          if (
            String(booking.table) !== String(table._id)
          ) {
            return false;
          }

          if (
            !booking.scheduledStart ||
            !booking.scheduledEnd
          ) {
            return booking.status === "Playing";
          }

          return (
            booking.scheduledStart < end &&
            booking.scheduledEnd > start
          );
        })
      );

      slots.push({
        time: bookingTime,
        available:
          isWithinClosingTime &&
          isFuture &&
          conflicts.length === 0,
        unavailableTables: conflicts.map((table) => ({
          _id: table._id,
          tableNumber: table.tableNumber,
        })),
      });
    }

    return res.json({
      success: true,
      date: bookingDate,
      durationHours,
      slots,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| CREATE BOOKING
|--------------------------------------------------------------------------
*/
export const createBooking = async (req, res) => {
  const createdIds = [];

  try {
    const tableIds = normalizeTableIds(req.body);

    const bookingDate = String(
      req.body.bookingDate || ""
    );

    const bookingTime = String(
      req.body.bookingTime || ""
    );

    const durationHours = validateDuration(
      req.body.durationHours
    );

    const players = validatePlayers(req.body.players);

    validateBookingDate(bookingDate);
    validateBookingTime(bookingTime);

    const { start: scheduledStart, end: scheduledEnd } =
      getScheduledTimes(
        bookingDate,
        bookingTime,
        durationHours
      );

    const closingTime = makeISTDate(
      bookingDate,
      "24:00"
    );

    if (scheduledEnd > closingTime) {
      throw new ApiError(
        400,
        "Selected duration goes beyond closing time."
      );
    }

    if (scheduledStart <= new Date()) {
      throw new ApiError(
        400,
        "Please select a future booking time."
      );
    }

    const tables = await Table.find({
      _id: { $in: tableIds },
      isActive: { $ne: false },
    });

    if (tables.length !== tableIds.length) {
      throw new ApiError(
        404,
        "One or more selected tables are unavailable."
      );
    }

    const customerName = isAdmin(req)
      ? String(req.body.customerName || "").trim()
      : String(
          req.user.name || req.user.fullName || ""
        ).trim();

    const phone = isAdmin(req)
      ? String(req.body.phone || "").trim()
      : String(req.user.phone || "").trim();

    if (!customerName) {
      throw new ApiError(
        400,
        "Customer name is required."
      );
    }

    if (isAdmin(req) && !hasPhone(phone)) {
      throw new ApiError(
        400,
        "Please enter a valid customer phone number."
      );
    }

    if (
      isAdmin(req) &&
      req.body.customerId &&
      !mongoose.Types.ObjectId.isValid(req.body.customerId)
    ) {
      throw new ApiError(400, "Invalid customer selected.");
    }

    const customerKey = customerKeyFor({
      name: customerName,
      phone,
      customer: req.user._id,
    });

    for (const table of tables) {
      const conflict = await findTableConflict({
        tableId: table._id,
        scheduledStart,
        scheduledEnd,
      });

      if (conflict) {
        throw new ApiError(
          409,
          `Table ${table.tableNumber || ""} is already booked for this time.`
        );
      }
    }

    const bookingGroupId =
      tableIds.length > 1
        ? new mongoose.Types.ObjectId()
        : undefined;

    for (const table of tables) {
      const rates = getTableRates(table, players);

      const bookingData = {
        customer: isAdmin(req)
          ? req.body.customerId || req.user._id
          : req.user._id,

        customerName,
        phone,
        customerKey,
        players,

        table: table._id,
        tableType:
          table.tableType ||
          table.type ||
          table.category,

        bookingDate,
        bookingTime,
        durationHours,

        scheduledStart,
        scheduledEnd,

        pricingMode: rates.pricingMode,
        ratePerPerson: rates.ratePerPerson,
        hourlyRate: rates.hourlyRate,
        offPeakRate: rates.offPeakRate,

        status: "Booked",
        paymentStatus: "Pending",
        extras: [],
        totalAmount: 0,
      };

      if (bookingGroupId) {
        bookingData.bookingGroupId = bookingGroupId;
      }

      const booking = await Booking.create(bookingData);

      createdIds.push(booking._id);
    }

    const populatedBookings = await Booking.find({
      _id: { $in: createdIds },
    })
      .populate("table", "tableNumber tableType type category status")
      .populate("customer", "name email");

    return res.status(201).json({
      success: true,
      message: "Booking successful!",
      bookings: populatedBookings,
      booking: populatedBookings[0],
    });
  } catch (error) {
    if (createdIds.length) {
      await Booking.deleteMany({
        _id: { $in: createdIds },
      }).catch(() => {});
    }

    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| START BOOKING
|--------------------------------------------------------------------------
*/


export const startBooking = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw new ApiError(400, "Invalid booking ID.");
    }

    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      throw new ApiError(404, "Booking not found.");
    }

    if (booking.status !== "Booked") {
      throw new ApiError(
        400,
        `Only reserved bookings can be started. Current status: ${booking.status}`
      );
    }

    const now = new Date();

    // Get pricing if the saved hourly rate is missing.
    if (Number(booking.hourlyRate || 0) <= 0) {
      const type = booking.tableType || booking.category;

      let rates;

      try {
        rates = ratesFor(type, booking.players || 1);
      } catch (error) {
        console.error("START PRICING ERROR:", error);
        throw new ApiError(
          400,
          `Pricing not configured for table type: ${type || "Unknown"}`
        );
      }

      if (!rates || Number(rates.hourlyRate || 0) <= 0) {
        throw new ApiError(400, "Valid booking pricing was not found.");
      }

      booking.hourlyRate = Number(rates.hourlyRate || 0);
      booking.offPeakRate = Number(
        rates.offPeakRate || rates.hourlyRate || 0
      );
      booking.ratePerPerson = Number(rates.ratePerPerson || 0);
    }

    // IMPORTANT: Always normalize old pricingMode values.
    const currentMode = String(
      booking.pricingMode || ""
    ).trim().toLowerCase();

    if (
      Number(booking.ratePerPerson || 0) > 0 ||
      currentMode === "person" ||
      currentMode === "per-person"
    ) {
      booking.pricingMode = "per-person";
    } else if (currentMode === "mixed") {
      booking.pricingMode = "mixed";
    } else {
      booking.pricingMode = "hourly";
    }

    if (Number(booking.hourlyRate) <= 0) {
      throw new ApiError(400, "Booking hourly rate is missing.");
    }

    booking.status = "Playing";
    booking.actualStart = now;
    booking.actualEnd = null;

    await booking.save();

    const result = await Booking.findById(booking._id)
      .populate("table", "tableNumber tableType type category status")
      .populate("customer", "name email");

    return res.json({
      success: true,
      message: "Session started successfully.",
      booking: result,
    });
  } catch (error) {
    console.error("START BOOKING ERROR:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This table already has an active playing session.",
      });
    }

    return sendError(res, error);
  }
};



/*
|--------------------------------------------------------------------------
| STOP BOOKING
|--------------------------------------------------------------------------
*/
export const stopBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      throw new ApiError(404, "Booking not found.");
    }

    if (booking.status !== "Playing") {
      throw new ApiError(
        400,
        `Session cannot stop. Current status: ${booking.status}`
      );
    }

    if (!booking.actualStart) {
      throw new ApiError(
        400,
        "Session start time is missing."
      );
    }

    const now = new Date();

    const peakRate = Number(booking.hourlyRate || 0);

    const offPeakRate = Number(
      booking.offPeakRate || peakRate
    );

    if (peakRate <= 0) {
      throw new ApiError(
        400,
        "Session hourly rate is missing."
      );
    }

    const bill = calculateBill(
      booking.actualStart,
      now,
      peakRate,
      offPeakRate
    );

    booking.actualEnd = now;
    booking.durationMinutes = bill.durationMinutes;

    booking.timeCharge = round2(
      Number(bill.totalAmount || 0)
    );

    const extraAmount = extrasTotal(
      booking.extras || []
    );

    booking.totalAmount = round2(
      booking.timeCharge + extraAmount
    );

    booking.status = "Completed";
    booking.paymentStatus = "Pending";

    await booking.save();

    const result = await Booking.findById(booking._id)
      .populate("table", "tableNumber tableType type category status")
      .populate("customer", "name email");

    return res.json({
      success: true,
      message: "Session completed successfully.",
      booking: result,
    });
  } catch (error) {
    console.error("STOP BOOKING ERROR:", error);
    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| CANCEL BOOKING
|--------------------------------------------------------------------------
*/
export const cancelBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      throw new ApiError(404, "Booking not found.");
    }

    if (
      !isAdmin(req) &&
      String(booking.customer) !== String(req.user._id)
    ) {
      throw new ApiError(
        403,
        "You cannot cancel this booking."
      );
    }

    if (booking.status !== "Booked") {
      throw new ApiError(
        400,
        "Only reserved bookings can be cancelled."
      );
    }

    booking.status = "Cancelled";

    await booking.save();

    return res.json({
      success: true,
      message: "Booking cancelled.",
      booking,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| ADJUST EXTRAS
|--------------------------------------------------------------------------
*/
export const adjustExtras = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      throw new ApiError(404, "Booking not found.");
    }

    if (!["Playing", "Completed"].includes(booking.status)) {
      throw new ApiError(
        400,
        "Extras can only be added to playing or completed sessions."
      );
    }

    const incomingExtras = Array.isArray(req.body.extras)
      ? req.body.extras
      : [];

    const normalizedExtras = incomingExtras.map((item) => {
      const name = String(item.name || "").trim();

      const qty = Number(item.qty || 1);

      const configuredExtra = EXTRAS.find(
        (extra) =>
          String(extra.name).toLowerCase() ===
          name.toLowerCase()
      );

      const price = Number(
        item.price ?? configuredExtra?.price ?? 0
      );

      if (
        !name ||
        !Number.isInteger(qty) ||
        qty < 1 ||
        !Number.isFinite(price) ||
        price < 0
      ) {
        throw new ApiError(400, "Invalid extra item.");
      }

      return {
        name,
        price,
        qty,
      };
    });

    booking.extras = normalizedExtras;

    const extraAmount = extrasTotal(normalizedExtras);
    const timeCharge = Number(booking.timeCharge || 0);

    booking.totalAmount = round2(
      timeCharge + extraAmount
    );

    await booking.save();

    const result = await Booking.findById(booking._id)
      .populate("table", "tableNumber tableType type category status")
      .populate("customer", "name email");

    return res.json({
      success: true,
      message: "Extras updated.",
      booking: result,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

/*
|--------------------------------------------------------------------------
| DELETE CANCELLED BOOKING
|--------------------------------------------------------------------------
*/
export const deleteCancelledBooking = async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      throw new ApiError(404, "Booking not found.");
    }

    if (
      !isAdmin(req) &&
      String(booking.customer) !== String(req.user._id)
    ) {
      throw new ApiError(
        403,
        "You cannot delete this booking."
      );
    }

    if (booking.status !== "Cancelled") {
      throw new ApiError(
        400,
        "Please cancel the booking before deleting it."
      );
    }

    await booking.deleteOne();

    return res.json({
      success: true,
      message: "Cancelled booking permanently deleted.",
    });
  } catch (error) {
    return sendError(res, error);
  }
};
