const db = require("../config/db.config");
const { logAudit } = require("../utils/auditLog");

const todayStr = () => {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
};

const nowTimeStr = () => {
  const d = new Date();
  return [
    String(d.getHours()).padStart(2, "0"),
    String(d.getMinutes()).padStart(2, "0"),
    "00",
  ].join(":");
};

const searchPatients = async (q = "") => {
  const keyword = String(q || "").trim();
  if (!keyword) {
    const [rows] = await db.query(
      `SELECT p.patient_id, p.user_id, p.full_name,
              DATE_FORMAT(p.dob, '%Y-%m-%d') AS dob,
              p.gender, COALESCE(p.phone, u.phone) AS phone,
              p.address, p.identity_card, p.insurance_number,
              p.allergies, p.medical_history,
              p.guardian_name, p.guardian_phone, p.guardian_relation,
              p.is_temporary, p.created_at
       FROM patients p
       LEFT JOIN users u ON u.user_id = p.user_id
       WHERE p.merged_into_patient_id IS NULL
       ORDER BY p.patient_id DESC
       LIMIT 30`,
    );
    return rows;
  }

  const numericId = /^[1-9]\d*$/.test(keyword) ? Number(keyword) : null;
  const like = `%${keyword}%`;
  const [rows] = await db.query(
    `SELECT p.patient_id, p.user_id, p.full_name,
            DATE_FORMAT(p.dob, '%Y-%m-%d') AS dob,
            p.gender, COALESCE(p.phone, u.phone) AS phone,
            p.address, p.identity_card, p.insurance_number,
            p.allergies, p.medical_history,
            p.guardian_name, p.guardian_phone, p.guardian_relation,
            p.is_temporary, p.created_at
     FROM patients p
     LEFT JOIN users u ON u.user_id = p.user_id
     WHERE p.merged_into_patient_id IS NULL
       AND (
         p.full_name LIKE ?
         OR p.identity_card LIKE ?
         OR p.phone LIKE ?
         OR u.phone LIKE ?
         OR p.insurance_number LIKE ?
         ${numericId ? "OR p.patient_id = ?" : ""}
       )
     ORDER BY p.patient_id DESC
     LIMIT 30`,
    numericId ? [like, like, like, like, like, numericId] : [like, like, like, like, like],
  );
  return rows;
};

const createWalkInPatient = async (data, userId) => {
  const [result] = await db.query(
    `INSERT INTO patients
      (user_id, full_name, dob, gender, phone, address, identity_card, insurance_number,
       allergies, medical_history, guardian_name, guardian_phone, guardian_relation, is_temporary)
     VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.full_name,
      data.dob,
      data.gender,
      data.phone ?? null,
      data.address ?? null,
      data.identity_card ?? null,
      data.insurance_number ?? null,
      data.allergies ?? null,
      data.medical_history ?? null,
      data.guardian_name ?? null,
      data.guardian_phone ?? null,
      data.guardian_relation ?? null,
      Boolean(data.is_temporary),
    ],
  );

  await logAudit({
    userId,
    action: data.is_temporary ? "CREATE_TEMP_PATIENT" : "CREATE_WALKIN_PATIENT",
    entityType: "patient",
    entityId: result.insertId,
    newData: { full_name: data.full_name, identity_card: data.identity_card, is_temporary: Boolean(data.is_temporary) },
  });

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
            gender, phone, address, identity_card, insurance_number,
            allergies, medical_history, guardian_name, guardian_phone, guardian_relation,
            is_temporary, created_at
     FROM patients WHERE patient_id = ?`,
    [result.insertId],
  );
  return rows[0];
};

