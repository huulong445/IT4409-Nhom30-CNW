const notificationModel = require("../models/notification.model");

const getOwnNotifications = async (req, res) => {
  const rawLimit = req.query.limit;
  let limit = 50;

  if (rawLimit !== undefined) {
    if (
      typeof rawLimit !== "string" ||
      !/^[1-9]\d*$/.test(rawLimit)
    ) {
      return res.status(400).json({
        success: false,
        message: "limit phải là số nguyên từ 1 đến 100",
      });
    }

    limit = Number(rawLimit);

    if (!Number.isSafeInteger(limit) || limit > 100) {
      return res.status(400).json({
        success: false,
        message: "limit phải là số nguyên từ 1 đến 100",
      });
    }
  }

  try {
    // Không lấy user_id từ query hoặc body.
    const notifications =
      await notificationModel.getNotificationsByUserId(
        req.user.user_id,
        limit,
      );

    return res.status(200).json({
      success: true,
      count: notifications.length,
      data: notifications,
    });
  } catch (error) {
    console.error("getOwnNotifications:", error.message);

    return res.status(500).json({
      success: false,
      message: "Lỗi server khi lấy thông báo",
    });
  }
};

module.exports = { getOwnNotifications };