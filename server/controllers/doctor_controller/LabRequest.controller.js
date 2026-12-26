const LabRequestModel = require('../../models/doctor_model/LabRequest.model.js');

// POST /api/lab-requests
exports.CreateLabRequest = async (req, res) => {
    try {
        const { record_id, patient_id, doctor_id, test_type, lab_service_id } = req.body;
        const parsedServiceId = lab_service_id === undefined || lab_service_id === null
            ? null
            : Number(lab_service_id);
        if (
            parsedServiceId !== null &&
            (!Number.isSafeInteger(parsedServiceId) || parsedServiceId <= 0)
        ) {
            return res.status(400).json({
                success: false,
                message: "lab_service_id phải là số nguyên dương hợp lệ",
            });
        }
        if (
            parsedServiceId === null &&
            (typeof test_type !== "string" || !test_type.trim())
        ) {
            return res.status(400).json({
                success: false,
                message: "Cần cung cấp lab_service_id hoặc test_type hợp lệ",
            });
        }
        const result = await LabRequestModel.create({
            record_id,
            patient_id,
            doctor_id,
            test_type: typeof test_type === "string" ? test_type.trim() : null,
            lab_service_id: parsedServiceId,
        });

        return res.status(201).json({
            success: true,
            message: "Tạo chỉ định cận lâm sàng thành công",
            lab_request_id: result.insertId
        });
    } catch (error) {
        if (error.code === "LAB_SERVICE_NOT_FOUND") {
            return res.status(404).json({
                success: false,
                message: "Dịch vụ xét nghiệm không tồn tại hoặc đã ngừng hoạt động",
            });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

// GET /api/lab-requests?record_id=... hoặc ?patient_id=...
exports.GetLabRequests = async (req, res) => {
    try {
        const { record_id, patient_id, doctor_id, status, full_name } = req.query;
        
        if (!record_id && !patient_id && !doctor_id && !status && !full_name) {
            return res.status(400).json({ success: false, message: "Cần cung cấp record_id / patient_id/ doctor_id/ status / full_name để tra cứu" });
        }

        const rows = await LabRequestModel.getByFilters({ record_id, patient_id, doctor_id, status,full_name });
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        if (
            error.code === "LAB_REQUEST_COMPLETED" ||
            error.code === "LAB_REQUEST_LOCKED"
        ) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

// PUT /api/lab-requests/:lab_request_id
exports.UpdateLabRequest = async (req, res) => {
    try {
        const { lab_request_id } = req.query;
        const { test_type, status } = req.body;
        
        const result = await LabRequestModel.update(lab_request_id, { test_type, status });

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy yêu cầu CLS" });
        }
        
        return res.status(200).json({ success: true, message: "Cập nhật yêu cầu CLS thành công" });
    } catch (error) {
        if (
            error.code === "LAB_REQUEST_COMPLETED" ||
            error.code === "LAB_REQUEST_LOCKED"
        ) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};

// DELETE /api/lab-requests/:lab_request_id
exports.DeleteLabRequest = async (req, res) => {
    try {
        const { lab_request_id } = req.query;
        const result = await LabRequestModel.remove(lab_request_id);

        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: "Không tìm thấy yêu cầu CLS để xóa" });
        }
        
        return res.status(200).json({ success: true, message: "Xóa yêu cầu CLS thành công" });
    } catch (error) {
        if (
            error.code === "LAB_REQUEST_COMPLETED" ||
            error.code === "LAB_REQUEST_LOCKED"
        ) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        return res.status(500).json({ success: false, message: error.message });
    }
};