const db = require("../../config/db.config.js");
const { logAudit } = require("../../utils/auditLog");

const VALID_DISPOSITIONS = [
  "OUTPATIENT",
  "PROCEDURE",
  "ADMIT",
  "TRANSFER",
  "FOLLOW_UP",
  "NO_DISEASE",
];

const parseJsonSafe = (val) => {
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
};

const MedicalRecordModel = {
  VALID_DISPOSITIONS,

  create: async ({
    appointment_id,
    patient_id,
    doctor_id,
    user_id,
    symptoms,
    preliminary_diagnosis,
    diagnosis_icd10,
    secondary_icd10,
    notes,
    patient_notes,
    vital_signs,
    disposition,
    follow_up_date,
    follow_up_note,
    transfer_destination,
    transfer_reason,
    allergies,
    medical_history,
  }) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [apts] = await connection.query(
        `SELECT appointment_id, patient_id, doctor_id FROM appointments
         WHERE appointment_id = ? AND doctor_id = ? LIMIT 1`,
        [appointment_id, doctor_id],
      );
      if (!apts.length) {
        const err = new Error("Lượt khám không tồn tại hoặc không thuộc bác sĩ hiện tại");
        err.status = 403;
        throw err;
      }

      const actualPatientId = apts[0].patient_id;
      const [result] = await connection.query(
        `INSERT INTO medical_records
          (appointment_id, patient_id, doctor_id, symptoms, preliminary_diagnosis,
           diagnosis_icd10, secondary_icd10, notes, patient_notes, vital_signs,
           disposition, follow_up_date, follow_up_note, transfer_destination, transfer_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          appointment_id,
          patient_id || actualPatientId,
          doctor_id,
          symptoms ?? null,
          preliminary_diagnosis ?? null,
          diagnosis_icd10 ?? null,
          secondary_icd10 ?? null,
          notes ?? null,
          patient_notes ?? null,
          vital_signs == null ? null : JSON.stringify(vital_signs),
          disposition ?? null,
          follow_up_date ?? null,
          follow_up_note ?? null,
          transfer_destination ?? null,
          transfer_reason ?? null,
        ],
      );

      if (allergies !== undefined || medical_history !== undefined) {
        const pFields = [];
        const pValues = [];
        if (allergies !== undefined) {
          pFields.push("allergies = ?");
          pValues.push(allergies);
        }
        if (medical_history !== undefined) {
          pFields.push("medical_history = ?");
          pValues.push(medical_history);
        }
        pValues.push(actualPatientId);
        await connection.query(
          `UPDATE patients SET ${pFields.join(", ")} WHERE patient_id = ?`,
          pValues,
        );
      }

      await logAudit(
        {
          userId: user_id,
          action: "CREATE_MEDICAL_RECORD",
          entityType: "medical_record",
          entityId: result.insertId,
          newData: { appointment_id, diagnosis_icd10, disposition },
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

  getById: async (record_id, doctor_id = null) => {
    const [rows] = await db.query(
      `SELECT mr.*,
              DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
              icd.name_vi AS diagnosis_name,
              p.full_name AS patient_name,
              p.allergies, p.medical_history,
              a.status AS appointment_status, a.reason AS appointment_reason
       FROM medical_records mr
       JOIN patients p ON p.patient_id = mr.patient_id
       JOIN appointments a ON a.appointment_id = mr.appointment_id
       LEFT JOIN icd10_codes icd ON icd.code = mr.diagnosis_icd10
       WHERE mr.record_id = ?`,
      [record_id],
    );
    const record = rows[0];
    if (!record) return null;

    if (doctor_id && Number(record.doctor_id) !== Number(doctor_id)) {
      const [rel] = await db.query(
        `SELECT 1 FROM appointments WHERE patient_id = ? AND doctor_id = ? LIMIT 1`,
        [record.patient_id, doctor_id],
      );
      if (!rel.length) {
        const err = new Error("Bạn không có quyền xem bệnh án này");
        err.status = 403;
        throw err;
      }
    }

    record.vital_signs = parseJsonSafe(record.vital_signs);
    return record;
  },

  getPrintReportById: async (record_id, user_id) => {
    const [recordRows] = await db.query(
      `SELECT mr.record_id, mr.appointment_id, mr.patient_id, mr.symptoms,
              mr.preliminary_diagnosis, mr.diagnosis_icd10, icd.name_vi AS diagnosis_name,
              mr.secondary_icd10, mr.notes, mr.patient_notes, mr.vital_signs,
              mr.disposition, DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
              mr.follow_up_note, mr.transfer_destination, mr.transfer_reason,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              p.full_name AS patient_name,
              DATE_FORMAT(p.dob, '%Y-%m-%d') AS patient_dob,
              p.gender AS patient_gender,
              COALESCE(p.phone, u.phone) AS patient_phone,
              p.allergies, p.medical_history,
              s.full_name AS doctor_name, s.title AS doctor_title
       FROM medical_records mr
       JOIN appointments a ON a.appointment_id = mr.appointment_id
       JOIN patients p ON p.patient_id = mr.patient_id
       LEFT JOIN users u ON u.user_id = p.user_id
       JOIN staff s ON s.staff_id = a.doctor_id
       LEFT JOIN icd10_codes icd ON icd.code = mr.diagnosis_icd10
       WHERE mr.record_id = ? AND s.user_id = ?
       LIMIT 1`,
      [record_id, user_id],
    );
    const record = recordRows[0];
    if (!record) return null;

    record.vital_signs = parseJsonSafe(record.vital_signs);

    const [labRequests] = await db.query(
      `SELECT lr.lab_request_id, lr.test_type, lr.priority, lr.status,
              result.result_id, result.result_data, result.attachment_url,
              result.is_critical,
              DATE_FORMAT(result.completed_at, '%Y-%m-%d %H:%i:%s') AS completed_at
       FROM lab_requests lr
       LEFT JOIN lab_results result ON result.lab_request_id = lr.lab_request_id
       WHERE lr.record_id = ? AND lr.status <> 'CANCELLED'
       ORDER BY lr.lab_request_id`,
      [record_id],
    );
    for (const labRequest of labRequests) {
      labRequest.result_data = parseJsonSafe(labRequest.result_data);
    }

    const [prescriptionRows] = await db.query(
      `SELECT prescription.prescription_id, prescription.status, prescription.days_supply,
              DATE_FORMAT(prescription.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
              detail.detail_id, medicine.name AS medicine_name,
              medicine.unit, detail.quantity, detail.dosage, detail.note
       FROM prescriptions prescription
       LEFT JOIN prescription_details detail
         ON detail.prescription_id = prescription.prescription_id
       LEFT JOIN medicine ON medicine.med_id = detail.med_id
       WHERE prescription.record_id = ? AND prescription.status <> 'CANCELLED'
       ORDER BY prescription.prescription_id, detail.detail_id`,
      [record_id],
    );
    const prescriptionMap = new Map();
    for (const row of prescriptionRows) {
      let prescription = prescriptionMap.get(row.prescription_id);
      if (!prescription) {
        prescription = {
          prescription_id: Number(row.prescription_id),
          status: row.status,
          days_supply: row.days_supply,
          created_at: row.created_at,
          details: [],
        };
        prescriptionMap.set(row.prescription_id, prescription);
      }
      if (row.detail_id) {
        prescription.details.push({
          detail_id: Number(row.detail_id),
          medicine_name: row.medicine_name,
          unit: row.unit,
          quantity: Number(row.quantity),
          dosage: row.dosage,
          note: row.note,
        });
      }
    }

    return {
      ...record,
      record_id: Number(record.record_id),
      patient_id: Number(record.patient_id),
      lab_requests: labRequests,
      prescriptions: Array.from(prescriptionMap.values()),
    };
  },

  getByPatientId: async (patient_id, doctor_id = null) => {
    if (doctor_id) {
      const [rel] = await db.query(
        `SELECT 1 FROM appointments WHERE patient_id = ? AND doctor_id = ? LIMIT 1`,
        [patient_id, doctor_id],
      );
      if (!rel.length) {
        const err = new Error("Bạn không có quyền xem lịch sử bệnh án của bệnh nhân này");
        err.status = 403;
        throw err;
      }
    }
    const [rows] = await db.query(
      `SELECT mr.*,
              DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
              icd.name_vi AS diagnosis_name,
              s.full_name AS doctor_name,
              DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
              a.status AS appointment_status,
              p.allergies, p.medical_history
       FROM medical_records mr
       JOIN staff s ON s.staff_id = mr.doctor_id
       JOIN appointments a ON a.appointment_id = mr.appointment_id
       JOIN patients p ON p.patient_id = mr.patient_id
       LEFT JOIN icd10_codes icd ON icd.code = mr.diagnosis_icd10
       WHERE mr.patient_id = ?
       ORDER BY mr.created_at DESC`,
      [patient_id],
    );
    return rows.map((r) => ({ ...r, vital_signs: parseJsonSafe(r.vital_signs) }));
  },

  getByName: async (full_name, doctor_id) => {
    const [rows] = await db.query(
      `SELECT mr.*, p.full_name AS patient_name, icd.name_vi AS diagnosis_name
       FROM medical_records mr
       JOIN patients p ON p.patient_id = mr.patient_id
       LEFT JOIN icd10_codes icd ON icd.code = mr.diagnosis_icd10
       WHERE p.full_name LIKE ?
         AND EXISTS (
           SELECT 1 FROM appointments a
           WHERE a.patient_id = mr.patient_id AND a.doctor_id = ?
         )
       ORDER BY mr.created_at DESC`,
      [`%${full_name}%`, doctor_id],
    );
    return rows.map((r) => ({ ...r, vital_signs: parseJsonSafe(r.vital_signs) }));
  },

  update: async (record_id, doctor_id, user_id, data) => {
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      const [rows] = await connection.query(
        `SELECT * FROM medical_records WHERE record_id = ? FOR UPDATE`,
        [record_id],
      );
      if (!rows.length) {
        const err = new Error("Không tìm thấy bệnh án để cập nhật");
        err.status = 404;
        throw err;
      }

      const current = rows[0];
      if (Number(current.doctor_id) !== Number(doctor_id)) {
        const err = new Error("Chỉ bác sĩ phụ trách lượt khám mới được sửa bệnh án này");
        err.status = 403;
        throw err;
      }
      if (current.is_locked) {
        const err = new Error("Bệnh án đã được khóa sau khi hoàn tất lượt khám (BR11)");
        err.status = 409;
        throw err;
      }

      const fields = [];
      const values = [];
      const updatable = [
        "symptoms",
        "preliminary_diagnosis",
        "diagnosis_icd10",
        "secondary_icd10",
        "notes",
        "patient_notes",
        "disposition",
        "follow_up_date",
        "follow_up_note",
        "transfer_destination",
        "transfer_reason",
      ];

      for (const key of updatable) {
        if (data[key] !== undefined) {
          fields.push(`${key} = ?`);
          values.push(data[key]);
        }
      }
      if (data.vital_signs !== undefined) {
        fields.push("vital_signs = ?");
        values.push(data.vital_signs == null ? null : JSON.stringify(data.vital_signs));
      }

      if (fields.length > 0) {
        values.push(record_id);
        await connection.query(
          `UPDATE medical_records SET ${fields.join(", ")} WHERE record_id = ?`,
          values,
        );
      }

      if (data.allergies !== undefined || data.medical_history !== undefined) {
        const pFields = [];
        const pValues = [];
        if (data.allergies !== undefined) {
          pFields.push("allergies = ?");
          pValues.push(data.allergies);
        }
        if (data.medical_history !== undefined) {
          pFields.push("medical_history = ?");
          pValues.push(data.medical_history);
        }
        pValues.push(current.patient_id);
        await connection.query(
          `UPDATE patients SET ${pFields.join(", ")} WHERE patient_id = ?`,
          pValues,
        );
      }

      await logAudit(
        {
          userId: user_id,
          action: "UPDATE_MEDICAL_RECORD",
          entityType: "medical_record",
          entityId: record_id,
          oldData: {
            symptoms: current.symptoms,
            diagnosis_icd10: current.diagnosis_icd10,
            disposition: current.disposition,
          },
          newData: {
            symptoms: data.symptoms ?? current.symptoms,
            diagnosis_icd10: data.diagnosis_icd10 ?? current.diagnosis_icd10,
            disposition: data.disposition ?? current.disposition,
          },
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

  createConsentForm: async ({ record_id, doctor_id, user_id, procedure_name, signed_by_name, relationship, notes }) => {
    const [rows] = await db.query(
      `SELECT record_id, patient_id, doctor_id FROM medical_records WHERE record_id = ? LIMIT 1`,
      [record_id],
    );
    if (!rows.length || Number(rows[0].doctor_id) !== Number(doctor_id)) {
      const err = new Error("Không tìm thấy bệnh án thuộc bác sĩ hiện tại");
      err.status = 403;
      throw err;
    }
    const [res] = await db.query(
      `INSERT INTO consent_forms (record_id, patient_id, procedure_name, signed_by_name, relationship, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [record_id, rows[0].patient_id, procedure_name, signed_by_name, relationship || "Bản thân", notes || null, user_id],
    );
    await logAudit({
      userId: user_id,
      action: "CREATE_CONSENT_FORM",
      entityType: "consent_form",
      entityId: res.insertId,
      newData: { record_id, procedure_name, signed_by_name, relationship },
    });
    return { consent_id: res.insertId };
  },

  getConsentFormsByRecord: async (record_id) => {
    const [rows] = await db.query(
      `SELECT consent_id, record_id, patient_id, procedure_name, signed_by_name, relationship, notes,
              DATE_FORMAT(signed_at, '%Y-%m-%d %H:%i:%s') AS signed_at
       FROM consent_forms
       WHERE record_id = ?
       ORDER BY consent_id DESC`,
      [record_id],
    );
    return rows;
  },
};

module.exports = MedicalRecordModel;
