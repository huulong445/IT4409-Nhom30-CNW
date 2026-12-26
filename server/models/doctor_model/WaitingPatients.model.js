const db = require('../../config/db.config.js');

// Các hàm cũ (nếu có)...

const getWaitingPatientsByDoctorAndDate = async (doctor_id, date) => {
    const query = `
        SELECT 
            a.appointment_id, 
            DATE_FORMAT(a.appointment_date, '%Y-%m-%d') AS appointment_date,
            a.appointment_time, 
            a.status,
            a.room_id,
            a.created_at,
            p.patient_id, 
            p.full_name, 
            p.dob, 
            p.gender, 
            p.insurance_number,
            EXISTS (
                SELECT 1
                FROM medical_records mr
                WHERE mr.appointment_id = a.appointment_id
            ) AS has_medical_record
        FROM appointments a
        JOIN patients p ON a.patient_id = p.patient_id
        WHERE a.doctor_id = ? 
          AND a.appointment_date = ?
          AND a.status = 'WAITING'
        ORDER BY a.queue_number ASC, a.created_at ASC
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