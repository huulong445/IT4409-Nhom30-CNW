import express from "express";
import { createRequire } from "node:module";
import request from "supertest";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const {
  createAuthRateLimiter,
} = require("../middlewares/rateLimit.middleware");

describe("Auth rate limiting", () => {
  it("chặn yêu cầu vượt giới hạn và trả 429", async () => {
    const app = express();
    app.post(
      "/api/v1/auth/login",
      createAuthRateLimiter({
        max: 2,
        windowMs: 60_000,
        message: "Quá nhiều lần đăng nhập.",
      }),
      (_req, res) => res.status(200).json({ success: true }),
    );

    await request(app).post("/api/v1/auth/login").expect(200);
    await request(app).post("/api/v1/auth/login").expect(200);

    const response = await request(app).post("/api/v1/auth/login");

    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      success: false,
      message: "Quá nhiều lần đăng nhập.",
    });
  });
});
