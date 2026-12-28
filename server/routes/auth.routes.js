const express = require("express");
const authController = require("../controllers/auth.controller");
const {
  loginRateLimiter,
  registerRateLimiter,
} = require("../middlewares/rateLimit.middleware");

const router = express.Router();
const { authenticate } = require("../middlewares/auth.middleware");
router.post("/login", loginRateLimiter, authController.login);
router.post("/register", registerRateLimiter, authController.register);
router.post("/logout", authenticate, authController.logout);
module.exports = router;
