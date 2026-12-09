const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const { isValidEmail } = require("../utils/validators");

const signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d"
  });

const formatUser = (user) => ({
  id: user._id,
  _id: user._id,
  name: user.name,
  email: user.email,
  profileImage: user.profileImage || "",
  isOnline: Boolean(user.isOnline),
  lastSeen: user.lastSeen
});

const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !name.trim() || !email || !password) {
      return next(new AppError("Name, email, and password are required", 400));
    }

    if (name.trim().length < 2) {
      return next(new AppError("Name must be at least 2 characters", 400));
    }

    if (!isValidEmail(email)) {
      return next(new AppError("Please provide a valid email address", 400));
    }

    if (String(password).length < 6) {
      return next(new AppError("Password must be at least 6 characters", 400));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return next(new AppError("Email already registered", 409));
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword
    });

    const token = signToken(newUser._id);

    res.status(201).json({
      message: "Registration successful",
      token,
      user: formatUser(newUser)
    });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return next(new AppError("Email and password are required", 400));
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase()
    }).select("+password");

    if (!user) {
      return next(new AppError("Invalid email or password", 401));
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return next(new AppError("Invalid email or password", 401));
    }

    const token = signToken(user._id);

    res.status(200).json({
      message: "Login successful",
      token,
      user: formatUser(user)
    });
  } catch (error) {
    next(error);
  }
};

const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("-password");

    if (!user) {
      return next(new AppError("User not found", 404));
    }

    res.status(200).json({
      message: "Profile fetched successfully",
      user: formatUser(user)
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getProfile
};
