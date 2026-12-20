const db = require("../../config/db.config.js");
const { canTransition } = require("../../utils/appointmentStateMachine");
const { logAudit } = require("../../utils/auditLog");

// Chỉ lấy các lượt khám đã qua quầy Tiếp đón check-in (không đưa BOOKED/PENDING chưa check-in vào hàng đợi khám)
const getWaitingPatientsByDoctorAndDate = async (doctor_id, date) => {
  const query = `
    SELECT
      a.appointment_id,
      a.booking_code,
      DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
      TIME_FORMAT(a.appointment_time, '%H:%i') AS appointment_time,
      a.status,
      a.visit_type,
      a.priority_level,
      a.queue_number,
      DATE_FORMAT(a.checked_in_at, '%Y-%m-%d %H:%i:%s') AS checked_in_at,
      a.called_count,
      a.parent_appointment_id,
      a.room_id,
      r.room_name,
      r.room_number,
      a.created_at,
      COALESCE(a.reason, mr.patient_notes) AS reason,
      mr.record_id,
      mr.is_locked AS record_locked,
      mr.diagnosis_icd10,
      mr.disposition,
      p.patient_id,
      p.full_name,
      DATE_FORMAT(p.dob, '%Y-%m-%d') AS dob,
      p.gender,
      COALESCE(p.phone, u.phone) AS phone,
      p.identity_card,
      p.insurance_number,
      p.allergies,
      p.medical_history,
      p.guardian_name,
      p.guardian_phone,
      p.is_temporary,
      COALESCE(lab_stats.total_labs, 0) AS lab_total,
      COALESCE(lab_stats.completed_labs, 0) AS lab_completed,
      COALESCE(lab_stats.critical_labs, 0) AS critical_labs
    FROM appointments a
    JOIN patients p ON a.patient_id = p.patient_id
    LEFT JOIN users u ON u.user_id = p.user_id
    LEFT JOIN rooms r ON r.room_id = a.room_id
    LEFT JOIN medical_records mr ON mr.appointment_id = a.appointment_id
    LEFT JOIN (
      SELECT
        lr.record_id,
        COUNT(*) AS total_labs,
        SUM(CASE WHEN lr.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_labs,
        SUM(CASE WHEN res.is_critical = TRUE THEN 1 ELSE 0 END) AS critical_labs
      FROM lab_requests lr
      LEFT JOIN lab_results res ON res.lab_request_id = lr.lab_request_id
      WHERE lr.status <> 'CANCELLED'
      GROUP BY lr.record_id
    ) lab_stats ON lab_stats.record_id = mr.record_id
    WHERE a.doctor_id = ?
      AND a.appointment_date = ?
      AND a.status NOT IN ('BOOKED', 'PENDING', 'CANCELLED')
    ORDER BY
      CASE
        WHEN a.status = 'IN_PROGRESS' THEN 0
        WHEN a.status = 'LAB_READY' THEN 1
        WHEN a.status = 'CHECKED_IN' THEN 2
        WHEN a.status = 'WAITING_LAB' THEN 3
        ELSE 4
      END,
      a.priority_level DESC,
      COALESCE(a.appointment_time, '23:59:59') ASC,
      COALESCE(a.checked_in_at, a.created_at) ASC
  `;
  const [rows] = await db.query(query, [doctor_id, date]);
  return rows.map((row) => ({
    ...row,
    has_critical_lab: Number(row.critical_labs || 0) > 0,
    lab_total: Number(row.lab_total || 0),
    lab_completed: Number(row.lab_completed || 0),
  }));
};

