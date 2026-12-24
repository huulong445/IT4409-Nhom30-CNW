import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");

// Mock DB connection để các test không chạm MySQL thật.
vi.spyOn(db, "getConnection").mockResolvedValue({
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
});

const adminUserModel = require("../models/admin_model/AdminUser.model");
const waitingPatientsModel =
  require("../models/doctor_model/WaitingPatients.model");
const medicalRecordModel =
  require("../models/doctor_model/MedicalRecord.model");
const prescriptionModel =
  require("../models/doctor_model/Prescription.model");

// Mock ở tầng model: route, controller và middleware/auth chạy thật.
const modelMocks = {
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
  getWaitingPatients: vi.spyOn(
    waitingPatientsModel,
    "getWaitingPatientsByDoctorAndDate",
  ),
  updateAppointmentStatus: vi.spyOn(
    waitingPatientsModel,
    "updateAppointmentStatus",
  ),
  createMedicalRecord: vi.spyOn(medicalRecordModel, "create"),
  updateMedicalRecord: vi.spyOn(medicalRecordModel, "update"),
  createPrescription: vi.spyOn(prescriptionModel, "create"),
  updatePrescription: vi.spyOn(prescriptionModel, "update"),
  getPrescriptions: vi.spyOn(prescriptionModel, "getByFilters"),
};

process.env.JWT_SECRET = "doctor-test-secret";
process.env.JWT_EXPIRES_IN = "1h";
const { default: app } = await import("../server");

const doctorAuth = (staffId = 8) => ({
  user_id: 202,
  username: "doctor_user",
  role: "DOCTOR",
  is_active: true,
  staff_id: staffId,
});

const patientAuth = () => ({
  user_id: 101,
  username: "patient_user",
  role: "PATIENT",
  is_active: true,
  staff_id: null,
});

const validToken = (subject = "202", role = "DOCTOR") =>
  jwt.sign(
    { userId: Number(subject), role, username: "test_user" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject,
      expiresIn: "1h",
    },
  );

const doctorHeader = (subject = "202", role = "DOCTOR") =>
  `Bearer ${validToken(subject, role)}`;

const validMedicalRecord = {
  appointment_id: 701,
  patient_id: 501,
  doctor_id: 8,
  symptoms: "Ho, sốt",
  diagnosis_icd10: "J00",
  notes: "Theo dõi 3 ngày",
  patient_notes: "Đã uống thuốc hạ sốt",
  vital_signs: { temperature: 37.8, blood_pressure: "120/80" },
};

const validPrescriptionDetails = [
  {
    med_id: 301,
    quantity: 10,
    unit_price: 5000,
    dosage: "Sáng 1 viên, tối 1 viên",
    note: "Uống sau ăn",
  },
];

const duplicateError = () =>
  Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" });

const foreignKeyError = () =>
  Object.assign(new Error("foreign key"), {
    code: "ER_NO_REFERENCED_ROW_2",
  });

const appointmentNotFoundError = () =>
  Object.assign(new Error("appointment not found"), {
    code: "APPOINTMENT_NOT_FOUND",
  });

beforeEach(() => {
  vi.clearAllMocks();
  modelMocks.getUserById.mockResolvedValue(doctorAuth());
  modelMocks.getWaitingPatients.mockResolvedValue([]);
  modelMocks.updateAppointmentStatus.mockResolvedValue({ affectedRows: 1 });
  modelMocks.createMedicalRecord.mockResolvedValue({ insertId: 801 });
  modelMocks.updateMedicalRecord.mockResolvedValue({ affectedRows: 1 });
  modelMocks.createPrescription.mockResolvedValue({ insertId: 1001 });
  modelMocks.updatePrescription.mockResolvedValue({ affectedRows: 1 });
  modelMocks.getPrescriptions.mockResolvedValue([]);
});

