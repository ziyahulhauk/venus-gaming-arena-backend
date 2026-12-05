
import mongoose from "mongoose";

const extraSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    price: {
      type: Number,
      default: 0,
      min: 0,
    },
    qty: {
      type: Number,
      default: 1,
      min: 1,
    },
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    // Used when multiple tables are booked in one request.
    // Individual table bookings still have separate documents.
    bookingGroupId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true,
    },

    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    customerName: {
      type: String,
      required: true,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    customerKey: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },

    table: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Table",
      required: true,
      index: true,
    },

    tableType: {
      type: String,
      trim: true,
      default: "",
    },

    category: {
      type: String,
      trim: true,
      default: "",
    },

    // Scheduled booking details
    bookingDate: {
      type: String,
      required: true,
    },

    bookingTime: {
      type: String,
      required: true,
    },

    durationHours: {
      type: Number,
      required: true,
      min: 1,
      max: 8,
    },

    scheduledStart: {
      type: Date,
      required: true,
      index: true,
    },

    scheduledEnd: {
      type: Date,
      required: true,
      index: true,
    },

    // Actual playing session details
    actualStart: {
      type: Date,
      default: null,
    },

    actualEnd: {
      type: Date,
      default: null,
    },

    durationMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },

    players: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
      default: 1,
    },

    // Pricing details
    pricingMode: {
      type: String,
      enum: ["hourly", "per-person", "mixed"],
      default: "hourly",
    },

    ratePerPerson: {
      type: Number,
      default: 0,
      min: 0,
    },

    hourlyRate: {
      type: Number,
      default: 0,
      min: 0,
    },

    offPeakRate: {
      type: Number,
      default: 0,
      min: 0,
    },

    timeCharge: {
      type: Number,
      default: 0,
      min: 0,
    },

    extras: {
      type: [extraSchema],
      default: [],
    },

    totalAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Booking status
    status: {
      type: String,
      enum: [
        "Booked",
        "Playing",
        "Completed",
        "Cancelled",
      ],
      default: "Booked",
      index: true,
    },

    // Payment status
    paymentStatus: {
      type: String,
      enum: ["Pending", "Paid"],
      default: "Pending",
      index: true,
    },

    paidAt: {
      type: Date,
      default: null,
    },

    paymentMethod: {
      type: String,
      trim: true,
      default: "",
    },

    notes: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

// Customer session history
bookingSchema.index({
  customer: 1,
  createdAt: -1,
});

// Admin session listing
bookingSchema.index({
  status: 1,
  createdAt: -1,
});

// Table availability checking
bookingSchema.index({
  table: 1,
  status: 1,
  scheduledStart: 1,
  scheduledEnd: 1,
});

// Customer date-wise bookings
bookingSchema.index({
  customer: 1,
  bookingDate: 1,
  status: 1,
});

// Group bookings
bookingSchema.index({
  bookingGroupId: 1,
  createdAt: -1,
});

// Only one Playing booking per table.
bookingSchema.index(
  { table: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "Playing",
    },
  }
);

const Booking =
  mongoose.models.Booking ||
  mongoose.model("Booking", bookingSchema);

export default Booking;
