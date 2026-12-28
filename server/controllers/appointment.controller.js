const appointmentModel = require("../models/appointment.model");
const {
  getVietnamDateTime,
  isPastAppointment,
} = require("../utils/vietnamTime");

const parseId = (value) => {
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    !/^[1-9]\d*$/.test(String(value))
  ) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const parseAppointmentDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }

  if (value < getVietnamDateTime().date) {
    return null;
  }

  return value;
};

const parseAppointmentTime = (value) => {
  if (typeof value !== "string") {
    return null;
  }

  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  return match ? `${match[1]}:${match[2]}:${match[3] || "00"}` : null;
};

const createAppointment = async (req, res) => {
  const body = req.body;
  const allowedFields = [
    "patient_id",
    "doctor_id",
    "room_id",
    "appointment_date",
    "appointment_time",
    "patient_reason",
  ];

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({
      success: false,
      message: "Dữ liệu đặt lịch không hợp lệ",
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

  const patient_id = parseId(body.patient_id);
  const doctor_id = parseId(body.doctor_id);
  const room_id = parseId(body.room_id);
  const appointment_date = parseAppointmentDate(body.appointment_date);
  const appointment_time = parseAppointmentTime(body.appointment_time);
  const patient_reason =
    typeof body.patient_reason === "string" ? body.patient_reason.trim() : "";

  if (!patient_id || !doctor_id || !room_id) {
    return res.status(400).json({
      success: false,
      message: "patient_id, doctor_id và room_id phải là số nguyên dương",
    });
  }

  if (!appointment_date) {
    return res.status(400).json({
      success: false,
      message: "Ngày khám không hợp lệ hoặc đã qua",
    });
  }

  if (!appointment_time) {
    return res.status(400).json({
      success: false,
      message: "Giờ khám phải có định dạng HH:mm hoặc HH:mm:ss",
    });
  }

  const [, minute, second] = appointment_time.split(":").map(Number);
  if (minute % 15 !== 0 || second !== 0) {
    return res.status(400).json({
      success: false,
      message: "Giờ khám phải trùng với một khung giờ 15 phút",
    });
  }

  if (!patient_reason || patient_reason.length > 500) {
    return res.status(400).json({
      success: false,
      message: "Vui lòng nhập lý do khám, tối đa 500 ký tự",
    });
  }

  if (isPastAppointment(appointment_date, appointment_time)) {
    return res.status(400).json({
      success: false,
      message: "Không thể đặt lịch cho khung giờ đã qua",
    });
  }

  try {
    const appointment = await appointmentModel.createAppointment({
      patient_id,
      user_id: req.user.user_id,
      doctor_id,
      room_id,
      appointment_date,
      appointment_time,
      patient_reason,
    });

    if (!appointment) {
      throw new Error("Appointment was inserted but could not be retrieved");
    }

    return res.status(201).json({
      success: true,
      message: "Đặt lịch khám thành công",
      data: appointment,
    });
  } catch (error) {
    if (error.code === "PATIENT_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy hồ sơ bệnh nhân thuộc tài khoản này",
      });
    }

    if (error.code === "DOCTOR_SLOT_UNAVAILABLE") {
      return res.status(409).json({
        success: false,
        message: "Bác sĩ không trực tại phòng này vào thời gian đã chọn",
      });
    }

    if (error.code === "APPOINTMENT_SLOT_TAKEN") {
      return res.status(409).json({
        success: false,
        message: "Khung giờ vừa đủ 3 bệnh nhân. Vui lòng chọn khung giờ khác.",
      });
    }
    if (error.code === "DOCTOR_DAILY_LIMIT") {
      return res.status(409).json({
        success: false,
        message: "Bác sĩ đã đạt giới hạn số bệnh nhân trong ngày.",
      });
    }
    if (error.code === "PATIENT_DAILY_APPOINTMENT") {
      return res.status(409).json({
        success: false,
        message: "Bệnh nhân đã có lịch khám trong ngày này.",
      });
    }

    if (error.code === "APPOINTMENT_TIME_PAST") {
      return res.status(400).json({
        success: false,
        message: "Không thể đặt lịch cho khung giờ đã qua",
      });
    }

    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Hồ sơ bệnh nhân này đã đặt lịch với bác sĩ vào khung giờ này",
      });
    }

    console.error("createAppointment:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi đặt lịch khám",
    });
  }
};

