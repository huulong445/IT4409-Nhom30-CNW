const { guardShift } = require("./leave.model");
const db = require("../config/db.config");

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

const transaction = async (callback) => {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// work_date là ngày bắt đầu ca.
// Ví dụ ca đêm 20:00 -> 06:00 kết thúc vào hôm sau.
const getSlot = async (connection, shiftId, workDate) => {
  const [rows] = await connection.query(
    `SELECT
       DATE_FORMAT(
         TIMESTAMP(?, start_time), '%Y-%m-%d %H:%i:%s'
       ) AS start_at,
       DATE_FORMAT(
         DATE_ADD(
           TIMESTAMP(?, end_time),
           INTERVAL IF(end_time < start_time, 1, 0) DAY
         ), '%Y-%m-%d %H:%i:%s'
       ) AS end_at,
       (
         TIMESTAMP(?, start_time)
         > DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 HOUR)
       ) AS is_future
     FROM shifts
     WHERE shift_id = ? AND start_time <> end_time
     FOR UPDATE`,
    [workDate, workDate, workDate, shiftId],
  );

  if (!rows.length) fail(400, "Ca làm không tồn tại hoặc giờ ca không hợp lệ");
  return rows[0];
};

const getAssignment = async (connection, id) => {
  const [rows] = await connection.query(
    `SELECT staff_shift_id, staff_id, shift_id, room_id,
            DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date
     FROM staff_shifts
     WHERE staff_shift_id = ?
     FOR UPDATE`,
    [id],
  );

  if (!rows.length) fail(404, "Không tìm thấy lịch làm việc");
  return rows[0];
};

const assertOwner = async (connection, assignment, userId) => {
  const [rows] = await connection.query(
    `SELECT staff_id
     FROM staff
     WHERE staff_id = ? AND user_id = ?`,
    [assignment.staff_id, userId],
  );

  if (!rows.length) {
    fail(403, "Bạn chỉ được gửi yêu cầu cho ca của mình");
  }
};

// Chặn một lịch tham gia nhiều yêu cầu chờ duyệt,
// bao gồm cả vai trò ca gốc và ca được đề nghị đổi chéo.
const assertNoPending = async (connection, ids) => {
  const placeholders = ids.map(() => "?").join(", ");

  const [rows] = await connection.query(
    `SELECT request_id
     FROM shift_change_requests
     WHERE status = 'PENDING'
       AND (
         current_staff_shift_id IN (${placeholders})
         OR target_staff_shift_id IN (${placeholders})
       )
     LIMIT 1
     FOR UPDATE`,
    [...ids, ...ids],
  );

  if (rows.length) {
    fail(409, "Một trong các ca đã có yêu cầu đang chờ duyệt");
  }
};

const buildChanges = async (connection, request) => {
  const current = await getAssignment(
    connection,
    request.current_staff_shift_id,
  );

  // Khi duyệt lại, bác sĩ sở hữu ca phải đúng người gửi.
  if (
    request.requester_id !== undefined &&
    current.staff_id !== request.requester_id
  ) {
    fail(409, "Ca hiện tại không còn thuộc người gửi yêu cầu");
  }

  if (request.target_staff_shift_id != null) {
    const target = await getAssignment(
      connection,
      request.target_staff_shift_id,
    );

    if (target.staff_id === current.staff_id) {
      fail(400, "Đổi chéo phải chọn ca của bác sĩ khác");
    }

    // Đổi cả ngày, ca và phòng; giữ nguyên staff_id của từng dòng.
    return [
      {
        old: current,
        next: {
          shift_id: target.shift_id,
          room_id: target.room_id,
          work_date: target.work_date,
        },
      },
      {
        old: target,
        next: {
          shift_id: current.shift_id,
          room_id: current.room_id,
          work_date: current.work_date,
        },
      },
    ];
  }

  if (!request.desired_work_date || !request.desired_shift_id) {
    fail(409, "Thông tin ca đích không còn hợp lệ");
  }

  return [
    {
      old: current,
      next: {
        shift_id: request.desired_shift_id,
        room_id: request.desired_room_id ?? current.room_id,
        work_date: request.desired_work_date,
      },
    },
  ];
};

const validateChanges = async (connection, changes) => {
  const excludedIds = changes.map((change) => change.old.staff_shift_id);
  const placeholders = excludedIds.map(() => "?").join(", ");

  // Khóa bác sĩ và phòng theo thứ tự thống nhất.
  const staffIds = [...new Set(
    changes.map((change) => change.old.staff_id),
  )].sort((a, b) => a - b);

  const roomIds = [...new Set(
    changes.map((change) => change.next.room_id),
  )].sort((a, b) => a - b);

  const doctors = new Map();
  const rooms = new Map();

  for (const id of staffIds) {
    const [rows] = await connection.query(
      `SELECT s.staff_id, s.department_id, u.role, u.is_active
       FROM staff s
       JOIN users u ON u.user_id = s.user_id
       WHERE s.staff_id = ?
       FOR UPDATE`,
      [id],
    );

    const doctor = rows[0];

    if (!doctor || doctor.role !== "DOCTOR" || !doctor.is_active) {
      fail(409, "Bác sĩ không tồn tại hoặc tài khoản đã bị khóa");
    }

    doctors.set(id, doctor);
  }

  for (const id of roomIds) {
    const [rows] = await connection.query(
      `SELECT room_id, room_type, department_id
       FROM rooms WHERE room_id = ?
       FOR UPDATE`,
      [id],
    );

    if (!rows.length) fail(404, "Không tìm thấy phòng đích");
    rooms.set(id, rows[0]);
  }

  const proposedSlots = [];

  for (const { old, next } of changes) {
    if (
      old.shift_id === next.shift_id &&
      old.room_id === next.room_id &&
      old.work_date === next.work_date
    ) {
      fail(400, "Ca đề xuất giống ca hiện tại");
    }

    const room = rooms.get(next.room_id);
    const doctor = doctors.get(old.staff_id);

    if (
      room.room_type !== "CLINIC" ||
      room.department_id !== doctor.department_id
    ) {
      fail(400, "Phòng đích phải là phòng khám thuộc khoa của bác sĩ");
    }

    const oldSlot = await getSlot(connection, old.shift_id, old.work_date);
    const nextSlot = await getSlot(connection, next.shift_id, next.work_date);

    if (!oldSlot.is_future || !nextSlot.is_future) {
      fail(409, "Chỉ được đổi các ca chưa bắt đầu");
    }

    // Khoảng thời gian [bắt đầu, kết thúc), hỗ trợ ca đêm.
    const [conflicts] = await connection.query(
      `SELECT ss.staff_shift_id
       FROM staff_shifts ss
       JOIN shifts sh ON sh.shift_id = ss.shift_id
       JOIN staff s ON s.staff_id = ss.staff_id
       JOIN users u ON u.user_id = s.user_id
       WHERE ss.staff_shift_id NOT IN (${placeholders})
         AND (
           ss.staff_id = ?
           OR (ss.room_id = ? AND u.role = 'DOCTOR')
         )
         AND TIMESTAMP(ss.work_date, sh.start_time) < ?
         AND DATE_ADD(
           TIMESTAMP(ss.work_date, sh.end_time),
           INTERVAL IF(sh.end_time < sh.start_time, 1, 0) DAY
         ) > ?
       LIMIT 1
       FOR UPDATE`,
      [
        ...excludedIds,
        old.staff_id,
        next.room_id,
        nextSlot.end_at,
        nextSlot.start_at,
      ],
    );

    if (conflicts.length) {
      fail(409, "Bác sĩ hoặc phòng đích bị trùng lịch");
    }

    const [appointments] = await connection.query(
      `SELECT appointment_id
       FROM appointments
       WHERE doctor_id = ?
         AND room_id = ?
         AND status <> 'CANCELLED'
         AND TIMESTAMP(appointment_date, appointment_time) >= ?
         AND TIMESTAMP(appointment_date, appointment_time) < ?
       LIMIT 1
       FOR UPDATE`,
      [old.staff_id, old.room_id, oldSlot.start_at, oldSlot.end_at],
    );

    if (appointments.length) {
      fail(409, "Ca đang có lịch hẹn; cần xử lý lịch hẹn trước khi đổi");
    }

    proposedSlots.push({
      staff_id: old.staff_id,
      room_id: next.room_id,
      ...nextSlot,
    });
  }

  // Kiểm tra các ca mới với nhau khi đổi chéo.
  for (let i = 0; i < proposedSlots.length; i++) {
    for (let j = i + 1; j < proposedSlots.length; j++) {
      const a = proposedSlots[i];
      const b = proposedSlots[j];

      if (
        (a.staff_id === b.staff_id || a.room_id === b.room_id) &&
        a.start_at < b.end_at &&
        b.start_at < a.end_at
      ) {
        fail(409, "Các ca sau khi đổi bị trùng nhau");
      }
    }
  }
};

const getMySchedules = async (userId) => {
  const [rows] = await db.query(
    `SELECT ss.staff_shift_id, ss.staff_id,
            DATE_FORMAT(ss.work_date, '%Y-%m-%d') AS work_date,
            ss.shift_id, sh.shift_name, sh.start_time, sh.end_time,
            ss.room_id, r.room_name
     FROM staff_shifts ss
     JOIN staff s ON s.staff_id = ss.staff_id
     JOIN shifts sh ON sh.shift_id = ss.shift_id
     JOIN rooms r ON r.room_id = ss.room_id
     WHERE s.user_id = ?
     ORDER BY ss.work_date DESC, sh.start_time`,
    [userId],
  );

  return rows;
};

const create = (userId, data) =>
  transaction(async (connection) => {
    const changes = await buildChanges(connection, data);
    await assertOwner(connection, changes[0].old, userId);

    await assertNoPending(
      connection,
      changes.map((change) => change.old.staff_shift_id),
    );

    await validateChanges(connection, changes);

    const [result] = await connection.query(
      `INSERT INTO shift_change_requests (
         requester_id, current_staff_shift_id, target_staff_shift_id,
         desired_work_date, desired_shift_id, desired_room_id, reason
       ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        changes[0].old.staff_id,
        data.current_staff_shift_id,
        data.target_staff_shift_id ?? null,
        data.desired_work_date ?? null,
        data.desired_shift_id ?? null,
        // Cố định phòng mong muốn ngay lúc gửi nếu bỏ trống.
        data.target_staff_shift_id != null
          ? null
          : changes[0].next.room_id,
        data.reason,
      ],
    );

    return { request_id: result.insertId, status: "PENDING" };
  });

const list = async ({ userId, status, page, limit }) => {
  const conditions = [];
  const values = [];

  if (userId !== undefined) {
    conditions.push("s.user_id = ?");
    values.push(userId);
  }

  if (status !== undefined) {
    conditions.push("q.status = ?");
    values.push(status);
  }

  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const [rows] = await db.query(
    `SELECT q.*,
            DATE_FORMAT(q.desired_work_date, '%Y-%m-%d')
              AS desired_work_date,
            s.full_name AS requester_name,
            DATE_FORMAT(ss.work_date, '%Y-%m-%d') AS current_work_date,
            sh.shift_name AS current_shift_name,
            r.room_name AS current_room_name,
            desired_sh.shift_name AS desired_shift_name,
            desired_r.room_name AS desired_room_name,
            target_s.full_name AS target_doctor_name,
            DATE_FORMAT(target_ss.work_date, '%Y-%m-%d')
              AS target_work_date,
            target_sh.shift_name AS target_shift_name,
            target_r.room_name AS target_room_name,
            reviewer.username AS reviewer_username
     FROM shift_change_requests q
     JOIN staff s ON s.staff_id = q.requester_id
     JOIN staff_shifts ss
       ON ss.staff_shift_id = q.current_staff_shift_id
     JOIN shifts sh ON sh.shift_id = ss.shift_id
     JOIN rooms r ON r.room_id = ss.room_id
     LEFT JOIN shifts desired_sh
       ON desired_sh.shift_id = q.desired_shift_id
     LEFT JOIN rooms desired_r
       ON desired_r.room_id = q.desired_room_id
     LEFT JOIN staff_shifts target_ss
       ON target_ss.staff_shift_id = q.target_staff_shift_id
     LEFT JOIN staff target_s ON target_s.staff_id = target_ss.staff_id
     LEFT JOIN shifts target_sh ON target_sh.shift_id = target_ss.shift_id
     LEFT JOIN rooms target_r ON target_r.room_id = target_ss.room_id
     LEFT JOIN users reviewer ON reviewer.user_id = q.reviewed_by
     ${where}
     ORDER BY q.request_id DESC
     LIMIT ? OFFSET ?`,
    [...values, limit, (page - 1) * limit],
  );

  return rows;
};

const getRequest = async (connection, id) => {
  const [rows] = await connection.query(
    `SELECT *,
            DATE_FORMAT(desired_work_date, '%Y-%m-%d')
              AS desired_work_date
     FROM shift_change_requests
     WHERE request_id = ?
     FOR UPDATE`,
    [id],
  );

  if (!rows.length) fail(404, "Không tìm thấy yêu cầu");
  if (rows[0].status !== "PENDING") {
    fail(409, "Yêu cầu không còn ở trạng thái chờ duyệt");
  }

  return rows[0];
};

const cancel = (id, userId) =>
  transaction(async (connection) => {
    const request = await getRequest(connection, id);

    const [owners] = await connection.query(
      `SELECT staff_id FROM staff
       WHERE staff_id = ? AND user_id = ?`,
      [request.requester_id, userId],
    );

    if (!owners.length) fail(403, "Bạn chỉ được hủy yêu cầu của mình");

    await connection.query(
      `UPDATE shift_change_requests
       SET status = 'CANCELLED'
       WHERE request_id = ?`,
      [id],
    );

    return { request_id: id, status: "CANCELLED" };
  });

const review = (id, adminId, status, note) =>
  transaction(async (connection) => {
    const request = await getRequest(connection, id);

    if (status === "APPROVED") {
      const changes = await buildChanges(connection, request);

      // Kiểm tra lại vì lịch có thể đã thay đổi sau lúc gửi.
      await validateChanges(connection, changes);

      for (const { old, next } of changes) {
        await guardShift(connection, old.staff_id, next.shift_id, next.work_date);
        await connection.query(
          `UPDATE staff_shifts
           SET shift_id = ?, room_id = ?, work_date = ?
           WHERE staff_shift_id = ?`,
          [
            next.shift_id,
            next.room_id,
            next.work_date,
            old.staff_shift_id,
          ],
        );
      }
    }

    await connection.query(
      `UPDATE shift_change_requests
       SET status = ?, reviewed_by = ?,
           admin_note = ?, reviewed_at = CURRENT_TIMESTAMP
       WHERE request_id = ?`,
      [status, adminId, note, id],
    );

    return { request_id: id, status };
  });

module.exports = { getMySchedules, create, list, cancel, review };