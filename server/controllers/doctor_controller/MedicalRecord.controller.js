const MedicalRecordModel = require('../../models/doctor_model/MedicalRecord.model.js');

const REQUIRED_VITAL_KEYS = [
    "bpSystolic",
    "bpDiastolic",
    "heartRate",
    "temperature",
    "spo2",
    "weight",
    "height",
];

const getMissingVitalSigns = (vitalSigns) => {
    if (!vitalSigns || typeof vitalSigns !== "object" || Array.isArray(vitalSigns)) {
        return REQUIRED_VITAL_KEYS;
    }
    return REQUIRED_VITAL_KEYS.filter((key) => {
        const value = vitalSigns[key];
        return value === null || value === undefined || value === "" ||
            (typeof value !== "number" || !Number.isFinite(value));
    });
};

// POST /api/medical-records
exports.CreateMedicalRecord = async (req, res) => {
    try {
        const {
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
            vital_signs
        } = req.body;
        const effectiveExamNotes = exam_notes ?? notes;

        const missingFields = [];
        if (!Number.isInteger(Number(appointment_id)) || Number(appointment_id) <= 0) {
            missingFields.push("appointment_id");
        }
        if (!Number.isInteger(Number(patient_id)) || Number(patient_id) <= 0) {
            missingFields.push("patient_id");
        }
        if (!Number.isInteger(Number(doctor_id)) || Number(doctor_id) <= 0) {
            missingFields.push("doctor_id");
        }
        if (typeof symptoms !== "string" || !symptoms.trim()) {
            missingFields.push("symptoms");
        }
        if (typeof diagnosis_icd10 !== "string" || !diagnosis_icd10.trim()) {
            missingFields.push("diagnosis_icd10");
        }
        if (typeof preliminary_diagnosis !== "string" || !preliminary_diagnosis.trim()) {
            missingFields.push("preliminary_diagnosis");
        }
        if (typeof effectiveExamNotes !== "string" || !effectiveExamNotes.trim()) {
            missingFields.push("exam_notes");
        }
        if (missingFields.length > 0) {
            return res.status(400).json({
                success: false,
                message: "Thiếu hoặc sai các trường bắt buộc.",
                missing_fields: missingFields,
            });
        }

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
            preliminary_diagnosis,
            diagnosis_icd10,
            exam_notes: effectiveExamNotes,
            diagnosis_details,
            doctor_advice,
            notes: effectiveExamNotes,
            patient_notes,
            vital_signs,
            currentUserId: req.user.user_id,
        });

        return res.status(201).json({
            success: true,
            message: "Tạo bệnh án điện tử thành công",
            record_id: result.insertId
        });
    } catch (error) {
        if (error.code === "VALIDATION_ERROR") {
            return res.status(400).json({ success: false, message: error.message });
        }
        if (error.code === "PATIENT_NOT_FOUND") {
            return res.status(404).json({ success: false, message: error.message });
        }
        if (error.code === "PATIENT_NOT_MATCH_APPOINTMENT") {
            return res.status(404).json({ success: false, message: error.message });
        }
        if (
            error.code === "ER_NO_REFERENCED_ROW_2" ||
            error.code === "ER_NO_REFERENCED_ROW"
        ) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy bệnh nhân hoặc lịch hẹn đã cung cấp.",
            });
        }
        if (error.code === "FORBIDDEN_MEDICAL_RECORD") {
            return res.status(404).json({ success: false, message: error.message });
        }
        if (
            error.code === "MEDICAL_RECORD_ALREADY_EXISTS" ||
            error.code === "ER_DUP_ENTRY"
        ) {
            return res.status(409).json({
                success: false,
                message: "Lịch hẹn này đã có bệnh án. Một lịch hẹn chỉ được gắn với một bệnh án.",
            });
        }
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
        const {
            symptoms,
            preliminary_diagnosis,
            diagnosis_icd10,
            exam_notes,
            diagnosis_details,
            doctor_advice,
            notes,
            patient_notes,
            vital_signs
        } = req.body;
        const effectiveExamNotes = exam_notes ?? notes;
        if (!Number.isInteger(Number(record_id)) || Number(record_id) <= 0) {
            return res.status(400).json({
                success: false,
                message: "record_id không hợp lệ",
                missing_fields: ["record_id"],
            });
        }
        if (
            Object.keys(req.body).length === 0 ||
            (symptoms !== undefined && (typeof symptoms !== "string" || !symptoms.trim())) ||
            (diagnosis_icd10 !== undefined && (typeof diagnosis_icd10 !== "string" || !diagnosis_icd10.trim())) ||
            (preliminary_diagnosis !== undefined && (typeof preliminary_diagnosis !== "string" || !preliminary_diagnosis.trim())) ||
            (exam_notes !== undefined && (typeof exam_notes !== "string" || !exam_notes.trim())) ||
            (notes !== undefined && (typeof notes !== "string" || !notes.trim()))
        ) {
            return res.status(400).json({
                success: false,
                message: "Thiếu hoặc sai các trường bắt buộc.",
                missing_fields: Object.keys(req.body).length === 0
                    ? ["symptoms", "diagnosis_icd10", "notes", "patient_notes", "vital_signs"]
                    : [],
            });
        }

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
            preliminary_diagnosis,
            diagnosis_icd10,
            exam_notes: effectiveExamNotes,
            diagnosis_details,
            doctor_advice,
            notes,
            patient_notes,
            vital_signs,
            currentUserId: req.user.user_id,
        });

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy bệnh án để cập nhật" });
        }

        return res.status(200).json({ success: true, message: "Cập nhật bệnh án thành công" });
    } catch (error) {
        if (error.code === "VALIDATION_ERROR") {
            return res.status(400).json({ success: false, message: error.message });
        }
        if (error.code === "FORBIDDEN_MEDICAL_RECORD") {
            return res.status(404).json({ success: false, message: error.message });
        }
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

exports.visitHistory = async (req, res) => {
    const { appointment_id, record_id } = req.query;
    const valid = value => typeof value === "string" && /^[1-9]\d*$/.test(value)
        && Number.isSafeInteger(Number(value));
    if (!valid(appointment_id) || (record_id !== undefined && !valid(record_id))) {
        return res.status(400).json({ success: false, message: "Mã lượt khám không hợp lệ." });
    }
    try {
        const data = record_id
            ? await MedicalRecordModel.getPrintReportById(record_id, req.user.user_id, appointment_id)
            : await MedicalRecordModel.listEarlierVisits(appointment_id, req.user.user_id);
        if (!data) return res.status(404).json({ success: false, message: "Không tìm thấy lần khám phù hợp." });
        if (record_id) {
            delete data.patient_phone;
            delete data.patient_dob;
        }
        res.set("Cache-Control", "no-store").json({ success: true, data });
    } catch {
        res.status(500).json({ success: false, message: "Không tải được lịch sử khám." });
    }
};
