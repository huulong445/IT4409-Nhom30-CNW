import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);

// Tất cả test dưới đây mock ở tầng model: route, middleware, controller
// và validation của Express đều chạy thật; không gọi MySQL thật.
const adminUserModel = require("../models/admin_model/AdminUser.model");
const adminStaffModel = require("../models/admin_model/AdminStaff.model");
const adminDepartmentModel = require("../models/admin_model/AdminDepartment.model");
const adminStatisticsModel = require("../models/admin_model/AdminStatistics.model");
const adminScheduleModel = require("../models/admin_model/AdminSchedule.model");
const notificationModel = require("../models/notification.model");

const modelMocks = {
  getAllUsers: vi.spyOn(adminUserModel, "getAllUsers"),
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
  findExistingUser: vi.spyOn(adminUserModel, "findExistingUser"),
  createUser: vi.spyOn(adminUserModel, "createUser"),
  updateUser: vi.spyOn(adminUserModel, "updateUser"),
  updateUserStatus: vi.spyOn(adminUserModel, "updateUserStatus"),
  deleteUser: vi.spyOn(adminUserModel, "deleteUser"),
  getAllStaff: vi.spyOn(adminStaffModel, "getAll"),
  getStaffById: vi.spyOn(adminStaffModel, "getById"),
  getStaffUserById: vi.spyOn(adminStaffModel, "getUserById"),
  departmentExists: vi.spyOn(adminStaffModel, "departmentExists"),
  createStaff: vi.spyOn(adminStaffModel, "create"),
  updateStaff: vi.spyOn(adminStaffModel, "update"),
  deleteStaff: vi.spyOn(adminStaffModel, "remove"),
  getAllDepartments: vi.spyOn(adminDepartmentModel, "getAll"),
  getDepartmentById: vi.spyOn(adminDepartmentModel, "getById"),
  createDepartment: vi.spyOn(adminDepartmentModel, "create"),
  updateDepartment: vi.spyOn(adminDepartmentModel, "update"),
  deleteDepartment: vi.spyOn(adminDepartmentModel, "remove"),
  getVisitSummary: vi.spyOn(adminStatisticsModel, "getVisitSummary"),
  getStaffSummary: vi.spyOn(adminStatisticsModel, "getStaffSummary"),
  getMedicineSummary: vi.spyOn(adminStatisticsModel, "getMedicineSummary"),
  getVisitsByDoctor: vi.spyOn(adminStatisticsModel, "getVisitsByDoctor"),
  getLowStockMedicines: vi.spyOn(adminStatisticsModel, "getLowStockMedicines"),
  scheduleExists: vi.spyOn(adminScheduleModel, "exists"),
  scheduleIsDoctor: vi.spyOn(adminScheduleModel, "isDoctor"),
  scheduleHasConflict: vi.spyOn(adminScheduleModel, "hasConflict"),
  createSchedule: vi.spyOn(adminScheduleModel, "create"),
  getNotificationsByUserId: vi.spyOn(
    notificationModel,
    "getNotificationsByUserId",
  ),
};

process.env.JWT_SECRET = "admin-test-secret";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../server");

const adminAuth = {
  user_id: 1,
  username: "admin_test",
  role: "ADMIN",
  is_active: true,
  staff_id: null,
};

const patientAuth = {
  user_id: 2,
  username: "patient_test",
  role: "PATIENT",
  is_active: true,
  staff_id: null,
};

const doctorAuth = {
  user_id: 3,
  username: "doctor_test",
  role: "DOCTOR",
  is_active: true,
  staff_id: 9,
};

const userRow = {
  user_id: 7,
  username: "doctor_account",
  email: "doctor@example.test",
  phone: "0900000007",
  role: "DOCTOR",
  is_active: true,
};

const staffRow = {
  staff_id: 9,
  user_id: 3,
  department_id: 4,
  full_name: "Bác sĩ Test",
  title: "Bác sĩ",
  license_number: "LIC-9",
  username: "doctor_test",
  role: "DOCTOR",
};

