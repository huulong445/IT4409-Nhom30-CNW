const PrescriptionModel = require("../../models/doctor_model/Prescription.model.js");

exports.CreatePrescription = async (req, res) => {
  try {
    const doctor_id = req.user.staff_id;
    if (!doctor_id) {
      return res.status(403).json({ success: false, message: "Tài khoản bác sĩ chưa liên kết hồ sơ nhân viên" });
    }

    const { record_id, days_supply, medication_details } = req.body || {};
    if (!record_id) return res.status(400).json({ success: false, message: "Thiếu thông tin record_id" });
    if (!Array.isArray(medication_details) || medication_details.length === 0) {
      return res.status(400).json({ success: false, message: "Danh sách thuốc (medication_details) không hợp lệ hoặc rỗng" });
    }

    const result = await PrescriptionModel.create({
      record_id: Number(record_id),
      doctor_id,
      user_id: req.user.user_id,
      days_supply: days_supply ? Number(days_supply) : null,
      medication_details,
    });

    return res.status(201).json({
      success: true,
      message: "Kê đơn thuốc thành công",
      prescription_id: result.insertId,
      warnings: result.warnings || [],
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        success: false,
        message: "Bệnh án này đã có đơn thuốc. Vui lòng cập nhật đơn hiện tại.",
      });
    }
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.GetPrescriptionByRecord = async (req, res) => {
  try {
    const { record_id, patient_id, full_name } = req.query;
    if (!record_id && !patient_id && !full_name) {
      return res.status(400).json({
        success: false,
        message: "Cần cung cấp record_id hoặc patient_id hoặc full_name để tra cứu",
      });
    }
    const prescriptions = await PrescriptionModel.getByFilters({ record_id, patient_id, full_name });
    if (!prescriptions || prescriptions.length === 0) {
      return res.status(404).json({ success: false, message: "Không tìm thấy đơn thuốc" });
    }
    return res.status(200).json({ success: true, count: prescriptions.length, data: prescriptions });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.UpdatePrescription = async (req, res) => {
  try {
    const { prescription_id } = req.query;
    const { days_supply, medication_details } = req.body || {};
    if (!prescription_id) return res.status(400).json({ success: false, message: "Thiếu prescription_id" });
    if (!Array.isArray(medication_details) || medication_details.length === 0) {
      return res.status(400).json({ success: false, message: "Danh sách thuốc không được để trống" });
    }
    const result = await PrescriptionModel.update(
      Number(prescription_id),
      req.user.staff_id,
      req.user.user_id,
      { days_supply, medication_details },
    );
    return res.status(200).json({
      success: true,
      message: "Cập nhật đơn thuốc thành công",
      warnings: result.warnings || [],
    });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.DeletePrescription = async (req, res) => {
  try {
    const { prescription_id } = req.query;
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Bác sĩ hủy đơn thuốc";
    await PrescriptionModel.cancel(Number(prescription_id), req.user.staff_id, req.user.user_id, reason);
    return res.status(200).json({ success: true, message: "Đã hủy đơn thuốc (lưu lịch sử)" });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};