const getAvailability = async (req, res) => {
  const appointment_date = parseAppointmentDate(req.query.date);

  if (!appointment_date) {
    return res.status(400).json({
      success: false,
      message: "Ngày khám không hợp lệ hoặc đã qua",
    });
  }

  const filterNames = ["department_id", "doctor_id", "room_id"];
  const providedFilters = filterNames.filter(
    (filter) => req.query[filter] !== undefined,
  );
  if (providedFilters.length > 1) {
    return res.status(400).json({
      success: false,
      message: "Chỉ được lọc lịch theo một khoa, bác sĩ hoặc phòng khám",
    });
  }
  const filters = {};
  for (const filter of providedFilters) {
    const parsedId = parseId(req.query[filter]);
    if (!parsedId) {
      return res.status(400).json({
        success: false,
        message: `${filter} phải là số nguyên dương hợp lệ`,
      });
    }
    filters[filter] = parsedId;
  }

  try {
    const availability =
      await appointmentModel.getDoctorAvailabilityByDate(
        appointment_date,
        filters,
      );

    return res.status(200).json({
      success: true,
      data: availability,
    });
  } catch (error) {
    console.error("getAvailability:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy lịch trực bác sĩ",
    });
  }
};

const getBookingOptions = async (req, res) => {
  try {
    const options = await appointmentModel.getBookingOptions();
    return res.status(200).json({
      success: true,
      data: options,
    });
  } catch (error) {
    console.error("getBookingOptions:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy danh mục đặt lịch",
    });
  }
};

const cancelAppointment = async (req, res) => {
  const appointment_id = parseId(req.params.appointment_id);
  if (!appointment_id) {
    return res.status(400).json({
      success: false,
      message: "appointment_id phải là số nguyên dương hợp lệ",
    });
  }

  const body = req.body;
  if (
    body !== undefined &&
    (body === null || typeof body !== "object" || Array.isArray(body))
  ) {
    return res.status(400).json({
      success: false,
      message: "Dữ liệu hủy lịch không hợp lệ",
    });
  }

  const allowedFields = ["cancel_reason", "status"];
  const unsupportedFields = Object.keys(body || {}).filter(
    (field) => !allowedFields.includes(field),
  );
  if (unsupportedFields.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Không hỗ trợ các trường: ${unsupportedFields.join(", ")}`,
    });
  }

  if (
    body?.status !== undefined &&
    String(body.status).toUpperCase() !== "CANCELLED"
  ) {
    return res.status(400).json({
      success: false,
      message: "Trạng thái hủy lịch phải là CANCELLED",
    });
  }

  if (
    body?.cancel_reason !== undefined &&
    (typeof body.cancel_reason !== "string" ||
      body.cancel_reason.trim().length > 500)
  ) {
    return res.status(400).json({
      success: false,
      message: "cancel_reason phải là chuỗi không vượt quá 500 ký tự",
    });
  }

  try {
    const appointment = await appointmentModel.cancelAppointment({
      appointment_id,
      user_id: req.user.user_id,
    });

    return res.status(200).json({
      success: true,
      message: "Hủy lịch khám thành công",
      data: appointment,
    });
  } catch (error) {
    if (error.code === "APPOINTMENT_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: error.message,
      });
    }
    if (error.code === "INVALID_STATUS_TRANSITION") {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    console.error("cancelAppointment:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi hủy lịch khám",
    });
  }
};

module.exports = {
  createAppointment,
  getAvailability,
  getBookingOptions,
  cancelAppointment,
};
