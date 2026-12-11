const db = require('../../config/db.config.js');

const MedicalRecordModel = {
    create: async ({
        appointment_id,
        patient_id,
        doctor_id,
        symptoms,
        diagnosis_icd10,
        notes,
        patient_notes,
        vital_signs
    }) => {
        const query = `
            INSERT INTO medical_records
                (appointment_id, patient_id, doctor_id, symptoms, diagnosis_icd10, notes, patient_notes, vital_signs)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const [result] = await db.query(query, [
            appointment_id,
            patient_id,
            doctor_id,
            symptoms,
            diagnosis_icd10,
            notes,
            patient_notes ?? null,
            vital_signs == null ? null : JSON.stringify(vital_signs)
        ]);
        return result;
    },

    getById: async (record_id) => {
        const [rows] = await db.query(`SELECT * FROM medical_records WHERE record_id = ?`, [record_id]);
        return rows[0];
    },

    getPrintReportById: async (record_id, user_id) => {
        const [recordRows] = await db.query(
            `SELECT mr.record_id, mr.appointment_id, mr.patient_id, mr.symptoms,
                    mr.diagnosis_icd10, mr.notes, mr.patient_notes, mr.vital_signs,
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
             WHERE mr.record_id = ? AND s.user_id = ?
             LIMIT 1`,
            [record_id, user_id],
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

    update: async (record_id, { symptoms, diagnosis_icd10, notes, patient_notes, vital_signs }) => {
        const fields = ["symptoms = ?", "diagnosis_icd10 = ?", "notes = ?"];
        const values = [symptoms, diagnosis_icd10, notes];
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
        const [result] = await db.query(query, values);
        return result;
    },

    remove: async (record_id) => {
        const [result] = await db.query(`DELETE FROM medical_records WHERE record_id = ?`, [record_id]);
        return result;
    }
};
module.exports = MedicalRecordModel;