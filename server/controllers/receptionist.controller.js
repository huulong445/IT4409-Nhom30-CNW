const receptionistModel = require("../models/receptionist.model");
const shiftChangeModel = require("../models/ShiftChangeRequest.model");

const parseId = (v) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

const searchPatients = async (req, res) => {
  try {
    const rows = await receptionistModel.searchPatients(req.query.q || "");
    return res.status(200).json({ success: true, count: rows.length, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const createWalkInPatient = async (req, res) => {
  const body = req.body || {};
  const isTemp = Boolean(body.is_temporary);

  const fullName =
    typeof body.full_name === "string" && body.full_name.trim()
      ? body.full_name.trim()
      : isTemp
      ? `Chưa rõ danh tính (${new Date().toISOString().slice(11, 19)})`
      : "";

  if (!fullName || fullName.length > 100) {
    return res.status(400).json({
      success: false,
      message: "Vui lòng nhập họ tên bệnh nhân (tối đa 100 ký tự)",
    });
  }

  const dob =
    typeof body.dob === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dob)
      ? body.dob
      : isTemp
      ? "1990-01-01"
      : null;

  if (!dob) {
    return res.status(400).json({
      success: false,
      message: "Ngày sinh phải đúng định dạng YYYY-MM-DD",
    });
  }

  const gender = ["MALE", "FEMALE", "OTHER"].includes(body.gender)
    ? body.gender
    : isTemp
    ? "OTHER"
    : null;

  if (!gender) {
    return res.status(400).json({
      success: false,
      message: "Giới tính phải là MALE, FEMALE hoặc OTHER",
    });
  }

  try {
    const patient = await receptionistModel.createWalkInPatient(
      {
        full_name: fullName,
        dob,
        gender,
        phone: typeof body.phone === "string" ? body.phone.trim() || null : null,
        address: typeof body.address === "string" ? body.address.trim() || null : null,
        identity_card: typeof body.identity_card === "string" ? body.identity_card.trim() || null : null,
        insurance_number: typeof body.insurance_number === "string" ? body.insurance_number.trim() || null : null,
        allergies: typeof body.allergies === "string" ? body.allergies.trim() || null : null,
        medical_history: typeof body.medical_history === "string" ? body.medical_history.trim() || null : null,
        guardian_name: typeof body.guardian_name === "string" ? body.guardian_name.trim() || null : null,
        guardian_phone: typeof body.guardian_phone === "string" ? body.guardian_phone.trim() || null : null,
        guardian_relation: typeof body.guardian_relation === "string" ? body.guardian_relation.trim() || null : null,
        is_temporary: isTemp,
      },
      req.user.user_id,
    );

    return res.status(201).json({
      success: true,
      message: isTemp ? "Đã tạo hồ sơ tạm" : "Tạo hồ sơ bệnh nhân thành công",
      data: patient,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Số CCCD/VNeID hoặc số BHYT đã tồn tại trong hệ thống. Vui lòng tìm hồ sơ cũ.",
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updatePatientAtDesk = async (req, res) => {
  const patientId = parseId(req.params.id);
  if (!patientId) return res.status(400).json({ success: false, message: "ID bệnh nhân không hợp lệ" });

  try {
    const updated = await receptionistModel.updatePatientAtDesk(patientId, req.body || {}, req.user.user_id);
    if (!updated) {
      return res.status(404).json({ success: false, message: "Không tìm thấy hồ sơ bệnh nhân" });
    }
    return res.status(200).json({
      success: true,
      message: "Cập nhật hồ sơ bệnh nhân thành công",
      data: updated,
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ success: false, message: "Số CCCD/VNeID hoặc BHYT đã tồn tại" });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getTodayClinics = async (req, res) => {
  try {
    const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : undefined;
    const data = await receptionistModel.getTodayClinics(date);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getDailyAppointments = async (req, res) => {
  try {
    const date = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : undefined;
    const data = await receptionistModel.getDailyAppointments({
      date,
      status: req.query.status || null,
      search: req.query.search || "",
      room_id: req.query.room_id || null,
    });
    return res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const checkInAppointment = async (req, res) => {
  const appointment_id = parseId(req.params.id);
  if (!appointment_id) return res.status(400).json({ success: false, message: "ID lịch hẹn không hợp lệ" });

  try {
    const data = await receptionistModel.checkInAppointment({
      appointment_id,
      user_id: req.user.user_id,
      priority_override: req.body?.priority_level,
      force_late_as_walkin: Boolean(req.body?.force_late_as_walkin),
    });
    return res.status(200).json({
      success: true,
      message: data.converted_to_walkin
        ? `Check-in thành công (chuyển sang vãng lai do đến trễ) - STT #${data.queue_number}`
        : `Check-in lịch hẹn thành công - STT #${data.queue_number}`,
      data,
    });
  } catch (error) {
    return res.status(error.status || 500).json({
      success: false,
      code: error.code,
      late_minutes: error.late_minutes,
      message: error.message,
    });
  }
};

const createWalkInAppointment = async (req, res) => {
  const body = req.body || {};
  const patient_id = parseId(body.patient_id);
  const doctor_id = parseId(body.doctor_id);
  const room_id = parseId(body.room_id);

  if (!patient_id || !doctor_id || !room_id) {
    return res.status(400).json({
      success: false,
      message: "Cần chọn bệnh nhân, bác sĩ và phòng khám hợp lệ",
    });
  }

  try {
    const data = await receptionistModel.createWalkInAppointment({
      patient_id,
      doctor_id,
      room_id,
      priority_level: Number(body.priority_level || 0),
      reason: typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : null,
      appointment_date:
        typeof body.appointment_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.appointment_date)
          ? body.appointment_date
          : undefined,
      user_id: req.user.user_id,
    });

    return res.status(201).json({
      success: true,
      message: `Đăng ký khám thành công - STT #${data.queue_number}`,
      data,
    });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

const markNoShow = async (req, res) => {
  const appointment_id = parseId(req.params.id);
  if (!appointment_id) return res.status(400).json({ success: false, message: "ID lịch hẹn không hợp lệ" });

  try {
    const data = await receptionistModel.updateStatusAtDesk({
      appointment_id,
      status: "NO_SHOW",
      reason: req.body?.reason || "Bệnh nhân vắng mặt",
      user_id: req.user.user_id,
    });
    return res.status(200).json({ success: true, message: "Đã đánh dấu vắng mặt (No-show)", data });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

const cancelAtDesk = async (req, res) => {
  const appointment_id = parseId(req.params.id);
  if (!appointment_id) return res.status(400).json({ success: false, message: "ID lịch hẹn không hợp lệ" });

  try {
    const data = await receptionistModel.updateStatusAtDesk({
      appointment_id,
      status: "CANCELLED",
      reason: req.body?.reason || "Hủy tại quầy tiếp đón",
      user_id: req.user.user_id,
    });
    return res.status(200).json({ success: true, message: "Đã hủy lịch hẹn", data });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

const getMySchedules = async (req, res) => {
  try {
    const data = await shiftChangeModel.getMySchedules(req.user.user_id);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  searchPatients,
  createWalkInPatient,
  updatePatientAtDesk,
  getTodayClinics,
  getDailyAppointments,
  checkInAppointment,
  createWalkInAppointment,
  markNoShow,
  cancelAtDesk,
  getMySchedules,
};
