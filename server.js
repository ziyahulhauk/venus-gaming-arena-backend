// Must be the first import so .env is loaded before app.js reads it.
import "dotenv/config";

import bcrypt from "bcryptjs";
import app from "./app.js";
import connectDB from "./config/db.js";
import { PRICING, tableRates } from "./config/pricing.js";
import Table from "./models/Table.js";
import User from "./models/User.js";
import Booking from "./models/Booking.js";
import { customerKeyFor, hasPhone } from "./utils/customerKey.js";

for (const key of ["MONGO_URI", "JWT_SECRET"]) {
  if (!process.env[key]) {
    console.error(`Missing ${key} in .env`);
    process.exit(1);
  }
}

const PORT = process.env.PORT || 5000;

// Stations created on first start (missing ones are added, nothing is duplicated).
const SEED = [
  ["M-01", "Medium"], ["M-02", "Medium"],
  ["S-01", "Standard"], ["S-02", "Standard"],
  ["PS2-01", "PS2"], ["PS3-01", "PS3"], ["PS4-01", "PS4"], ["PS5-01", "PS5"]
];

async function seedAndMigrate() {
  for (const [tableNumber, type] of SEED) {
    await Table.updateOne(
      { tableNumber },
      { $setOnInsert: { type, isActive: true, ...tableRates(type) } },
      { upsert: true }
    );
  }

  // pricing.js is the single source of rates: sync them on every start.
  // Old bookings keep the rate they were made with.
  for (const type of Object.keys(PRICING.types)) {
    await Table.updateMany({ type }, { $set: tableRates(type) });
  }

  // Old bookings get a customerKey so unpaid totals work for them too.
  const old = await Booking.find({ customerKey: { $exists: false } })
    .select("customerName phone customer").lean();
  if (old.length) {
    await Booking.bulkWrite(old.map(b => ({
      updateOne: {
        filter: { _id: b._id },
        update: {
          $set: {
            customerKey: b.customer && !hasPhone(b.phone)
              ? `u:${b.customer}`
              : customerKeyFor(b.customerName, b.phone)
          }
        }
      }
    })));
  }

  // First admin, created from .env when no admin exists yet.
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_RESET } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD && !(await User.exists({ role: "admin" }))) {
    const email = ADMIN_EMAIL.trim().toLowerCase();
    const password = await bcrypt.hash(ADMIN_PASSWORD, 10);

    if (!(await User.exists({ email }))) {
      await User.create({ name: "Club Admin", email, password, role: "admin" });
      console.log(`Admin created: ${email}`);
    } else if (ADMIN_RESET === "true") {
      await User.updateOne({ email }, { $set: { role: "admin", password } });
      console.log(`Existing user promoted to admin: ${email}`);
    } else {
      console.warn(
        `ADMIN_EMAIL ${email} is already registered, so no admin was created. ` +
        `Use another email, or set ADMIN_RESET=true once to promote it.`
      );
    }
  }
}

const startServer = async () => {
  try {
    await connectDB();
    await seedAndMigrate();
    app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
