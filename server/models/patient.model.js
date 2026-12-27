const db = require("../config/db.config");

const getPatientScope = (userId, patientId) => {
  const conditions = ["p.user_id = ?"];
  const values = [userId];

  if (patientId !== undefined) {
    conditions.push("p.patient_id = ?");
    values.push(patientId);
  }

  return { where: conditions.join(" AND "), values };
};

const createPatient = async ({
  user_id,
  full_name,
  dob,
  gender,
  address,
  identity_card,
  phone,
}) => {
  const [existing] = await db.query(
    `SELECT patient_id
     FROM patients
     WHERE identity_card = ?
     LIMIT 1`,
    [identity_card],
  );
  if (existing.length > 0) {
    const error = new Error("Hồ sơ bệnh nhân với CCCD này đã tồn tại");
    error.code = "PATIENT_IDENTITY_EXISTS";
    throw error;
  }

  const [result] = await db.query(
    `INSERT INTO patients
      (user_id, full_name, dob, gender, address, identity_card, phone,
       insurance_number)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    [user_id, full_name, dob, gender, address, identity_card, phone],
  );

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, dob, gender, address,
            identity_card, phone, insurance_number, created_at
     FROM patients
     WHERE patient_id = ?`,
    [result.insertId],
  );

  return rows[0] || null;
};

const updatePatientByUserId = async (userId, patientId, patientData) => {
  const [owned] = await db.query(
    `SELECT patient_id
     FROM patients
     WHERE patient_id = ? AND user_id = ?
     LIMIT 1`,
    [patientId, userId],
  );
  if (owned.length === 0) return null;

  const [existing] = await db.query(
    `SELECT patient_id
     FROM patients
     WHERE identity_card = ? AND patient_id <> ?
     LIMIT 1`,
    [patientData.identity_card, patientId],
  );
  if (existing.length > 0) {
    const error = new Error("Hồ sơ bệnh nhân với CCCD này đã tồn tại");
    error.code = "PATIENT_IDENTITY_EXISTS";
    throw error;
  }

  const [result] = await db.query(
    `UPDATE patients
     SET full_name = ?, dob = ?, gender = ?, address = ?, identity_card = ?,
         phone = ?
     WHERE patient_id = ? AND user_id = ?`,
    [
      patientData.full_name,
      patientData.dob,
      patientData.gender,
      patientData.address,
      patientData.identity_card,
      patientData.phone,
      patientId,
      userId,
    ],
  );

  if (result.affectedRows === 0) return null;

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, dob, gender, address,
            identity_card, phone, insurance_number, created_at
     FROM patients
     WHERE patient_id = ? AND user_id = ?`,
    [patientId, userId],
  );

  return rows[0] || null;
};

const deletePatientByUserId = async (userId, patientId) => {
  const [result] = await db.query(
    "DELETE FROM patients WHERE patient_id = ? AND user_id = ?",
    [patientId, userId],
  );

  return result.affectedRows > 0;
};

const getPatientsByUserId = async (user_id) => {
  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, dob, gender, address,
            identity_card, phone, insurance_number, created_at
     FROM patients
     WHERE user_id = ?
     ORDER BY created_at DESC, patient_id DESC`,
    [user_id],
  );

  return rows;
};

const getAppointmentsByUserId = async (userId, patientId) => {
  const scope = getPatientScope(userId, patientId);
  const [rows] = await db.query(
    `SELECT a.appointment_id, a.patient_id, p.full_name AS patient_name,
            p.address AS patient_address,
            DATE_FORMAT(p.dob, '%Y-%m-%d') AS patient_dob,
            p.gender AS patient_gender, u.phone AS patient_phone,
            a.doctor_id, s.full_name AS doctor_name, s.title AS doctor_title,
            COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee,
            d.department_name, a.room_id, r.room_name, r.room_number,
            mr.patient_notes AS patient_reason,
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            TIME_FORMAT(a.appointment_time, '%H:%i') AS appointment_time,
            a.status, a.created_at
     FROM appointments a
     JOIN patients p ON p.patient_id = a.patient_id
     LEFT JOIN users u ON u.user_id = p.user_id
     JOIN staff s ON s.staff_id = a.doctor_id
     LEFT JOIN departments d ON d.department_id = s.department_id
     JOIN rooms r ON r.room_id = a.room_id
     LEFT JOIN consultation_fees f ON f.title = s.title
     LEFT JOIN consultation_fees default_fee ON default_fee.title = 'DEFAULT'
     LEFT JOIN medical_records mr
       ON mr.appointment_id = a.appointment_id
      AND mr.patient_id = a.patient_id
     WHERE ${scope.where}
     ORDER BY a.appointment_date DESC, a.appointment_time DESC, a.appointment_id DESC`,
    scope.values,
  );

  return rows.map((row) => ({
    ...row,
    consultation_fee:
      row.consultation_fee === null ? null : Number(row.consultation_fee),
  }));
};

