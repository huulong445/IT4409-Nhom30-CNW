const model = require("../models/ShiftChangeRequest.model");

const fail = (res, status, message) =>
  res.status(status).json({ success: false, message });

const validId = (value) =>
  ["string", "number"].includes(typeof value) &&
  /^[1-9]\d*$/.test(String(value)) &&
  Number(value) <= 2147483647;

const validDate = (value) => {
  if (
    typeof value !== "string" ||
    !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const validText = (value) =>
  typeof value === "string" &&
  value.trim().length >= 1 &&
  value.trim().length <= 1000;

const isObject = (value) =>
  value && typeof value === "object" && !Array.isArray(value);

const handleError = (res, error) => {
  if (error.status) return fail(res, error.status, error.message);

  if (
    ["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"]
      .includes(error.code)
  ) {
    return fail(
      res,
      409,
      "Lịch bị trùng hoặc đang được xử lý đồng thời; hãy tải lại và thử lại",
    );
  }

  if (error.code === "ER_NO_REFERENCED_ROW_2") {
    return fail(res, 409, "Dữ liệu ca hoặc phòng đã thay đổi");
  }

  console.error("ShiftChangeRequest:", error.message);
  return fail(res, 500, "Lỗi server khi xử lý yêu cầu chỉnh ca");
};

const getMySchedules = async (req, res) => {
  try {
    const data = await model.getMySchedules(req.user.user_id);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error);
  }
};

const createRequest = async (req, res) => {
  const body = req.body;

  if (!isObject(body)) return fail(res, 400, "Body phải là object");

  if (!validId(body.current_staff_shift_id)) {
    return fail(res, 400, "current_staff_shift_id không hợp lệ");
  }

  if (!validText(body.reason)) {
    return fail(res, 400, "reason phải có từ 1 đến 1000 ký tự");
  }

  const data = {
    current_staff_shift_id: Number(body.current_staff_shift_id),
    reason: body.reason.trim(),
  };

  if (body.target_staff_shift_id != null) {
    // Kiểu 1: đổi chéo.
    if (!validId(body.target_staff_shift_id)) {
      return fail(res, 400, "target_staff_shift_id không hợp lệ");
    }

    if (
      body.desired_work_date != null ||
      body.desired_shift_id != null ||
      body.desired_room_id != null
    ) {
      return fail(
        res,
        400,
        "Đổi chéo chỉ truyền target_staff_shift_id, không truyền desired_*",
      );
    }

    data.target_staff_shift_id = Number(body.target_staff_shift_id);
  } else {
    // Kiểu 2: chuyển sang ngày/ca khác.
    if (!validDate(body.desired_work_date)) {
      return fail(res, 400, "desired_work_date phải là ngày YYYY-MM-DD hợp lệ");
    }

    if (!validId(body.desired_shift_id)) {
      return fail(res, 400, "desired_shift_id không hợp lệ");
    }

    if (
      body.desired_room_id != null &&
      !validId(body.desired_room_id)
    ) {
      return fail(res, 400, "desired_room_id không hợp lệ");
    }

    data.desired_work_date = body.desired_work_date;
    data.desired_shift_id = Number(body.desired_shift_id);

    if (body.desired_room_id != null) {
      data.desired_room_id = Number(body.desired_room_id);
    }
  }

  try {
    const result = await model.create(req.user.user_id, data);

    return res.status(201).json({
      success: true,
      message: "Đã gửi yêu cầu chỉnh ca",
      data: result,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

const listRequests = async (req, res) => {
  const { status, page = "1", limit = "20" } = req.query;

  if (!validId(page) || !validId(limit) || Number(limit) > 100) {
    return fail(res, 400, "page/limit không hợp lệ; limit tối đa 100");
  }

  if (
    status !== undefined &&
    !["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(status)
  ) {
    return fail(res, 400, "status không hợp lệ");
  }

  try {
    const data = await model.list({
      userId: req.user.role === "DOCTOR"
        ? req.user.user_id
        : undefined,
      status,
      page: Number(page),
      limit: Number(limit),
    });

    return res.json({
      success: true,
      data,
      pagination: { page: Number(page), limit: Number(limit) },
    });
  } catch (error) {
    return handleError(res, error);
  }
};

const cancelRequest = async (req, res) => {
  if (!validId(req.params.id)) {
    return fail(res, 400, "ID yêu cầu không hợp lệ");
  }

  try {
    const data = await model.cancel(
      Number(req.params.id),
      req.user.user_id,
    );

    return res.json({
      success: true,
      message: "Đã hủy yêu cầu",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

const reviewRequest = async (req, res) => {
  if (!validId(req.params.id)) {
    return fail(res, 400, "ID yêu cầu không hợp lệ");
  }

  const body = req.body;

  if (!isObject(body)) return fail(res, 400, "Body phải là object");

  if (!["APPROVED", "REJECTED"].includes(body.status)) {
    return fail(res, 400, "status phải là APPROVED hoặc REJECTED");
  }

  if (
    body.admin_note !== undefined &&
    (
      typeof body.admin_note !== "string" ||
      body.admin_note.trim().length > 1000
    )
  ) {
    return fail(res, 400, "admin_note phải là chuỗi tối đa 1000 ký tự");
  }

  if (body.status === "REJECTED" && !validText(body.admin_note)) {
    return fail(res, 400, "Cần nhập lý do từ chối");
  }

  try {
    const data = await model.review(
      Number(req.params.id),
      req.user.user_id,
      body.status,
      body.admin_note?.trim() || null,
    );

    return res.json({
      success: true,
      message: body.status === "APPROVED"
        ? "Đã duyệt và cập nhật lịch làm việc"
        : "Đã từ chối yêu cầu",
      data,
    });
  } catch (error) {
    return handleError(res, error);
  }
};

module.exports = {
  getMySchedules,
  createRequest,
  listRequests,
  cancelRequest,
  reviewRequest,
};