const db = require("../config/db.config");

const getPatientScope = (userId, patientId) => {
  const conditions = ["p.user_id = ?", "p.merged_into_patient_id IS NULL"];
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
  phone,
  address,
  identity_card,
  insurance_number,
  allergies,
  medical_history,
  guardian_name,
  guardian_phone,
  guardian_relation,
}) => {
  const [result] = await db.query(
    `INSERT INTO patients
      (user_id, full_name, dob, gender, phone, address, identity_card, insurance_number,
       allergies, medical_history, guardian_name, guardian_phone, guardian_relation)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      user_id,
      full_name,
      dob,
      gender,
      phone ?? null,
      address ?? null,
      identity_card ?? null,
      insurance_number ?? null,
      allergies ?? null,
      medical_history ?? null,
      guardian_name ?? null,
      guardian_phone ?? null,
      guardian_relation ?? null,
    ],
  );

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
            gender, phone, address, identity_card, insurance_number,
            allergies, medical_history, guardian_name, guardian_phone, guardian_relation,
            is_temporary, created_at
     FROM patients
     WHERE patient_id = ?`,
    [result.insertId],
  );

  return rows[0] || null;
};

const updatePatientByUser = async (patientId, userId, data) => {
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
  values.push(patientId, userId);

  const [result] = await db.query(
    `UPDATE patients SET ${fields.join(", ")} WHERE patient_id = ? AND user_id = ?`,
    values,
  );
  if (result.affectedRows === 0) return null;

  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
            gender, phone, address, identity_card, insurance_number,
            allergies, medical_history, guardian_name, guardian_phone, guardian_relation,
            is_temporary, created_at
     FROM patients
     WHERE patient_id = ?`,
    [patientId],
  );
  return rows[0] || null;
};

const getPatientsByUserId = async (user_id) => {
  const [rows] = await db.query(
    `SELECT patient_id, user_id, full_name, DATE_FORMAT(dob, '%Y-%m-%d') AS dob,
            gender, COALESCE(phone, (SELECT u.phone FROM users u WHERE u.user_id = patients.user_id)) AS phone,
            address, identity_card, insurance_number,
            allergies, medical_history, guardian_name, guardian_phone, guardian_relation,
            is_temporary, created_at
     FROM patients
     WHERE user_id = ? AND merged_into_patient_id IS NULL
     ORDER BY created_at DESC, patient_id DESC`,
    [user_id],
  );

  return rows;
};

const getAppointmentsByUserId = async (userId, patientId) => {
  const scope = getPatientScope(userId, patientId);
  const [rows] = await db.query(
    `SELECT a.appointment_id, a.booking_code, a.patient_id, p.full_name AS patient_name,
            p.address AS patient_address,
            DATE_FORMAT(p.dob, '%Y-%m-%d') AS patient_dob,
            p.gender AS patient_gender,
            COALESCE(p.phone, u.phone) AS patient_phone,
            a.doctor_id, s.full_name AS doctor_name, s.title AS doctor_title,
            COALESCE(f.fee_amount, default_fee.fee_amount) AS consultation_fee,
            d.department_id, d.department_name, a.room_id, r.room_name, r.room_number,
            a.visit_type, a.priority_level, a.queue_number,
            a.parent_appointment_id,
            DATE_FORMAT(a.checked_in_at, '%Y-%m-%d %H:%i:%s') AS checked_in_at,
            a.cancel_reason,
            COALESCE(a.reason, mr.patient_notes) AS patient_reason,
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
            s.full_name AS doctor_name, mr.symptoms, mr.preliminary_diagnosis,
            mr.diagnosis_icd10, icd.name_vi AS diagnosis_name,
            mr.secondary_icd10, mr.notes, mr.patient_notes,
            mr.vital_signs, mr.disposition,
            DATE_FORMAT(mr.follow_up_date, '%Y-%m-%d') AS follow_up_date,
            mr.follow_up_note, mr.transfer_destination, mr.transfer_reason,
            mr.is_locked, mr.created_at,
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            TIME_FORMAT(a.appointment_time, '%H:%i') AS appointment_time
     FROM medical_records mr
     JOIN patients p ON p.patient_id = mr.patient_id
     JOIN staff s ON s.staff_id = mr.doctor_id
     JOIN appointments a
       ON a.appointment_id = mr.appointment_id
      AND a.patient_id = mr.patient_id
     LEFT JOIN icd10_codes icd ON icd.code = mr.diagnosis_icd10
     WHERE ${scope.where}
     ORDER BY a.appointment_date DESC, mr.created_at DESC, mr.record_id DESC`,
    scope.values,
  );

  return rows.map((r) => ({
    ...r,
    vital_signs: typeof r.vital_signs === "string" ? JSON.parse(r.vital_signs) : r.vital_signs,
  }));
};

const getLabResultsByUserId = async (userId, patientId) => {
  const scope = getPatientScope(userId, patientId);
  const [rows] = await db.query(
    `SELECT lr.lab_request_id, lr.record_id, lr.patient_id,
            p.full_name AS patient_name, lr.doctor_id,
            doctor.full_name AS doctor_name, lr.test_type,
            lr.priority, lr.preparation_note, lr.reject_reason,
            lr.status AS request_status, lr.created_at AS requested_at,
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            result.result_id, result.result_data,
            result.attachment_url, result.is_critical, result.completed_at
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

module.exports = {
  createPatient,
  updatePatientByUser,
  getPatientsByUserId,
  getAppointmentsByUserId,
  getMedicalRecordsByUserId,
  getLabResultsByUserId,
};
