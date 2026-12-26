const { rateLimit } = require("express-rate-limit");

const parsePositiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const createAuthRateLimiter = ({
  max,
  windowMs,
  message = "Quá nhiều yêu cầu, vui lòng thử lại sau.",
}) =>
  rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    validate: {
      forwardedHeader: false,
    },
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message,
      });
    },
  });

const loginRateLimiter = createAuthRateLimiter({
  max: parsePositiveInteger(process.env.AUTH_LOGIN_RATE_LIMIT_MAX, 20),
  windowMs: parsePositiveInteger(
    process.env.AUTH_LOGIN_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000,
  ),
  message: "Quá nhiều lần đăng nhập, vui lòng thử lại sau.",
});

const registerRateLimiter = createAuthRateLimiter({
  max: parsePositiveInteger(process.env.AUTH_REGISTER_RATE_LIMIT_MAX, 20),
  windowMs: parsePositiveInteger(
    process.env.AUTH_REGISTER_RATE_LIMIT_WINDOW_MS,
    60 * 60 * 1000,
  ),
  message: "Quá nhiều lần đăng ký, vui lòng thử lại sau.",
});

module.exports = {
  createAuthRateLimiter,
  loginRateLimiter,
  registerRateLimiter,
};
