const {
  getWaitingPatientsByDoctorAndDate,
  updateAppointmentStatus,
  callPatient,
  createFollowUpAppointment,
} = require("../../models/doctor_model/WaitingPatients.model.js");
const { VALID_STATUSES } = require("../../utils/appointmentStateMachine");

exports.GetWaitingPatients = async (req, res) => {
  try {
    const { date } = req.query;
    const doctor_id = req.user.staff_id;
    const parsedDate =
      typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? new Date(`${date}T00:00:00.000Z`)
        : null;

    if (!doctor_id) {
      return res.status(403).json({
        success: false,
        message: "Tài khoản bác sĩ chưa được liên kết với hồ sơ nhân viên",
      });
    }
    if (
      !parsedDate ||
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== date
    ) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng cung cấp date hợp lệ theo định dạng YYYY-MM-DD",
      });
    }

    const patients = await getWaitingPatientsByDoctorAndDate(doctor_id, date);
    return res.status(200).json({ success: true, data: patients });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.UpdateAppointmentStatus = async (req, res) => {
  try {
    const { appointment_id, status, reason, allow_pending_lab } = req.body;
    const doctor_id = req.user.staff_id;

    if (!doctor_id) {
      return res.status(403).json({
        success: false,
        message: "Tài khoản bác sĩ chưa được liên kết với hồ sơ nhân viên",
      });
    }
    if (!Number.isInteger(Number(appointment_id)) || Number(appointment_id) <= 0) {
      return res.status(400).json({ success: false, message: "appointment_id không hợp lệ" });
    }
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: "Trạng thái lượt khám không hợp lệ" });
    }

    const result = await updateAppointmentStatus({
      appointment_id: Number(appointment_id),
      doctor_id,
      user_id: req.user.user_id,
      status,
      reason: typeof reason === "string" ? reason.trim().slice(0, 255) : null,
      allow_pending_lab: Boolean(allow_pending_lab),
    });

    return res.status(200).json({
      success: true,
      message: "Cập nhật trạng thái lượt khám thành công",
      data: result,
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
};

exports.CallPatient = async (req, res) => {
  try {
    const doctor_id = req.user.staff_id;
    const appointment_id = Number(req.params.id);
    if (!doctor_id) {
      return res.status(403).json({ success: false, message: "Thiếu thông tin nhân viên bác sĩ" });
    }
    if (!Number.isSafeInteger(appointment_id) || appointment_id <= 0) {
      return res.status(400).json({ success: false, message: "appointment_id không hợp lệ" });
    }

    const data = await callPatient({
      appointment_id,
      doctor_id,
      mark_no_show: Boolean(req.body?.mark_no_show),
      user_id: req.user.user_id,
    });

    return res.status(200).json({
      success: true,
      message:
        data.status === "NO_SHOW"
          ? "Đã đánh dấu bỏ lượt sau 3 lần gọi"
          : `Đã gọi bệnh nhân (lần ${data.called_count})`,
      data,
    });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.CreateFollowUp = async (req, res) => {
  try {
    const doctor_id = req.user.staff_id;
    const parent_appointment_id = Number(req.params.id);
    const { appointment_date, appointment_time, reason } = req.body || {};

    if (!doctor_id) {
      return res.status(403).json({ success: false, message: "Thiếu thông tin nhân viên bác sĩ" });
    }
    if (!Number.isSafeInteger(parent_appointment_id) || parent_appointment_id <= 0) {
      return res.status(400).json({ success: false, message: "ID lượt khám gốc không hợp lệ" });
    }
    if (typeof appointment_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(appointment_date)) {
      return res.status(400).json({ success: false, message: "Ngày tái khám phải đúng định dạng YYYY-MM-DD" });
    }
    if (appointment_date <= new Date().toISOString().slice(0, 10)) {
      return res.status(400).json({ success: false, message: "Ngày tái khám phải sau ngày hôm nay" });
    }

    const data = await createFollowUpAppointment({
      parent_appointment_id,
      doctor_id,
      user_id: req.user.user_id,
      appointment_date,
      appointment_time:
        typeof appointment_time === "string" && /^\d{2}:\d{2}(:\d{2})?$/.test(appointment_time)
          ? appointment_time.length === 5
            ? `${appointment_time}:00`
            : appointment_time
          : "08:00:00",
      reason: typeof reason === "string" ? reason.trim().slice(0, 500) : null,
    });

    return res.status(201).json({
      success: true,
      message: "Tạo lịch hẹn tái khám thành công",
      data,
    });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};
