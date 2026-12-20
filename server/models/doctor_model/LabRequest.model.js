const db = require("../../config/db.config.js");
const { logAudit } = require("../../utils/auditLog");

const LabRequestModel = {
  create: async ({
    record_id,
    patient_id,
    doctor_id,
    user_id,
    test_type,
    lab_service_id,
    priority = "ROUTINE",
    preparation_note = null,
  }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [mrRows] = await connection.query(
        `SELECT record_id, appointment_id, patient_id, doctor_id, is_locked
         FROM medical_records
         WHERE record_id = ?
         LIMIT 1
         FOR UPDATE`,
        [record_id],
      );
      if (!mrRows.length) {
        const err = new Error("Không tìm thấy bệnh án");
        err.status = 404;
        throw err;
      }
      const mr = mrRows[0];
      if (Number(mr.doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ phụ trách mới được tạo chỉ định CLS cho bệnh án này");
        err.status = 403;
        throw err;
      }
      if (mr.is_locked) {
        const err = new Error("Bệnh án đã khóa, không thể thêm chỉ định mới");
        err.status = 409;
        throw err;
      }

      let serviceName = test_type;
      let serviceId = lab_service_id || null;
      let prepNote = preparation_note;

      if (lab_service_id !== undefined && lab_service_id !== null) {
        const [services] = await connection.query(
          `SELECT name, preparation_note, description
           FROM lab_services
           WHERE lab_service_id = ? AND is_active = TRUE
           LIMIT 1`,
          [lab_service_id],
        );
        if (services.length === 0) {
          const error = new Error("LAB_SERVICE_NOT_FOUND");
          error.code = "LAB_SERVICE_NOT_FOUND";
          throw error;
        }
        serviceName = services[0].name;
        if (!prepNote) prepNote = services[0].preparation_note || services[0].description || null;
      } else if (typeof test_type === "string") {
        const [services] = await connection.query(
          `SELECT lab_service_id, name, preparation_note, description
           FROM lab_services
           WHERE is_active = TRUE AND (code = ? OR name = ?)
           LIMIT 1`,
          [test_type, test_type],
        );
        if (services.length > 0) {
          serviceId = services[0].lab_service_id;
          serviceName = services[0].name;
          if (!prepNote) prepNote = services[0].preparation_note || services[0].description || null;
        }
      }

      const [result] = await connection.query(
        `INSERT INTO lab_requests
          (record_id, patient_id, doctor_id, lab_service_id, test_type, priority, preparation_note, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'REQUESTED')`,
        [
          record_id,
          patient_id || mr.patient_id,
          doctor_id,
          serviceId,
          serviceName,
          priority === "URGENT" ? "URGENT" : "ROUTINE",
          prepNote ? String(prepNote).slice(0, 255) : null,
        ],
      );

      await connection.query(
        `UPDATE appointments
         SET status = 'WAITING_LAB'
         WHERE appointment_id = ? AND status IN ('IN_PROGRESS', 'LAB_READY')`,
        [mr.appointment_id],
      );

      await logAudit(
        {
          userId: user_id,
          action: "CREATE_LAB_REQUEST",
          entityType: "lab_request",
          entityId: result.insertId,
          newData: { record_id, test_type: serviceName, priority },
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

  getByFilters: async ({ record_id, patient_id, doctor_id, status, full_name }) => {
    let query = `
      SELECT
        lr.*,
        ls.name AS lab_service_name,
        ls.unit_price AS lab_service_unit_price,
        mr.appointment_id,
        p.full_name,
        DATE_FORMAT(p.dob, '%Y-%m-%d') AS dob,
        p.gender,
        p.insurance_number,
        s.full_name AS doctor_name,
        DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
        TIME_FORMAT(a.appointment_time, '%H:%i') AS appointment_time,
        a.room_id,
        res.result_id,
        res.is_critical,
        res.completed_at
      FROM lab_requests lr
      LEFT JOIN lab_services ls ON ls.lab_service_id = lr.lab_service_id
      LEFT JOIN lab_results res ON res.lab_request_id = lr.lab_request_id
      JOIN medical_records mr ON lr.record_id = mr.record_id
      JOIN appointments a ON mr.appointment_id = a.appointment_id
      JOIN patients p ON lr.patient_id = p.patient_id
      JOIN staff s ON lr.doctor_id = s.staff_id
      WHERE 1=1
    `;

    const params = [];
    if (record_id) {
      query += ` AND lr.record_id = ?`;
      params.push(record_id);
    }
    if (patient_id) {
      query += ` AND lr.patient_id = ?`;
      params.push(patient_id);
    }
    if (doctor_id) {
      query += ` AND lr.doctor_id = ?`;
      params.push(doctor_id);
    }
    if (status) {
      query += ` AND lr.status = ?`;
      params.push(status);
    }
    if (full_name) {
      query += ` AND p.full_name LIKE ?`;
      params.push(`%${full_name}%`);
    }

    query += ` ORDER BY lr.priority = 'URGENT' DESC, lr.created_at DESC`;
    const [rows] = await db.query(query, params);
    return rows;
  },

  getById: async (lab_request_id) => {
    const [rows] = await db.query(`SELECT * FROM lab_requests WHERE lab_request_id = ?`, [lab_request_id]);
    return rows[0] || null;
  },

  update: async (lab_request_id, doctor_id, user_id, { test_type, priority, preparation_note, status }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query(
        `SELECT * FROM lab_requests WHERE lab_request_id = ? FOR UPDATE`,
        [lab_request_id],
      );
      if (!rows.length) {
        const err = new Error("Không tìm thấy yêu cầu CLS");
        err.status = 404;
        throw err;
      }
      const current = rows[0];
      if (Number(current.doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ chỉ định mới được sửa yêu cầu CLS này");
        err.status = 403;
        throw err;
      }
      if (!["REQUESTED", "SAMPLE_REJECTED"].includes(current.status)) {
        const err = new Error("Chỉ được chỉnh sửa chỉ định khi chưa tiếp nhận xử lý");
        err.status = 409;
        throw err;
      }

      const nextStatus = status === "CANCELLED" ? "CANCELLED" : current.status;
      const fields = [];
      const values = [];
      if (test_type !== undefined) {
        fields.push("test_type = ?");
        values.push(test_type);
      }
      if (priority !== undefined) {
        fields.push("priority = ?");
        values.push(priority === "URGENT" ? "URGENT" : "ROUTINE");
      }
      if (preparation_note !== undefined) {
        fields.push("preparation_note = ?");
        values.push(preparation_note);
      }
      fields.push("status = ?");
      values.push(nextStatus);
      values.push(lab_request_id);

      await connection.query(`UPDATE lab_requests SET ${fields.join(", ")} WHERE lab_request_id = ?`, values);

      await logAudit(
        {
          userId: user_id,
          action: "UPDATE_LAB_REQUEST",
          entityType: "lab_request",
          entityId: lab_request_id,
          oldData: { test_type: current.test_type, status: current.status },
          newData: { test_type: test_type ?? current.test_type, status: nextStatus },
        },
        connection,
      );

      await connection.commit();
      return { affectedRows: 1 };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  cancel: async (lab_request_id, doctor_id, user_id, reason = "Bác sĩ hủy chỉ định") => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query(
        `SELECT lr.*, mr.appointment_id
         FROM lab_requests lr
         JOIN medical_records mr ON mr.record_id = lr.record_id
         WHERE lr.lab_request_id = ?
         FOR UPDATE`,
        [lab_request_id],
      );
      if (!rows.length) {
        const err = new Error("Không tìm thấy yêu cầu CLS để hủy");
        err.status = 404;
        throw err;
      }
      const current = rows[0];
      if (Number(current.doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ chỉ định mới được hủy yêu cầu CLS này");
        err.status = 403;
        throw err;
      }
      if (!["REQUESTED", "SAMPLE_REJECTED"].includes(current.status)) {
        const err = new Error("Không thể hủy chỉ định đã tiếp nhận hoặc đã có kết quả");
        err.status = 409;
        throw err;
      }

      await connection.query(
        `UPDATE lab_requests SET status = 'CANCELLED', reject_reason = ? WHERE lab_request_id = ?`,
        [reason, lab_request_id],
      );

      const [remaining] = await connection.query(
        `SELECT status FROM lab_requests WHERE record_id = ? AND status <> 'CANCELLED'`,
        [current.record_id],
      );
      if (remaining.length === 0) {
        await connection.query(
          `UPDATE appointments SET status = 'IN_PROGRESS' WHERE appointment_id = ? AND status = 'WAITING_LAB'`,
          [current.appointment_id],
        );
      } else if (remaining.every((r) => r.status === "COMPLETED")) {
        await connection.query(
          `UPDATE appointments SET status = 'LAB_READY' WHERE appointment_id = ? AND status = 'WAITING_LAB'`,
          [current.appointment_id],
        );
      }

      await logAudit(
        {
          userId: user_id,
          action: "CANCEL_LAB_REQUEST",
          entityType: "lab_request",
          entityId: lab_request_id,
          oldData: { status: current.status },
          newData: { status: "CANCELLED" },
          reason,
        },
        connection,
      );

      await connection.commit();
      return { affectedRows: 1 };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },
};

module.exports = LabRequestModel;
