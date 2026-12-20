const LabProcessModel = require("../../models/labtechnician_model/LabProcess.model.js");

const LabProcessController = {
  GetTodayLabRequests: async (req, res) => {
    try {
      const date = typeof req.query.date === "string" ? req.query.date.trim() : null;
      const data = await LabProcessModel.getRequestsByDate(date);
      return res.status(200).json({ success: true, data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  CreateLabResult: async (req, res) => {
    try {
      const { lab_request_id, result_data, attachment_url, is_critical } = req.body;
      const lab_tech_id = req.user.staff_id;

      if (!lab_request_id || result_data === undefined || result_data === null) {
        return res.status(400).json({ success: false, message: "Vui lòng cung cấp lab_request_id và result_data" });
      }
      if (!lab_tech_id) {
        return res.status(403).json({ success: false, message: "Tài khoản kỹ thuật viên chưa liên kết hồ sơ nhân viên" });
      }
      if (typeof result_data !== "object" || Array.isArray(result_data)) {
        return res.status(400).json({ success: false, message: "result_data phải là một JSON object" });
      }

      const result = await LabProcessModel.create({
        lab_request_id,
        lab_tech_id,
        user_id: req.user.user_id,
        result_data,
        attachment_url,
        is_critical: Boolean(is_critical),
      });

      return res.status(201).json({
        success: true,
        message: is_critical
          ? "Đã trả kết quả NGUY KỊCH và đẩy ưu tiên báo bác sĩ ngay"
          : "Nhập kết quả xét nghiệm thành công",
        result_id: result.insertId,
      });
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
  },

  GetLabResult: async (req, res) => {
    try {
      const { lab_request_id } = req.query;
      if (!lab_request_id) return res.status(400).json({ success: false, message: "Vui lòng cung cấp lab_request_id" });
      const data = await LabProcessModel.getByRequestId(lab_request_id);
      if (!data) return res.status(404).json({ success: false, message: "Chưa có kết quả xét nghiệm cho chỉ định này" });
      return res.status(200).json({ success: true, message: "Lấy kết quả xét nghiệm thành công", data });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  UpdateLabResult: async (req, res) => {
    try {
      const { result_id } = req.query;
      const { result_data, attachment_url, is_critical, reason } = req.body;
      if (!result_id) return res.status(400).json({ success: false, message: "Vui lòng cung cấp result_id" });
      if (result_data === undefined || result_data === null || typeof result_data !== "object" || Array.isArray(result_data)) {
        return res.status(400).json({ success: false, message: "result_data phải là một JSON object" });
      }
      const result = await LabProcessModel.update(result_id, {
        result_data,
        attachment_url,
        is_critical,
        user_id: req.user.user_id,
        reason,
      });
      if (!result) return res.status(404).json({ success: false, message: "Không tìm thấy kết quả xét nghiệm" });
      return res.status(200).json({ success: true, message: "Cập nhật kết quả xét nghiệm thành công" });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  },

  updateStatusToProcessing: async (req, res) => {
    try {
      const { lab_request_id } = req.body;
      if (!lab_request_id) return res.status(400).json({ success: false, message: "lab_request_id là bắt buộc" });
      await LabProcessModel.updateStatusToProcessing(lab_request_id, req.user.user_id);
      return res.status(200).json({
        success: true,
        message: "Chuyển trạng thái chỉ định sang PROCESSING thành công",
        data: { lab_request_id, status: "PROCESSING" },
      });
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
  },

  RejectSample: async (req, res) => {
    try {
      const { lab_request_id, reject_reason } = req.body || {};
      if (!lab_request_id || typeof reject_reason !== "string" || !reject_reason.trim()) {
        return res.status(400).json({ success: false, message: "Cần cung cấp lab_request_id và lý do từ chối mẫu" });
      }
      await LabProcessModel.rejectSample(lab_request_id, reject_reason.trim().slice(0, 255), req.user.user_id);
      return res.status(200).json({
        success: true,
        message: "Đã từ chối mẫu và thông báo bác sĩ chỉ định",
        data: { lab_request_id, status: "SAMPLE_REJECTED", reject_reason: reject_reason.trim() },
      });
    } catch (error) {
      return res.status(400).json({ success: false, message: error.message });
    }
  },
};

module.exports = LabProcessController;