const departmentRow = {
  department_id: 4,
  code: "NOI",
  department_name: "Khoa Nội",
  description: "Khoa Nội tổng hợp",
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

const currentDate = new Date().toISOString().slice(0, 10);
const adminToken = () => validToken(1, "ADMIN");
const patientToken = () => validToken(2, "PATIENT");
const doctorToken = () => validToken(3, "DOCTOR");

beforeEach(() => {
  vi.clearAllMocks();

  modelMocks.getUserById.mockImplementation(async (id) => {
    if (Number(id) === 1) return adminAuth;
    if (Number(id) === 2) return patientAuth;
    if (Number(id) === 3) return doctorAuth;
    if (Number(id) === 7) return userRow;
    return null;
  });
  modelMocks.getAllUsers.mockResolvedValue([userRow]);
  modelMocks.findExistingUser.mockResolvedValue(null);
  modelMocks.createUser.mockResolvedValue(7);
  modelMocks.updateUser.mockResolvedValue(userRow);
  modelMocks.updateUserStatus.mockResolvedValue({
    ...userRow,
    is_active: false,
  });
  modelMocks.deleteUser.mockResolvedValue(true);

  modelMocks.getAllStaff.mockResolvedValue({
    rows: [staffRow],
    total: 1,
  });
  modelMocks.getStaffById.mockResolvedValue(staffRow);
  modelMocks.getStaffUserById.mockResolvedValue({
    user_id: 3,
    role: "DOCTOR",
  });
  modelMocks.departmentExists.mockResolvedValue(true);
  modelMocks.createStaff.mockResolvedValue(staffRow);
  modelMocks.updateStaff.mockResolvedValue(staffRow);
  modelMocks.deleteStaff.mockResolvedValue(true);

  modelMocks.getAllDepartments.mockResolvedValue({
    rows: [departmentRow],
    total: 1,
  });
  modelMocks.getDepartmentById.mockResolvedValue(departmentRow);
  modelMocks.createDepartment.mockResolvedValue(departmentRow);
  modelMocks.updateDepartment.mockResolvedValue(departmentRow);
  modelMocks.deleteDepartment.mockResolvedValue(true);

  modelMocks.getVisitSummary.mockResolvedValue({
    total_appointments: 5,
    completed_visits: 3,
    pending: 1,
    in_progress: 1,
    cancelled: 0,
  });
  modelMocks.getStaffSummary.mockResolvedValue({
    total: 1,
    by_role: [{ role: "DOCTOR", total: 1 }],
    by_department: [
      { department_id: 4, department_name: "Khoa Nội", total: 1 },
    ],
  });
  modelMocks.getMedicineSummary.mockResolvedValue({
    total: 2,
    low_stock: 1,
    out_of_stock: 0,
    threshold: 100,
  });
  modelMocks.getVisitsByDoctor.mockResolvedValue([
    {
      doctor_id: 9,
      doctor_name: "Bác sĩ Test",
      department_name: "Khoa Nội",
      total_appointments: 4,
      completed_visits: 3,
    },
  ]);
  modelMocks.getLowStockMedicines.mockResolvedValue([
    {
      med_id: 10,
      name: "Thuốc test",
      unit: "viên",
      unit_price: 1000,
      quantity: 4,
      shortage: 96,
      stock_status: "LOW_STOCK",
    },
  ]);
  modelMocks.scheduleExists.mockResolvedValue(true);
  modelMocks.scheduleIsDoctor.mockResolvedValue(true);
  modelMocks.scheduleHasConflict.mockResolvedValue(false);
  modelMocks.createSchedule.mockResolvedValue({
    staff_shift_id: 15,
    staff_id: 9,
    full_name: "Bác sĩ Test",
    department_id: 4,
    department_name: "Khoa Nội",
    shift_id: 1,
    shift_name: "Ca sáng",
    start_time: "07:00:00",
    end_time: "11:00:00",
    room_id: 3,
    room_number: "P301",
    room_name: "Phòng khám 1",
    work_date: currentDate,
  });
  modelMocks.getNotificationsByUserId.mockResolvedValue([
    {
      notification_id: "medical:11",
      type: "MEDICAL_RESULT",
      title: "Đã có kết quả khám bệnh",
    },
  ]);
});

describe("Admin API", () => {
  describe("Happy path", () => {
    it("lấy danh sách tài khoản", async () => {
      const response = await request(app)
        .get("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ success: true, data: [userRow] });
    });

    it("tạo tài khoản bác sĩ hợp lệ và tạo hồ sơ nhân viên", async () => {
      const response = await request(app)
        .post("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          username: "doctor_account",
          password: "TestPassword123!",
          email: "Doctor@example.test",
          full_name: "Bác sĩ Test",
          phone_number: "0900000007",
          role: "doctor",
          department_id: 4,
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message:
          "Đã tạo thành công tài khoản cho nhân viên với vai trò DOCTOR!",
        data: {
          user_id: 7,
          username: "doctor_account",
          email: "doctor@example.test",
          full_name: "Bác sĩ Test",
          role: "DOCTOR",
          department_id: 4,
        },
      });
      expect(modelMocks.createStaff).toHaveBeenCalledWith({
        user_id: 7,
        department_id: 4,
        full_name: "Bác sĩ Test",
      });
    });

    it("lấy danh sách nhân viên/chuyên khoa với phân trang", async () => {
      const staffResponse = await request(app)
        .get("/api/v1/admin/staff")
        .query({ page: "1", limit: "20" })
        .set("Authorization", `Bearer ${adminToken()}`);
      const departmentResponse = await request(app)
        .get("/api/v1/admin/departments")
        .query({ page: "1", limit: "20" })
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(staffResponse.status).toBe(200);
      expect(staffResponse.body).toEqual({
        success: true,
        data: [staffRow],
        pagination: { page: 1, limit: 20, total: 1, total_pages: 1 },
      });
      expect(departmentResponse.status).toBe(200);
      expect(departmentResponse.body).toEqual({
        success: true,
        data: [departmentRow],
        pagination: { page: 1, limit: 20, total: 1, total_pages: 1 },
      });
    });

    it("tạo và cập nhật chuyên khoa", async () => {
      const createResponse = await request(app)
        .post("/api/v1/admin/departments")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          code: "NOI",
          department_name: "Khoa Nội",
          description: "Khoa Nội tổng hợp",
        });
      const updateResponse = await request(app)
        .put("/api/v1/admin/departments/4")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({ department_name: "Khoa Nội cập nhật" });

      expect(createResponse.status).toBe(201);
      expect(createResponse.body).toEqual({
        success: true,
        message: "Tạo khoa/phòng ban thành công",
        data: departmentRow,
      });
      expect(updateResponse.status).toBe(200);
      expect(updateResponse.body).toEqual({
        success: true,
        message: "Cập nhật khoa/phòng ban thành công",
        data: departmentRow,
      });
    });

    it("tạo hồ sơ nhân viên với department_id tồn tại", async () => {
      const response = await request(app)
        .post("/api/v1/admin/staff")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          user_id: 3,
          department_id: 4,
          full_name: "Bác sĩ Test",
          title: "Bác sĩ",
          license_number: "LIC-9",
        });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Tạo hồ sơ nhân viên thành công",
        data: staffRow,
      });
    });

    it("admin phân ca cho bác sĩ trong ngày hiện tại", async () => {
      const response = await request(app)
        .post("/api/v1/admin/schedules")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          staff_id: 9,
          shift_id: 1,
          room_id: 3,
          work_date: currentDate,
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.staff_id).toBe(9);
      expect(response.body.data.work_date).toBe(currentDate);
      expect(modelMocks.scheduleIsDoctor).toHaveBeenCalledWith(9);
      expect(modelMocks.createSchedule).toHaveBeenCalledWith({
        staff_id: 9,
        shift_id: 1,
        room_id: 3,
        work_date: currentDate,
      });
    });

    it("lấy thống kê tổng quan và thống kê bác sĩ", async () => {
      const overview = await request(app)
        .get("/api/v1/admin/statistics/overview")
        .query({ from: "2026-10-01", to: "2026-10-31", threshold: "100" })
        .set("Authorization", `Bearer ${adminToken()}`);
      const doctors = await request(app)
        .get("/api/v1/admin/statistics/doctors")
        .query({ from: "2026-10-01", to: "2026-10-31" })
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(overview.status).toBe(200);
      expect(overview.body.success).toBe(true);
      expect(overview.body.data).toEqual({
        period: { from: "2026-10-01", to: "2026-10-31" },
        visits: {
          total_appointments: 5,
          completed_visits: 3,
          pending: 1,
          in_progress: 1,
          cancelled: 0,
        },
        staff: {
          total: 1,
          by_role: [{ role: "DOCTOR", total: 1 }],
          by_department: [
            { department_id: 4, department_name: "Khoa Nội", total: 1 },
          ],
        },
        medicines: {
          total: 2,
          low_stock: 1,
          out_of_stock: 0,
          threshold: 100,
        },
      });
      expect(doctors.status).toBe(200);
      expect(doctors.body).toEqual({
        success: true,
        data: [
          {
            doctor_id: 9,
            doctor_name: "Bác sĩ Test",
            department_name: "Khoa Nội",
            total_appointments: 4,
            completed_visits: 3,
          },
        ],
      });
    });

    it("lấy thông báo của chính user và bỏ qua user_id trong query", async () => {
      const response = await request(app)
        .get("/api/v1/patients/notifications")
        .query({ user_id: 202, limit: 10 })
        .set("Authorization", `Bearer ${patientToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        count: 1,
        data: [
          {
            notification_id: "medical:11",
            type: "MEDICAL_RESULT",
            title: "Đã có kết quả khám bệnh",
          },
        ],
      });
      expect(modelMocks.getNotificationsByUserId).toHaveBeenCalledWith(2, 10);
    });
  });

  describe("Validation và giá trị biên", () => {
    it("thiếu trường bắt buộc khi tạo tài khoản → 400", async () => {
      const response = await request(app)
        .post("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          username: "doctor_account",
          password: "TestPassword123!",
          email: "doctor@example.test",
        });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message:
          "Vui lòng cung cấp đầy đủ thông tin: username, password, email, phone_number và role!",
      });
    });

    it("email sai định dạng → 400", async () => {
      const response = await request(app)
        .post("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          username: "doctor_account",
          password: "TestPassword123!",
          email: "not-an-email",
          phone_number: "0900000007",
          role: "DOCTOR",
          department_id: 4,
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("Địa chỉ Email không đúng định dạng!");
    });

    it("số điện thoại sai định dạng → kỳ vọng 400 (phát hiện thiếu validation)", async () => {
      const response = await request(app)
        .post("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          username: "doctor_account",
          password: "TestPassword123!",
          email: "doctor@example.test",
          phone_number: "not-a-phone",
          role: "PATIENT",
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it("tạo bác sĩ thiếu department_id → 400", async () => {
      const response = await request(app)
        .post("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          username: "doctor_account",
          password: "TestPassword123!",
          email: "doctor@example.test",
          phone_number: "0900000007",
          role: "DOCTOR",
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Vui lòng chọn Khoa/Phòng (department_id) cho nhân viên!",
      );
    });

    it("không phân ca cho nhân viên không phải bác sĩ", async () => {
      modelMocks.scheduleIsDoctor.mockResolvedValue(false);

      const response = await request(app)
        .post("/api/v1/admin/schedules")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          staff_id: 12,
          shift_id: 1,
          room_id: 3,
          work_date: "2026-12-29",
        });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Nhân viên được chọn không phải bác sĩ",
      });
      expect(modelMocks.createSchedule).not.toHaveBeenCalled();
    });

    it("department_id không tồn tại khi tạo hồ sơ nhân viên → 404", async () => {
      modelMocks.departmentExists.mockResolvedValue(false);

      const response = await request(app)
        .post("/api/v1/admin/staff")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          user_id: 3,
          department_id: 999,
          full_name: "Bác sĩ Test",
        });

      expect(response.status).toBe(404);
      expect(response.body.message).toBe("Không tìm thấy khoa/phòng ban");
    });

    it.each([
      [
        "id tài khoản không hợp lệ",
        "/api/v1/admin/users/abc",
        "ID tài khoản không hợp lệ",
      ],
      [
        "id nhân viên không tồn tại",
        "/api/v1/admin/staff/999",
        "Không tìm thấy nhân viên",
      ],
      [
        "id chuyên khoa không tồn tại",
        "/api/v1/admin/departments/999",
        "Không tìm thấy khoa/phòng ban",
      ],
    ])("%s → 400/404", async (_name, path, message) => {
      if (path.includes("/staff/")) {
        modelMocks.getStaffById.mockResolvedValue(null);
      }
      if (path.includes("/departments/")) {
        modelMocks.getDepartmentById.mockResolvedValue(null);
      }

      const response = await request(app)
        .get(path)
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(response.status).toBe(path.includes("abc") ? 400 : 404);
      expect(response.body.message).toBe(message);
    });

    it("thống kê với ngày sai định dạng hoặc from > to → 400", async () => {
      const invalidDate = await request(app)
        .get("/api/v1/admin/statistics/overview")
        .query({ from: "2026-02-30" })
        .set("Authorization", `Bearer ${adminToken()}`);
      const reversedPeriod = await request(app)
        .get("/api/v1/admin/statistics/overview")
        .query({ from: "2026-10-31", to: "2026-10-01" })
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(invalidDate.status).toBe(400);
      expect(reversedPeriod.status).toBe(400);
    });

    it("notification limit không hợp lệ → 400", async () => {
      const response = await request(app)
        .get("/api/v1/patients/notifications")
        .query({ limit: "101" })
        .set("Authorization", `Bearer ${patientToken()}`);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "limit phải là số nguyên từ 1 đến 100",
      });
    });
  });

  describe("Phân quyền và bảo mật", () => {
    it("gọi route admin không có token → 401", async () => {
      const response = await request(app).get("/api/v1/admin/users");

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng đăng nhập",
      });
    });

    it.each([
      ["patient", patientToken],
      ["doctor", doctorToken],
    ])("role %s gọi route admin → 403", async (_role, tokenFactory) => {
      const response = await request(app)
        .get("/api/v1/admin/users")
        .set("Authorization", `Bearer ${tokenFactory()}`);

      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        success: false,
        message: "Bạn không có quyền thực hiện chức năng này",
      });
    });

    it("admin không được tự xóa tài khoản đang đăng nhập", async () => {
      const response = await request(app)
        .delete("/api/v1/admin/users/1")
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Bạn không được tự xóa tài khoản của mình",
      );
      expect(modelMocks.deleteUser).not.toHaveBeenCalled();
    });

    it("admin không được tự khóa tài khoản đang đăng nhập", async () => {
      const response = await request(app)
        .patch("/api/v1/admin/users/1/status")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({ is_active: false });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Bạn không được tự khóa tài khoản của mình",
      );
      expect(modelMocks.updateUserStatus).not.toHaveBeenCalled();
    });

    it("admin không được tự thay đổi vai trò của mình", async () => {
      const response = await request(app)
        .put("/api/v1/admin/users/1")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({ role: "DOCTOR" });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe(
        "Bạn không được tự thay đổi vai trò của mình",
      );
      expect(modelMocks.updateUser).not.toHaveBeenCalled();
    });

    it("User A không thể lấy thông báo của User B qua query user_id", async () => {
      const response = await request(app)
        .get("/api/v1/patients/notifications")
        .query({ user_id: 202 })
        .set("Authorization", `Bearer ${patientToken()}`);

      expect(response.status).toBe(200);
      expect(modelMocks.getNotificationsByUserId).toHaveBeenCalledWith(2, 50);
      expect(modelMocks.getNotificationsByUserId).not.toHaveBeenCalledWith(
        202,
        expect.anything(),
      );
    });

    it.each([
      ["PATCH", "patch"],
      ["PUT", "put"],
      ["DELETE", "delete"],
    ])(
      "không có endpoint %s đánh dấu/xóa thông báo → 404",
      async (_name, method) => {
        const response = await request(app)
          [method]("/api/v1/patients/notifications/medical:11")
          .set("Authorization", `Bearer ${patientToken()}`);

        expect(response.status).toBe(404);
      },
    );
  });

  describe("Nghiệp vụ đặc thù", () => {
    it("trùng username/email/phone tài khoản bác sĩ → 409", async () => {
      modelMocks.findExistingUser.mockResolvedValue({
        user_id: 20,
        username: "doctor_account",
        email: "doctor@example.test",
        phone: "0900000007",
      });

      const response = await request(app)
        .post("/api/v1/admin/users")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          username: "doctor_account",
          password: "TestPassword123!",
          email: "doctor@example.test",
          phone_number: "0900000007",
          role: "DOCTOR",
          department_id: 4,
        });

      expect(response.status).toBe(409);
      expect(response.body.message).toBe(
        "Tên đăng nhập (username) hoặc Email đã tồn tại trong hệ thống!",
      );
    });

    it("trùng tên/mã chuyên khoa → 409", async () => {
      modelMocks.createDepartment.mockRejectedValue({
        code: "ER_DUP_ENTRY",
      });

      const response = await request(app)
        .post("/api/v1/admin/departments")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          code: "NOI",
          department_name: "Khoa Nội",
        });

      expect(response.status).toBe(409);
      expect(response.body.message).toBe("Mã khoa/phòng ban đã tồn tại");
    });

    it("trùng hồ sơ nhân viên/chứng chỉ → 409", async () => {
      modelMocks.createStaff.mockRejectedValue({
        code: "ER_DUP_ENTRY",
      });

      const response = await request(app)
        .post("/api/v1/admin/staff")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({
          user_id: 3,
          department_id: 4,
          full_name: "Bác sĩ Test",
          license_number: "LIC-9",
        });

      expect(response.status).toBe(409);
      expect(response.body.message).toBe(
        "Tài khoản đã có hồ sơ nhân viên hoặc chứng chỉ hành nghề đã tồn tại",
      );
    });

    it("xóa chuyên khoa đang có nhân viên tham chiếu → 409", async () => {
      modelMocks.deleteDepartment.mockRejectedValue({
        code: "ER_ROW_IS_REFERENCED_2",
      });

      const response = await request(app)
        .delete("/api/v1/admin/departments/4")
        .set("Authorization", `Bearer ${adminToken()}`);

      expect(response.status).toBe(409);
      expect(response.body.message).toBe(
        "Không thể xóa khoa/phòng ban đang có nhân viên tham chiếu",
      );
    });

    it("is_active sai kiểu dữ liệu → 400", async () => {
      const response = await request(app)
        .patch("/api/v1/admin/users/7/status")
        .set("Authorization", `Bearer ${adminToken()}`)
        .send({ is_active: "false" });

      expect(response.status).toBe(400);
      expect(response.body.message).toBe("is_active phải là true hoặc false");
    });
  });
});
