const db = require('../../config/db.config.js');

// Only the treating doctor can use the current encounter to open earlier visits.
const earlierVisit = `a.status = 'COMPLETED' AND mr.patient_id = a.patient_id
    AND EXISTS (
        SELECT 1 FROM appointments cur
        JOIN staff treating ON treating.staff_id = cur.doctor_id
        WHERE cur.appointment_id = ? AND treating.user_id = ?
          AND cur.patient_id = a.patient_id
          AND cur.status IN ('IN_PROGRESS','COMPLETED')
          AND (a.appointment_date, a.appointment_time) <
              (cur.appointment_date, cur.appointment_time)
    )`;

const createMedicalRecordError = (code, message) => {
    const error = new Error(message);
    error.code = code;
    return error;
};

const assertRequiredText = (value, fieldName) => {
    if (typeof value !== "string" || !value.trim()) {
        throw createMedicalRecordError(
            "VALIDATION_ERROR",
            `Thiếu trường bắt buộc: ${fieldName}`,
        );
    }
};

const assertPositiveInteger = (value, fieldName) => {
    if (!Number.isInteger(Number(value)) || Number(value) <= 0) {
        throw createMedicalRecordError(
            "VALIDATION_ERROR",
            `Thiếu hoặc sai trường bắt buộc: ${fieldName}`,
        );
    }
};

const assertRequiredVitalSigns = (vitalSigns) => {
    const requiredKeys = [
        "bpSystolic",
        "bpDiastolic",
        "heartRate",
        "temperature",
        "spo2",
        "weight",
        "height",
    ];
    if (!vitalSigns || typeof vitalSigns !== "object" || Array.isArray(vitalSigns)) {
        throw createMedicalRecordError(
            "VALIDATION_ERROR",
            "Thiếu dấu hiệu sinh tồn bắt buộc.",
        );
    }
    const missingKey = requiredKeys.find((key) => {
        const value = vitalSigns[key];
        return value === null || value === undefined || value === "" ||
            typeof value !== "number" || !Number.isFinite(value);
    });
    if (missingKey) {
        throw createMedicalRecordError(
            "VALIDATION_ERROR",
            `Thiếu dấu hiệu sinh tồn bắt buộc: ${missingKey}`,
        );
    }
};

const assertAppointmentCanSave = async (connection, appointmentId, currentUserId, patientId = null) => {
    const [appointments] = await connection.query(
        `SELECT a.status, a.patient_id, s.staff_id, s.user_id
         FROM appointments a
         LEFT JOIN staff s ON s.staff_id = a.doctor_id
         WHERE a.appointment_id = ?
         FOR UPDATE`,
        [appointmentId],
    );
    const appointment = appointments[0];
    if (!appointment) {
        throw createMedicalRecordError(
            "APPOINTMENT_NOT_FOUND",
            "Không tìm thấy lịch hẹn.",
        );
    }
    if (!appointment.user_id || Number(appointment.user_id) !== Number(currentUserId)) {
        throw createMedicalRecordError(
            "FORBIDDEN_MEDICAL_RECORD",
            "Không tìm thấy lịch hẹn thuộc bác sĩ hiện tại.",
        );
    }
    if (patientId !== null && Number(appointment.patient_id) !== Number(patientId)) {
        throw createMedicalRecordError(
            "PATIENT_NOT_MATCH_APPOINTMENT",
            "Bệnh nhân không thuộc cuộc hẹn đã cung cấp.",
        );
    }
    if (["COMPLETED", "CANCELLED"].includes(appointment.status)) {
        throw createMedicalRecordError(
            "APPOINTMENT_CLOSED",
            "Không thể lưu bệnh án khi lịch hẹn đã hoàn tất hoặc đã bị hủy.",
        );
    }
    return { status: appointment.status, staffId: appointment.staff_id };
};

