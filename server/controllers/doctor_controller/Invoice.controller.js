const invoiceModel = require("../../models/invoice.model");

exports.IssueAppointmentInvoice = async (req, res) => {
  const appointmentId = Number(req.params.appointment_id);

  if (!Number.isSafeInteger(appointmentId) || appointmentId <= 0) {
    return res.status(400).json({
      success: false,
      message: "ID lịch hẹn không hợp lệ",
    });
  }

  try {
    const invoice = await invoiceModel.issueInvoiceForAppointment(
      appointmentId,
      req.user.user_id,
    );
    return res.status(200).json({ success: true, data: invoice });
  } catch (error) {
    if (error.code === "APPOINTMENT_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy lịch hẹn thuộc bác sĩ hiện tại",
      });
    }

    if (error.code === "APPOINTMENT_RECORD_NOT_FOUND") {
      return res.status(409).json({
        success: false,
        message: "Vui lòng lưu kết quả khám trước khi in hóa đơn",
      });
    }

    if (error.code === "CONSULTATION_FEE_NOT_CONFIGURED") {
      return res.status(409).json({
        success: false,
        message: "Chưa cấu hình phí khám cho học vị của bác sĩ",
      });
    }

    if (error.code === "LAB_SERVICE_PRICE_NOT_CONFIGURED") {
      return res.status(409).json({
        success: false,
        message: `Chưa cấu hình giá cho chỉ định xét nghiệm #${error.lab_request_id}`,
      });
    }

    if (error.code === "INVOICE_CANCELLED") {
      return res.status(409).json({
        success: false,
        message: "Hóa đơn đã bị hủy, không thể in",
      });
    }

    console.error("IssueAppointmentInvoice:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lập hóa đơn",
    });
  }
};
