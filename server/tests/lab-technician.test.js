import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);

// Mock ở tầng model: route, middleware, controller và validation của Express
// chạy thật; không gọi MySQL thật.
const adminUserModel = require("../models/admin_model/AdminUser.model");
const labProcessModel =
  require("../models/labtechnician_model/LabProcess.model");

const modelMocks = {
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
  getTodayRequests: vi.spyOn(labProcessModel, "getTodayRequests"),
  create: vi.spyOn(labProcessModel, "create"),
  getByRequestId: vi.spyOn(labProcessModel, "getByRequestId"),
  update: vi.spyOn(labProcessModel, "update"),
  updateStatusToProcessing: vi.spyOn(
    labProcessModel,
    "updateStatusToProcessing",
  ),
};

process.env.JWT_SECRET = "lab-technician-test-secret";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../server");

const labTechAuth = {
  user_id: 20,
  username: "lab_tech_test",
  role: "LAB_TECH",
  is_active: true,
  staff_id: 11,
};

const otherLabTechAuth = {
  user_id: 22,
  username: "other_lab_tech_test",
  role: "LAB_TECH",
  is_active: true,
  staff_id: 12,
};

const patientAuth = {
  user_id: 21,
  username: "patient_test",
  role: "PATIENT",
  is_active: true,
  staff_id: null,
};

const labTechToken = () =>
  jwt.sign(
    { userId: 20, role: "LAB_TECH", username: "lab_tech_test" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: "20",
      expiresIn: "1h",
    },
  );

const patientToken = () =>
  jwt.sign(
    { userId: 21, role: "PATIENT", username: "patient_test" },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: "21",
      expiresIn: "1h",
    },
  );

const otherLabTechToken = () =>
  jwt.sign(
    {
      userId: 22,
      role: "LAB_TECH",
      username: "other_lab_tech_test",
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: "22",
      expiresIn: "1h",
    },
  );

const authHeader = (token = labTechToken()) => `Bearer ${token}`;

const todayRequest = {
  lab_request_id: 31,
  record_id: 41,
  patient_id: 51,
  doctor_id: 61,
  test_type: "Công thức máu",
  status: "REQUESTED",
  created_at: "2026-12-23T10:00:00.000Z",
  patient_name: "Bệnh nhân Test",
  patient_dob: "1990-01-01",
  patient_gender: "MALE",
  doctor_name: "Bác sĩ Test",
  result_id: null,
};

const labResult = {
  result_id: 71,
  lab_request_id: 31,
  lab_tech_id: 11,
  result_data: { hemoglobin: "13.5", unit: "g/dL" },
  attachment_url: "https://example.test/result.pdf",
  completed_at: "2026-12-23T11:00:00.000Z",
  lab_tech_name: "Kỹ thuật viên Test",
};

const protectedEndpoints = [
  { method: "get", path: "/api/v1/labtechnician/lab/requests/today" },
  {
    method: "post",
    path: "/api/v1/labtechnician/lab/process",
    body: { lab_request_id: 31, result_data: {} },
  },
  {
    method: "get",
    path: "/api/v1/labtechnician/lab/process?lab_request_id=31",
  },
  {
    method: "put",
    path: "/api/v1/labtechnician/lab/process?result_id=71",
    body: { result_data: {} },
  },
  {
    method: "put",
    path: "/api/v1/labtechnician/lab/status",
    body: { lab_request_id: 31 },
  },
];

beforeEach(() => {
  vi.clearAllMocks();

  modelMocks.getUserById.mockResolvedValue(labTechAuth);
  modelMocks.getTodayRequests.mockResolvedValue([todayRequest]);
  modelMocks.create.mockResolvedValue({ insertId: 71 });
  modelMocks.getByRequestId.mockResolvedValue(labResult);
  modelMocks.update.mockResolvedValue({ affectedRows: 1 });
  modelMocks.updateStatusToProcessing.mockResolvedValue({ affectedRows: 1 });
});