const markAppointmentInProgress = async (connection, appointmentId, status) => {
    if (status === "PENDING") {
        await connection.query(
            `UPDATE appointments
             SET status = 'IN_PROGRESS'
             WHERE appointment_id = ? AND status = 'PENDING'`,
            [appointmentId],
        );
    }
};

const MedicalRecordModel = {
    create: async ({
        appointment_id,
        patient_id,
        doctor_id,
        symptoms,
        preliminary_diagnosis,
        diagnosis_icd10,
        exam_notes,
        diagnosis_details,
        doctor_advice,
        notes,
        patient_notes,
        vital_signs,
        currentUserId,
    }) => {
        assertPositiveInteger(appointment_id, "appointment_id");
        assertPositiveInteger(patient_id, "patient_id");
        assertPositiveInteger(doctor_id, "doctor_id");
        assertRequiredText(symptoms, "symptoms");
        assertRequiredText(preliminary_diagnosis, "preliminary_diagnosis");
        assertRequiredText(diagnosis_icd10, "diagnosis_icd10");
        assertRequiredText(exam_notes, "exam_notes");
        if (vital_signs !== undefined && vital_signs !== null &&
            (typeof vital_signs !== "object" || Array.isArray(vital_signs))) {
            throw createMedicalRecordError("VALIDATION_ERROR", "vital_signs phải là object JSON");
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [patients] = await connection.query(
                `SELECT patient_id
                 FROM patients
                 WHERE patient_id = ?
                 FOR UPDATE`,
                [patient_id],
            );
            if (patients.length === 0) {
                throw createMedicalRecordError(
                    "PATIENT_NOT_FOUND",
                    "Không tìm thấy bệnh nhân với patient_id đã cung cấp.",
                );
            }

            const appointmentInfo = await assertAppointmentCanSave(
                connection,
                appointment_id,
                currentUserId,
                patient_id,
            );

            const [existingRecords] = await connection.query(
                `SELECT record_id
                 FROM medical_records
                 WHERE appointment_id = ?
                 FOR UPDATE`,
                [appointment_id],
            );
            if (existingRecords.length > 0) {
                throw createMedicalRecordError(
                    "MEDICAL_RECORD_ALREADY_EXISTS",
                    "Lịch hẹn này đã có bệnh án. Một lịch hẹn chỉ được gắn với một bệnh án.",
                );
            }

            const [result] = await connection.query(
                `INSERT INTO medical_records
                    (appointment_id, patient_id, doctor_id, symptoms, preliminary_diagnosis,
                     diagnosis_icd10, exam_notes, diagnosis_details, doctor_advice,
                     notes, patient_notes, vital_signs)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    appointment_id,
                    patient_id,
                    appointmentInfo.staffId,
                    symptoms,
                    preliminary_diagnosis,
                    diagnosis_icd10,
                    exam_notes,
                    diagnosis_details ?? null,
                    doctor_advice ?? null,
                    notes ?? exam_notes,
                    patient_notes ?? null,
                    vital_signs == null ? null : JSON.stringify(vital_signs),
                ],
            );
            await markAppointmentInProgress(
                connection,
                appointment_id,
                appointmentInfo.status,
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

    getById: async (record_id) => {
        const [rows] = await db.query(`SELECT * FROM medical_records WHERE record_id = ?`, [record_id]);
        return rows[0];
    },

    listEarlierVisits: async (appointmentId, userId) => {
        const [rows] = await db.query(
            `SELECT mr.record_id, mr.diagnosis_icd10, s.full_name AS doctor_name,
                    DATE_FORMAT(a.appointment_date, '%d/%m/%Y') AS visit_date
             FROM appointments a
             JOIN medical_records mr ON mr.appointment_id = a.appointment_id
             JOIN staff s ON s.staff_id = a.doctor_id
             WHERE ${earlierVisit}
             ORDER BY a.appointment_date DESC, a.appointment_time DESC`,
            [appointmentId, userId],
        );
        return rows;
    },

    getPrintReportById: async (record_id, user_id, contextId = null) => {
        const [recordRows] = await db.query(
            `SELECT mr.record_id, mr.appointment_id, mr.patient_id, mr.symptoms,
                    mr.diagnosis_icd10, mr.notes, mr.patient_notes, mr.vital_signs,
                    mr.preliminary_diagnosis, mr.exam_notes, mr.diagnosis_details, mr.doctor_advice,
                    r.room_number, d.department_name, TIME_FORMAT(a.appointment_time, '%H:%i') AS visit_time,
                    DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
                    p.full_name AS patient_name,
                    DATE_FORMAT(p.dob, '%Y-%m-%d') AS patient_dob,
                    p.gender AS patient_gender, u.phone AS patient_phone,
                    s.full_name AS doctor_name, s.title AS doctor_title
             FROM medical_records mr
             JOIN appointments a ON a.appointment_id = mr.appointment_id
             JOIN patients p ON p.patient_id = mr.patient_id
             LEFT JOIN users u ON u.user_id = p.user_id
             JOIN staff s ON s.staff_id = a.doctor_id
             LEFT JOIN rooms r ON r.room_id = a.room_id
             LEFT JOIN departments d ON d.department_id = r.department_id
             WHERE mr.record_id = ? AND ${contextId ? earlierVisit : "s.user_id = ?"}
             LIMIT 1`,
            contextId ? [record_id, contextId, user_id] : [record_id, user_id],
        );
        const record = recordRows[0];
        if (!record) return null;

        if (typeof record.vital_signs === "string") {
            record.vital_signs = JSON.parse(record.vital_signs);
        }

        const [labRequests] = await db.query(
            `SELECT lr.lab_request_id, lr.test_type, lr.status,
                    result.result_id, result.result_data, result.attachment_url,
                    DATE_FORMAT(result.completed_at, '%Y-%m-%d %H:%i:%s') AS completed_at
             FROM lab_requests lr
             LEFT JOIN lab_results result ON result.lab_request_id = lr.lab_request_id
             WHERE lr.record_id = ? AND lr.status <> 'CANCELLED'
             ORDER BY lr.lab_request_id`,
            [record_id],
        );
        for (const labRequest of labRequests) {
            if (typeof labRequest.result_data === "string") {
                labRequest.result_data = JSON.parse(labRequest.result_data);
            }
        }

        const [prescriptionRows] = await db.query(
            `SELECT prescription.prescription_id,
                    DATE_FORMAT(prescription.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                    detail.detail_id, medicine.name AS medicine_name,
                    medicine.unit, detail.quantity, detail.dosage, detail.note
             FROM prescriptions prescription
             LEFT JOIN prescription_details detail
               ON detail.prescription_id = prescription.prescription_id
             LEFT JOIN medicine ON medicine.med_id = detail.med_id
             WHERE prescription.record_id = ?
             ORDER BY prescription.prescription_id, detail.detail_id`,
            [record_id],
        );
        const prescriptionMap = new Map();
        for (const row of prescriptionRows) {
            let prescription = prescriptionMap.get(row.prescription_id);
            if (!prescription) {
                prescription = {
                    prescription_id: Number(row.prescription_id),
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

    // Thêm hàm lấy lịch sử bệnh án theo patient_id
    getByPatientId: async (patient_id) => {
        const [rows] = await db.query(
            `SELECT * FROM medical_records WHERE patient_id = ? ORDER BY created_at DESC`, 
            [patient_id]
        );
        return rows;
    },

    getByName: async (full_name) => {
    const [rows] = await db.query(
        `SELECT * FROM medical_records 
         WHERE patient_id IN (
             SELECT patient_id 
             FROM patients 
             WHERE full_name LIKE ?
         )
         ORDER BY created_at DESC`,
        [`%${full_name}%`]
    );
    return rows;
    },

    update: async (record_id, { symptoms, preliminary_diagnosis, diagnosis_icd10, exam_notes, diagnosis_details, doctor_advice, notes, patient_notes, vital_signs, currentUserId }) => {
        assertPositiveInteger(record_id, "record_id");
        if (symptoms !== undefined) assertRequiredText(symptoms, "symptoms");
        if (preliminary_diagnosis !== undefined) assertRequiredText(preliminary_diagnosis, "preliminary_diagnosis");
        if (diagnosis_icd10 !== undefined) assertRequiredText(diagnosis_icd10, "diagnosis_icd10");
        if (exam_notes !== undefined) assertRequiredText(exam_notes, "exam_notes");
        if (notes !== undefined) assertRequiredText(notes, "notes");
        if (patient_notes !== undefined && patient_notes !== null &&
            typeof patient_notes !== "string") {
            throw createMedicalRecordError("VALIDATION_ERROR", "patient_notes phải là chuỗi");
        }
        if (vital_signs !== undefined && vital_signs !== null &&
            (typeof vital_signs !== "object" || Array.isArray(vital_signs))) {
            throw createMedicalRecordError("VALIDATION_ERROR", "vital_signs phải là object JSON");
        }

        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [records] = await connection.query(
                `SELECT mr.appointment_id, mr.doctor_id, s.user_id AS owner_user_id
                 FROM medical_records mr
                 JOIN staff s ON s.staff_id = mr.doctor_id
                 WHERE mr.record_id = ?
                 FOR UPDATE`,
                [record_id],
            );
            if (!records[0]) {
                throw createMedicalRecordError(
                    "MEDICAL_RECORD_NOT_FOUND",
                    "Không tìm thấy bệnh án để cập nhật.",
                );
            }
            if (Number(records[0].owner_user_id) !== Number(currentUserId)) {
                throw createMedicalRecordError(
                    "FORBIDDEN_MEDICAL_RECORD",
                    "Không tìm thấy bệnh án thuộc bác sĩ hiện tại.",
                );
            }
            const appointmentStatus = await assertAppointmentCanSave(
                connection,
                records[0].appointment_id,
                currentUserId,
            );

            const fields = [];
            const values = [];
            if (symptoms !== undefined) {
                fields.push("symptoms = ?");
                values.push(symptoms);
            }
            if (preliminary_diagnosis !== undefined) {
                fields.push("preliminary_diagnosis = ?");
                values.push(preliminary_diagnosis);
            }
            if (diagnosis_icd10 !== undefined) {
                fields.push("diagnosis_icd10 = ?");
                values.push(diagnosis_icd10);
            }
            if (exam_notes !== undefined) {
                fields.push("exam_notes = ?");
                values.push(exam_notes);
                fields.push("notes = ?");
                values.push(exam_notes);
            }
            if (diagnosis_details !== undefined) {
                fields.push("diagnosis_details = ?");
                values.push(diagnosis_details);
            }
            if (doctor_advice !== undefined) {
                fields.push("doctor_advice = ?");
                values.push(doctor_advice);
            }
            if (notes !== undefined) {
                fields.push("notes = ?");
                values.push(notes);
            }
            if (patient_notes !== undefined) {
                fields.push("patient_notes = ?");
                values.push(patient_notes);
            }
            if (vital_signs !== undefined) {
                fields.push("vital_signs = ?");
                values.push(vital_signs == null ? null : JSON.stringify(vital_signs));
            }
            values.push(record_id);
            const query = `UPDATE medical_records SET ${fields.join(", ")} WHERE record_id = ?`;
            const [result] = await connection.query(query, values);
            await markAppointmentInProgress(
                connection,
                records[0].appointment_id,
                appointmentStatus.status,
            );
            await connection.commit();
            return { ...result, affectedRows: result.affectedRows || 1 };
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }
};
module.exports = MedicalRecordModel;