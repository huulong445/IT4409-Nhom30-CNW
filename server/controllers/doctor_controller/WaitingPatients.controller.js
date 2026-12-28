const {
    getWaitingPatientsByDoctorAndDate,
    updateAppointmentStatus
} = require("../../models/doctor_model/WaitingPatients.model.js");

exports.GetWaitingPatients = async (req, res) => {
    try {
        res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
        res.set("Pragma", "no-cache");
        res.set("Expires", "0");
        const { date } = req.query;
        const doctor_id = req.user.staff_id;
        const parsedDate =
            typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
                ? new Date(`${date}T00:00:00.000Z`)
                : null;
        
        if (!doctor_id) {
            return res.status(403).json({
                success: false,
                message: "Tài khoản bác sĩ chưa được liên kết với hồ sơ nhân viên",
            });
        }

        if (
            !parsedDate ||
            Number.isNaN(parsedDate.getTime()) ||
            parsedDate.toISOString().slice(0, 10) !== date
        ) {
            return res.status(400).json({ 
                success: false, 
                message: "Vui lòng cung cấp date hợp lệ theo định dạng YYYY-MM-DD",
            });
        }

        const patients = await getWaitingPatientsByDoctorAndDate(doctor_id, date);

        return res.status(200).json({
            success: true,
            data: patients
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};



// Cập nhật trạng thái appointment
exports.UpdateAppointmentStatus = async (req, res) => {
    try {
        const { appointment_id, status } = req.body;
        const doctor_id = req.user.staff_id;

        // Kiểm tra bác sĩ
        if (!doctor_id) {
            return res.status(403).json({
                success: false,
                message: "Tài khoản bác sĩ chưa được liên kết với hồ sơ nhân viên"
            });
        }

        // Kiểm tra appointment_id
        if (!Number.isInteger(Number(appointment_id)) || Number(appointment_id) <= 0) {
            return res.status(400).json({
                success: false,
                message: "appointment_id không hợp lệ"
            });
        }

        // Chỉ cho phép các chuyển trạng thái theo đúng luồng khám.
        const allowedStatuses = [
            "IN_PROGRESS",
            "COMPLETED",
            "CANCELLED"
        ];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Trạng thái đích không hợp lệ."
            });
        }

        const result = await updateAppointmentStatus(
            Number(appointment_id),
            doctor_id,
            status
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy lịch hẹn hoặc lịch hẹn không thuộc bác sĩ này"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Cập nhật trạng thái lịch hẹn thành công"
        });

    } catch (error) {
        if (error.code === "INVALID_STATUS_TRANSITION") {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        if (error.code === "APPOINTMENT_HAS_MEDICAL_RECORD") {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        if (error.code === "APPOINTMENT_NOT_FOUND") {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};