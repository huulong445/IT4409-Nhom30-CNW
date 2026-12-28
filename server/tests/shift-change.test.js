import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const adminUserModel = require("../models/admin_model/AdminUser.model");
const shiftChangeModel = require("../models/ShiftChangeRequest.model");

const modelMocks = {
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
  getMySchedules: vi.spyOn(shiftChangeModel, "getMySchedules"),
  create: vi.spyOn(shiftChangeModel, "create"),
  list: vi.spyOn(shiftChangeModel, "list"),
  cancel: vi.spyOn(shiftChangeModel, "cancel"),
  review: vi.spyOn(shiftChangeModel, "review"),
};

process.env.JWT_SECRET = "shift-change-test-secret";
process.env.JWT_EXPIRES_IN = "1h";
const { default: app } = await import("../server");

const doctorAuth = {
  user_id: 202,
  username: "doctor_test",
  role: "DOCTOR",
  is_active: true,
  staff_id: 8,
};

const adminAuth = {
  user_id: 1,
  username: "admin_test",
  role: "ADMIN",
  is_active: true,
  staff_id: null,
};

const validToken = (subject, role) =>
  jwt.sign(
    { userId: Number(subject), role, username: "test_user" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: String(subject),
      expiresIn: "1h",
    },
  );

const doctorHeader = `Bearer ${validToken(202, "DOCTOR")}`;
const adminHeader = `Bearer ${validToken(1, "ADMIN")}`;

beforeEach(() => {
  vi.clearAllMocks();

  modelMocks.getUserById.mockImplementation(async (id) => {
    if (Number(id) === 202) return doctorAuth;
    if (Number(id) === 1) return adminAuth;
    return null;
  });
  modelMocks.getMySchedules.mockResolvedValue([]);
  modelMocks.create.mockResolvedValue({
    request_id: 15,
    status: "PENDING",
  });
  modelMocks.list.mockResolvedValue([]);
  modelMocks.cancel.mockResolvedValue({
    request_id: 15,
    status: "CANCELLED",
  });
  modelMocks.review.mockResolvedValue({
    request_id: 15,
    status: "APPROVED",
  });
});

describe("Shift change API", () => {
  it("bác sĩ gửi yêu cầu đổi chéo ca", async () => {
    const response = await request(app)
      .post("/api/v1/doctor/shift-change-requests")
      .set("Authorization", doctorHeader)
      .send({
        current_staff_shift_id: 44,
        target_staff_shift_id: 55,
        reason: "Cần đổi ca vì có việc gia đình",
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      message: "Đã gửi yêu cầu chỉnh ca",
      data: { request_id: 15, status: "PENDING" },
    });
    expect(modelMocks.create).toHaveBeenCalledWith(202, {
      current_staff_shift_id: 44,
      target_staff_shift_id: 55,
      reason: "Cần đổi ca vì có việc gia đình",
    });
  });

  it("bác sĩ gửi yêu cầu chuyển sang ngày/ca mới", async () => {
    const response = await request(app)
      .post("/api/v1/doctor/shift-change-requests")
      .set("Authorization", doctorHeader)
      .send({
        current_staff_shift_id: 44,
        desired_work_date: "2026-12-30",
        desired_shift_id: 2,
        desired_room_id: 5,
        reason: "Xin chuyển sang ca chiều",
      });

    expect(response.status).toBe(201);
    expect(modelMocks.create).toHaveBeenCalledWith(202, {
      current_staff_shift_id: 44,
      desired_work_date: "2026-12-30",
      desired_shift_id: 2,
      desired_room_id: 5,
      reason: "Xin chuyển sang ca chiều",
    });
  });

  it("từ chối payload đổi chéo chứa thêm desired_*", async () => {
    const response = await request(app)
      .post("/api/v1/doctor/shift-change-requests")
      .set("Authorization", doctorHeader)
      .send({
        current_staff_shift_id: 44,
        target_staff_shift_id: 55,
        desired_work_date: "2026-12-30",
        reason: "Xin đổi ca",
      });

    expect(response.status).toBe(400);
    expect(modelMocks.create).not.toHaveBeenCalled();
  });

  it("bác sĩ xem danh sách yêu cầu của chính mình", async () => {
    const response = await request(app)
      .get("/api/v1/doctor/shift-change-requests")
      .query({ status: "PENDING", page: "1", limit: "20" })
      .set("Authorization", doctorHeader);

    expect(response.status).toBe(200);
    expect(modelMocks.list).toHaveBeenCalledWith({
      userId: 202,
      status: "PENDING",
      page: 1,
      limit: 20,
    });
  });

  it("bác sĩ hủy yêu cầu của mình", async () => {
    const response = await request(app)
      .patch("/api/v1/doctor/shift-change-requests/15/cancel")
      .set("Authorization", doctorHeader)
      .send({});

    expect(response.status).toBe(200);
    expect(modelMocks.cancel).toHaveBeenCalledWith(15, 202);
  });

  it("admin xem toàn bộ yêu cầu", async () => {
    const response = await request(app)
      .get("/api/v1/admin/shift-change-requests")
      .query({ status: "PENDING" })
      .set("Authorization", adminHeader);

    expect(response.status).toBe(200);
    expect(modelMocks.list).toHaveBeenCalledWith({
      userId: undefined,
      status: "PENDING",
      page: 1,
      limit: 20,
    });
  });

  it("admin duyệt yêu cầu", async () => {
    const response = await request(app)
      .patch("/api/v1/admin/shift-change-requests/15/review")
      .set("Authorization", adminHeader)
      .send({
        status: "APPROVED",
        admin_note: "Đã kiểm tra lịch và duyệt",
      });

    expect(response.status).toBe(200);
    expect(modelMocks.review).toHaveBeenCalledWith(
      15,
      1,
      "APPROVED",
      "Đã kiểm tra lịch và duyệt",
    );
  });

  it("admin từ chối yêu cầu phải có lý do", async () => {
    const response = await request(app)
      .patch("/api/v1/admin/shift-change-requests/15/review")
      .set("Authorization", adminHeader)
      .send({ status: "REJECTED" });

    expect(response.status).toBe(400);
    expect(modelMocks.review).not.toHaveBeenCalled();
  });

  it("admin từ chối yêu cầu với lý do", async () => {
    modelMocks.review.mockResolvedValue({
      request_id: 15,
      status: "REJECTED",
    });

    const response = await request(app)
      .patch("/api/v1/admin/shift-change-requests/15/review")
      .set("Authorization", adminHeader)
      .send({
        status: "REJECTED",
        admin_note: "Ca đích đang có lịch hẹn",
      });

    expect(response.status).toBe(200);
    expect(modelMocks.review).toHaveBeenCalledWith(
      15,
      1,
      "REJECTED",
      "Ca đích đang có lịch hẹn",
    );
  });
});
