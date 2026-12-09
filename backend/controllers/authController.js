const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const { isValidEmail } = require("../utils/validators");

const getClientBaseUrl = (req) => {
  const configured = (process.env.CLIENT_ORIGIN || "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter((o) => o && o !== "*");

  const reqOrigin = String(req.headers.origin || "").replace(/\/$/, "");
  if (reqOrigin && configured.includes(reqOrigin)) {
    return reqOrigin;
  }
  if (configured.length > 0) {
    return configured[0];
  }
  return reqOrigin || "http://localhost:5173";
};

const buildResetEmailHtml = (name, resetUrl) =>
  `<p>Hi ${name},</p><p>We received a request to reset your Real-Time Chat password. Click the link below to choose a new password (valid for 15 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you didn't request this, you can safely ignore this email.</p>`;

const hasEmailProvider = () =>
  Boolean(
    process.env.BREVO_API_KEY ||
      process.env.RESEND_API_KEY ||
      (process.env.SMTP_USER && process.env.SMTP_PASS)
  );

const sendResetEmail = async ({ to, name, resetUrl }) => {
  const subject = "Reset your Real-Time Chat password";
  const html = buildResetEmailHtml(name, resetUrl);

  // 1. Prefer HTTPS email APIs (works on Render free tier where outbound SMTP ports are blocked)
  if (process.env.BREVO_API_KEY) {
    const emailFromRaw = process.env.EMAIL_FROM || "";
    const matched = emailFromRaw.match(/<([^>]+)>/);
    const senderEmail =
      process.env.EMAIL_FROM_ADDRESS ||
      process.env.SMTP_USER ||
      (matched ? matched[1] : emailFromRaw) ||
      "";
    if (!senderEmail) {
      throw new Error("EMAIL_FROM_ADDRESS or SMTP_USER must be set for Brevo");
    }
    const senderName = process.env.EMAIL_FROM_NAME || "Real-Time Chat";
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: to, name }],
        subject,
        htmlContent: html
      })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Brevo API error (${response.status}): ${errText}`);
    }
    return true;
  }

  if (process.env.RESEND_API_KEY) {
    const from = process.env.EMAIL_FROM || "Real-Time Chat <onboarding@resend.dev>";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ from, to: [to], subject, html })
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(`Resend API error (${response.status}): ${errText}`);
    }
    return true;
  }

  // 2. SMTP fallback (works locally or on hosts allowing outbound ports 465/587)
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    const port = Number(process.env.SMTP_PORT) || 587;
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000
    });

    await transporter.sendMail({
      from: process.env.EMAIL_FROM || `Real-Time Chat <${process.env.SMTP_USER}>`,
      to,
      subject,
      html
    });
    return true;
  }

  return false;
};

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

const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email || !isValidEmail(email)) {
      return next(new AppError("Please provide a valid email address", 400));
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    // Return generic response when email is unknown to avoid account enumeration
    if (!user) {
      return res.status(200).json({
        message: "If an account with that email exists, a password reset link has been generated."
      });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const hashedToken = crypto.createHash("sha256").update(rawToken).digest("hex");

    user.resetPasswordToken = hashedToken;
    user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const resetUrl = `${getClientBaseUrl(req)}/reset-password?token=${rawToken}`;

    if (hasEmailProvider()) {
      await sendResetEmail({ to: user.email, name: user.name, resetUrl });
      return res.status(200).json({
        message: "If an account with that email exists, a password reset link has been sent to your email."
      });
    }

    console.log(`Password reset link for ${user.email}: ${resetUrl}`);
    return res.status(200).json({
      message: "Password reset link generated (demo mode — configure SMTP or RESEND_API_KEY for email delivery).",
      resetUrl
    });
  } catch (error) {
    next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;

    if (!token || typeof token !== "string" || !token.trim()) {
      return next(new AppError("Reset token is required", 400));
    }

    if (!password || String(password).length < 6) {
      return next(new AppError("Password must be at least 6 characters", 400));
    }

    const hashedToken = crypto
      .createHash("sha256")
      .update(token.trim())
      .digest("hex");

    const user = await User.findOne({
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { $gt: new Date() }
    }).select("+resetPasswordToken +resetPasswordExpires");

    if (!user) {
      return next(new AppError("Invalid or expired password reset link", 400));
    }

    user.password = await bcrypt.hash(String(password), 10);
    user.resetPasswordToken = null;
    user.resetPasswordExpires = null;
    await user.save();

    res.status(200).json({
      message: "Password reset successful. You can now sign in with your new password."
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  getProfile,
  forgotPassword,
  resetPassword
};
