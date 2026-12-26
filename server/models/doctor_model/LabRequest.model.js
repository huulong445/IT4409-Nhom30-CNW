
const db = require('../../config/db.config.js');

const LabRequestModel = {
    // Bác sĩ tạo chỉ định xét nghiệm
    create: async ({ record_id, patient_id, doctor_id, test_type, lab_service_id }) => {
        let serviceName = test_type;
        let serviceId = lab_service_id || null;
        if (lab_service_id !== undefined && lab_service_id !== null) {
            const [services] = await db.query(
                `SELECT name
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
        } else if (typeof test_type === "string") {
            const [services] = await db.query(
                `SELECT lab_service_id, name
                 FROM lab_services
                 WHERE is_active = TRUE AND (code = ? OR name = ?)
                 LIMIT 1`,
                [test_type, test_type],
            );
            if (services.length > 0) {
                serviceId = services[0].lab_service_id;
                serviceName = services[0].name;
            }
        }

        const [result] = await db.query(
            `INSERT INTO lab_requests
                (record_id, patient_id, doctor_id, lab_service_id, test_type, status)
             VALUES (?, ?, ?, ?, ?, 'REQUESTED')`,
            [record_id, patient_id, doctor_id, serviceId, serviceName],
        );

        return result;
    },

    // Lấy danh sách chỉ định theo bộ lọc
    getByFilters: async ({ record_id, patient_id, doctor_id, status, full_name }) => {
    let query = `
        SELECT 
            lr.*,
            ls.name AS lab_service_name,
            ls.unit_price AS lab_service_unit_price,
            mr.appointment_id,
            p.full_name,
            p.dob,
            p.gender,
            p.insurance_number,
            s.full_name AS doctor_name,
            a.appointment_date,
            a.appointment_time,
            a.room_id
        FROM lab_requests lr
        LEFT JOIN lab_services ls
            ON ls.lab_service_id = lr.lab_service_id
        JOIN medical_records mr 
            ON lr.record_id = mr.record_id
        JOIN appointments a 
            ON mr.appointment_id = a.appointment_id
        JOIN patients p 
            ON lr.patient_id = p.patient_id
        JOIN staff s 
            ON lr.doctor_id = s.staff_id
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

    query += ` ORDER BY lr.created_at DESC`;

    const [rows] = await db.query(query, params);
    return rows;
},
    // Lấy chi tiết một chỉ định xét nghiệm
    getById: async (lab_request_id) => {
        const query = `
            SELECT *
            FROM lab_requests
            WHERE lab_request_id = ?
        `;

        const [rows] = await db.query(query, [lab_request_id]);
        return rows[0] || null;
    },

    // Cập nhật chỉ định xét nghiệm
    update: async (lab_request_id, { test_type, status }) => {
        const [requests] = await db.query(
            `SELECT lr.status,
                    EXISTS (
                        SELECT 1
                        FROM lab_results lr_result
                        WHERE lr_result.lab_request_id = lr.lab_request_id
                    ) AS has_result
             FROM lab_requests lr
             WHERE lr.lab_request_id = ?
             LIMIT 1`,
            [lab_request_id],
        );
        if (requests.length === 0) {
            return { affectedRows: 0 };
        }
        if (
            requests[0].status === "COMPLETED" ||
            Number(requests[0].has_result) === 1
        ) {
            const error = new Error(
                "Chỉ định đã lưu kết quả và không thể thay đổi.",
            );
            error.code = "LAB_REQUEST_COMPLETED";
            throw error;
        }
        if (requests[0].status !== "REQUESTED") {
            const error = new Error(
                "Chỉ được thay đổi chỉ định khi đang ở trạng thái REQUESTED.",
            );
            error.code = "LAB_REQUEST_LOCKED";
            throw error;
        }

        const query = `
            UPDATE lab_requests
            SET test_type = ?
            WHERE lab_request_id = ?
              AND status = 'REQUESTED'
        `;

        const [result] = await db.query(query, [
            test_type,
            lab_request_id
        ]);

        return result;
    },

    // Chuyển trạng thái REQUESTED -> PROCESSING
    processSample: async (lab_request_id) => {
        const query = `
            UPDATE lab_requests
            SET status = 'PROCESSING'
            WHERE lab_request_id = ?
            AND status = 'REQUESTED'
        `;

        const [result] = await db.query(query, [lab_request_id]);
        return result;
    },

    // Xóa chỉ định xét nghiệm
    remove: async (lab_request_id) => {
        const [requests] = await db.query(
            `SELECT lr.status,
                    EXISTS (
                        SELECT 1
                        FROM lab_results lr_result
                        WHERE lr_result.lab_request_id = lr.lab_request_id
                    ) AS has_result
             FROM lab_requests lr
             WHERE lr.lab_request_id = ?
             LIMIT 1`,
            [lab_request_id],
        );
        if (requests.length === 0) {
            return { affectedRows: 0 };
        }
        if (
            requests[0].status === "COMPLETED" ||
            Number(requests[0].has_result) === 1
        ) {
            const error = new Error(
                "Chỉ định đã lưu kết quả và không thể xóa.",
            );
            error.code = "LAB_REQUEST_COMPLETED";
            throw error;
        }
        if (requests[0].status !== "REQUESTED") {
            const error = new Error(
                "Chỉ được xóa chỉ định khi đang ở trạng thái REQUESTED.",
            );
            error.code = "LAB_REQUEST_LOCKED";
            throw error;
        }

        const query = `
            DELETE FROM lab_requests
            WHERE lab_request_id = ?
              AND status = 'REQUESTED'
        `;

        const [result] = await db.query(query, [lab_request_id]);
        return result;
    }
};

module.exports = LabRequestModel;
