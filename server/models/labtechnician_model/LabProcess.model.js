const db = require("../../config/db.config.js");
const { logAudit } = require("../../utils/auditLog");

const LabProcessModel = {
  getRequestsByDate: async (date = null) => {
    const dateFilter =
      date && /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? `lr.created_at >= ? AND lr.created_at < DATE_ADD(?, INTERVAL 1 DAY)`
        : `lr.created_at >= CURRENT_DATE() AND lr.created_at < CURRENT_DATE() + INTERVAL 1 DAY`;
    const params = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [date, date] : [];

    const query = `
      SELECT
        lr.lab_request_id,
        lr.record_id,
        lr.patient_id,
        lr.doctor_id,
        lr.test_type,
        lr.priority,
        lr.preparation_note,
        lr.status,
        lr.reject_reason,
        lr.created_at,
        p.full_name AS patient_name,
        DATE_FORMAT(p.dob, '%Y-%m-%d') AS patient_dob,
        p.gender AS patient_gender,
        p.identity_card AS patient_identity_card,
        p.allergies AS patient_allergies,
        a.booking_code,
        a.queue_number,
        doctor.full_name AS doctor_name,
        result.result_id,
        result.is_critical,
        result.version
      FROM lab_requests lr
      JOIN patients p ON lr.patient_id = p.patient_id
      JOIN staff doctor ON lr.doctor_id = doctor.staff_id
      JOIN medical_records mr ON mr.record_id = lr.record_id
      JOIN appointments a ON a.appointment_id = mr.appointment_id
      LEFT JOIN lab_results result ON lr.lab_request_id = result.lab_request_id
      WHERE ${dateFilter}
      ORDER BY
        CASE WHEN lr.priority = 'URGENT' THEN 0 ELSE 1 END,
        CASE
          WHEN lr.status = 'REQUESTED' THEN 0
          WHEN lr.status = 'PROCESSING' THEN 1
          WHEN lr.status = 'SAMPLE_REJECTED' THEN 2
          WHEN lr.status = 'COMPLETED' THEN 3
          ELSE 4
        END,
        lr.created_at ASC,
        lr.lab_request_id ASC
    `;

    const [rows] = await db.query(query, params);
    return rows;
  },

  create: async ({
    lab_request_id,
    lab_tech_id,
    user_id,
    result_data,
    attachment_url,
    is_critical = false,
  }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [requests] = await connection.query(
        `SELECT lr.lab_request_id, lr.record_id, lr.status, mr.appointment_id
         FROM lab_requests lr
         JOIN medical_records mr ON mr.record_id = lr.record_id
         WHERE lr.lab_request_id = ?
         FOR UPDATE`,
        [lab_request_id],
      );
      if (requests.length === 0) throw new Error("Không tìm thấy chỉ định xét nghiệm");

      const reqRow = requests[0];
      if (!["PROCESSING", "SAMPLE_COLLECTED"].includes(reqRow.status)) {
        throw new Error("Chỉ định phải ở trạng thái PROCESSING mới được nhập kết quả");
      }

      const [existingResults] = await connection.query(
        `SELECT result_id FROM lab_results WHERE lab_request_id = ?`,
        [lab_request_id],
      );
      if (existingResults.length > 0) throw new Error("Chỉ định này đã có kết quả xét nghiệm");

      const criticalFlag = Boolean(is_critical);
      const [result] = await connection.query(
        `INSERT INTO lab_results
          (lab_request_id, lab_tech_id, result_data, attachment_url, is_critical, critical_notified_at, version)
         VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [
          lab_request_id,
          lab_tech_id,
          JSON.stringify(result_data),
          attachment_url || null,
          criticalFlag,
          criticalFlag ? new Date() : null,
        ],
      );

      await connection.query(`UPDATE lab_requests SET status = 'COMPLETED' WHERE lab_request_id = ?`, [
        lab_request_id,
      ]);

      const [pendingOthers] = await connection.query(
        `SELECT lab_request_id FROM lab_requests
         WHERE record_id = ? AND status NOT IN ('COMPLETED', 'CANCELLED') LIMIT 1`,
        [reqRow.record_id],
      );

      if (pendingOthers.length === 0 || criticalFlag) {
        await connection.query(
          `UPDATE appointments
           SET status = CASE WHEN status IN ('WAITING_LAB', 'IN_PROGRESS') THEN 'LAB_READY' ELSE status END,
               priority_level = GREATEST(priority_level, ?)
           WHERE appointment_id = ?`,
          [criticalFlag ? 2 : 1, reqRow.appointment_id],
        );
      }

      await logAudit(
        {
          userId: user_id,
          action: criticalFlag ? "CREATE_CRITICAL_LAB_RESULT" : "CREATE_LAB_RESULT",
          entityType: "lab_result",
          entityId: result.insertId,
          newData: { lab_request_id, is_critical: criticalFlag },
        },
        connection,
      );

      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  getByRequestId: async (lab_request_id) => {
    const [rows] = await db.query(
      `SELECT lr.result_id, lr.lab_request_id, lr.lab_tech_id, lr.result_data,
              lr.attachment_url, lr.is_critical, lr.critical_notified_at,
              lr.version, lr.completed_at, s.full_name AS lab_tech_name
       FROM lab_results lr
       LEFT JOIN staff s ON lr.lab_tech_id = s.staff_id
       WHERE lr.lab_request_id = ?`,
      [lab_request_id],
    );
    return rows[0] || null;
  },

  update: async (result_id, { result_data, attachment_url, is_critical, user_id, reason }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [existingResults] = await connection.query(
        `SELECT * FROM lab_results WHERE result_id = ? FOR UPDATE`,
        [result_id],
      );
      if (existingResults.length === 0) {
        await connection.rollback();
        return null;
      }

      const oldRow = existingResults[0];
      const nextCritical =
        is_critical === undefined ? Boolean(oldRow.is_critical) : Boolean(is_critical);

      const [result] = await connection.query(
        `UPDATE lab_results
         SET result_data = ?,
             attachment_url = ?,
             is_critical = ?,
             critical_notified_at = CASE WHEN ? = TRUE AND critical_notified_at IS NULL THEN CURRENT_TIMESTAMP ELSE critical_notified_at END,
             version = version + 1
         WHERE result_id = ?`,
        [JSON.stringify(result_data), attachment_url || null, nextCritical, nextCritical, result_id],
      );

      await logAudit(
        {
          userId: user_id,
          action: "UPDATE_LAB_RESULT",
          entityType: "lab_result",
          entityId: result_id,
          oldData: { version: oldRow.version, is_critical: oldRow.is_critical },
          newData: { version: Number(oldRow.version || 1) + 1, is_critical: nextCritical },
          reason: reason || "Hiệu chỉnh kết quả CLS",
        },
        connection,
      );

      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  updateStatusToProcessing: async (lab_request_id, user_id) => {
    const [result] = await db.query(
      `UPDATE lab_requests SET status = 'PROCESSING'
       WHERE lab_request_id = ? AND status IN ('REQUESTED', 'SAMPLE_COLLECTED')`,
      [lab_request_id],
    );
    if (result.affectedRows === 0) {
      const [requests] = await db.query(`SELECT status FROM lab_requests WHERE lab_request_id = ?`, [
        lab_request_id,
      ]);
      if (requests.length === 0) throw new Error("Không tìm thấy chỉ định xét nghiệm");
      throw new Error(`Không thể chuyển trạng thái. Trạng thái hiện tại: ${requests[0].status}`);
    }
    await logAudit({
      userId: user_id,
      action: "LAB_ACCEPT_SAMPLE",
      entityType: "lab_request",
      entityId: lab_request_id,
      newData: { status: "PROCESSING" },
    });
    return result;
  },

  rejectSample: async (lab_request_id, reject_reason, user_id) => {
    const [result] = await db.query(
      `UPDATE lab_requests SET status = 'SAMPLE_REJECTED', reject_reason = ?
       WHERE lab_request_id = ? AND status IN ('REQUESTED', 'SAMPLE_COLLECTED', 'PROCESSING')`,
      [reject_reason, lab_request_id],
    );
    if (result.affectedRows === 0) {
      const [requests] = await db.query(`SELECT status FROM lab_requests WHERE lab_request_id = ?`, [
        lab_request_id,
      ]);
      if (requests.length === 0) throw new Error("Không tìm thấy chỉ định xét nghiệm");
      throw new Error(`Không thể từ chối mẫu ở trạng thái ${requests[0].status}`);
    }
    await logAudit({
      userId: user_id,
      action: "LAB_REJECT_SAMPLE",
      entityType: "lab_request",
      entityId: lab_request_id,
      newData: { status: "SAMPLE_REJECTED" },
      reason: reject_reason,
    });
    return result;
  },
};

module.exports = LabProcessModel;
