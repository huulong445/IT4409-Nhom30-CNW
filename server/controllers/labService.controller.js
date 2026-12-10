const labServiceModel = require("../models/labService.model");

const getActiveServices = async (_req, res) => {
  try {
    const services = await labServiceModel.getActiveServices();
    return res.status(200).json({ success: true, data: services });
  } catch (error) {
    console.error("getActiveLabServices:", error.message);
    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy danh mục dịch vụ xét nghiệm",
    });
  }
};

module.exports = { getActiveServices };
