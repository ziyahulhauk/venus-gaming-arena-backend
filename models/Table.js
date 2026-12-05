import mongoose from "mongoose";
import { TYPE_NAMES } from "../config/pricing.js";

// A "table" is any bookable station: a snooker table or a PlayStation.
const tableSchema = new mongoose.Schema({
  tableNumber: { type: String, required: true, unique: true },
  type: { type: String, enum: TYPE_NAMES, required: true },
  hourlyRate: { type: Number, required: true },
  offPeakRate: { type: Number },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model("Table", tableSchema);
