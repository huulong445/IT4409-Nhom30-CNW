const db = require('../../config/db.config.js');

const createPrescriptionError = (code, message) => {
    const error = new Error(message);
    error.code = code;
    return error;
};

const PrescriptionModel = {
    create: async ({ record_id, doctor_id, medication_details, currentUserId }) => {
    // 1. Lấy connection từ pool để thực thi Transaction
    const connection = await db.getConnection();
    
    try {
        await connection.beginTransaction();

        const [records] = await connection.query(
            `SELECT mr.record_id, mr.doctor_id, mr.appointment_id,
                    s.user_id AS owner_user_id,
                    a.status AS appointment_status
             FROM medical_records mr
             JOIN staff s ON s.staff_id = mr.doctor_id
             JOIN appointments a ON a.appointment_id = mr.appointment_id
             WHERE mr.record_id = ?
             FOR UPDATE`,
            [record_id],
        );
        if (records.length === 0) {
            throw createPrescriptionError(
                "MEDICAL_RECORD_NOT_FOUND",
                "Không tìm thấy bệnh án với record_id đã cung cấp.",
            );
        }
        if (Number(records[0].owner_user_id) !== Number(currentUserId)) {
            throw createPrescriptionError(
                "FORBIDDEN_PRESCRIPTION",
                "Không tìm thấy bệnh án thuộc bác sĩ hiện tại.",
            );
        }
        if (Number(doctor_id) !== Number(records[0].doctor_id)) {
            throw createPrescriptionError(
                "FORBIDDEN_PRESCRIPTION",
                "Không tìm thấy bệnh án thuộc bác sĩ hiện tại.",
            );
        }
        if (records[0].appointment_status === "CANCELLED") {
            throw createPrescriptionError(
                "APPOINTMENT_CANCELLED",
                "Không thể kê đơn thuốc cho cuộc hẹn đã bị hủy.",
            );
        }

        const [existingPrescriptions] = await connection.query(
            `SELECT prescription_id FROM prescriptions WHERE record_id = ? FOR UPDATE`,
            [record_id],
        );
        if (existingPrescriptions.length > 0) {
            throw createPrescriptionError(
                "PRESCRIPTION_ALREADY_EXISTS",
                "Bệnh án này đã có một đơn thuốc. Một bệnh án chỉ được gắn với một đơn thuốc.",
            );
        }

        // 2. Thêm mới bản ghi vào bảng prescriptions
        const insertPrescriptionQuery = `
            INSERT INTO prescriptions (record_id, doctor_id)
            VALUES (?, ?)
        `;
        const [prescriptionResult] = await connection.query(insertPrescriptionQuery, [
            record_id, 
            records[0].doctor_id
        ]);

        const prescription_id = prescriptionResult.insertId;

        // 3. Chuẩn bị dữ liệu chèn hàng loạt (Bulk Insert) vào bảng prescription_details
        if (Array.isArray(medication_details) && medication_details.length > 0) {
            const insertDetailsQuery = `
                INSERT INTO prescription_details (prescription_id, med_id, quantity, unit_price, dosage, note)
                VALUES ?
            `;

            // Biến đổi mảng object thành mảng các mảng giá trị [prescription_id, med_id, quantity, unit_price, dosage, note]
            const values = medication_details.map(item => [
                prescription_id,
                item.med_id,
                item.quantity,
                item.unit_price,
                item.dosage.trim(),
                typeof item.note === "string" ? item.note.trim() || null : null
            ]);

            await connection.query(insertDetailsQuery, [values]);
        }

        // 4. Xác nhận lưu toàn bộ dữ liệu vào DB
        await connection.commit();
        
        return { insertId: prescription_id };
    } catch (error) {
        // Hoàn tác nếu xảy ra bất kỳ lỗi nào trong quá trình chèn
        await connection.rollback();
        throw error;
    } finally {
        // Giải phóng connection về lại pool
        connection.release();
    }
},

getByFilters: async ({ record_id, patient_id, full_name }) => {
    let query = `
        SELECT 
            p.*,
            IF(
                COUNT(pd.detail_id) > 0,
                JSON_ARRAYAGG(
                    JSON_OBJECT(
                        'detail_id', pd.detail_id,
                        'med_id', pd.med_id,
                        'med_name', m.name,
                        'quantity', pd.quantity,
                        'unit_price', pd.unit_price,
                        'dosage', pd.dosage,
                        'note', pd.note
                    )
                ),
                JSON_ARRAY()
            ) AS details
        FROM prescriptions p
        LEFT JOIN medical_records mr ON p.record_id = mr.record_id
        LEFT JOIN patients pt ON mr.patient_id = pt.patient_id
        LEFT JOIN prescription_details pd ON p.prescription_id = pd.prescription_id
        LEFT JOIN medicine m ON pd.med_id = m.med_id
        WHERE 1=1
    `;

    const params = [];

    if (record_id) {
        query += ` AND p.record_id = ?`;
        params.push(record_id);
    }

    if (patient_id) {
        query += ` AND mr.patient_id = ?`;
        params.push(patient_id);
    }

    if (full_name) {
        query += ` AND pt.full_name LIKE ?`;
        params.push(`%${full_name}%`);
    }

    query += ` GROUP BY p.prescription_id`;

    const [rows] = await db.query(query, params);

    return rows.map(row => ({
        ...row,
        details: typeof row.details === 'string'
            ? JSON.parse(row.details)
            : row.details
    }));
},

    update: async (prescription_id, { medication_details, currentUserId }) => {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const [prescriptions] = await connection.query(
                `SELECT p.prescription_id, s.user_id AS owner_user_id,
                        a.status AS appointment_status
                 FROM prescriptions p
                 JOIN medical_records mr ON mr.record_id = p.record_id
                 JOIN staff s ON s.staff_id = mr.doctor_id
                 JOIN appointments a ON a.appointment_id = mr.appointment_id
                 WHERE p.prescription_id = ?
                 FOR UPDATE`,
                [prescription_id],
            );
            if (prescriptions.length === 0) {
                await connection.rollback();
                return { affectedRows: 0 };
            }
            if (Number(prescriptions[0].owner_user_id) !== Number(currentUserId)) {
                throw createPrescriptionError(
                    "FORBIDDEN_PRESCRIPTION",
                    "Không tìm thấy đơn thuốc thuộc bác sĩ hiện tại.",
                );
            }
            if (prescriptions[0].appointment_status === "CANCELLED") {
                throw createPrescriptionError(
                    "APPOINTMENT_CANCELLED",
                    "Không thể cập nhật đơn thuốc cho cuộc hẹn đã bị hủy.",
                );
            }

            await connection.query(
                `DELETE FROM prescription_details WHERE prescription_id = ?`,
                [prescription_id],
            );

            const values = medication_details.map((item) => [
                prescription_id,
                item.med_id,
                item.quantity,
                item.unit_price ?? null,
                item.dosage.trim(),
                item.note?.trim() || null,
            ]);
            await connection.query(
                `INSERT INTO prescription_details
                    (prescription_id, med_id, quantity, unit_price, dosage, note)
                 VALUES ?`,
                [values],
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

    remove: async (prescription_id) => {
        const [result] = await db.query(`DELETE FROM prescriptions WHERE prescription_id = ?`, [prescription_id]);
        return result;
    }
};

module.exports = PrescriptionModel;