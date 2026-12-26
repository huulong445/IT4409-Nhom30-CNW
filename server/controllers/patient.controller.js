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

const createPatient = async (req, res) => {
  const body = req.body;
  const allowedFields = [
    "full_name",
    "dob",
    "gender",
    "address",
    "identity_card",
    "insurance_number",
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

  const identityCard =
    typeof body.identity_card === "string" ? body.identity_card.trim() : "";
  if (!/^\d{12}$/.test(identityCard)) {
    return res.status(400).json({
      success: false,
      message: "Mã CCCD phải gồm đúng 12 chữ số",
    });
  }

  const optionalTextFields = ["address"];
  const patientData = {
    user_id: req.user.user_id,
    full_name: full_name.trim(),
    dob,
    gender,
    identity_card: identityCard,
  };

  for (const field of optionalTextFields) {
    const value = body[field];
    if (value === undefined || value === null || value === "") {
      patientData[field] = null;
      continue;
    }

    if (typeof value !== "string") {
      return res.status(400).json({
        success: false,
        message: `${field} phải là chuỗi`,
      });
    }

    const normalizedValue = value.trim();
    if (field !== "address" && normalizedValue.length > 20) {
      return res.status(400).json({
        success: false,
        message: `${field} không được vượt quá 20 ký tự`,
      });
    }

    if (
      field === "identity_card" &&
      normalizedValue &&
      !/^\d{12}$/.test(normalizedValue)
    ) {
      return res.status(400).json({
        success: false,
        message: "Mã CCCD phải gồm đúng 12 chữ số",
      });
    }

    patientData[field] = normalizedValue || null;
  }
  patientData.insurance_number = null;

  if (!patientData.identity_card) {
    return res.status(400).json({
      success: false,
      message: "CCCD là bắt buộc",
    });
  }
  if (!patientData.address) {
    return res.status(400).json({
      success: false,
      message: "Địa chỉ là bắt buộc",
    });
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
    if (error.code === "PATIENT_IDENTITY_EXISTS") {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "CCCD đã được sử dụng",
      });
    }

    console.error("createPatient:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tạo hồ sơ bệnh nhân",
    });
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

const getOwnPrescriptions = (req, res) =>
  getOwnRecords(
    req,
    res,
    patientModel.getPrescriptionsByUserId,
    "Lỗi server khi lấy đơn thuốc",
  );

module.exports = {
  getOwnPatients,
  createPatient,
  getOwnAppointments,
  getOwnMedicalRecords,
  getOwnLabResults,
  getOwnPrescriptions,
};
