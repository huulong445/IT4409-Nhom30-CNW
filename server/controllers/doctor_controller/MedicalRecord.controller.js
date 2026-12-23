const MedicalRecordModel = require('../../models/doctor_model/MedicalRecord.model.js');

// POST /api/medical-records
exports.CreateMedicalRecord = async (req, res) => {
    try {
        const {
            appointment_id,
            patient_id,
            doctor_id,
            symptoms,
            diagnosis_icd10,
            notes,
            patient_notes,
            vital_signs
        } = req.body;

        if (
            (patient_notes !== undefined && patient_notes !== null && typeof patient_notes !== "string") ||
            (vital_signs !== undefined && vital_signs !== null &&
                (typeof vital_signs !== "object" || Array.isArray(vital_signs)))
        ) {
            return res.status(400).json({
                success: false,
                message: "patient_notes phải là chuỗi và vital_signs phải là object JSON",
            });
        }

        const result = await MedicalRecordModel.create({
            appointment_id,
            patient_id,
            doctor_id,
            symptoms,
            diagnosis_icd10,
            notes,
            patient_notes,
            vital_signs
        });

        return res.status(201).json({
            success: true,
            message: "Tạo bệnh án điện tử thành công",
            record_id: result.insertId
        });
    } catch (error) {
        if (error.code === "APPOINTMENT_CLOSED") {
            return res.status(409).json({ success: false, message: error.message });
        }
        if (error.code === "APPOINTMENT_NOT_FOUND") {
            return res.status(404).json({ success: false, message: error.message });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/medical-records/
exports.GetMedicalRecordById = async (req, res) => {
    try {
        const { record_id } = req.query;
        const record = await MedicalRecordModel.getById(record_id);

        if (!record) {
            return res.status(404).json({ success: false, message: "Không tìm thấy bệnh án" });
        }

        return res.status(200).json({ success: true, data: record });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

exports.GetMedicalRecordPrintReport = async (req, res) => {
    const recordId = Number(req.query.record_id);
    if (!Number.isSafeInteger(recordId) || recordId <= 0) {
        return res.status(400).json({
            success: false,
            message: "record_id không hợp lệ",
        });
    }

    try {
        const report = await MedicalRecordModel.getPrintReportById(
            recordId,
            req.user.user_id,
        );
        if (!report) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy bệnh án thuộc bác sĩ hiện tại",
            });
        }
        return res.status(200).json({ success: true, data: report });
    } catch (error) {
        console.error("GetMedicalRecordPrintReport:", error.message);
        return res.status(500).json({
            success: false,
            message: "Lỗi server khi tải kết quả khám để in",
        });
    }
};

// GET /api/medical-records/patient/:patient_id
exports.GetMedicalRecordsByPatient = async (req, res) => {
    try {
        const { patient_id } = req.query;
        const records = await MedicalRecordModel.getByPatientId(patient_id);

        return res.status(200).json({ 
            success: true, 
            count: records.length, 
            data: records 
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/medical-records/patient/
exports.GetMedicalRecordsByName = async (req, res) => {
    try {
        const { full_name } = req.query;
        const records = await MedicalRecordModel.getByName(full_name);

        return res.status(200).json({ 
            success: true, 
            count: records.length, 
            data: records 
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

// PUT /api/medical-records/:record_id
exports.UpdateMedicalRecord = async (req, res) => {
    try {
        const { record_id } = req.query;
        const { symptoms, diagnosis_icd10, notes, patient_notes, vital_signs } = req.body;

        if (
            (patient_notes !== undefined && patient_notes !== null && typeof patient_notes !== "string") ||
            (vital_signs !== undefined && vital_signs !== null &&
                (typeof vital_signs !== "object" || Array.isArray(vital_signs)))
        ) {
            return res.status(400).json({
                success: false,
                message: "patient_notes phải là chuỗi và vital_signs phải là object JSON",
            });
        }

        const result = await MedicalRecordModel.update(record_id, {
            symptoms,
            diagnosis_icd10,
            notes,
            patient_notes,
            vital_signs
        });

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy bệnh án để cập nhật" });
        }

        return res.status(200).json({ success: true, message: "Cập nhật bệnh án thành công" });
    } catch (error) {
        if (error.code === "APPOINTMENT_CLOSED") {
            return res.status(409).json({ success: false, message: error.message });
        }
        if (
            error.code === "APPOINTMENT_NOT_FOUND" ||
            error.code === "MEDICAL_RECORD_NOT_FOUND"
        ) {
            return res.status(404).json({ success: false, message: error.message });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};
