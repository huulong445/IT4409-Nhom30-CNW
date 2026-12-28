import request from "supertest";
import { describe, expect, it } from "vitest";

process.env.JWT_SECRET = "test-secret";
const { default: app } = await import("../server");

describe("Backend smoke test", () => {
  it("responds from the public test route", async () => {
    const response = await request(app).get("/api/v1/test");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "OK",
      message: "Server đang chạy tốt!",
    });
  });
});
