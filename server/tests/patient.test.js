import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");

// Mock DB connection; các test bên dưới không gọi MySQL thật.
vi.spyOn(db, "getConnection").mockResolvedValue({
  beginTransaction: vi.fn(),
  commit: vi.fn(),
  rollback: vi.fn(),
  release: vi.fn(),
  query: vi.fn(),
});

const authModel = require("../models/auth.model");
const adminUserModel = require("../models/admin_model/AdminUser.model");
const patientModel = require("../models/patient.model");
const appointmentModel = require("../models/appointment.model");
const medicalRecordModel = require("../models/doctor_model/MedicalRecord.model");
const prescriptionModel = require("../models/doctor_model/Prescription.model");
const waitingPatientsModel = require("../models/doctor_model/WaitingPatients.model");
const notificationModel = require("../models/notification.model");

const modelMocks = {
  findByIdentifier: vi.spyOn(authModel, "findByIdentifier"),
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
  getPatientsByUserId: vi.spyOn(patientModel, "getPatientsByUserId"),
  createPatient: vi.spyOn(patientModel, "createPatient"),
  updatePatientByUserId: vi.spyOn(patientModel, "updatePatientByUserId"),
  deletePatientByUserId: vi.spyOn(patientModel, "deletePatientByUserId"),
  getAppointmentsByUserId: vi.spyOn(patientModel, "getAppointmentsByUserId"),
  getMedicalRecordsByUserId: vi.spyOn(
    patientModel,
    "getMedicalRecordsByUserId",
  ),
  getLabResultsByUserId: vi.spyOn(patientModel, "getLabResultsByUserId"),
  getPrescriptionsByUserId: vi.spyOn(patientModel, "getPrescriptionsByUserId"),
  createAppointment: vi.spyOn(appointmentModel, "createAppointment"),
  cancelAppointment: vi.spyOn(appointmentModel, "cancelAppointment"),
  getBookingOptions: vi.spyOn(appointmentModel, "getBookingOptions"),
  getDoctorAvailabilityByDate: vi.spyOn(
    appointmentModel,
    "getDoctorAvailabilityByDate",
  ),
  getMedicalRecordById: vi.spyOn(medicalRecordModel, "getById"),
  getPrescriptionByFilters: vi.spyOn(prescriptionModel, "getByFilters"),
  createPrescription: vi.spyOn(prescriptionModel, "create"),
  updateAppointmentStatus: vi.spyOn(
    waitingPatientsModel,
    "updateAppointmentStatus",
  ),
  getNotificationsByUserId: vi.spyOn(
    notificationModel,
    "getNotificationsByUserId",
  ),
};

process.env.JWT_SECRET = "patient-test-secret";
process.env.JWT_EXPIRES_IN = "1h";
const { default: app } = await import("../server");

const patient = {
  patient_id: 501,
  user_id: 101,
  full_name: "Nguyễn Văn A",
  dob: "2000-01-01",
  gender: "MALE",
  address: "Hà Nội",
  identity_card: "001200000001",
  insurance_number: "BH000000001",
  created_at: "2026-01-01T00:00:00.000Z",
};

const appointment = {
  appointment_id: 701,
  patient_id: 501,
  patient_name: "Nguyễn Văn A",
  doctor_id: 8,
  doctor_name: "BS. Test",
  room_id: 9,
  room_name: "Phòng khám",
  appointment_date: "2026-12-24",
  appointment_time: "10:00",
  status: "PENDING",
  created_at: "2026-12-23T00:00:00.000Z",
};

const validToken = (subject = "101", role = "PATIENT") =>
  jwt.sign(
    { userId: Number(subject), role, username: "test_user" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject,
      expiresIn: "1h",
    },
  );

const patientAuth = () => ({
  user_id: 101,
  username: "patient_user",
  role: "PATIENT",
  is_active: true,
  staff_id: null,
});

const doctorAuth = () => ({
  user_id: 202,
  username: "doctor_user",
  role: "DOCTOR",
  is_active: true,
  staff_id: 8,
});

const futureDate = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
};

