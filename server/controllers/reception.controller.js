const receptionModel = require("../models/reception.model");
const {
  getVietnamDateTime,
  isPastAppointment,
} = require("../utils/vietnamTime");

const parsePositiveId = (value) => {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    !/^[1-9]\d*$/.test(String(value))
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const parseDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
    ? value
    : null;
};

const parseTime = (value) => {
  if (
    typeof value !== "string" ||
    !/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.test(value)
  ) {
    return null;
  }
  return value.length === 5 ? `${value}:00` : value;
};

const searchPatients = async (req, res) => {
  const query =
    typeof req.query.q === "string"
      ? req.query.q.trim()
      : typeof req.query.query === "string"
        ? req.query.query.trim()
        : "";

  if (query.length < 1) {
    return res.status(400).json({
      success: false,
      message: "Nhập CCCD hoặc họ tên để tra cứu bệnh nhân",
    });
  }

  try {
    const patients = await receptionModel.searchPatients(query);
    return res.status(200).json({
      success: true,
      count: patients.length,
      data: patients,
    });
  } catch (error) {
    console.error("searchReceptionPatients:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tra cứu hồ sơ bệnh nhân",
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
    "phone",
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

  const fullName =
    typeof body.full_name === "string" ? body.full_name.trim() : "";
  const dob = parseDate(body.dob);
  const today = new Date().toISOString().slice(0, 10);
  const gender = body.gender;
  if (!fullName || fullName.length > 100) {
    return res.status(400).json({
      success: false,
      message: "Họ tên bệnh nhân là bắt buộc và tối đa 100 ký tự",
    });
  }
  if (!dob || dob > today) {
    return res.status(400).json({
      success: false,
      message: "Ngày sinh phải có định dạng YYYY-MM-DD",
    });
  }
  if (
    typeof body.address !== "string" ||
    !body.address.trim()
  ) {
    return res.status(400).json({
      success: false,
      message: "Địa chỉ là bắt buộc",
    });
  }
  if (!["MALE", "FEMALE", "OTHER"].includes(gender)) {
    return res.status(400).json({
      success: false,
      message: "Giới tính phải là MALE, FEMALE hoặc OTHER",
    });
  }

  const optionalText = {};
  for (const field of [
    "address",
    "phone",
  ]) {
    const value = body[field];
    if (value === undefined || value === null || value === "") {
      optionalText[field] = null;
      continue;
    }
    if (typeof value !== "string") {
      return res.status(400).json({
        success: false,
        message: `${field} phải là chuỗi`,
      });
    }
    optionalText[field] = value.trim() || null;
  }

  const identityCard =
    typeof body.identity_card === "string" ? body.identity_card.trim() : "";
  if (!/^\d{12}$/.test(identityCard)) {
    return res.status(400).json({
      success: false,
      message: "CCCD phải gồm đúng 12 chữ số",
    });
  }
  optionalText.identity_card = identityCard;
  if (optionalText.phone && !/^\d{9,11}$/.test(optionalText.phone)) {
    return res.status(400).json({
      success: false,
      message: "Số điện thoại phải gồm 9-11 chữ số",
    });
  }

  try {
    const patient = await receptionModel.createPatient({
      full_name: fullName,
      dob,
      gender,
      address: optionalText.address,
      identity_card: optionalText.identity_card,
      phone: optionalText.phone,
    });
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
    console.error("createReceptionPatient:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tạo hồ sơ bệnh nhân",
    });
  }
};

const createWalkIn = async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      message: "Dữ liệu đăng ký vãng lai không hợp lệ",
    });
  }

  const allowedFields = [
    "patient_id",
    "department_id",
    "doctor_id",
    "room_id",
    "appointment_date",
    "appointment_time",
    "reason",
  ];
  const unsupportedFields = Object.keys(body).filter(
    (field) => !allowedFields.includes(field),
  );
  if (unsupportedFields.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Không hỗ trợ các trường: ${unsupportedFields.join(", ")}`,
    });
  }

  const patient_id = parsePositiveId(body.patient_id);
  const department_id = parsePositiveId(body.department_id);
  const doctor_id = parsePositiveId(body.doctor_id);
  const roomProvided =
    body.room_id !== undefined && body.room_id !== null;
  const room_id = roomProvided ? parsePositiveId(body.room_id) : null;
  const reason =
    typeof body.reason === "string" ? body.reason.trim() : "";
  const hasAppointmentDate = body.appointment_date !== undefined;
  const hasAppointmentTime = body.appointment_time !== undefined;
  const appointment_date = hasAppointmentDate
    ? parseDate(body.appointment_date)
    : null;
  const appointment_time = hasAppointmentTime
    ? parseTime(body.appointment_time)
    : null;

  if (
    !patient_id ||
    !department_id ||
    !doctor_id ||
    (roomProvided && !room_id)
  ) {
    return res.status(400).json({
      success: false,
      message:
        "patient_id, department_id và doctor_id phải là số nguyên dương hợp lệ",
    });
  }
  if (!reason || reason.length > 500) {
    return res.status(400).json({
      success: false,
      message: "Lý do khám là bắt buộc và tối đa 500 ký tự",
    });
  }
  if (
    hasAppointmentDate !== hasAppointmentTime ||
    (hasAppointmentDate && (!appointment_date || !appointment_time))
  ) {
    return res.status(400).json({
      success: false,
      message:
        "appointment_date và appointment_time phải được cung cấp cùng nhau",
    });
  }
  if (
    appointment_date &&
    appointment_date < getVietnamDateTime().date
  ) {
    return res.status(400).json({
      success: false,
      message: "Ngày khám không được là ngày đã qua",
    });
  }
  if (
    appointment_date &&
    appointment_time &&
    isPastAppointment(appointment_date, appointment_time)
  ) {
    return res.status(400).json({
      success: false,
      message: "Không thể đặt lịch cho khung giờ đã qua",
    });
  }

  try {
    const appointment = await receptionModel.createWalkIn({
      patient_id,
      department_id,
      doctor_id,
      room_id,
      appointment_date,
      appointment_time,
      reason,
      receptionist_id: req.user.staff_id || null,
    });
    if (!appointment) {
      throw new Error("Walk-in was inserted but could not be retrieved");
    }

    return res.status(201).json({
      success: true,
      message: `Cấp số thứ tự khám #${appointment.queue_number} thành công`,
      data: appointment,
    });
  } catch (error) {
    if (error.code === "PATIENT_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }
    if (
      ["DOCTOR_NOT_FOUND", "ROOM_NOT_FOUND"].includes(error.code)
    ) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    if (
      ["DOCTOR_SLOT_UNAVAILABLE", "APPOINTMENT_SLOT_TAKEN", "DOCTOR_DAILY_LIMIT"].includes(error.code)
    ) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    if (error.code === "PATIENT_DAILY_APPOINTMENT") {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    console.error("createReceptionWalkIn:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi tạo lượt khám vãng lai",
    });
  }
};

