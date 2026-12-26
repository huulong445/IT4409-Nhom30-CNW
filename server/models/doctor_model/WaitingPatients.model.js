const db = require('../../config/db.config.js');

// Các hàm cũ (nếu có)...

const getWaitingPatientsByDoctorAndDate = async (doctor_id, date) => {
    const query = `
        SELECT 
            a.appointment_id, 
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            a.appointment_time, 
            a.status AS raw_status,
            CASE
                WHEN a.status = 'COMPLETED' THEN 'COMPLETED'
                WHEN a.status = 'IN_PROGRESS' AND lab_stats.lab_total > 0
                    AND lab_stats.lab_completed < lab_stats.lab_total
                    THEN 'WAITING_LAB'
                WHEN a.status = 'IN_PROGRESS' AND lab_stats.lab_total > 0
                    AND lab_stats.lab_completed = lab_stats.lab_total
                    THEN 'LAB_READY'
                WHEN a.status = 'IN_PROGRESS' THEN 'IN_PROGRESS'
                WHEN a.status = 'WAITING' THEN 'WAITING'
                ELSE 'PENDING'
            END AS status,
            a.queue_number,
            a.visit_type,
            a.reason,
            u.phone,
            a.room_id,
            a.created_at,
            p.patient_id, 
            p.full_name, 
            p.dob, 
            p.gender, 
            p.insurance_number,
            COALESCE(lab_stats.lab_total, 0) AS lab_total,
            COALESCE(lab_stats.lab_completed, 0) AS lab_completed,
            COALESCE(lab_stats.has_critical_lab, 0) AS has_critical_lab,
            EXISTS (
                SELECT 1
                FROM medical_records mr
                WHERE mr.appointment_id = a.appointment_id
            ) AS has_medical_record,
            mr.record_id
        FROM appointments a
        JOIN patients p ON a.patient_id = p.patient_id
        LEFT JOIN users u ON u.user_id = p.user_id
        LEFT JOIN medical_records mr ON mr.appointment_id = a.appointment_id
        LEFT JOIN (
            SELECT lr.record_id,
                   COUNT(*) AS lab_total,
                   SUM(CASE WHEN lr.status = 'COMPLETED' THEN 1 ELSE 0 END) AS lab_completed,
                   MAX(CASE WHEN result.result_id IS NOT NULL AND result.result_data LIKE '%critical%' THEN 1 ELSE 0 END) AS has_critical_lab
            FROM lab_requests lr
            LEFT JOIN lab_results result ON result.lab_request_id = lr.lab_request_id
            WHERE lr.status <> 'CANCELLED'
            GROUP BY lr.record_id
        ) lab_stats ON lab_stats.record_id = mr.record_id
        WHERE a.doctor_id = ? 
          AND a.appointment_date = ?
          AND a.status <> 'CANCELLED'
        ORDER BY
            CASE WHEN a.queue_number IS NULL THEN 1 ELSE 0 END,
            a.queue_number ASC,
            a.appointment_time ASC,
            a.created_at ASC
    `;
    const [rows] = await db.query(query, [doctor_id, date]);
    return rows;
};

const updateAppointmentStatus = async (appointment_id, doctor_id, status) => {
    const allowedPreviousStatusesByNextStatus = {
        IN_PROGRESS: ["WAITING"],
        COMPLETED: ["IN_PROGRESS"],
        CANCELLED: ["WAITING", "IN_PROGRESS"],
    };
    const allowedPreviousStatuses = allowedPreviousStatusesByNextStatus[status];
    if (!allowedPreviousStatuses) {
        const error = new Error("Không được phép chuyển sang trạng thái này.");
        error.code = "INVALID_STATUS_TRANSITION";
        throw error;
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const [appointments] = await connection.query(
            `SELECT status
             FROM appointments
             WHERE appointment_id = ? AND doctor_id = ?
             FOR UPDATE`,
            [appointment_id, doctor_id],
        );
        if (appointments.length === 0) {
            const error = new Error(
                "Không tìm thấy lịch hẹn hoặc lịch hẹn không thuộc bác sĩ này.",
            );
            error.code = "APPOINTMENT_NOT_FOUND";
            throw error;
        }

        const currentStatus = appointments[0].status;
        if (!allowedPreviousStatuses.includes(currentStatus)) {
            const error = new Error(
                `Không thể chuyển lịch hẹn từ trạng thái ${currentStatus} sang ${status}.`,
            );
            error.code = "INVALID_STATUS_TRANSITION";
            throw error;
        }

        if (status === "CANCELLED") {
            const [records] = await connection.query(
                `SELECT record_id
                 FROM medical_records
                 WHERE appointment_id = ?
                 LIMIT 1`,
                [appointment_id],
            );
            if (records.length > 0) {
                const error = new Error(
                    "Không thể hủy lịch hẹn vì bệnh án đã được lưu.",
                );
                error.code = "APPOINTMENT_HAS_MEDICAL_RECORD";
                throw error;
            }
        }

        const [result] = await connection.query(
            `UPDATE appointments
             SET status = ?
             WHERE appointment_id = ?
               AND doctor_id = ?
               AND status = ?`,
            [status, appointment_id, doctor_id, currentStatus],
        );
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

module.exports = {
    getWaitingPatientsByDoctorAndDate,
    updateAppointmentStatus
};