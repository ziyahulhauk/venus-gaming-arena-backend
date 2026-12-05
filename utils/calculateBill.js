import ApiError from "./apiError.js";
import { PRICING, isOffPeak } from "../config/pricing.js";

// Billed per minute. Each minute uses the peak or off-peak rate for the
// clock time it was played in. A session is billed for at least minMinutes.
export const calculateBill = (startTime, endTime, peakRate, offPeakRate) => {
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();

  if (!Number.isFinite(start) || !Number.isFinite(end) ||
      end <= start || !(peakRate > 0)) {
    throw new ApiError(400, "Invalid billing information");
  }

  const lowRate = offPeakRate > 0 ? offPeakRate : peakRate;
  const durationMinutes = Math.ceil((end - start) / 60000);
  const billable = Math.max(durationMinutes, PRICING.minMinutes);

  let paise = 0;
  for (let i = 0; i < billable; i++) {
    const rate = isOffPeak(new Date(start + i * 60000)) ? lowRate : peakRate;
    paise += (rate * 100) / 60;
  }

  return { durationMinutes, totalAmount: Math.round(paise) / 100 };
};
