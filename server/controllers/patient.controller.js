const patientModel = require("../models/patient.model");

const requiredPatientFields = ["full_name", "dob", "gender", "address", "identity_card"];

const validatePatientBody = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Dữ liệu hồ sơ bệnh nhân không hợp lệ" };
  }

  const allowedFields = [
    ...requiredPatientFields,
    "phone",
    "insurance_number",
  ];
  const unsupportedFields = Object.keys(body).filter(
    (field) => !allowedFields.includes(field),
  );
  if (unsupportedFields.length > 0) {
    return {
      error: `Không hỗ trợ các trường: ${unsupportedFields.join(", ")}`,
    };
  }

  const { full_name, dob, gender } = body;
  if (
    full_name === undefined ||
    full_name === null ||
    full_name === "" ||
    typeof full_name !== "string" ||
    !full_name.trim()
  ) {
    return { error: "Vui lòng nhập họ tên bệnh nhân" };
  }
  if (full_name.trim().length > 100) {
    return { error: "Họ tên không được vượt quá 100 ký tự" };
  }

  if (
    dob === undefined ||
    dob === null ||
    dob === "" ||
    typeof dob !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dob)
  ) {
    return { error: "Ngày sinh phải có định dạng YYYY-MM-DD" };
  }
  const parsedDob = new Date(`${dob}T00:00:00.000Z`);
  const today = new Date().toISOString().slice(0, 10);
  if (
    Number.isNaN(parsedDob.getTime()) ||
    parsedDob.toISOString().slice(0, 10) !== dob ||
    dob < "1000-01-01" ||
    dob > today
  ) {
    return { error: "Ngày sinh không hợp lệ" };
  }

  if (
    gender === undefined ||
    gender === null ||
    gender === "" ||
    !["MALE", "FEMALE", "OTHER"].includes(gender)
  ) {
    return { error: "Giới tính phải là MALE, FEMALE hoặc OTHER" };
  }

  const identityCard =
    typeof body.identity_card === "string" ? body.identity_card.trim() : "";
  if (
    body.identity_card === undefined ||
    body.identity_card === null ||
    body.identity_card === "" ||
    !/^\d{12}$/.test(identityCard)
  ) {
    return { error: "Mã CCCD phải gồm đúng 12 chữ số" };
  }

  if (
    body.address === undefined ||
    body.address === null ||
    body.address === "" ||
    typeof body.address !== "string" ||
    !body.address.trim()
  ) {
    return { error: "Địa chỉ là bắt buộc" };
  }
  if (body.address.trim().length > 500) {
    return { error: "Địa chỉ không được vượt quá 500 ký tự" };
  }

  const phone =
    typeof body.phone === "string" ? body.phone.trim() : body.phone;
  if (phone !== undefined && phone !== null && phone !== "") {
    if (typeof phone !== "string" || !/^\d{9,11}$/.test(phone)) {
      return { error: "Số điện thoại phải gồm 9-11 chữ số" };
    }
  }

  return {
    data: {
      full_name: full_name.trim(),
      dob,
      gender,
      address: body.address.trim(),
      identity_card: identityCard,
      phone: phone || null,
    },
  };
};

const getPatientIdParam = (req, res) => {
  const value = req.params.patient_id;
  if (
    typeof value !== "string" ||
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) > 2147483647
  ) {
    res.status(400).json({
      success: false,
      message: "patient_id phải là số nguyên dương hợp lệ",
    });
    return null;
  }

  return Number(value);
};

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
  const validation = validatePatientBody(req.body);
  if (validation.error) {
    return res.status(400).json({
      success: false,
      message: validation.error,
    });
  }

  const patientData = {
    user_id: req.user.user_id,
    ...validation.data,
  };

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

const updatePatient = async (req, res) => {
  const patientId = getPatientIdParam(req, res);
  if (patientId === null) return;

  const validation = validatePatientBody(req.body);
  if (validation.error) {
    return res.status(400).json({
      success: false,
      message: validation.error,
    });
  }

  try {
    const patient = await patientModel.updatePatientByUserId(
      req.user.user_id,
      patientId,
      validation.data,
    );

    if (!patient) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy hồ sơ bệnh nhân thuộc tài khoản này",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Cập nhật hồ sơ bệnh nhân thành công",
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

    console.error("updatePatient:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi cập nhật hồ sơ bệnh nhân",
    });
  }
};

const deletePatient = async (req, res) => {
  const patientId = getPatientIdParam(req, res);
  if (patientId === null) return;

  try {
    const deleted = await patientModel.deletePatientByUserId(
      req.user.user_id,
      patientId,
    );

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy hồ sơ bệnh nhân thuộc tài khoản này",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Xóa hồ sơ bệnh nhân thành công",
    });
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({
        success: false,
        message: "Không thể xóa hồ sơ đang có dữ liệu khám bệnh",
      });
    }

    console.error("deletePatient:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi xóa hồ sơ bệnh nhân",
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
  updatePatient,
  deletePatient,
  getOwnAppointments,
  getOwnMedicalRecords,
  getOwnLabResults,
  getOwnPrescriptions,
};
