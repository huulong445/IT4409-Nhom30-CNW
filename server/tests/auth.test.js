import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createRequire } from "node:module";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const db = require("../config/db.config");

// Mock ở tầng model để test route/controller/middleware thật mà không chạm DB.
vi.spyOn(db, "getConnection").mockResolvedValue({
  release: vi.fn(),
});

const authModel = require("../models/auth.model");
const adminUserModel = require("../models/admin_model/AdminUser.model");
const modelMocks = {
  findByIdentifier: vi.spyOn(authModel, "findByIdentifier"),
  findExistingUser: vi.spyOn(adminUserModel, "findExistingUser"),
  createUser: vi.spyOn(adminUserModel, "createUser"),
  getUserById: vi.spyOn(adminUserModel, "getUserById"),
};

process.env.JWT_SECRET = "auth-test-secret";
process.env.JWT_EXPIRES_IN = "1h";
process.env.AUTH_LOGIN_RATE_LIMIT_MAX = "1000";
process.env.AUTH_REGISTER_RATE_LIMIT_MAX = "1000";

const { default: app } = await import("../server");

const TEST_PASSWORD = "TestPassword123!";
let passwordHash;

const patientUser = {
  user_id: 101,
  username: "patient_user",
  password_hash: "",
  role: "PATIENT",
  is_active: true,
  email: "patient@example.test",
  phone: "0900000101",
  staff_id: null,
  staff_name: null,
};

const validToken = (payload = {}) =>
  jwt.sign(
    {
      userId: 101,
      role: "PATIENT",
      username: "patient_user",
      ...payload,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      subject: "101",
      expiresIn: "1h",
    },
  );

beforeAll(async () => {
  passwordHash = await bcrypt.hash(TEST_PASSWORD, 4);
  patientUser.password_hash = passwordHash;
});

beforeEach(() => {
  vi.clearAllMocks();
  modelMocks.findByIdentifier.mockResolvedValue(null);
  modelMocks.findExistingUser.mockResolvedValue(null);
  modelMocks.createUser.mockResolvedValue({
    user_id: 101,
    username: "new_patient",
    email: "new.patient@example.test",
    role: "PATIENT",
  });
  modelMocks.getUserById.mockResolvedValue({
    user_id: 101,
    username: "patient_user",
    role: "PATIENT",
    is_active: true,
  });
});

