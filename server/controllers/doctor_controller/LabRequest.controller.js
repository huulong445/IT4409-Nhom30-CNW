const LabRequestModel = require("../../models/doctor_model/LabRequest.model.js");

exports.CreateLabRequest = async (req, res) => {
  try {
    const doctor_id = req.user.staff_id;
    if (!doctor_id) return res.status(403).json({ success: false, message: "Thiếu thông tin nhân viên bác sĩ" });

    const { record_id, patient_id, test_type, lab_service_id, priority, preparation_note } = req.body;
    const parsedServiceId =
      lab_service_id === undefined || lab_service_id === null ? null : Number(lab_service_id);

    if (parsedServiceId !== null && (!Number.isSafeInteger(parsedServiceId) || parsedServiceId <= 0)) {
      return res.status(400).json({ success: false, message: "lab_service_id phải là số nguyên dương hợp lệ" });
    }
    if (parsedServiceId === null && (typeof test_type !== "string" || !test_type.trim())) {
      return res.status(400).json({ success: false, message: "Cần cung cấp lab_service_id hoặc test_type hợp lệ" });
    }

    const result = await LabRequestModel.create({
      record_id,
      patient_id,
      doctor_id,
      user_id: req.user.user_id,
      test_type: typeof test_type === "string" ? test_type.trim() : null,
      lab_service_id: parsedServiceId,
      priority: priority === "URGENT" ? "URGENT" : "ROUTINE",
      preparation_note: typeof preparation_note === "string" ? preparation_note.trim() : null,
    });

    return res.status(201).json({
      success: true,
      message: "Tạo chỉ định cận lâm sàng thành công",
      lab_request_id: result.insertId,
    });
  } catch (error) {
    if (error.code === "LAB_SERVICE_NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Dịch vụ xét nghiệm không tồn tại hoặc đã ngừng hoạt động" });
    }
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.GetLabRequests = async (req, res) => {
  try {
    const { record_id, patient_id, doctor_id, status, full_name } = req.query;
    if (!record_id && !patient_id && !doctor_id && !status && !full_name) {
      return res.status(400).json({
        success: false,
        message: "Cần cung cấp record_id / patient_id / doctor_id / status / full_name để tra cứu",
      });
    }
    const rows = await LabRequestModel.getByFilters({ record_id, patient_id, doctor_id, status, full_name });
    return res.status(200).json({ success: true, data: rows });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.UpdateLabRequest = async (req, res) => {
  try {
    const { lab_request_id } = req.query;
    const { test_type, priority, preparation_note, status } = req.body;
    await LabRequestModel.update(lab_request_id, req.user.staff_id, req.user.user_id, {
      test_type,
      priority,
      preparation_note,
      status,
    });
    return res.status(200).json({ success: true, message: "Cập nhật yêu cầu CLS thành công" });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

exports.DeleteLabRequest = async (req, res) => {
  try {
    const { lab_request_id } = req.query;
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Bác sĩ hủy chỉ định";
    await LabRequestModel.cancel(lab_request_id, req.user.staff_id, req.user.user_id, reason);
    return res.status(200).json({ success: true, message: "Đã hủy chỉ định CLS (lưu lịch sử)" });
  } catch (error) {
    return res.status(error.status || 500).json({ success: false, message: error.message });
  }
};