beforeEach(() => {
  vi.clearAllMocks();
  modelMocks.getUserById.mockResolvedValue(patientAuth());
  modelMocks.getPatientsByUserId.mockResolvedValue([patient]);
  modelMocks.createPatient.mockResolvedValue(patient);
  modelMocks.updatePatientByUserId.mockResolvedValue(patient);
  modelMocks.deletePatientByUserId.mockResolvedValue(true);
  modelMocks.getAppointmentsByUserId.mockResolvedValue([appointment]);
  modelMocks.getMedicalRecordsByUserId.mockResolvedValue([
    { record_id: 801, patient_id: 501, diagnosis_icd10: "J00" },
  ]);
  modelMocks.getLabResultsByUserId.mockResolvedValue([
    { lab_request_id: 901, patient_id: 501, status: "COMPLETED" },
  ]);
  modelMocks.getPrescriptionsByUserId.mockResolvedValue([
    {
      prescription_id: 1001,
      record_id: 801,
      details: [
        {
          detail_id: 1101,
          med_id: 201,
          med_name: "Paracetamol",
          quantity: 10,
          unit_price: 1000,
          dosage: "Uống 1 viên khi đau",
          note: null,
        },
      ],
    },
  ]);
  modelMocks.createAppointment.mockResolvedValue(appointment);
  modelMocks.cancelAppointment.mockResolvedValue({
    appointment_id: 701,
    status: "CANCELLED",
  });

  modelMocks.getBookingOptions.mockResolvedValue({
    departments: [],
    doctors: [],
    rooms: [],
  });
  modelMocks.getDoctorAvailabilityByDate.mockResolvedValue([]);
  modelMocks.getMedicalRecordById.mockResolvedValue({
    record_id: 801,
    patient_id: 501,
    symptoms: "Ho",
  });
  modelMocks.getPrescriptionByFilters.mockResolvedValue([
    { prescription_id: 1001, record_id: 801, details: [] },
  ]);
  modelMocks.createPrescription.mockResolvedValue({ insertId: 1001 });
  modelMocks.updateAppointmentStatus.mockResolvedValue({ affectedRows: 1 });
  modelMocks.getNotificationsByUserId.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Patient API", () => {
  describe("Happy path", () => {
    it("lấy danh sách hồ sơ thuộc user hiện tại", async () => {
      const response = await request(app)
        .get("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [patient],
      });
      expect(modelMocks.getPatientsByUserId).toHaveBeenCalledWith(101);
    });

    it("tạo hồ sơ bệnh nhân hợp lệ", async () => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: " Nguyễn Văn A ",
          dob: "2000-01-01",
          gender: "MALE",
          address: "Hà Nội",
          identity_card: "001200000001",
          insurance_number: "BH000000001",
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Tạo hồ sơ bệnh nhân thành công",
        data: patient,
      });
      expect(modelMocks.createPatient).toHaveBeenCalledWith(
        expect.objectContaining({ user_id: 101, full_name: "Nguyễn Văn A" }),
      );
    });

    it("cập nhật hồ sơ bệnh nhân thuộc user hiện tại", async () => {
      const response = await request(app)
        .patch("/api/v1/patients/501")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "Nguyễn Văn A",
          dob: "2000-01-01",
          gender: "MALE",
          address: "Hà Nội",
          identity_card: "001200000001",
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Cập nhật hồ sơ bệnh nhân thành công",
        data: patient,
      });
      expect(modelMocks.updatePatientByUserId).toHaveBeenCalledWith(
        101,
        501,
        expect.objectContaining({ full_name: "Nguyễn Văn A" }),
      );
    });

    it("trả 400 khi cập nhật thiếu trường bắt buộc", async () => {
      const response = await request(app)
        .patch("/api/v1/patients/501")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "Nguyễn Văn A",
          dob: "2000-01-01",
          gender: "MALE",
          identity_card: "001200000001",
        });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Địa chỉ là bắt buộc",
      });
      expect(modelMocks.updatePatientByUserId).not.toHaveBeenCalled();
    });

    it("không cho cập nhật hồ sơ không thuộc tài khoản", async () => {
      modelMocks.updatePatientByUserId.mockResolvedValue(null);

      const response = await request(app)
        .patch("/api/v1/patients/999")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "Nguyễn Văn A",
          dob: "2000-01-01",
          gender: "MALE",
          address: "Hà Nội",
          identity_card: "001200000001",
        });

      expect(response.status).toBe(404);
      expect(modelMocks.updatePatientByUserId).toHaveBeenCalledWith(
        101,
        999,
        expect.any(Object),
      );
    });

    it("xóa hồ sơ bệnh nhân thuộc user hiện tại", async () => {
      const response = await request(app)
        .delete("/api/v1/patients/501")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Xóa hồ sơ bệnh nhân thành công",
      });
      expect(modelMocks.deletePatientByUserId).toHaveBeenCalledWith(101, 501);
    });

    it("lấy lịch khám của user hiện tại", async () => {
      const response = await request(app)
        .get("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [appointment],
      });
      expect(modelMocks.getAppointmentsByUserId).toHaveBeenCalledWith(
        101,
        undefined,
      );
    });

    it("lấy danh mục đặt lịch", async () => {
      const response = await request(app)
        .get("/api/v1/patients/booking-options")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: { departments: [], doctors: [], rooms: [] },
      });
    });

    it("lấy lịch trực bác sĩ theo ngày", async () => {
      const response = await request(app)
        .get("/api/v1/patients/availability")
        .query({ date: futureDate() })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ success: true, data: [] });
    });

    it("đặt lịch khám hợp lệ", async () => {
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: futureDate(),
          appointment_time: "10:00",
          patient_reason: "Khám tổng quát",
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Đặt lịch khám thành công",
        data: appointment,
      });
      expect(modelMocks.createAppointment).toHaveBeenCalledWith(
        expect.objectContaining({
          patient_id: 501,
          user_id: 101,
          doctor_id: 8,
          room_id: 9,
        }),
      );
    });

    it("lấy danh sách hồ sơ bệnh án", async () => {
      const response = await request(app)
        .get("/api/v1/patients/medical-records")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.count).toBe(1);
      expect(response.body.data[0].record_id).toBe(801);
    });

    it("lấy danh sách kết quả xét nghiệm", async () => {
      const response = await request(app)
        .get("/api/v1/patients/lab-results")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.count).toBe(1);
      expect(response.body.data[0].lab_request_id).toBe(901);
    });

    it("lấy danh sách đơn thuốc thuộc user hiện tại", async () => {
      const response = await request(app)
        .get("/api/v1/patients/prescriptions")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [
          {
            prescription_id: 1001,
            record_id: 801,
            details: [
              {
                detail_id: 1101,
                med_id: 201,
                med_name: "Paracetamol",
                quantity: 10,
                unit_price: 1000,
                dosage: "Uống 1 viên khi đau",
                note: null,
              },
            ],
          },
        ],
      });
      expect(modelMocks.getPrescriptionsByUserId).toHaveBeenCalledWith(
        101,
        undefined,
      );
    });

    it("bác sĩ xem chi tiết bệnh án của user khác", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      const response = await request(app)
        .get("/api/v1/doctor/medical-records")
        .query({ record_id: 801 })
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: { record_id: 801, patient_id: 501, symptoms: "Ho" },
      });
    });

    it("bác sĩ xem đơn thuốc của user khác", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      const response = await request(app)
        .get("/api/v1/doctor/prescriptions")
        .query({ record_id: 801 })
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data[0].prescription_id).toBe(1001);
    });

    it("lấy thông báo của chính user", async () => {
      const response = await request(app)
        .get("/api/v1/patients/notifications")
        .query({ user_id: 202, limit: 10 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(modelMocks.getNotificationsByUserId).toHaveBeenCalledWith(101, 10);
    });
  });

  describe("Validation và giá trị biên", () => {
    it.each([
      ["thiếu họ tên", { dob: "2000-01-01", gender: "MALE" }],
      ["thiếu ngày sinh", { full_name: "Nguyễn Văn A", gender: "MALE" }],
      ["thiếu giới tính", { full_name: "Nguyễn Văn A", dob: "2000-01-01" }],
    ])("tạo hồ sơ - %s → 400", async (_name, body) => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send(body);

      expect(response.status).toBe(400);
    });

    it.each([
      ["thiếu CCCD", { address: "Hà Nội" }],
      ["thiếu địa chỉ", { identity_card: "001200000001" }],
    ])("tạo hồ sơ - %s → 400", async (_name, fields) => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "Nguyễn Văn A",
          dob: "2000-01-01",
          gender: "MALE",
          ...fields,
        });

      expect(response.status).toBe(400);
      expect(modelMocks.createPatient).not.toHaveBeenCalled();
    });

    it("ngày sinh sai định dạng → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({ full_name: "A", dob: "01-01-2000", gender: "MALE" });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Ngày sinh phải có định dạng YYYY-MM-DD",
      );
    });

    it("giới tính không hợp lệ → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({ full_name: "A", dob: "2000-01-01", gender: "UNKNOWN" });

      expect(response.status).toBe(400);
    });

    it("phone hợp lệ được hỗ trợ", async () => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "A",
          dob: "2000-01-01",
          gender: "MALE",
          address: "Hà Nội",
          identity_card: "001200000001",
          phone: "0900000001",
        });

      expect(response.status).toBe(201);
      expect(modelMocks.createPatient).toHaveBeenCalledWith(
        expect.objectContaining({ phone: "0900000001" }),
      );
    });

    it("phone sai định dạng → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "A",
          dob: "2000-01-01",
          gender: "MALE",
          address: "Hà Nội",
          identity_card: "001200000001",
          phone: "0900",
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Số điện thoại phải gồm 9-11 chữ số",
      );
      expect(modelMocks.createPatient).not.toHaveBeenCalled();
    });

    it.each([
      ["chứa ký tự không phải số", "abc"],
      ["thiếu 1 chữ số", "12345678901"],
      ["thừa 1 chữ số", "1234567890123"],
      ["có ký tự chữ xen giữa", "12345678901a"],
    ])("CCCD %s phải bị từ chối → 400", async (_name, identityCard) => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "A",
          dob: "2000-01-01",
          gender: "MALE",
          identity_card: identityCard,
        });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Mã CCCD phải gồm đúng 12 chữ số",
      });
    });

    it("CCCD dài hơn 20 ký tự → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "A",
          dob: "2000-01-01",
          gender: "MALE",
          identity_card: "1".repeat(21),
        });

      expect(response.status).toBe(400);
    });

    it.each([
      ["thiếu patient_id", { doctor_id: 8, room_id: 9 }],
      ["thiếu doctor_id", { patient_id: 501, room_id: 9 }],
      ["thiếu room_id", { patient_id: 501, doctor_id: 8 }],
    ])("đặt lịch - %s → 400", async (_name, body) => {
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          ...body,
          appointment_date: futureDate(),
          appointment_time: "10:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(400);
    });

    it("ngày khám sai định dạng → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: "24-12-2026",
          appointment_time: "10:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(400);
    });

    it("ngày khám trong quá khứ → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: "2000-01-01",
          appointment_time: "10:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Ngày khám không hợp lệ hoặc đã qua");
    });

    it("khung giờ đã qua trong ngày hôm nay → 400", async () => {
      vi.setSystemTime(new Date("2026-12-28T10:00:00Z"));
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: "2026-12-28",
          appointment_time: "17:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Không thể đặt lịch cho khung giờ đã qua",
      );
      expect(modelMocks.createAppointment).not.toHaveBeenCalled();
    });

    it("giờ khám không trùng khung 15 phút → 400", async () => {
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: futureDate(),
          appointment_time: "10:07",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Giờ khám phải trùng với một khung giờ 15 phút",
      );
    });

    it("patient_id query không hợp lệ → 400", async () => {
      const response = await request(app)
        .get("/api/v1/patients/appointments")
        .query({ patient_id: "abc" })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(400);
    });

    it("ngày availability sai định dạng → 400", async () => {
      const response = await request(app)
        .get("/api/v1/patients/availability")
        .query({ date: "24-12-2026" })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(400);
    });

    it("availability truyền nhiều hơn một filter → 400", async () => {
      const response = await request(app)
        .get("/api/v1/patients/availability")
        .query({ date: futureDate(), department_id: 1, doctor_id: 8 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(400);
    });

    it("notification limit không hợp lệ → 400", async () => {
      const response = await request(app)
        .get("/api/v1/patients/notifications")
        .query({ limit: 0 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(400);
    });

    it("bệnh án không tồn tại → 404", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      modelMocks.getMedicalRecordById.mockResolvedValue(null);
      const response = await request(app)
        .get("/api/v1/doctor/medical-records")
        .query({ record_id: 999999 })
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`);

      expect(response.status).toBe(404);
    });

    it("đơn thuốc thiếu filter → 400", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      const response = await request(app)
        .get("/api/v1/doctor/prescriptions")
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`);

      expect(response.status).toBe(400);
    });
  });

  describe("Phân quyền và bảo mật", () => {
    it("endpoint patient không có token → 401", async () => {
      const response = await request(app).get("/api/v1/patients");

      expect(response.status).toBe(401);
      expect(response.body.message).toBe("Vui lòng đăng nhập");
    });

    it("DOCTOR gọi route patient → 403", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      const response = await request(app)
        .get("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`);

      expect(response.status).toBe(403);
    });

    it("PATIENT gọi route chi tiết bác sĩ → 403", async () => {
      const response = await request(app)
        .get("/api/v1/doctor/medical-records")
        .query({ record_id: 801 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(403);
    });

    it("patient A chỉ lấy danh sách hồ sơ do chính user tạo", async () => {
      const response = await request(app)
        .get("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(modelMocks.getPatientsByUserId).toHaveBeenCalledWith(101);
    });

    it("patient A xem toàn bộ lịch hẹn của hồ sơ thuộc user A", async () => {
      const response = await request(app)
        .get("/api/v1/patients/appointments")
        .query({ patient_id: 501 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [appointment],
      });
      expect(modelMocks.getAppointmentsByUserId).toHaveBeenCalledWith(101, 501);
    });

    it("patient A xem toàn bộ bệnh án của hồ sơ thuộc user A", async () => {
      const response = await request(app)
        .get("/api/v1/patients/medical-records")
        .query({ patient_id: 501 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.count).toBe(1);
      expect(response.body.data[0].record_id).toBe(801);
      expect(modelMocks.getMedicalRecordsByUserId).toHaveBeenCalledWith(
        101,
        501,
      );
    });

    it("patient A xem toàn bộ xét nghiệm của hồ sơ thuộc user A", async () => {
      const response = await request(app)
        .get("/api/v1/patients/lab-results")
        .query({ patient_id: 501 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.count).toBe(1);
      expect(response.body.data[0].lab_request_id).toBe(901);
      expect(modelMocks.getLabResultsByUserId).toHaveBeenCalledWith(101, 501);
    });

    it("patient A xem đơn thuốc của hồ sơ thuộc user A", async () => {
      const response = await request(app)
        .get("/api/v1/patients/prescriptions")
        .query({ patient_id: 501 })
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body.data[0].prescription_id).toBe(1001);
      expect(modelMocks.getPrescriptionsByUserId).toHaveBeenCalledWith(
        101,
        501,
      );
    });

    it("cập nhật hồ sơ thiếu trường bắt buộc → 400", async () => {
      const response = await request(app)
        .put("/api/v1/patients/501")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({ full_name: "Tên khác" });

      expect(response.status).toBe(400);
    });

    it("xóa hồ sơ bệnh nhân thuộc user hiện tại", async () => {
      const response = await request(app)
        .delete("/api/v1/patients/501")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
    });
  });

  describe("Nghiệp vụ đặc thù", () => {
    it("đăng ký hồ sơ trùng CCCD/BHYT → 409", async () => {
      modelMocks.createPatient.mockRejectedValue(
        Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" }),
      );
      const response = await request(app)
        .post("/api/v1/patients")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          full_name: "A",
          dob: "2000-01-01",
          gender: "MALE",
          address: "Hà Nội",
          identity_card: "001200000001",
        });

      expect(response.status).toBe(409);
      expect(response.body.message).toBe(
        "CCCD đã được sử dụng",
      );
    });

    it("đặt lịch với hồ sơ không thuộc user → 404", async () => {
      modelMocks.createAppointment.mockRejectedValue(
        Object.assign(new Error("patient"), { code: "PATIENT_NOT_FOUND" }),
      );
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 502,
          doctor_id: 8,
          room_id: 9,
          appointment_date: futureDate(),
          appointment_time: "10:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(404);
    });

    it("đặt trùng slot của cùng bác sĩ → 409", async () => {
      modelMocks.createAppointment.mockRejectedValue(
        Object.assign(new Error("taken"), { code: "APPOINTMENT_SLOT_TAKEN" }),
      );
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: futureDate(),
          appointment_time: "10:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(409);
    });

    it("bác sĩ không trực tại phòng/khung giờ → 409", async () => {
      modelMocks.createAppointment.mockRejectedValue(
        Object.assign(new Error("unavailable"), {
          code: "DOCTOR_SLOT_UNAVAILABLE",
        }),
      );
      const response = await request(app)
        .post("/api/v1/patients/appointments")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({
          patient_id: 501,
          doctor_id: 8,
          room_id: 9,
          appointment_date: futureDate(),
          appointment_time: "10:00",
          patient_reason: "Khám",
        });

      expect(response.status).toBe(409);
    });

    it("hủy lịch đã hoàn thành phải bị từ chối → 409", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      modelMocks.updateAppointmentStatus.mockRejectedValue(
        Object.assign(
          new Error(
            "Không thể chuyển lịch hẹn từ trạng thái COMPLETED sang CANCELLED.",
          ),
          { code: "INVALID_STATUS_TRANSITION" },
        ),
      );
      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`)
        .send({ appointment_id: 701, status: "CANCELLED" });

      expect(response.status).toBe(409);
    });

    it("bệnh nhân hủy lịch thuộc tài khoản của mình → 200", async () => {
      const response = await request(app)
        .patch("/api/v1/patients/appointments/701/cancel")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({ cancel_reason: "Bệnh nhân hủy lịch" });

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual({
        appointment_id: 701,
        status: "CANCELLED",
      });
      expect(modelMocks.cancelAppointment).toHaveBeenCalledWith({
        appointment_id: 701,
        user_id: 101,
      });
    });

    it("bệnh nhân không được hủy lịch của tài khoản khác → 404", async () => {
      modelMocks.cancelAppointment.mockRejectedValue(
        Object.assign(new Error("Không tìm thấy lịch hẹn thuộc tài khoản này."), {
          code: "APPOINTMENT_NOT_FOUND",
        }),
      );

      const response = await request(app)
        .patch("/api/v1/patients/appointments/701/cancel")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({ cancel_reason: "Bệnh nhân hủy lịch" });

      expect(response.status).toBe(404);
    });

    it("bệnh nhân không được hủy lịch đã xử lý → 409", async () => {
      modelMocks.cancelAppointment.mockRejectedValue(
        Object.assign(new Error("Không thể hủy lịch hẹn đã xử lý."), {
          code: "INVALID_STATUS_TRANSITION",
        }),
      );

      const response = await request(app)
        .patch("/api/v1/patients/appointments/701/cancel")
        .set("Authorization", `Bearer ${validToken()}`)
        .send({ cancel_reason: "Bệnh nhân hủy lịch" });

      expect(response.status).toBe(409);
    });

    it("trạng thái lịch khám không hợp lệ → 400", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      const response = await request(app)
        .put("/api/v1/doctor/appointment/status")
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`)
        .send({ appointment_id: 701, status: "UNKNOWN" });

      expect(response.status).toBe(400);
    });

    it.each([
      ["Tất cả", "ALL", 3],
      ["Đang điều trị", "IN_PROGRESS", 1],
      ["Hoàn thành", "COMPLETED", 1],
    ])(
      "lọc lịch theo trạng thái %s phải trả đúng tập dữ liệu",
      async (_name, status, expectedCount) => {
        modelMocks.getAppointmentsByUserId.mockResolvedValue([
          { ...appointment, status: "PENDING" },
          { ...appointment, appointment_id: 702, status: "IN_PROGRESS" },
          { ...appointment, appointment_id: 703, status: "COMPLETED" },
        ]);
        const response = await request(app)
          .get("/api/v1/patients/appointments")
          .query({ status })
          .set("Authorization", `Bearer ${validToken()}`);

        expect(response.status).toBe(200);
        expect(response.body.data).toHaveLength(expectedCount);
        if (status !== "ALL") {
          expect(response.body.data.every((row) => row.status === status)).toBe(
            true,
          );
        }
      },
    );

    it("kê đơn với quantity <= 0 phải bị từ chối → 400", async () => {
      modelMocks.getUserById.mockResolvedValue(doctorAuth());
      const response = await request(app)
        .post("/api/v1/doctor/prescriptions")
        .set("Authorization", `Bearer ${validToken("202", "DOCTOR")}`)
        .send({
          record_id: 801,
          doctor_id: 8,
          medication_details: [
            {
              med_id: 1,
              quantity: 0,
              unit_price: 1000,
              dosage: "1 viên",
            },
          ],
        });

      expect(response.status).toBe(400);
    });
  });
});
