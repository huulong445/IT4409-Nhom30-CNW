const db = require("../config/db.config");
const { getVietnamDateTime } = require("../utils/vietnamTime");

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function clean(value, max = 255) {
  if (value == null) return "";
  if (typeof value !== "string" || value.trim().length > max)
    fail(400, `Nội dung phải là văn bản tối đa ${max} ký tự.`);
  return value.trim();
}

function id(value) {
  if (!["number","string"].includes(typeof value) ||
      !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
    fail(400, "Mã không hợp lệ.");
  return Number(value);
}

function validatePeriod(from, to, today = getVietnamDateTime().date) {
  for (const day of [from, to]) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day)
      fail(400, "Ngày nghỉ không hợp lệ.");
  }
  if (from <= today || to < from) fail(400, "Chọn khoảng nghỉ hợp lệ từ ngày mai.");
}

async function transaction(action) {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const result = await action(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function list(user) {
  const admin = user.role === "ADMIN";
  const [rows] = await db.query(
    `SELECT l.*, s.user_id, s.full_name AS requester_name, u.username AS requester_username,
       u.role AS requester_role, d.department_name,
       IF(l.shift_id IS NULL, 'RANGE', 'SHIFT') AS mode,
       DATE_FORMAT(l.from_date,'%Y-%m-%d') AS from_ymd,
       DATE_FORMAT(l.to_date,'%Y-%m-%d') AS to_ymd
     FROM staff_leave_requests l JOIN staff s ON s.staff_id=l.staff_id
     JOIN users u ON u.user_id=s.user_id JOIN departments d ON d.department_id=s.department_id
     ${admin ? "" : "WHERE s.user_id=?"} ORDER BY l.leave_id DESC`,
    admin ? [] : [user.user_id]);
  return rows.map(({ from_ymd, to_ymd, ...row }) => ({
    ...row, from_date: from_ymd, to_date: to_ymd, shift_work_date: row.shift_id ? from_ymd : null,
  }));
}

async function create(user, body) {
  const reason = clean(body.reason, 2000);
  if (!reason || !["SHIFT","RANGE"].includes(body.mode) ||
      !["ANNUAL","SICK","PERSONAL","BUSINESS"].includes(body.leave_type))
    fail(400, "Kiểm tra loại đơn và lý do nghỉ.");
  return transaction(async conn => {
    const [[staff]] = await conn.query("SELECT staff_id FROM staff WHERE user_id=? FOR UPDATE", [user.user_id]);
    if (!staff) fail(403, "Tài khoản chưa liên kết nhân viên.");
    let from = body.from_date, to = body.to_date, shift = {};
    if (body.mode === "SHIFT") {
      [[shift]] = await conn.query(
        `SELECT ss.staff_shift_id, ss.shift_id, DATE_FORMAT(ss.work_date,'%Y-%m-%d') AS ymd,
           CONCAT(sh.shift_name,' (',TIME_FORMAT(sh.start_time,'%H:%i'),'–',TIME_FORMAT(sh.end_time,'%H:%i'),')') AS label,
           CONCAT_WS(' - ', r.room_number, r.room_name) AS room
         FROM staff_shifts ss JOIN shifts sh ON sh.shift_id=ss.shift_id
         JOIN rooms r ON r.room_id=ss.room_id
         WHERE ss.staff_shift_id=? AND ss.staff_id=? FOR UPDATE`,
        [id(body.staff_shift_id), staff.staff_id]);
      if (!shift) fail(404, "Không tìm thấy ca của bạn.");
      from = to = shift.ymd;
    }
    validatePeriod(from, to);
    const shiftId = shift.shift_id ?? null;
    const [overlap] = await conn.query(
      `SELECT leave_id FROM staff_leave_requests WHERE staff_id=? AND status IN ('PENDING','APPROVED')
         AND from_date <= ? AND to_date >= ? AND (? IS NULL OR shift_id IS NULL OR shift_id=?) FOR UPDATE`,
      [staff.staff_id, to, from, shiftId, shiftId]);
    if (overlap.length) fail(409, "Đã có đơn chờ duyệt hoặc đã duyệt trùng thời gian.");
    const [result] = await conn.query(
      `INSERT INTO staff_leave_requests
       (staff_id,staff_shift_id,shift_id,shift_label,room_label,from_date,to_date,leave_type,reason,suggested_replacement)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [staff.staff_id, shift.staff_shift_id ?? null, shiftId, shift.label ?? null,
       shift.room ?? null, from, to, body.leave_type, reason, clean(body.suggested_replacement)]);
    return result.insertId;
  });
}

async function cancel(user, key) {
  const [result] = await db.query(
    `UPDATE staff_leave_requests l JOIN staff s ON s.staff_id=l.staff_id
     SET l.status='CANCELLED' WHERE l.leave_id=? AND s.user_id=? AND l.status='PENDING'`,
    [id(key), user.user_id]);
  if (!result.affectedRows) fail(409, "Chỉ hủy được đơn đang chờ duyệt của bạn.");
}

async function review(user, key, body) {
  if (!["APPROVED","REJECTED"].includes(body.status)) fail(400, "Quyết định không hợp lệ.");
  return transaction(async conn => {
    const [[item]] = await conn.query(
      `SELECT l.staff_id, l.shift_id, DATE_FORMAT(l.from_date,'%Y-%m-%d') AS start_day,
              DATE_FORMAT(l.to_date,'%Y-%m-%d') AS end_day
       FROM staff_leave_requests l JOIN staff s ON s.staff_id=l.staff_id
       WHERE l.leave_id=? AND l.status='PENDING' AND s.user_id<>? FOR UPDATE`, [id(key),user.user_id]);
    if (!item) fail(409, "Đơn không còn chờ duyệt hoặc bạn không thể tự duyệt đơn.");
    if (body.status === "APPROVED") {
      validatePeriod(item.start_day,item.end_day);
      const [assigned] = await conn.query(
        `SELECT staff_shift_id FROM staff_shifts WHERE staff_id=? AND work_date BETWEEN ? AND ?
         AND (? IS NULL OR shift_id=?) LIMIT 1 FOR UPDATE`,
        [item.staff_id,item.start_day,item.end_day,item.shift_id,item.shift_id]);
      if (assigned.length) fail(409, "Còn ca trực trong thời gian nghỉ. Hãy kiểm tra lịch hẹn và phân lại ca trước khi duyệt.");
    }
    await conn.query(
      `UPDATE staff_leave_requests SET status=?, reviewed_by=?, reviewed_at=NOW(), admin_note=?,
       replacement_staff_name=? WHERE leave_id=? AND status='PENDING'`,
      [body.status,user.user_id,clean(body.admin_note,2000),
       body.status === "APPROVED" ? clean(body.replacement_staff_name) : "",key]);
  });
}

// Serialize assignment and approval on the same staff row.
async function guardShift(conn, staffId, shiftId, date) {
  await conn.query("SELECT staff_id FROM staff WHERE staff_id=? FOR UPDATE", [staffId]);
  const [rows] = await conn.query(
    `SELECT leave_id FROM staff_leave_requests WHERE staff_id=? AND status='APPROVED'
     AND ? BETWEEN from_date AND to_date AND (shift_id IS NULL OR shift_id=?) LIMIT 1 FOR UPDATE`,
    [staffId,date,shiftId]);
  if (rows.length) fail(409, "Nhân viên đã được duyệt nghỉ trong ca này.");
}

module.exports = { list, create, cancel, review, transaction, guardShift, validatePeriod };