describe("Auth API", () => {
  describe("Happy path", () => {
    it("đăng nhập đúng identifier/mật khẩu và trả token + cấu trúc user", async () => {
      modelMocks.findByIdentifier.mockResolvedValue(patientUser);

      const response = await request(app).post("/api/v1/auth/login").send({
        identifier: "patient_user",
        password: TEST_PASSWORD,
      });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: {
          token: expect.any(String),
          user: {
            user_id: 101,
            username: "patient_user",
            role: "PATIENT",
            staff_id: null,
            staff_name: null,
          },
        },
      });
      expect(jwt.verify(response.body.data.token, process.env.JWT_SECRET).sub).toBe(
        "101",
      );
    });

    it("đăng ký hợp lệ và luôn ép role về PATIENT", async () => {
      const response = await request(app).post("/api/v1/auth/register").send({
        username: "new_patient",
        password: TEST_PASSWORD,
        email: "New.Patient@example.test",
        phone: "0900000102",
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        success: true,
        message: "Đăng ký tài khoản thành công!",
        data: {
          user_id: 101,
          username: "new_patient",
          email: "new.patient@example.test",
          role: "PATIENT",
        },
      });
      expect(modelMocks.createUser).toHaveBeenCalledWith(
        expect.objectContaining({
          username: "new_patient",
          email: "new.patient@example.test",
          phone: "0900000102",
          role: "PATIENT",
          password_hash: expect.any(String),
        }),
      );
    });

    it("đăng xuất với token hợp lệ", async () => {
      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        message: "Đăng xuất thành công",
      });
    });
  });

  describe("Validation và giá trị biên", () => {
    it.each([
      ["thiếu identifier", { password: TEST_PASSWORD }],
      ["thiếu password", { identifier: "patient_user" }],
      ["identifier rỗng", { identifier: "   ", password: TEST_PASSWORD }],
      ["password rỗng", { identifier: "patient_user", password: "" }],
    ])("đăng nhập - %s → 400", async (_name, body) => {
      const response = await request(app).post("/api/v1/auth/login").send(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng nhập thông tin đăng nhập và mật khẩu",
      });
    });

    it.each([
      [
        "thiếu username",
        {
          password: TEST_PASSWORD,
          email: "patient@example.test",
          phone: "0900000102",
        },
      ],
      [
        "thiếu password",
        {
          username: "new_patient",
          email: "patient@example.test",
          phone: "0900000102",
        },
      ],
      [
        "thiếu email",
        {
          username: "new_patient",
          password: TEST_PASSWORD,
          phone: "0900000102",
        },
      ],
      [
        "thiếu phone",
        {
          username: "new_patient",
          password: TEST_PASSWORD,
          email: "patient@example.test",
        },
      ],
    ])("đăng ký - %s → 400", async (_name, body) => {
      const response = await request(app).post("/api/v1/auth/register").send(body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng nhập đầy đủ username, password và email!",
      });
    });

    it.each([
      ["email sai định dạng", "not-an-email"],
      ["email không có domain", "patient@"],
    ])("đăng ký - %s → 400", async (_name, email) => {
      const response = await request(app).post("/api/v1/auth/register").send({
        username: "new_patient",
        password: TEST_PASSWORD,
        email,
        phone: "0900000102",
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Địa chỉ Email không đúng định dạng!",
      });
    });

    it.each([
      ["mật khẩu 7 ký tự", "1234567"],
      ["mật khẩu 73 ký tự", "a".repeat(73)],
    ])("đăng ký - %s → 400", async (_name, password) => {
      const response = await request(app).post("/api/v1/auth/register").send({
        username: "new_patient",
        password,
        email: "patient@example.test",
        phone: "0900000102",
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        success: false,
        message: "Mật khẩu phải có độ dài từ 8 đến 72 ký tự!",
      });
    });

    it("đăng nhập với identifier không tồn tại → 401", async () => {
      const response = await request(app).post("/api/v1/auth/login").send({
        identifier: "missing_user",
        password: TEST_PASSWORD,
      });

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Thông tin đăng nhập hoặc mật khẩu không đúng",
      });
    });
  });

  describe("Phân quyền và bảo mật", () => {
    it("logout không có token → 401", async () => {
      const response = await request(app).post("/api/v1/auth/logout");

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng đăng nhập",
      });
    });

    it.each([
      ["thiếu Bearer", "abc.def.ghi"],
      ["header sai định dạng", "Basic abc.def.ghi"],
      ["chuỗi Bearer rỗng", "Bearer "],
    ])("logout - Authorization %s → 401", async (_name, authorization) => {
      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", authorization);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Vui lòng đăng nhập",
      });
    });

    it("logout với token hết hạn → 401", async () => {
      const expiredToken = jwt.sign(
        { userId: 101, role: "PATIENT" },
        process.env.JWT_SECRET,
        {
          algorithm: "HS256",
          subject: "101",
          expiresIn: -1,
        },
      );

      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${expiredToken}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Token không hợp lệ hoặc đã hết hạn",
      });
    });

    it("logout với token bị sửa signature → 401", async () => {
      const token = validToken();
      const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;

      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${tampered}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Token không hợp lệ hoặc đã hết hạn",
      });
    });

    it("token hợp lệ nhưng user không tồn tại → 401", async () => {
      modelMocks.getUserById.mockResolvedValue(null);

      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Tài khoản không tồn tại",
      });
    });

    it("token hợp lệ nhưng tài khoản bị khóa → 403", async () => {
      modelMocks.getUserById.mockResolvedValue({
        user_id: 101,
        username: "patient_user",
        role: "PATIENT",
        is_active: false,
      });

      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${validToken()}`);

      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        success: false,
        message: "Tài khoản đã bị khóa",
      });
    });

    it("logout không áp dụng role restriction — route auth không có RBAC", async () => {
      modelMocks.getUserById.mockResolvedValue({
        user_id: 101,
        username: "doctor_user",
        role: "DOCTOR",
        is_active: true,
      });

      const response = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", `Bearer ${validToken({ role: "DOCTOR" })}`);

      expect(response.status).toBe(200);
    });
  });

  describe("Nghiệp vụ đặc thù", () => {
    it.each(["username", "email", "phone"])(
      "đăng ký trùng %s → 409",
      async (field) => {
        modelMocks.findExistingUser.mockResolvedValue({
          user_id: 99,
          username: "new_patient",
          email: "new.patient@example.test",
          phone: "0900000102",
          [field]: "existing-value",
        });

        const response = await request(app).post("/api/v1/auth/register").send({
          username: "new_patient",
          password: TEST_PASSWORD,
          email: "new.patient@example.test",
          phone: "0900000102",
        });

        expect(response.status).toBe(409);
        expect(response.body).toEqual({
          success: false,
          message: "Username, Email hoặc Số điện thoại đã được sử dụng!",
        });
      },
    );

    it("đăng ký race-condition DB duplicate → 409", async () => {
      modelMocks.createUser.mockRejectedValue(
        Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" }),
      );

      const response = await request(app).post("/api/v1/auth/register").send({
        username: "new_patient",
        password: TEST_PASSWORD,
        email: "new.patient@example.test",
        phone: "0900000102",
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        success: false,
        message: "Username, Email hoặc Số điện thoại đã tồn tại!",
      });
    });

    it("đăng nhập sai mật khẩu → 401", async () => {
      modelMocks.findByIdentifier.mockResolvedValue(patientUser);

      const response = await request(app).post("/api/v1/auth/login").send({
        identifier: "patient_user",
        password: "wrong-password",
      });

      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        success: false,
        message: "Thông tin đăng nhập hoặc mật khẩu không đúng",
      });
    });

    it("đăng nhập sai mật khẩu liên tiếp vẫn trả 401 cho mỗi lần", async () => {
      modelMocks.findByIdentifier.mockResolvedValue(patientUser);

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const response = await request(app).post("/api/v1/auth/login").send({
          identifier: "patient_user",
          password: `wrong-password-${attempt}`,
        });

        expect(response.status).toBe(401);
      }
    });

    it("tài khoản bị khóa khi đăng nhập → 403", async () => {
      modelMocks.findByIdentifier.mockResolvedValue({
        ...patientUser,
        is_active: false,
      });

      const response = await request(app).post("/api/v1/auth/login").send({
        identifier: "patient_user",
        password: TEST_PASSWORD,
      });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        success: false,
        message: "Tài khoản đã bị khóa",
      });
    });

    it.each(["admin", "doctor"])(
      "đăng ký truyền role=%s bị ép về PATIENT",
      async (role) => {
        const response = await request(app).post("/api/v1/auth/register").send({
          username: "new_patient",
          password: TEST_PASSWORD,
          email: "new.patient@example.test",
          phone: "0900000102",
          role,
        });

        expect(response.status).toBe(201);
        expect(response.body.data.role).toBe("PATIENT");
        expect(modelMocks.createUser).toHaveBeenCalledWith(
          expect.objectContaining({ role: "PATIENT" }),
        );
      },
    );
  });
});
