import bcrypt from "bcryptjs";
import User from "../models/User.js";
import ApiError from "../utils/apiError.js";
import generateToken from "../utils/generateToken.js";
import { hasPhone } from "../utils/customerKey.js";

const sendAuth = (res, status, user) =>
  res.status(status).json({
    success: true,
    token: generateToken(user._id),
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role
    }
  });

// Public signup always creates a customer. Role from the body is ignored.
export const register = async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const phone = String(req.body.phone || "").trim();
    const password = String(req.body.password || "");

    if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
      throw new ApiError(400, "Name, valid email and a password of 6+ characters are required");
    }
    if (!hasPhone(phone)) {
      throw new ApiError(400, "Enter a valid 10-digit phone number");
    }
    if (await User.exists({ email })) {
      throw new ApiError(409, "This email is already registered");
    }

    const user = await User.create({
      name, email, phone,
      password: await bcrypt.hash(password, 10),
      role: "customer"
    });

    sendAuth(res, 201, user);
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    const user = await User.findOne({ email }).select("+password");
    const ok = user && await bcrypt.compare(password, user.password);
    if (!ok) throw new ApiError(401, "Wrong email or password");

    sendAuth(res, 200, user);
  } catch (error) {
    next(error);
  }
};