describe("Doctor API", () => {
  describe("Happy path", () => {
    it("xem danh sách lịch khám của bác sĩ theo ngày → 200", async () => {
      modelMocks.getWaitingPatients.mockResolvedValue([
        {
          appointment_id: 701,
          appointment_date: "2026-12-24",
          appointment_time: "10:00:00",
          status: "PENDING",
          patient_id: 501,
          full_name: "Nguyễn Văn A",
        },
      ]);

      const response = await request(app)
        .get("/api/v1/doctor/appointments")
        .query({ date: "2026-12-24" })
        .set("Authorization", doctorHeader());

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: [
          {
            appointment_id: 701,
            appointment_date: "2026-12-24",
            appointment_time: "10:00:00",
            status: "PENDING",
            patient_id: 501,
            full_name: "Nguyễn Văn A",
          },
        ],
      });
      expect(modelMocks.getWaitingPatients).toHaveBeenCalledWith(
        8,
        "2026-12-24",
      );
    });

    it("cập nhật trạng thái lịch hẹn hợp lệ → 200", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({ appointment_id: 701, status: "IN_PROGRESS" });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Cập nhật trạng thái lịch hẹn thành công",
      });
      expect(modelMocks.updateAppointmentStatus).toHaveBeenCalledWith(
        701,
        8,
        "IN_PROGRESS",
      );
    });

    it("ghi bệnh án điện tử hợp lệ → 201", async () => {
      const response = await request(app)
        .post("/api/v1/doctor/medical-records")
        .set("Authorization", doctorHeader())
        .send(validMedicalRecord);

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Tạo bệnh án điện tử thành công",
        record_id: 801,
      });
    });

    it("cập nhật kết quả khám/bệnh án hợp lệ → 200", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/medical-records")
        .query({ record_id: 801 })
        .set("Authorization", doctorHeader())
        .send({
          symptoms: "Ho, sốt giảm",
          diagnosis_icd10: "J00",
          notes: "Khỏi sau điều trị",
          patient_notes: "Đã uống đủ thuốc",
          vital_signs: { temperature: 36.8 },
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Cập nhật bệnh án thành công",
      });
    });

    it("kê đơn thuốc hợp lệ → 201", async () => {
      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send({
          record_id: 801,
          doctor_id: 8,
          medication_details: validPrescriptionDetails,
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Kê đơn thuốc thành công",
        prescription_id: 1001,
      });
    });

    it("xem đơn thuốc theo record_id → 200", async () => {
      modelMocks.getPrescriptions.mockResolvedValue([
        {
          prescription_id: 1001,
          record_id: 801,
          doctor_id: 8,
          details: [],
        },
      ]);

      const response = await request(app)
        .get("/api/v1/doctor/prescriptions")
        .query({ record_id: 801 })
        .set("Authorization", doctorHeader());

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [
          {
            prescription_id: 1001,
            record_id: 801,
            doctor_id: 8,
            details: [],
          },
        ],
      });
    });
  });

  describe("Validation và giá trị biên", () => {
    it("date lịch khám sai định dạng → 400", async () => {
      const response = await request(app)
        .get("/api/v1/doctor/appointments")
        .query({ date: "24-12-2026" })
        .set("Authorization", doctorHeader());

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it.each([
      ["appointment_id không phải số", "abc"],
      ["appointment_id bằng 0", 0],
    ])("cập nhật trạng thái - %s → 400", async (_name, appointmentId) => {
      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({ appointment_id: appointmentId, status: "IN_PROGRESS" });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("trạng thái lịch hẹn không thuộc ENUM → 400", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({ appointment_id: 701, status: "DONE" });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("bệnh án - vital_signs không phải object JSON → 400", async () => {
      const response = await request(app)
        .post("/api/v1/doctor/medical-records")
        .set("Authorization", doctorHeader())
        .send({ ...validMedicalRecord, vital_signs: [] });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("cập nhật bệnh án - thiếu các trường bắt buộc → 400", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/medical-records")
        .query({ record_id: 801 })
        .set("Authorization", doctorHeader())
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("cập nhật bệnh án - patient_notes sai kiểu → 400", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/medical-records")
        .query({ record_id: 801 })
        .set("Authorization", doctorHeader())
        .send({ patient_notes: 123 });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it.each([
      ["thiếu record_id", { doctor_id: 8, medication_details: validPrescriptionDetails }],
      ["thiếu doctor_id", { record_id: 801, medication_details: validPrescriptionDetails }],
      ["medication_details rỗng", { record_id: 801, doctor_id: 8, medication_details: [] }],
      ["medication_details không phải mảng", { record_id: 801, doctor_id: 8, medication_details: {} }],
    ])("kê đơn - %s → 400", async (_name, body) => {
      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send(body);

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("cập nhật đơn thuốc - thiếu medication_details → 400", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/prescriptions")
        .query({ prescription_id: 1001 })
        .set("Authorization", doctorHeader())
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it.each([
      ["số lượng âm", [{ ...validPrescriptionDetails[0], quantity: -1 }]],
      ["số lượng bằng 0", [{ ...validPrescriptionDetails[0], quantity: 0 }]],
      ["thiếu med_id", [{ ...validPrescriptionDetails[0], med_id: undefined }]],
      ["thiếu liều dùng", [{ ...validPrescriptionDetails[0], dosage: undefined }]],
      ["đơn giá âm", [{ ...validPrescriptionDetails[0], unit_price: -1 }]],
    ])("kê đơn - %s → 400", async (_name, medicationDetails) => {
      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send({
          record_id: 801,
          doctor_id: 8,
          medication_details: medicationDetails,
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("appointment_id không tồn tại khi tạo bệnh án → 404", async () => {
      modelMocks.createMedicalRecord.mockRejectedValue(
        appointmentNotFoundError(),
      );

      const response = await request(app)
        .post("/api/v1/doctor/medical-records")
        .set("Authorization", doctorHeader())
        .send({ ...validMedicalRecord, appointment_id: 999999 });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("patient_id không tồn tại khi tạo bệnh án → 404", async () => {
      modelMocks.createMedicalRecord.mockRejectedValue(foreignKeyError());

      const response = await request(app)
        .post("/api/v1/doctor/medical-records")
        .set("Authorization", doctorHeader())
        .send({ ...validMedicalRecord, patient_id: 999999 });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("record_id không tồn tại khi kê đơn → 404", async () => {
      modelMocks.createPrescription.mockRejectedValue(foreignKeyError());

      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send({
          record_id: 999999,
          doctor_id: 8,
          medication_details: validPrescriptionDetails,
        });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("lịch hẹn không tồn tại hoặc không thuộc bác sĩ → 404", async () => {
      modelMocks.updateAppointmentStatus.mockResolvedValue({ affectedRows: 0 });

      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({ appointment_id: 999999, status: "IN_PROGRESS" });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("bệnh án không tồn tại khi cập nhật → 404", async () => {
      modelMocks.updateMedicalRecord.mockResolvedValue({ affectedRows: 0 });

      const response = await request(app)
        .put("/api/v1/doctor/medical-records")
        .query({ record_id: 999999 })
        .set("Authorization", doctorHeader())
        .send({ symptoms: "Ho" });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("đơn thuốc không tồn tại khi cập nhật → 404", async () => {
      modelMocks.updatePrescription.mockResolvedValue({ affectedRows: 0 });

      const response = await request(app)
        .put("/api/v1/doctor/prescriptions")
        .query({ prescription_id: 999999 })
        .set("Authorization", doctorHeader())
        .send({ medication_details: validPrescriptionDetails });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("tạo bệnh án trùng appointment_id → 409", async () => {
      modelMocks.createMedicalRecord.mockRejectedValue(duplicateError());

      const response = await request(app)
        .post("/api/v1/doctor/medical-records")
        .set("Authorization", doctorHeader())
        .send(validMedicalRecord);

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
    });

    it("kê đơn trùng record_id → 409", async () => {
      modelMocks.createPrescription.mockRejectedValue(duplicateError());

      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send({
          record_id: 801,
          doctor_id: 8,
          medication_details: validPrescriptionDetails,
        });

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
    });
  });

  describe("Phân quyền và bảo mật", () => {
    it("endpoint doctor không có token → 401", async () => {
      const response = await request(app).get("/api/v1/doctor/appointments");

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng đăng nhập",
      });
    });

    it.each([
      ["cập nhật trạng thái", "put", "/api/v1/doctor/appointment/status", { appointment_id: 701, status: "IN_PROGRESS" }],
      ["cập nhật bệnh án", "put", "/api/v1/doctor/medical-records", { symptoms: "Ho" }],
      ["kê đơn thuốc", "post", "/api/v1/doctor/prescriptions", { record_id: 801, doctor_id: 8, medication_details: validPrescriptionDetails }],
      ["cập nhật đơn thuốc", "put", "/api/v1/doctor/prescriptions", { medication_details: validPrescriptionDetails }],
    ])("PATIENT cố tình %s → 403", async (_name, method, path, body) => {
      modelMocks.getUserById.mockResolvedValue(patientAuth());
      const pendingRequest = request(app)[method](path)
        .set("Authorization", doctorHeader("101", "PATIENT"));
      let response;
      if (path.includes("medical-records")) {
        response = await pendingRequest.query({ record_id: 801 }).send(body);
      } else if (path.includes("prescriptions") && method === "put") {
        response = await pendingRequest
          .query({ prescription_id: 1001 })
          .send(body);
      } else {
        response = await pendingRequest.send(body);
      }

      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        success: false,
        message: "Bạn không có quyền thực hiện chức năng này",
      });
    });
  });

  describe("Nghiệp vụ đặc thù", () => {
    it("bác sĩ A không được cập nhật trạng thái lịch khám của bác sĩ B → 404", async () => {
      modelMocks.updateAppointmentStatus.mockResolvedValue({ affectedRows: 0 });

      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({ appointment_id: 702, status: "IN_PROGRESS" });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("bác sĩ A không được sửa bệnh án thuộc lịch khám bác sĩ B → 404", async () => {
      modelMocks.updateMedicalRecord.mockResolvedValue({ affectedRows: 1 });

      const response = await request(app)
        .put("/api/v1/doctor/medical-records")
        .query({ record_id: 802 })
        .set("Authorization", doctorHeader())
        .send({ symptoms: "Bác sĩ A cố sửa" });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("bác sĩ A không được kê đơn cho record thuộc bác sĩ B → 404", async () => {
      modelMocks.createPrescription.mockResolvedValue({ insertId: 1002 });

      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send({
          record_id: 802,
          doctor_id: 9,
          medication_details: validPrescriptionDetails,
        });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
    });

    it("state machine không cho CANCELLED → COMPLETED → 409", async () => {
      const transitionError = Object.assign(
        new Error("Không thể chuyển lịch hẹn từ trạng thái CANCELLED sang COMPLETED."),
        { code: "INVALID_STATUS_TRANSITION" },
      );
      modelMocks.updateAppointmentStatus.mockRejectedValue(transitionError);

      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({
          appointment_id: 701,
          status: "COMPLETED",
        });

      expect(response.status).toBe(409);
      expect(response.body.success).toBe(false);
    });

    it("state machine không cho trạng thái đích PENDING → 400", async () => {
      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", doctorHeader())
        .send({
          appointment_id: 701,
          status: "PENDING",
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("không cho kê đơn khi lịch khám đã CANCELLED → 400", async () => {
      modelMocks.createPrescription.mockResolvedValue({ insertId: 1002 });

      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", doctorHeader())
        .send({
          record_id: 801,
          doctor_id: 8,
          medication_details: validPrescriptionDetails,
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });
});