const getMedicalRecordsByUserId = async (userId, patientId) => {
  const scope = getPatientScope(userId, patientId);
  const [rows] = await db.query(
    `SELECT mr.record_id, mr.appointment_id, mr.patient_id,
            p.full_name AS patient_name, mr.doctor_id,
            s.full_name AS doctor_name, mr.symptoms, mr.diagnosis_icd10,
            mr.notes, mr.patient_notes, mr.created_at,
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            a.appointment_time
     FROM medical_records mr
     JOIN patients p ON p.patient_id = mr.patient_id
     JOIN staff s ON s.staff_id = mr.doctor_id
     JOIN appointments a
       ON a.appointment_id = mr.appointment_id
      AND a.patient_id = mr.patient_id
     WHERE ${scope.where}
     ORDER BY a.appointment_date DESC, mr.created_at DESC, mr.record_id DESC`,
    scope.values,
  );

  return rows;
};

const getLabResultsByUserId = async (userId, patientId) => {
  const scope = getPatientScope(userId, patientId);
  const [rows] = await db.query(
    `SELECT lr.lab_request_id, lr.record_id, lr.patient_id,
            p.full_name AS patient_name, lr.doctor_id,
            doctor.full_name AS doctor_name, lr.test_type,
            lr.status AS request_status, lr.created_at AS requested_at,
            a.appointment_date, result.result_id, result.result_data,
            result.attachment_url, result.completed_at
     FROM lab_requests lr
     JOIN patients p ON p.patient_id = lr.patient_id
     LEFT JOIN staff doctor ON doctor.staff_id = lr.doctor_id
     JOIN medical_records mr
       ON mr.record_id = lr.record_id
      AND mr.patient_id = lr.patient_id
     LEFT JOIN appointments a
       ON a.appointment_id = mr.appointment_id
      AND a.patient_id = mr.patient_id
     LEFT JOIN lab_results result ON result.lab_request_id = lr.lab_request_id
     WHERE ${scope.where}
     ORDER BY lr.created_at DESC, lr.lab_request_id DESC`,
    scope.values,
  );

  return rows;
};

const getPrescriptionsByUserId = async (userId, patientId) => {
  const scope = getPatientScope(userId, patientId);
  const [rows] = await db.query(
    `SELECT prescription.prescription_id, prescription.record_id,
            prescription.doctor_id, prescription.created_at,
            IF(
              COUNT(detail.detail_id) > 0,
              JSON_ARRAYAGG(
                JSON_OBJECT(
                  'detail_id', detail.detail_id,
                  'med_id', detail.med_id,
                  'med_name', medicine.name,
                  'quantity', detail.quantity,
                  'unit_price', detail.unit_price,
                  'dosage', detail.dosage,
                  'note', detail.note
                )
              ),
              JSON_ARRAY()
            ) AS details
     FROM prescriptions prescription
     JOIN medical_records mr ON mr.record_id = prescription.record_id
     JOIN patients p ON p.patient_id = mr.patient_id
     LEFT JOIN prescription_details detail
       ON detail.prescription_id = prescription.prescription_id
     LEFT JOIN medicine ON medicine.med_id = detail.med_id
     WHERE ${scope.where}
     GROUP BY prescription.prescription_id
     ORDER BY prescription.created_at DESC, prescription.prescription_id DESC`,
    scope.values,
  );

  return rows.map((row) => ({
    ...row,
    details:
      typeof row.details === "string"
        ? JSON.parse(row.details)
        : row.details,
  }));
};

module.exports = {
  createPatient,
  updatePatientByUserId,
  deletePatientByUserId,
  getPatientsByUserId,
  getAppointmentsByUserId,
  getMedicalRecordsByUserId,
  getLabResultsByUserId,
  getPrescriptionsByUserId,
};