const updateAppointmentStatus = async ({
  appointment_id,
  doctor_id,
  user_id,
  status,
  reason = null,
  allow_pending_lab = false,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.status, a.reason
       FROM appointments a
       WHERE a.appointment_id = ? AND a.doctor_id = ?
       FOR UPDATE`,
      [appointment_id, doctor_id],
    );

    if (!rows.length) {
      const err = new Error("Không tìm thấy lượt khám hoặc lượt khám không thuộc bác sĩ này");
      err.status = 404;
      throw err;
    }

    const current = rows[0];
    if (!canTransition(current.status, status)) {
      const err = new Error(
        `Không thể chuyển trạng thái từ ${current.status} sang ${status}` +
          (["BOOKED", "PENDING"].includes(current.status)
            ? " (bệnh nhân cần check-in tại quầy Tiếp đón trước)"
            : ""),
      );
      err.status = 409;
      throw err;
    }

    if (status === "IN_PROGRESS") {
      const [existingMr] = await connection.query(
        `SELECT record_id FROM medical_records WHERE appointment_id = ? LIMIT 1`,
        [appointment_id],
      );
      if (existingMr.length === 0) {
        await connection.query(
          `INSERT INTO medical_records (appointment_id, patient_id, doctor_id, patient_notes)
           VALUES (?, ?, ?, ?)`,
          [appointment_id, current.patient_id, doctor_id, current.reason || null],
        );
      }
    }

    if (status === "COMPLETED") {
      const [mrRows] = await connection.query(
        `SELECT record_id, diagnosis_icd10, disposition, notes
         FROM medical_records
         WHERE appointment_id = ?
         LIMIT 1
         FOR UPDATE`,
        [appointment_id],
      );
      if (!mrRows.length) {
        const err = new Error("Chưa tạo bệnh án, không thể hoàn tất lượt khám");
        err.status = 409;
        throw err;
      }
      const mr = mrRows[0];
      if (!mr.diagnosis_icd10 && !mr.notes) {
        const err = new Error("Cần có chẩn đoán (ICD-10) hoặc kết luận lâm sàng trước khi hoàn tất lượt khám");
        err.status = 409;
        throw err;
      }
      if (!mr.disposition) {
        const err = new Error("Cần chọn hướng xử trí trước khi hoàn tất lượt khám");
        err.status = 409;
        throw err;
      }

      if (!allow_pending_lab) {
        const [pendingLabs] = await connection.query(
          `SELECT lab_request_id, test_type, status
           FROM lab_requests
           WHERE record_id = ? AND status IN ('REQUESTED', 'SAMPLE_COLLECTED', 'PROCESSING')`,
          [mr.record_id],
        );
        if (pendingLabs.length > 0) {
          const err = new Error(
            `Còn ${pendingLabs.length} chỉ định cận lâm sàng chưa có kết quả. Hãy chờ kết quả hoặc xác nhận hẹn đọc KQ sau.`,
          );
          err.status = 409;
          err.code = "PENDING_LAB_REQUESTS";
          throw err;
        }
      }

      await connection.query(
        `UPDATE medical_records
         SET is_locked = TRUE, locked_at = CURRENT_TIMESTAMP
         WHERE record_id = ?`,
        [mr.record_id],
      );
    }

    if (status === "LEFT_EARLY") {
      const [mrRows] = await connection.query(
        `SELECT record_id FROM medical_records WHERE appointment_id = ? LIMIT 1`,
        [appointment_id],
      );
      if (mrRows.length) {
        await connection.query(
          `UPDATE lab_requests SET status = 'CANCELLED', reject_reason = 'Bệnh nhân tự ý bỏ về'
           WHERE record_id = ? AND status = 'REQUESTED'`,
          [mrRows[0].record_id],
        );
        await connection.query(
          `UPDATE prescriptions SET status = 'CANCELLED'
           WHERE record_id = ? AND status = 'ACTIVE'`,
          [mrRows[0].record_id],
        );
      }
    }

    await connection.query(
      `UPDATE appointments
       SET status = ?,
           cancel_reason = COALESCE(?, cancel_reason),
           cancelled_by = CASE WHEN ? IN ('CANCELLED', 'LEFT_EARLY', 'NO_SHOW') THEN ? ELSE cancelled_by END,
           cancelled_at = CASE WHEN ? IN ('CANCELLED', 'LEFT_EARLY', 'NO_SHOW') THEN CURRENT_TIMESTAMP ELSE cancelled_at END
       WHERE appointment_id = ? AND doctor_id = ?`,
      [status, reason, status, user_id, status, appointment_id, doctor_id],
    );

    await logAudit(
      {
        userId: user_id,
        action: "UPDATE_APPOINTMENT_STATUS",
        entityType: "appointment",
        entityId: appointment_id,
        oldData: { status: current.status },
        newData: { status },
        reason,
      },
      connection,
    );

    await connection.commit();
    return { appointment_id, previous_status: current.status, status };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const callPatient = async ({ appointment_id, doctor_id, mark_no_show = false, user_id }) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT appointment_id, status, called_count
       FROM appointments
       WHERE appointment_id = ? AND doctor_id = ?
       FOR UPDATE`,
      [appointment_id, doctor_id],
    );
    if (!rows.length) {
      const err = new Error("Không tìm thấy lượt khám");
      err.status = 404;
      throw err;
    }

    const current = rows[0];
    if (current.status !== "CHECKED_IN") {
      const err = new Error("Chỉ gọi tên bệnh nhân đang ở trạng thái đã check-in chờ khám");
      err.status = 409;
      throw err;
    }

    const nextCount = Number(current.called_count || 0) + 1;
    const nextStatus = mark_no_show && nextCount >= 3 ? "NO_SHOW" : current.status;

    await connection.query(
      `UPDATE appointments SET called_count = ?, status = ? WHERE appointment_id = ?`,
      [nextCount, nextStatus, appointment_id],
    );

    await logAudit(
      {
        userId: user_id,
        action: mark_no_show ? "MARK_SKIPPED_TURN" : "CALL_PATIENT",
        entityType: "appointment",
        entityId: appointment_id,
        oldData: { called_count: current.called_count, status: current.status },
        newData: { called_count: nextCount, status: nextStatus },
      },
      connection,
    );

    await connection.commit();
    return { appointment_id, called_count: nextCount, status: nextStatus };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const createFollowUpAppointment = async ({
  parent_appointment_id,
  doctor_id,
  user_id,
  appointment_date,
  appointment_time,
  reason,
}) => {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [parents] = await connection.query(
      `SELECT a.appointment_id, a.patient_id, a.doctor_id, a.room_id
       FROM appointments a
       WHERE a.appointment_id = ? AND a.doctor_id = ?
       LIMIT 1`,
      [parent_appointment_id, doctor_id],
    );
    if (!parents.length) {
      const err = new Error("Không tìm thấy lượt khám gốc thuộc bác sĩ hiện tại");
      err.status = 404;
      throw err;
    }

    const parent = parents[0];
    const [shifts] = await connection.query(
      `SELECT ss.room_id FROM staff_shifts ss
       JOIN shifts sh ON sh.shift_id = ss.shift_id
       WHERE ss.staff_id = ? AND ss.work_date = ?
       ORDER BY sh.start_time ASC LIMIT 1`,
      [doctor_id, appointment_date],
    );
    const targetRoomId = shifts.length ? shifts[0].room_id : parent.room_id;

    const [result] = await connection.query(
      `INSERT INTO appointments
        (patient_id, doctor_id, room_id, visit_type, priority_level,
         appointment_date, appointment_time, status, reason, parent_appointment_id, booked_by_user_id)
       VALUES (?, ?, ?, 'FOLLOW_UP', 1, ?, ?, 'BOOKED', ?, ?, ?)`,
      [
        parent.patient_id,
        doctor_id,
        targetRoomId,
        appointment_date,
        appointment_time || "08:00:00",
        reason || "Tái khám theo hẹn bác sĩ",
        parent_appointment_id,
        user_id,
      ],
    );

    const bookingCode = `APT-${String(result.insertId).padStart(6, "0")}`;
    await connection.query(`UPDATE appointments SET booking_code = ? WHERE appointment_id = ?`, [
      bookingCode,
      result.insertId,
    ]);

    await connection.query(
      `UPDATE medical_records
       SET follow_up_date = ?, follow_up_note = COALESCE(?, follow_up_note)
       WHERE appointment_id = ?`,
      [appointment_date, reason || null, parent_appointment_id],
    );

    await logAudit(
      {
        userId: user_id,
        action: "CREATE_FOLLOW_UP",
        entityType: "appointment",
        entityId: result.insertId,
        newData: {
          parent_appointment_id,
          booking_code: bookingCode,
          appointment_date,
          appointment_time: appointment_time || "08:00:00",
        },
      },
      connection,
    );

    await connection.commit();
    return {
      appointment_id: result.insertId,
      booking_code: bookingCode,
      parent_appointment_id,
      patient_id: parent.patient_id,
      doctor_id,
      room_id: targetRoomId,
      appointment_date,
      appointment_time: (appointment_time || "08:00:00").slice(0, 5),
      visit_type: "FOLLOW_UP",
      status: "BOOKED",
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

module.exports = {
  getWaitingPatientsByDoctorAndDate,
  updateAppointmentStatus,
  callPatient,
  createFollowUpAppointment,
};
