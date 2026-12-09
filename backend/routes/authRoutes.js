const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const { createRateLimiter } = require("../middleware/securityMiddleware");
const {
  register,
  login,
  getProfile,
  forgotPassword,
  resetPassword
} = require("../controllers/authController");

const router = express.Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60
});

router.post("/register", authRateLimiter, register);
router.post("/login", authRateLimiter, login);
router.post("/forgot-password", authRateLimiter, forgotPassword);
router.post("/reset-password", authRateLimiter, resetPassword);
router.get("/profile", authMiddleware, getProfile);

module.exports = router;
