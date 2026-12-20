const patientModel = require("../models/patient.model");

const getPatientFilter = (req) => {
  if (req.query.patient_id === undefined) return undefined;
  if (
    typeof req.query.patient_id !== "string" ||
    !/^[1-9]\d*$/.test(req.query.patient_id)
  ) {
    return null;
  }

  const patientId = Number(req.query.patient_id);
  return Number.isSafeInteger(patientId) && patientId <= 2147483647
    ? patientId
    : null;
};

const getOwnRecords = async (req, res, loadRecords, errorMessage) => {
  const patientId = getPatientFilter(req);
  if (patientId === null) {
    return res.status(400).json({
      success: false,
      message: "patient_id phải là số nguyên dương hợp lệ",
    });
  }

  try {
    const records = await loadRecords(req.user.user_id, patientId);
    return res.status(200).json({
      success: true,
      count: records.length,
      data: records,
    });
  } catch (error) {
    console.error("getOwnPatientRecords:", error.message);
    return res.status(500).json({
      success: false,
      message: errorMessage,
    });
  }
};

const getOwnPatients = async (req, res) => {
  try {
    const patients = await patientModel.getPatientsByUserId(req.user.user_id);

    return res.status(200).json({
      success: true,
      count: patients.length,
      data: patients,
    });
  } catch (error) {
    console.error("getOwnPatients:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy danh sách hồ sơ bệnh nhân",
    });
  }
};

const validateOptionalPatientFields = (body, target) => {
  const optionalTextFields = [
    { name: "phone", max: 20 },
    { name: "address", max: 500 },
    { name: "identity_card", max: 20 },
    { name: "insurance_number", max: 20 },
    { name: "allergies", max: 1000 },
    { name: "medical_history", max: 2000 },
    { name: "guardian_name", max: 100 },
    { name: "guardian_phone", max: 20 },
    { name: "guardian_relation", max: 50 },
  ];

  for (const { name, max } of optionalTextFields) {
    if (body[name] === undefined) continue;
    const value = body[name];
    if (value === null || value === "") {
      target[name] = null;
      continue;
    }
    if (typeof value !== "string") {
      return `${name} phải là chuỗi`;
    }
    const trimmed = value.trim();
    if (trimmed.length > max) {
      return `${name} không được vượt quá ${max} ký tự`;
    }
    target[name] = trimmed || null;
  }
  return null;
};

const createPatient = async (req, res) => {
  const body = req.body;
  const allowedFields = [
    "full_name",
    "dob",
    "gender",
    "phone",
    "address",
    "identity_card",
    "insurance_number",
    "allergies",
    "medical_history",
    "guardian_name",
    "guardian_phone",
    "guardian_relation",
  ];

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      message: "Dữ liệu hồ sơ bệnh nhân không hợp lệ",
    });
  }

  const unsupportedFields = Object.keys(body).filter(
    (field) => !allowedFields.includes(field),
  );
  if (unsupportedFields.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Không hỗ trợ các trường: ${unsupportedFields.join(", ")}`,
    });
  }

  const { full_name, dob, gender } = body;
  if (typeof full_name !== "string" || !full_name.trim()) {
    return res.status(400).json({
      success: false,
      message: "Vui lòng nhập họ tên bệnh nhân",
    });
  }
  if (full_name.trim().length > 100) {
    return res.status(400).json({
      success: false,
      message: "Họ tên không được vượt quá 100 ký tự",
    });
  }

  if (typeof dob !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return res.status(400).json({
      success: false,
      message: "Ngày sinh phải có định dạng YYYY-MM-DD",
    });
  }
  const parsedDob = new Date(`${dob}T00:00:00.000Z`);
  const today = new Date().toISOString().slice(0, 10);
  if (
    Number.isNaN(parsedDob.getTime()) ||
    parsedDob.toISOString().slice(0, 10) !== dob ||
    dob < "1000-01-01" ||
    dob > today
  ) {
    return res.status(400).json({
      success: false,
      message: "Ngày sinh không hợp lệ",
    });
  }

  if (!["MALE", "FEMALE", "OTHER"].includes(gender)) {
    return res.status(400).json({
      success: false,
      message: "Giới tính phải là MALE, FEMALE hoặc OTHER",
    });
  }

  const patientData = {
    user_id: req.user.user_id,
    full_name: full_name.trim(),
    dob,
    gender,
    phone: req.user.phone || null,
  };

  const optErr = validateOptionalPatientFields(body, patientData);
  if (optErr) {
    return res.status(400).json({ success: false, message: optErr });
  }

  try {
    const patient = await patientModel.createPatient(patientData);

    if (!patient) {
      throw new Error("Patient was inserted but could not be retrieved");
    }

    return res.status(201).json({
      success: true,
      message: "Tạo hồ sơ bệnh nhân thành công",
      data: patient,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Số CCCD/VNeID hoặc số BHYT đã được sử dụng",
      });
    }

    console.error("createPatient:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tạo hồ sơ bệnh nhân",
    });
  }
};

const updateOwnPatient = async (req, res) => {
  const patientId = Number(req.params.id);
  if (!Number.isSafeInteger(patientId) || patientId <= 0) {
    return res.status(400).json({ success: false, message: "ID hồ sơ không hợp lệ" });
  }

  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ success: false, message: "Dữ liệu không hợp lệ" });
  }

  const patch = {};
  if (body.full_name !== undefined) {
    if (typeof body.full_name !== "string" || !body.full_name.trim() || body.full_name.trim().length > 100) {
      return res.status(400).json({ success: false, message: "Họ tên không hợp lệ" });
    }
    patch.full_name = body.full_name.trim();
  }
  if (body.dob !== undefined) {
    if (typeof body.dob !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.dob)) {
      return res.status(400).json({ success: false, message: "Ngày sinh không hợp lệ" });
    }
    patch.dob = body.dob;
  }
  if (body.gender !== undefined) {
    if (!["MALE", "FEMALE", "OTHER"].includes(body.gender)) {
      return res.status(400).json({ success: false, message: "Giới tính không hợp lệ" });
    }
    patch.gender = body.gender;
  }
  const optErr = validateOptionalPatientFields(body, patch);
  if (optErr) return res.status(400).json({ success: false, message: optErr });

  if (Object.keys(patch).length === 0) {
    return res.status(400).json({ success: false, message: "Không có thông tin để cập nhật" });
  }

  try {
    const updated = await patientModel.updatePatientByUser(patientId, req.user.user_id, patch);
    if (!updated) {
      return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ bệnh nhân thuộc tài khoản này" });
    }
    return res.status(200).json({ success: true, message: "Cập nhật hồ sơ thành công", data: updated });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, message: "Số CCCD/VNeID hoặc số BHYT đã tồn tại" });
    }
    console.error("updateOwnPatient:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi cập nhật hồ sơ" });
  }
};

const getOwnAppointments = (req, res) =>
  getOwnRecords(
    req,
    res,
    patientModel.getAppointmentsByUserId,
    "Lỗi server khi lấy lịch hẹn khám bệnh",
  );

const getOwnMedicalRecords = (req, res) =>
  getOwnRecords(
    req,
    res,
    patientModel.getMedicalRecordsByUserId,
    "Lỗi server khi lấy bệnh án",
  );

const getOwnLabResults = (req, res) =>
  getOwnRecords(
    req,
    res,
    patientModel.getLabResultsByUserId,
    "Lỗi server khi lấy kết quả xét nghiệm",
  );

module.exports = {
  getOwnPatients,
  createPatient,
  updateOwnPatient,
  getOwnAppointments,
  getOwnMedicalRecords,
  getOwnLabResults,
};
