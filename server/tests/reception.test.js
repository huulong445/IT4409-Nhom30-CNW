import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");

vi.spyOn(db, "getConnection").mockResolvedValue({
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
});

const adminUserModel = require("../models/admin_model/AdminUser.model");
const receptionModel = require("../models/reception.model");

const modelMocks = {
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
  searchPatients: vi.spyOn(receptionModel, "searchPatients"),
  createPatient: vi.spyOn(receptionModel, "createPatient"),
  createWalkIn: vi.spyOn(receptionModel, "createWalkIn"),
  checkInAppointment: vi.spyOn(receptionModel, "checkInAppointment"),
  getReceptionOptions: vi.spyOn(receptionModel, "getReceptionOptions"),
};

process.env.JWT_SECRET = "reception-test-secret";
process.env.JWT_EXPIRES_IN = "1h";
const { default: app } = await import("../server");

const receptionAuth = {
  user_id: 303,
  username: "reception_user",
  role: "RECEPTIONIST",
  is_active: true,
  staff_id: 15,
};

const validToken = () =>
  jwt.sign(
    { userId: 303, role: "RECEPTIONIST", username: "reception_user" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: "303",
      expiresIn: "1h",
    },
  );

const authHeader = `Bearer ${validToken()}`;

const patient = {
  patient_id: 501,
  full_name: "Nguyễn Văn A",
  dob: "2000-01-01",
  gender: "MALE",
  address: "Hà Nội",
  identity_card: "001200000001",
  phone: "0901234567",
};

beforeEach(() => {
  vi.clearAllMocks();
  modelMocks.getUserById.mockResolvedValue(receptionAuth);
  modelMocks.searchPatients.mockResolvedValue([patient]);
  modelMocks.createPatient.mockResolvedValue(patient);
  modelMocks.createWalkIn.mockResolvedValue({
    appointment_id: 701,
    patient_id: 501,
    patient_name: "Nguyễn Văn A",
    doctor_id: 8,
    doctor_name: "BS. Test",
    room_id: 9,
    status: "WAITING",
    queue_number: 1,
    visit_type: "WALK_IN",
  });

  modelMocks.checkInAppointment.mockResolvedValue({
    appointment_id: 701,
    patient_id: 501,
    status: "WAITING",
    queue_number: 2,
    visit_type: "BOOKED",
  });
  modelMocks.getReceptionOptions.mockResolvedValue({
    departments: [],
    doctors: [],
    rooms: [],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Reception API", () => {
  it("tra cứu bệnh nhân theo CCCD/SĐT/tên", async () => {
    const response = await request(app)
      .get("/api/reception/patients/search")
      .query({ q: "0901234567" })
      .set("Authorization", authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      count: 1,
      data: [patient],
    });
    expect(modelMocks.searchPatients).toHaveBeenCalledWith("0901234567");
  });

  it("tạo hồ sơ bệnh nhân vãng lai", async () => {
    const response = await request(app)
      .post("/api/reception/patients")
      .set("Authorization", authHeader)
      .send({
        full_name: "Nguyễn Văn A",
        dob: "2000-01-01",
        gender: "MALE",
        address: "Hà Nội",
        identity_card: "001200000001",
        phone: "0901234567",
      });

    expect(response.status).toBe(201);
    expect(response.body.data).toEqual(patient);
    expect(modelMocks.createPatient).toHaveBeenCalledWith({
      full_name: "Nguyễn Văn A",
      dob: "2000-01-01",
      gender: "MALE",
      address: "Hà Nội",
      identity_card: "001200000001",
      phone: "0901234567",
    });
  });

  it.each([
    ["thiếu CCCD", { identity_card: undefined, address: "Hà Nội" }],
    ["thiếu địa chỉ", { identity_card: "001200000001", address: undefined }],
  ])("tạo hồ sơ bệnh nhân - %s → 400", async (_name, fields) => {
    const response = await request(app)
      .post("/api/reception/patients")
      .set("Authorization", authHeader)
      .send({
        full_name: "Nguyễn Văn A",
        dob: "2000-01-01",
        gender: "MALE",
        ...fields,
      });

    expect(response.status).toBe(400);
    expect(modelMocks.createPatient).not.toHaveBeenCalled();
  });

  it("tạo lượt vãng lai và cấp số thứ tự WAITING", async () => {
    const response = await request(app)
      .post("/api/reception/walk-in")
      .set("Authorization", authHeader)
      .send({
        patient_id: 501,
        department_id: 3,
        doctor_id: 8,
        room_id: 9,
        reason: "Sốt cao, ho",
      });

    expect(response.status).toBe(201);
    expect(response.body.data.status).toBe("WAITING");
    expect(response.body.data.queue_number).toBe(1);
    expect(modelMocks.createWalkIn).toHaveBeenCalledWith({
      patient_id: 501,
      department_id: 3,
      doctor_id: 8,
      room_id: 9,
      appointment_date: null,
      appointment_time: null,
      reason: "Sốt cao, ho",
      receptionist_id: 15,
    });
  });

  it("tạo lượt vãng lai theo ngày và giờ đã chọn", async () => {
    const response = await request(app)
      .post("/api/reception/walk-in")
      .set("Authorization", authHeader)
      .send({
        patient_id: 501,
        department_id: 3,
        doctor_id: 8,
        room_id: 9,
        appointment_date: "2027-12-27",
        appointment_time: "09:15",
        reason: "Sốt cao, ho",
      });

    expect(response.status).toBe(201);
    expect(modelMocks.createWalkIn).toHaveBeenCalledWith({
      patient_id: 501,
      department_id: 3,
      doctor_id: 8,
      room_id: 9,
      appointment_date: "2027-12-27",
      appointment_time: "09:15:00",
      reason: "Sốt cao, ho",
      receptionist_id: 15,
    });
  });

  it("từ chối khung giờ đã qua trong ngày hôm nay", async () => {
    vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
    const testAuthHeader = `Bearer ${validToken()}`;
    const response = await request(app)
      .post("/api/reception/walk-in")
      .set("Authorization", testAuthHeader)
      .send({
        patient_id: 501,
        department_id: 3,
        doctor_id: 8,
        room_id: 9,
        appointment_date: "2026-12-28",
        appointment_time: "17:00",
        reason: "Sốt cao, ho",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "Không thể đặt lịch cho khung giờ đã qua",
    );
    expect(modelMocks.createWalkIn).not.toHaveBeenCalled();
  });

  it("từ chối yêu cầu không hợp lệ", async () => {
    const response = await request(app)
      .post("/api/v1/reception/walk-in")
      .set("Authorization", authHeader)
      .send({
        patient_id: 501,
        department_id: 3,
        doctor_id: 8,
        triage_level: "INVALID",
        reason: "Sốt",
      });

    expect(response.status).toBe(400);
    expect(modelMocks.createWalkIn).not.toHaveBeenCalled();
  });

  it("check-in lịch hẹn trước và đưa vào cùng hàng đợi WAITING", async () => {
    const response = await request(app)
      .post("/api/reception/appointments/701/check-in")
      .set("Authorization", authHeader)
      .send({});

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("WAITING");
    expect(response.body.data.queue_number).toBe(2);
    expect(modelMocks.checkInAppointment).toHaveBeenCalledWith({
      appointment_id: 701,
      receptionist_id: 15,
    });
  });

  it("yêu cầu đăng nhập tiếp tân", async () => {
    const response = await request(app).get(
      "/api/reception/patients/search",
    ).query({ q: "Nguyễn" });

    expect(response.status).toBe(401);
  });
});
