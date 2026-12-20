const MedicalRecordModel = require("../../models/doctor_model/MedicalRecord.model.js");

const validateRecordFields = (body) => {
  if (
    body.patient_notes !== undefined &&
    body.patient_notes !== null &&
    typeof body.patient_notes !== "string"
  ) {
    return "patient_notes phải là chuỗi";
  }
  if (
    body.vital_signs !== undefined &&
    body.vital_signs !== null &&
    (typeof body.vital_signs !== "object" || Array.isArray(body.vital_signs))
  ) {
    return "vital_signs phải là object JSON";
  }
  if (
    body.disposition !== undefined &&
    body.disposition !== null &&
    body.disposition !== "" &&
    !MedicalRecordModel.VALID_DISPOSITIONS.includes(body.disposition)
  ) {
    return `disposition phải thuộc: ${MedicalRecordModel.VALID_DISPOSITIONS.join(", ")}`;
  }
  if (
    body.follow_up_date !== undefined &&
    body.follow_up_date !== null &&
    body.follow_up_date !== "" &&
    !/^\d{4}-\d{2}-\d{2}$/.test(body.follow_up_date)
  ) {
    return "follow_up_date phải đúng định dạng YYYY-MM-DD";
  }
  return null;
};

exports.CreateMedicalRecord = async (req, res) => {
  try {
    const doctor_id = req.user.staff_id;
    if (!doctor_id) {
      return res.status(403).json({
        success: false,
        message: "Tài khoản bác sĩ chưa liên kết hồ sơ nhân viên",
      });
    }

    const errMsg = validateRecordFields(req.body || {});
    if (errMsg) return res.status(400).json({ success: false, message: errMsg });

    const {
      appointment_id,
      patient_id,
      symptoms,
      preliminary_diagnosis,
      diagnosis_icd10,
      secondary_icd10,
      notes,
      patient_notes,
      vital_signs,
      disposition,
      follow_up_date,
      follow_up_note,
      transfer_destination,
      transfer_reason,
      allergies,
      medical_history,
    } = req.body;

    if (!appointment_id) {
      return res.status(400).json({ success: false, message: "Thiếu appointment_id" });
    }

    const result = await MedicalRecordModel.create({
      appointment_id,
      patient_id,
      doctor_id,
      user_id: req.user.user_id,
      symptoms,
      preliminary_diagnosis,
      diagnosis_icd10,
      secondary_icd10,
      notes,
      patient_notes,
      vital_signs,
      disposition: disposition || null,
      follow_up_date: follow_up_date || null,
      follow_up_note: follow_up_note || null,
      transfer_destination: transfer_destination || null,
      transfer_reason: transfer_reason || null,
      allergies,
      medical_history,
    });

    return res.status(201).json({
      success: true,
      message: "Tạo bệnh án điện tử thành công",
      record_id: result.insertId,
    });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.GetMedicalRecordById = async (req, res) => {
  try {
    const { record_id } = req.query;
    const record = await MedicalRecordModel.getById(record_id, req.user.staff_id);
    if (!record) return res.status(404).json({ success: false, message: "Không tìm thấy bệnh án" });
    return res.status(200).json({ success: true, data: record });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.GetMedicalRecordPrintReport = async (req, res) => {
  const recordId = Number(req.query.record_id);
  if (!Number.isSafeInteger(recordId) || recordId <= 0) {
    return res.status(400).json({ success: false, message: "record_id không hợp lệ" });
  }

  try {
    const report = await MedicalRecordModel.getPrintReportById(recordId, req.user.user_id);
    if (!report) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy bệnh án thuộc bác sĩ hiện tại",
      });
    }
    return res.status(200).json({ success: true, data: report });
  } catch (error) {
    console.error("GetMedicalRecordPrintReport:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi tải kết quả khám để in" });
  }
};

exports.GetMedicalRecordsByPatient = async (req, res) => {
  try {
    const { patient_id } = req.query;
    const records = await MedicalRecordModel.getByPatientId(patient_id, req.user.staff_id);
    return res.status(200).json({ success: true, count: records.length, data: records });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.GetMedicalRecordsByName = async (req, res) => {
  try {
    const { full_name } = req.query;
    const records = await MedicalRecordModel.getByName(full_name || "", req.user.staff_id);
    return res.status(200).json({ success: true, count: records.length, data: records });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.UpdateMedicalRecord = async (req, res) => {
  try {
    const { record_id } = req.query;
    const doctor_id = req.user.staff_id;
    if (!doctor_id) return res.status(403).json({ success: false, message: "Thiếu thông tin bác sĩ" });

    const errMsg = validateRecordFields(req.body || {});
    if (errMsg) return res.status(400).json({ success: false, message: errMsg });

    const {
      symptoms,
      preliminary_diagnosis,
      diagnosis_icd10,
      secondary_icd10,
      notes,
      patient_notes,
      vital_signs,
      disposition,
      follow_up_date,
      follow_up_note,
      transfer_destination,
      transfer_reason,
      allergies,
      medical_history,
    } = req.body;

    await MedicalRecordModel.update(record_id, doctor_id, req.user.user_id, {
      symptoms,
      preliminary_diagnosis,
      diagnosis_icd10,
      secondary_icd10,
      notes,
      patient_notes,
      vital_signs,
      disposition: disposition === "" ? null : disposition,
      follow_up_date: follow_up_date === "" ? null : follow_up_date,
      follow_up_note,
      transfer_destination,
      transfer_reason,
      allergies,
      medical_history,
    });

    return res.status(200).json({ success: true, message: "Cập nhật bệnh án thành công" });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.DeleteMedicalRecord = async (_req, res) => {
  return res.status(403).json({
    success: false,
    message: "Không được phép xóa vật lý bệnh án điện tử theo quy định lưu trữ hồ sơ y tế (BR11)",
  });
};

exports.CreateConsentForm = async (req, res) => {
  try {
    const { record_id, procedure_name, signed_by_name, relationship, notes } = req.body || {};
    if (!record_id || !procedure_name?.trim() || !signed_by_name?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Cần cung cấp record_id, tên thủ thuật và tên người ký đồng ý",
      });
    }
    const data = await MedicalRecordModel.createConsentForm({
      record_id: Number(record_id),
      doctor_id: req.user.staff_id,
      user_id: req.user.user_id,
      procedure_name: procedure_name.trim(),
      signed_by_name: signed_by_name.trim(),
      relationship: typeof relationship === "string" ? relationship.trim() : "Bản thân",
      notes: typeof notes === "string" ? notes.trim() : null,
    });
    return res.status(201).json({ success: true, message: "Đã lưu phiếu đồng ý thủ thuật", data });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.GetConsentForms = async (req, res) => {
  try {
    const record_id = Number(req.query.record_id);
    if (!record_id) return res.status(400).json({ success: false, message: "Cần cung cấp record_id" });
    const data = await MedicalRecordModel.getConsentFormsByRecord(record_id);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
