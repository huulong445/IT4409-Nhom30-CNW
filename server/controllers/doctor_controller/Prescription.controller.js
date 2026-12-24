const PrescriptionModel = require('../../models/doctor_model/Prescription.model.js');

const validateMedicationDetails = (medicationDetails) => {
    if (!Array.isArray(medicationDetails) || medicationDetails.length === 0) {
        return "Danh sách thuốc không hợp lệ hoặc rỗng";
    }

    for (let index = 0; index < medicationDetails.length; index += 1) {
        const item = medicationDetails[index];
        if (!Number.isInteger(Number(item.med_id)) || Number(item.med_id) <= 0) {
            return `Thuốc thứ ${index + 1}: med_id không hợp lệ`;
        }
        if (!Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0) {
            return `Thuốc thứ ${index + 1}: số lượng phải là số nguyên dương`;
        }
        if (typeof item.dosage !== "string" || !item.dosage.trim()) {
            return `Thuốc thứ ${index + 1}: liều dùng bắt buộc phải được nhập`;
        }
        if (item.unit_price !== undefined &&
            (typeof item.unit_price !== "number" || !Number.isFinite(item.unit_price) || item.unit_price < 0)) {
            return `Thuốc thứ ${index + 1}: đơn giá không hợp lệ`;
        }
        if (typeof item.note !== "string" || !item.note.trim()) {
            return `Thuốc thứ ${index + 1}: ghi chú bắt buộc phải được nhập`;
        }
    }
    return null;
};

// POST /api/prescriptions
// POST /api/prescriptions
exports.CreatePrescription = async (req, res) => {
    try {
        const { record_id, doctor_id, medication_details } = req.body;

        // Kiểm tra dữ liệu đầu vào cơ bản
        if (
            !Number.isInteger(Number(record_id)) ||
            Number(record_id) <= 0 ||
            !Number.isInteger(Number(doctor_id)) ||
            Number(doctor_id) <= 0
        ) {
            return res.status(400).json({ 
                success: false, 
                message: "Thiếu thông tin record_id hoặc doctor_id" 
            });
        }

        if (!Array.isArray(medication_details) || medication_details.length === 0) {
            return res.status(400).json({ 
                success: false, 
                message: "Danh sách thuốc (medication_details) không hợp lệ hoặc rỗng" 
            });
        }

        const medicationError = validateMedicationDetails(medication_details);
        if (medicationError) {
            return res.status(400).json({
                success: false,
                message: medicationError,
            });
        }

        if (Number(doctor_id) !== Number(req.user.staff_id)) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy bệnh án thuộc bác sĩ hiện tại.",
            });
        }

        const result = await PrescriptionModel.create({
            record_id,
            doctor_id,
            medication_details,
            currentUserId: req.user.user_id,
        });

        return res.status(201).json({
            success: true,
            message: "Kê đơn thuốc thành công",
            prescription_id: result.insertId
        });
    } catch (error) {
        if (error.code === "APPOINTMENT_CANCELLED") {
            return res.status(400).json({ success: false, message: error.message });
        }
        if (error.code === "FORBIDDEN_PRESCRIPTION") {
            return res.status(404).json({ success: false, message: error.message });
        }
        if (error.code === "MEDICAL_RECORD_NOT_FOUND") {
            return res.status(404).json({ success: false, message: error.message });
        }
        if (error.code === "ER_NO_REFERENCED_ROW_2" ||
            error.code === "ER_NO_REFERENCED_ROW") {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy record_id hoặc thuốc đã cung cấp.",
            });
        }
        if (error.code === "PRESCRIPTION_ALREADY_EXISTS" || error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                success: false,
                message: "Bệnh án này đã có một đơn thuốc. Một bệnh án chỉ được gắn với một đơn thuốc.",
            });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/prescriptions
exports.GetPrescriptionByRecord = async (req, res) => {
    try {
        const { record_id, patient_id, full_name } = req.query;

        // Kiểm tra xem người dùng có truyền ít nhất 1 trong 2 tham số không
        if (!record_id && !patient_id && !full_name) {
            return res.status(400).json({ 
                success: false, 
                message: "Cần cung cấp record_id hoặc patient_id hoặc full_name để tra cứu" 
            });
        }

        const prescriptions = await PrescriptionModel.getByFilters({ record_id, patient_id, full_name});

        if (!prescriptions || prescriptions.length === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy đơn thuốc" });
        }

        return res.status(200).json({ 
            success: true, 
            count: prescriptions.length, 
            data: prescriptions 
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

// PUT /api/prescriptions/:prescription_id
exports.UpdatePrescription = async (req, res) => {
    try {
        const { prescription_id } = req.query;
        const { medication_details } = req.body;

        if (!Number.isInteger(Number(prescription_id)) || Number(prescription_id) <= 0) {
            return res.status(400).json({
                success: false,
                message: "prescription_id không hợp lệ",
            });
        }
        const medicationError = validateMedicationDetails(medication_details);
        if (medicationError) {
            return res.status(400).json({
                success: false,
                message: medicationError,
            });
        }

        const result = await PrescriptionModel.update(prescription_id, {
            medication_details,
            currentUserId: req.user.user_id,
        });

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy đơn thuốc để cập nhật" });
        }

        return res.status(200).json({ success: true, message: "Cập nhật đơn thuốc thành công" });
    } catch (error) {
        if (error.code === "APPOINTMENT_CANCELLED") {
            return res.status(409).json({ success: false, message: error.message });
        }
        if (error.code === "FORBIDDEN_PRESCRIPTION") {
            return res.status(404).json({ success: false, message: error.message });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

// DELETE /api/prescriptions/:prescription_id
exports.DeletePrescription = async (req, res) => {
    try {
        const { prescription_id } = req.query;
        const result = await PrescriptionModel.remove(prescription_id);

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy đơn thuốc để xóa" });
        }

        return res.status(200).json({ success: true, message: "Xóa đơn thuốc thành công" });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};