const updatePatientAtDesk = async (patientId, data, userId) => {
  const allowed = [
    "full_name",
    "dob",
    "gender",
    "phone",
    "address",
    "identity_card",
    "insurance_number",
    "allergies",
    "medical_history",
    "guardian_name",
    "guardian_phone",
    "guardian_relation",
    "is_temporary",
  ];
  const fields = [];
  const values = [];
  for (const key of allowed) {
    if (data[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(data[key]);
    }
  }
  if (!fields.length) return null;
  values.push(patientId);

  const [res] = await db.query(`UPDATE patients SET ${fields.join(", ")} WHERE patient_id = ?`, values);
  if (res.affectedRows === 0) return null;

  await logAudit({
    userId,
    action: "UPDATE_PATIENT_AT_DESK",
    entityType: "patient",
    entityId: patientId,
    newData: data,
  });

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
            gender, phone, address, identity_card, insurance_number,
            allergies, medical_history, guardian_name, guardian_phone, guardian_relation,
            is_temporary, created_at
     FROM patients WHERE patient_id = ?`,
    [patientId],
  );
  return rows[0];
};

const getTodayClinics = async (date = todayStr()) => {
  const [rows] = await db.query(
    `SELECT
       ss.staff_shift_id,
       ss.staff_id AS doctor_id,
       s.full_name AS doctor_name,
       s.title AS doctor_title,
       d.department_id,
       d.department_name,
       r.room_id,
       r.room_number,
       r.room_name,
       r.max_daily_patients,
       b.building_name,
       sh.shift_id,
       sh.shift_name,
       TIME_FORMAT(sh.start_time, '%H:%i') AS start_time,
       TIME_FORMAT(sh.end_time, '%H:%i') AS end_time,
       ss.max_patients,
       (
         SELECT COUNT(*)
         FROM appointments a
         WHERE a.doctor_id = ss.staff_id
           AND a.room_id = ss.room_id
           AND a.appointment_date = ss.work_date
           AND a.status NOT IN ('CANCELLED', 'NO_SHOW', 'LEFT_EARLY')
       ) AS current_patients
     FROM staff_shifts ss
     JOIN staff s ON s.staff_id = ss.staff_id
     JOIN users u ON u.user_id = s.user_id
     JOIN departments d ON d.department_id = s.department_id
     JOIN rooms r ON r.room_id = ss.room_id
     JOIN building b ON b.building_id = r.building_id
     JOIN shifts sh ON sh.shift_id = ss.shift_id
     WHERE ss.work_date = ?
       AND r.room_type = 'CLINIC'
       AND r.is_active = TRUE
       AND u.role = 'DOCTOR'
       AND u.is_active = TRUE
     ORDER BY d.department_name, r.room_number, sh.start_time`,
    [date],
  );
  return rows.map((row) => {
    const limit = Number(row.max_daily_patients || row.max_patients || 20);
    const current = Number(row.current_patients || 0);
    return {
      ...row,
      max_patients: limit,
      current_patients: current,
      is_full: current >= limit,
    };
  });
};

const getDailyAppointments = async ({ date = todayStr(), status = null, search = "", room_id = null }) => {
  const conditions = ["a.appointment_date = ?"];
  const params = [date];

  if (status) {
    conditions.push("a.status = ?");
    params.push(status);
  }
  if (room_id) {
    conditions.push("a.room_id = ?");
    params.push(Number(room_id));
  }
  if (search && search.trim()) {
    const like = `%${search.trim()}%`;
    conditions.push(
      "(a.booking_code LIKE ? OR p.full_name LIKE ? OR p.identity_card LIKE ? OR p.phone LIKE ? OR u.phone LIKE ?)",
    );
    params.push(like, like, like, like, like);
  }

  const [rows] = await db.query(
    `SELECT
       a.appointment_id,
       a.booking_code,
       a.visit_type,
       a.priority_level,
       a.queue_number,
       a.status,
       DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
       TIME_FORMAT(a.appointment_time, '%H:%i') AS appointment_time,
       DATE_FORMAT(a.checked_in_at, '%Y-%m-%d %H:%i:%s') AS checked_in_at,
       a.called_count,
       a.reason,
       a.parent_appointment_id,
       a.patient_id,
       p.full_name AS patient_name,
       DATE_FORMAT(p.dob, '%Y-%m-%d') AS patient_dob,
       p.gender AS patient_gender,
       COALESCE(p.phone, u.phone) AS patient_phone,
       p.identity_card,
       p.allergies,
       p.is_temporary,
       a.doctor_id,
       s.full_name AS doctor_name,
       s.title AS doctor_title,
       d.department_id,
       d.department_name,
       a.room_id,
       r.room_number,
       r.room_name
     FROM appointments a
     JOIN patients p ON p.patient_id = a.patient_id
     LEFT JOIN users u ON u.user_id = p.user_id
     JOIN staff s ON s.staff_id = a.doctor_id
     JOIN departments d ON d.department_id = s.department_id
     JOIN rooms r ON r.room_id = a.room_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY
       CASE
         WHEN a.status = 'LAB_READY' THEN 0
         WHEN a.status = 'CHECKED_IN' THEN 1
         WHEN a.status IN ('BOOKED', 'PENDING') THEN 2
         WHEN a.status = 'IN_PROGRESS' THEN 3
         WHEN a.status = 'WAITING_LAB' THEN 4
         ELSE 5
       END,
       a.priority_level DESC,
       COALESCE(a.appointment_time, '23:59:59') ASC,
       COALESCE(a.checked_in_at, a.created_at) ASC`,
    params,
  );
  return rows;
};

const getNextQueueNumber = async (connection, room_id, date) => {
  const [rows] = await connection.query(
    `SELECT COALESCE(MAX(queue_number), 0) AS max_q
     FROM appointments
     WHERE room_id = ? AND appointment_date = ?
     FOR UPDATE`,
    [room_id, date],
  );
  return Number(rows[0]?.max_q || 0) + 1;
};

// Check-in lịch hẹn trước (Luồng A): chỉ sau check-in mới cấp STT và đẩy vào hàng đợi bác sĩ
const checkInAppointment = async ({
  appointment_id,
  user_id,
  priority_override = null,
  force_late_as_walkin = false,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT a.appointment_id, a.booking_code, a.room_id, a.doctor_id, a.status,
              a.visit_type, a.priority_level,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              TIME_FORMAT(a.appointment_time, '%H:%i:%s') AS appointment_time
       FROM appointments a
       WHERE a.appointment_id = ?
       FOR UPDATE`,
      [appointment_id],
    );
    if (!rows.length) {
      const err = new Error("Không tìm thấy lịch hẹn");
      err.status = 404;
      throw err;
    }

    const apt = rows[0];
    if (!["BOOKED", "PENDING", "NO_SHOW"].includes(apt.status)) {
      const err = new Error(`Lịch hẹn đang ở trạng thái ${apt.status}, không thể check-in`);
      err.status = 409;
      throw err;
    }

    // Kiểm tra độ lệch giờ hẹn (trễ > 15 phút -> đề xuất chuyển sang vãng lai)
    let isLate = false;
    let lateMinutes = 0;
    if (apt.appointment_time) {
      const scheduledAt = new Date(`${apt.appointment_date}T${apt.appointment_time}`);
      const diffMinutes = Math.round((Date.now() - scheduledAt.getTime()) / 60000);
      if (diffMinutes > 15) {
        isLate = true;
        lateMinutes = diffMinutes;
      }
    }

    if (isLate && !force_late_as_walkin) {
      await connection.rollback();
      const err = new Error(
        `Bệnh nhân đến trễ ${lateMinutes} phút (vượt ngưỡng 15 phút). Xác nhận chuyển sang luồng vãng lai để tiếp nhận?`,
      );
      err.status = 409;
      err.code = "LATE_CHECKIN_CONFIRM_WALKIN";
      err.late_minutes = lateMinutes;
      throw err;
    }

    const queueNumber = await getNextQueueNumber(connection, apt.room_id, apt.appointment_date);
    let nextVisitType = apt.visit_type;
    let nextPriority = Number(apt.priority_level ?? 1);

    if (isLate && force_late_as_walkin) {
      nextVisitType = "WALK_IN";
      nextPriority = 0;
    }
    if (priority_override !== null && priority_override !== undefined) {
      // Mức ưu tiên tối đa là 2 (Ưu tiên: cao tuổi/thai phụ/trẻ nhỏ/khuyết tật)
      nextPriority = Math.max(0, Math.min(2, Number(priority_override)));
    }

    await connection.query(
      `UPDATE appointments
       SET status = 'CHECKED_IN',
           visit_type = ?,
           priority_level = ?,
           queue_number = ?,
           checked_in_at = CURRENT_TIMESTAMP
       WHERE appointment_id = ?`,
      [nextVisitType, nextPriority, queueNumber, appointment_id],
    );

    await logAudit(
      {
        userId: user_id,
        action: isLate ? "CHECKIN_LATE_TO_WALKIN" : "CHECKIN_APPOINTMENT",
        entityType: "appointment",
        entityId: appointment_id,
        oldData: { status: apt.status, visit_type: apt.visit_type },
        newData: {
          status: "CHECKED_IN",
          visit_type: nextVisitType,
          queue_number: queueNumber,
          priority_level: nextPriority,
        },
      },
      connection,
    );

    await connection.commit();
    return {
      appointment_id,
      booking_code: apt.booking_code,
      status: "CHECKED_IN",
      visit_type: nextVisitType,
      priority_level: nextPriority,
      queue_number: queueNumber,
      converted_to_walkin: isLate,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Đăng ký khám vãng lai / đối tượng ưu tiên (Luồng B)
const createWalkInAppointment = async ({
  patient_id,
  doctor_id,
  room_id,
  priority_level = 0,
  reason = null,
  appointment_date = todayStr(),
  user_id,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [patients] = await connection.query(
      `SELECT patient_id, full_name FROM patients WHERE patient_id = ? AND merged_into_patient_id IS NULL LIMIT 1`,
      [patient_id],
    );
    if (!patients.length) {
      const err = new Error("Không tìm thấy hồ sơ bệnh nhân");
      err.status = 404;
      throw err;
    }

    await connection.query("SELECT room_id FROM rooms WHERE room_id = ? FOR UPDATE", [room_id]);

    const [shifts] = await connection.query(
      `SELECT ss.staff_shift_id, ss.max_patients, r.max_daily_patients
       FROM staff_shifts ss
       JOIN rooms r ON r.room_id = ss.room_id
       WHERE ss.staff_id = ? AND ss.room_id = ? AND ss.work_date = ?
         AND r.is_active = TRUE
       LIMIT 1`,
      [doctor_id, room_id, appointment_date],
    );

    if (!shifts.length) {
      const err = new Error("Bác sĩ chưa có lịch trực tại phòng này trong ngày đã chọn");
      err.status = 409;
      throw err;
    }

    const finalPriority = Math.max(0, Math.min(2, Number(priority_level || 0)));
    const limit = Number(shifts[0].max_daily_patients || shifts[0].max_patients || 20);
    const [cntRows] = await connection.query(
      `SELECT COUNT(*) AS cnt FROM appointments
       WHERE doctor_id = ? AND room_id = ? AND appointment_date = ?
         AND status NOT IN ('CANCELLED', 'NO_SHOW', 'LEFT_EARLY')`,
      [doctor_id, room_id, appointment_date],
    );
    if (finalPriority < 2 && Number(cntRows[0]?.cnt || 0) >= limit) {
      const err = new Error(
        `Phòng khám đã đủ số lượng bệnh nhân trong ngày (${limit}/${limit}). Vui lòng hướng dẫn đặt lịch ngày khác hoặc chọn phòng khác.`,
      );
      err.status = 409;
      throw err;
    }

    const queueNumber = await getNextQueueNumber(connection, room_id, appointment_date);

    const [result] = await connection.query(
      `INSERT INTO appointments
        (patient_id, doctor_id, room_id, visit_type, priority_level, queue_number,
         checked_in_at, appointment_date, appointment_time, status, reason, booked_by_user_id)
       VALUES (?, ?, ?, 'WALK_IN', ?, ?, CURRENT_TIMESTAMP, ?, ?, 'CHECKED_IN', ?, ?)`,
      [
        patient_id,
        doctor_id,
        room_id,
        finalPriority,
        queueNumber,
        appointment_date,
        nowTimeStr(),
        reason || "Khám vãng lai",
        user_id,
      ],
    );

    const bookingCode = `WLK-${String(result.insertId).padStart(6, "0")}`;
    await connection.query(`UPDATE appointments SET booking_code = ? WHERE appointment_id = ?`, [
      bookingCode,
      result.insertId,
    ]);

    await logAudit(
      {
        userId: user_id,
        action: "REGISTER_WALKIN",
        entityType: "appointment",
        entityId: result.insertId,
        newData: {
          booking_code: bookingCode,
          patient_id,
          doctor_id,
          room_id,
          queue_number: queueNumber,
          priority_level: finalPriority,
        },
      },
      connection,
    );

    await connection.commit();
    return {
      appointment_id: result.insertId,
      booking_code: bookingCode,
      patient_id,
      patient_name: patients[0].full_name,
      doctor_id,
      room_id,
      visit_type: "WALK_IN",
      priority_level: finalPriority,
      queue_number: queueNumber,
      appointment_date,
      status: "CHECKED_IN",
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const updateStatusAtDesk = async ({ appointment_id, status, reason, user_id }) => {
  const [rows] = await db.query(
    `SELECT appointment_id, status FROM appointments WHERE appointment_id = ?`,
    [appointment_id],
  );
  if (!rows.length) {
    const err = new Error("Không tìm thấy lịch hẹn");
    err.status = 404;
    throw err;
  }
  const current = rows[0];
  if (!["BOOKED", "PENDING", "CHECKED_IN"].includes(current.status)) {
    const err = new Error(`Không thể chuyển sang ${status} khi đang ở trạng thái ${current.status}`);
    err.status = 409;
    throw err;
  }

  await db.query(
    `UPDATE appointments
     SET status = ?, cancel_reason = ?, cancelled_by = ?, cancelled_at = CURRENT_TIMESTAMP
     WHERE appointment_id = ?`,
    [status, reason || null, user_id, appointment_id],
  );

  await logAudit({
    userId: user_id,
    action: `DESK_${status}`,
    entityType: "appointment",
    entityId: appointment_id,
    oldData: { status: current.status },
    newData: { status },
    reason,
  });

  return { appointment_id, status };
};

module.exports = {
  searchPatients,
  createWalkInPatient,
  updatePatientAtDesk,
  getTodayClinics,
  getDailyAppointments,
  checkInAppointment,
  createWalkInAppointment,
  updateStatusAtDesk,
};
