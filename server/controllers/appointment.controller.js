const appointmentModel = require("../models/appointment.model");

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
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return null;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (parsed < today) return null;

  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + 60);
  if (parsed > maxDate) return null;

  return value;
};

const parseAppointmentTime = (value) => {
  if (typeof value !== "string") return null;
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
    return res.status(400).json({ success: false, message: "Dữ liệu đặt lịch không hợp lệ" });
  }

  const unsupportedFields = Object.keys(body).filter((field) => !allowedFields.includes(field));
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
  const patient_reason = typeof body.patient_reason === "string" ? body.patient_reason.trim() : "";

  if (!patient_id || !doctor_id || !room_id) {
    return res.status(400).json({
      success: false,
      message: "patient_id, doctor_id và room_id phải là số nguyên dương",
    });
  }
  if (!appointment_date) {
    return res.status(400).json({
      success: false,
      message: "Ngày khám không hợp lệ, đã qua hoặc vượt quá 60 ngày",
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
  if (new Date(`${appointment_date}T${appointment_time}`) <= new Date()) {
    return res.status(400).json({ success: false, message: "Giờ khám phải ở trong tương lai" });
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
    if (error.code === "PATIENT_DOUBLE_BOOKING") {
      return res.status(409).json({
        success: false,
        message: "Hồ sơ này đã có lịch hẹn trùng khung giờ hoặc cùng chuyên khoa trong ngày",
      });
    }
    if (error.code === "APPOINTMENT_SLOT_TAKEN" || error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Khung giờ vừa được đặt. Vui lòng chọn khung giờ khác.",
      });
    }
    console.error("createAppointment:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi đặt lịch khám" });
  }
};

const cancelAppointment = async (req, res) => {
  const appointment_id = parseId(req.params.id);
  if (!appointment_id) return res.status(400).json({ success: false, message: "ID lịch hẹn không hợp lệ" });

  const cancel_reason =
    typeof req.body?.cancel_reason === "string"
      ? req.body.cancel_reason.trim().slice(0, 255)
      : "Bệnh nhân hủy lịch";

  try {
    const result = await appointmentModel.cancelAppointmentByPatient({
      appointment_id,
      user_id: req.user.user_id,
      cancel_reason,
    });
    return res.status(200).json({ success: true, message: "Hủy lịch hẹn thành công", data: result });
  } catch (error) {
    if (error.code === "APPOINTMENT_NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Không tìm thấy lịch hẹn" });
    }
    if (error.code === "CANNOT_CANCEL_STATUS") {
      return res.status(409).json({ success: false, message: "Chỉ được hủy lịch hẹn chưa check-in" });
    }
    if (error.code === "CANCEL_TOO_LATE") {
      return res.status(409).json({
        success: false,
        message: "Chỉ được hủy lịch hẹn trước giờ khám ít nhất 2 giờ",
      });
    }
    console.error("cancelAppointment:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi hủy lịch hẹn" });
  }
};

const rescheduleAppointment = async (req, res) => {
  const appointment_id = parseId(req.params.id);
  if (!appointment_id) return res.status(400).json({ success: false, message: "ID lịch hẹn không hợp lệ" });

  const { doctor_id, room_id, appointment_date, appointment_time } = req.body || {};
  const parsedDate = parseAppointmentDate(appointment_date);
  const parsedTime = parseAppointmentTime(appointment_time);

  if (!parsedDate || !parsedTime) {
    return res.status(400).json({ success: false, message: "Ngày khám hoặc giờ khám mới không hợp lệ" });
  }
  const [, minute, second] = parsedTime.split(":").map(Number);
  if (minute % 15 !== 0 || second !== 0) {
    return res.status(400).json({ success: false, message: "Giờ khám phải trùng với khung 15 phút" });
  }
  if (new Date(`${parsedDate}T${parsedTime}`) <= new Date()) {
    return res.status(400).json({ success: false, message: "Giờ khám mới phải ở tương lai" });
  }

  try {
    const data = await appointmentModel.rescheduleAppointmentByPatient({
      appointment_id,
      user_id: req.user.user_id,
      doctor_id: doctor_id ? parseId(doctor_id) : undefined,
      room_id: room_id ? parseId(room_id) : undefined,
      appointment_date: parsedDate,
      appointment_time: parsedTime,
    });
    return res.status(200).json({ success: true, message: "Đổi lịch hẹn thành công", data });
  } catch (error) {
    if (error.code === "APPOINTMENT_NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Không tìm thấy lịch hẹn" });
    }
    if (error.code === "CANNOT_RESCHEDULE_STATUS") {
      return res.status(409).json({ success: false, message: "Chỉ được đổi lịch khi chưa check-in" });
    }
    if (error.code === "RESCHEDULE_TOO_LATE") {
      return res.status(409).json({
        success: false,
        message: "Chỉ được đổi lịch trước giờ khám ít nhất 2 giờ",
      });
    }
    if (error.code === "DOCTOR_SLOT_UNAVAILABLE") {
      return res.status(409).json({
        success: false,
        message: "Bác sĩ không trực tại phòng này vào khung giờ mới",
      });
    }
    if (error.code === "APPOINTMENT_SLOT_TAKEN") {
      return res.status(409).json({
        success: false,
        message: "Khung giờ mới đã có người đặt hoặc trùng lịch của bạn",
      });
    }
    console.error("rescheduleAppointment:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi đổi lịch hẹn" });
  }
};

const getAvailability = async (req, res) => {
  const appointment_date = parseAppointmentDate(req.query.date);
  if (!appointment_date) {
    return res.status(400).json({ success: false, message: "Ngày khám không hợp lệ hoặc đã qua" });
  }

  const filterNames = ["department_id", "doctor_id", "room_id"];
  const providedFilters = filterNames.filter((filter) => req.query[filter] !== undefined);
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
      return res.status(400).json({ success: false, message: `${filter} phải là số nguyên dương hợp lệ` });
    }
    filters[filter] = parsedId;
  }

  try {
    const availability = await appointmentModel.getDoctorAvailabilityByDate(appointment_date, filters);
    return res.status(200).json({ success: true, data: availability });
  } catch (error) {
    console.error("getAvailability:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi lấy lịch trực bác sĩ" });
  }
};

const getBookingOptions = async (_req, res) => {
  try {
    const options = await appointmentModel.getBookingOptions();
    return res.status(200).json({ success: true, data: options });
  } catch (error) {
    console.error("getBookingOptions:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi lấy danh mục đặt lịch" });
  }
};

module.exports = {
  createAppointment,
  cancelAppointment,
  rescheduleAppointment,
  getAvailability,
  getBookingOptions,
};
