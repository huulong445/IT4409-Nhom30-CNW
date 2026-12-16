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