const paymentModel = require("../models/payment.model");

const createPaymentRequest = async (req, res) => {
  const invoiceId = Number(req.params.id);
  const amount = Number(req.body?.amount);
  const method = req.body?.method;

  if (!Number.isSafeInteger(invoiceId) || invoiceId <= 0) {
    return res.status(400).json({ success: false, message: "ID hóa đơn không hợp lệ" });
  }

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    return res.status(400).json({ success: false, message: "Số tiền không hợp lệ" });
  }

  if (!["BANK_TRANSFER"].includes(method)) {
    return res.status(400).json({ success: false, message: "Phương thức thanh toán không hợp lệ" });
  }

  try {
    const payment = await paymentModel.createPaymentRequest({
      invoiceId,
      userId: req.user.user_id,
      amount,
      method,
    });

    return res.status(201).json({ success: true, data: payment });
  } catch (error) {
    if (error.code === "INVOICE_NOT_FOUND") {
      return res.status(404).json({ success: false, message: "Không tìm thấy hóa đơn" });
    }

    if (["INVOICE_NOT_PAYABLE", "AMOUNT_EXCEEDS_BALANCE"].includes(error.code)) {
      return res.status(409).json({ success: false, message: "Hóa đơn không thể thanh toán với số tiền này" });
    }

    console.error("createPaymentRequest:", error.message);
    return res.status(500).json({ success: false, message: "Lỗi server khi tạo yêu cầu thanh toán" });
  }
};

module.exports = { createPaymentRequest };