describe("Lab technician API", () => {
  describe("Happy path", () => {
    it("GET /lab/requests/today trả danh sách chỉ định trong ngày", async () => {
      const response = await request(app)
        .get("/api/v1/labtechnician/lab/requests/today")
        .set("Authorization", authHeader());

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: [todayRequest],
      });
      expect(modelMocks.getTodayRequests).toHaveBeenCalledOnce();
    });

    it("POST /lab/process nhập kết quả khi chỉ định đang PROCESSING", async () => {
      const response = await request(app)
        .post("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader())
        .send({
          lab_request_id: 31,
          result_data: { hemoglobin: "13.5" },
          attachment_url: "https://example.test/result.pdf",
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Nhập kết quả xét nghiệm thành công",
        result_id: 71,
      });
      expect(modelMocks.create).toHaveBeenCalledWith({
        lab_request_id: 31,
        lab_tech_id: 11,
        result_data: { hemoglobin: "13.5" },
        attachment_url: "https://example.test/result.pdf",
      });
    });

    it("GET /lab/process lấy kết quả theo lab_request_id", async () => {
      const response = await request(app)
        .get("/api/v1/labtechnician/lab/process?lab_request_id=31")
        .set("Authorization", authHeader());

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Lấy kết quả xét nghiệm thành công",
        data: labResult,
      });
      expect(modelMocks.getByRequestId).toHaveBeenCalledWith("31");
    });

    it("PUT /lab/process cập nhật kết quả theo result_id", async () => {
      const response = await request(app)
        .put("/api/v1/labtechnician/lab/process?result_id=71")
        .set("Authorization", authHeader())
        .send({
          result_data: { hemoglobin: "14.0" },
          attachment_url: "https://example.test/updated.pdf",
        });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Cập nhật kết quả xét nghiệm thành công",
      });
      expect(modelMocks.update).toHaveBeenCalledWith("71", {
        result_data: { hemoglobin: "14.0" },
        attachment_url: "https://example.test/updated.pdf",
      });
    });

    it("PUT /lab/status chuyển REQUESTED sang PROCESSING", async () => {
      const response = await request(app)
        .put("/api/v1/labtechnician/lab/status")
        .set("Authorization", authHeader())
        .send({ lab_request_id: 31 });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Chuyển trạng thái chỉ định sang PROCESSING thành công",
        data: {
          lab_request_id: 31,
          status: "PROCESSING",
        },
      });
      expect(modelMocks.updateStatusToProcessing).toHaveBeenCalledWith(31);
    });
  });

  describe("Validation và giá trị biên", () => {
    it("POST /lab/process trả 400 khi thiếu lab_request_id hoặc result_data", async () => {
      const response = await request(app)
        .post("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader())
        .send({ lab_request_id: 31 });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng cung cấp lab_request_id và result_data",
      });
      expect(modelMocks.create).not.toHaveBeenCalled();
    });

    it("POST /lab/process trả 400 khi result_data là array", async () => {
      const response = await request(app)
        .post("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader())
        .send({ lab_request_id: 31, result_data: [] });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "result_data phải là một JSON object",
      });
    });

    it("POST /lab/process trả 403 khi tài khoản chưa liên kết staff", async () => {
      modelMocks.getUserById.mockResolvedValue({
        ...labTechAuth,
        staff_id: null,
      });

      const response = await request(app)
        .post("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader())
        .send({ lab_request_id: 31, result_data: {} });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        success: false,
        message:
          "Tài khoản technician chưa được liên kết với hồ sơ nhân viên",
      });
    });

    it.each([
      "Không tìm thấy chỉ định xét nghiệm",
      "Chỉ định phải ở trạng thái PROCESSING mới được nhập kết quả",
      "Chỉ định này đã có kết quả xét nghiệm",
    ])("POST /lab/process trả 400 khi model ném lỗi: %s", async (message) => {
      modelMocks.create.mockRejectedValue(new Error(message));

      const response = await request(app)
        .post("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader())
        .send({ lab_request_id: 31, result_data: {} });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ success: false, message });
    });

    it("GET /lab/process trả 400 khi thiếu lab_request_id", async () => {
      const response = await request(app)
        .get("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader());

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng cung cấp lab_request_id",
      });
    });

    it("GET /lab/process trả 404 khi chưa có kết quả", async () => {
      modelMocks.getByRequestId.mockResolvedValue(null);

      const response = await request(app)
        .get("/api/v1/labtechnician/lab/process?lab_request_id=999")
        .set("Authorization", authHeader());

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        success: false,
        message: "Chưa có kết quả xét nghiệm cho chỉ định này",
      });
    });

    it("PUT /lab/process trả 400 khi thiếu result_id", async () => {
      const response = await request(app)
        .put("/api/v1/labtechnician/lab/process")
        .set("Authorization", authHeader())
        .send({ result_data: {} });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng cung cấp result_id",
      });
    });

    it("PUT /lab/process trả 400 khi result_data không phải object", async () => {
      const response = await request(app)
        .put("/api/v1/labtechnician/lab/process?result_id=71")
        .set("Authorization", authHeader())
        .send({ result_data: [] });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "result_data phải là một JSON object",
      });
    });

    it("PUT /lab/process trả 404 khi result_id không tồn tại", async () => {
      modelMocks.update.mockResolvedValue(null);

      const response = await request(app)
        .put("/api/v1/labtechnician/lab/process?result_id=999")
        .set("Authorization", authHeader())
        .send({ result_data: {} });

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        success: false,
        message: "Không tìm thấy kết quả xét nghiệm",
      });
    });

    it("PUT /lab/process trả 409 khi kết quả đã COMPLETED", async () => {
      const error = new Error("Kết quả đã hoàn thành, không thể chỉnh sửa.");
      error.code = "LAB_RESULT_COMPLETED";
      modelMocks.update.mockRejectedValue(error);

      const response = await request(app)
        .put("/api/v1/labtechnician/lab/process?result_id=71")
        .set("Authorization", authHeader())
        .send({ result_data: {} });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        success: false,
        message: "Kết quả đã hoàn thành, không thể chỉnh sửa.",
      });
    });

    it("PUT /lab/status trả 400 khi thiếu lab_request_id", async () => {
      const response = await request(app)
        .put("/api/v1/labtechnician/lab/status")
        .set("Authorization", authHeader())
        .send({});

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "lab_request_id là bắt buộc",
      });
    });

    it.each([
      "Không tìm thấy chỉ định xét nghiệm",
      "Không thể chuyển trạng thái. Trạng thái hiện tại: PROCESSING",
      "Không thể chuyển trạng thái. Trạng thái hiện tại: COMPLETED",
    ])("PUT /lab/status trả 400 khi model ném lỗi: %s", async (message) => {
      modelMocks.updateStatusToProcessing.mockRejectedValue(
        new Error(message),
      );

      const response = await request(app)
        .put("/api/v1/labtechnician/lab/status")
        .set("Authorization", authHeader())
        .send({ lab_request_id: 31 });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({ success: false, message });
    });
  });

  describe("Phân quyền và bảo mật", () => {
    it.each(protectedEndpoints)(
      "$method $path trả 401 khi không có token",
      async ({ method, path, body }) => {
        let pending = request(app)[method](path);
        if (body) pending = pending.send(body);

        const response = await pending;

        expect(response.status).toBe(401);
        expect(response.body).toEqual({
          success: false,
          message: "Vui lòng đăng nhập",
        });
      },
    );

    it.each(protectedEndpoints)(
      "$method $path trả 403 khi role PATIENT",
      async ({ method, path, body }) => {
        modelMocks.getUserById.mockResolvedValue(patientAuth);
        let pending = request(app)[method](path).set(
          "Authorization",
          authHeader(patientToken()),
        );
        if (body) pending = pending.send(body);

        const response = await pending;

        expect(response.status).toBe(403);
        expect(response.body).toEqual({
          success: false,
          message: "Bạn không có quyền thực hiện chức năng này",
        });
      },
    );

    it("trả 401 khi token không hợp lệ", async () => {
      const response = await request(app)
        .get("/api/v1/labtechnician/lab/requests/today")
        .set("Authorization", "Bearer invalid-token");

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Token không hợp lệ hoặc đã hết hạn",
      });
    });
  });

  describe("Rà soát nghiệp vụ đặc thù", () => {
    it("phát hiện thiếu validation: PUT /lab/process không kiểm tra quyền sở hữu kết quả", async () => {
      modelMocks.getUserById.mockResolvedValue(otherLabTechAuth);

      const response = await request(app)
        .put("/api/v1/labtechnician/lab/process?result_id=71")
        .set("Authorization", authHeader(otherLabTechToken()))
        .send({ result_data: { hemoglobin: "15.0" } });

      // Kỳ vọng đúng: lab technician chỉ sửa kết quả do chính mình nhập.
      // Fixture labResult thuộc staff_id 11, nhưng tài khoản đang sửa có
      // staff_id 12. Code hiện tại chỉ kiểm tra result_id và không có điều kiện
      // lab_tech_id, nên ca này hiện cho phép cập nhật và trả 200.
      expect(response.status).toBe(403);
    });
  });
});