const checkInAppointment = async (req, res) => {
  const appointment_id = parsePositiveId(req.params.appointment_id);
  if (!appointment_id) {
    return res.status(400).json({
      success: false,
      message: "appointment_id phải là số nguyên dương",
    });
  }

  const body = req.body || {};
  const allowedFields = [];
  const unsupportedFields = Object.keys(body).filter(
    (field) => !allowedFields.includes(field),
  );
  if (unsupportedFields.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Không hỗ trợ các trường: ${unsupportedFields.join(", ")}`,
    });
  }

  try {
    const appointment = await receptionModel.checkInAppointment({
      appointment_id,
      receptionist_id: req.user.staff_id || null,
    });
    if (!appointment) {
      throw new Error("Appointment was inserted but could not be retrieved");
    }

    return res.status(200).json({
      success: true,
      message: `Check-in thành công, số thứ tự #${appointment.queue_number}`,
      data: appointment,
    });
  } catch (error) {
    if (
      ["APPOINTMENT_NOT_FOUND", "INVALID_APPOINTMENT_STATUS"].includes(
        error.code,
      )
    ) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }
    console.error("checkInReceptionAppointment:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi check-in lịch hẹn",
    });
  }
};

const getOptions = async (_req, res) => {
  try {
    const options = await receptionModel.getReceptionOptions();
    return res.status(200).json({ success: true, data: options });
  } catch (error) {
    console.error("getReceptionOptions:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy danh mục khoa/bác sĩ",
    });
  }
};

module.exports = {
  searchPatients,
  createPatient,
  createWalkIn,
  checkInAppointment,
  getOptions,
};
