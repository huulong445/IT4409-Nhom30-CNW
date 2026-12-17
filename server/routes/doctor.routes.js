const express = require("express");
const router = express.Router();

// Import các controllers
const labRequestController = require("../controllers/doctor_controller/LabRequest.controller");
const medicalRecordController = require("../controllers/doctor_controller/MedicalRecord.controller");
const prescriptionController = require("../controllers/doctor_controller/Prescription.controller");
const doctorController = require("../controllers/doctor_controller/WaitingPatients.controller");
const {
    UpdateAppointmentStatus
} = require("../controllers/doctor_controller/WaitingPatients.controller");

const shiftChangeController = require("../controllers/ShiftChangeRequest.controller");

const labResultController = require("../controllers/doctor_controller/LabResult.controller");
const doctorMedicineController = require("../controllers/doctor_controller/Medicine.controller");
const invoiceController = require("../controllers/doctor_controller/Invoice.controller");
// Middleware xác thực
const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");
router.use(authenticate, authorization(ROLES.DOCTOR));

// ==========================================
// 1. ROUTES CHO LAB REQUESTS (Cận lâm sàng)
// ==========================================
// router.post("/lab-requests", labRequestController.CreateLabRequest);
// router.get("/lab-requests", labRequestController.GetLabRequests);
// router.put("/lab-requests/:lab_request_id", verifyToken, labRequestController.UpdateLabRequest);
// router.delete("/lab-requests/:lab_request_id", verifyToken, labRequestController.DeleteLabRequest);

// // ==========================================
// // 2. ROUTES CHO MEDICAL RECORDS (Bệnh án điện tử)
// // ==========================================
// router.post("/medical-records", verifyToken, medicalRecordController.CreateMedicalRecord);
// router.get("/medical-records/:record_id", verifyToken, medicalRecordController.GetMedicalRecordById);
// router.get("/medical-records/patient/:patient_id", verifyToken, medicalRecordController.GetMedicalRecordsByPatient);
// router.put("/medical-records/:record_id", verifyToken, medicalRecordController.UpdateMedicalRecord);
// router.delete("/medical-records/:record_id", verifyToken, medicalRecordController.DeleteMedicalRecord);

// // ==========================================
// // 3. ROUTES CHO PRESCRIPTIONS (Đơn thuốc)
// // ==========================================
// router.post("/prescriptions", verifyToken, prescriptionController.CreatePrescription);
// router.get("/prescriptions/:record_id", prescriptionController.GetPrescriptionByRecord);
// router.put("/prescriptions/:prescription_id", verifyToken, prescriptionController.UpdatePrescription);
// router.delete("/prescriptions/:prescription_id", verifyToken, prescriptionController.DeletePrescription);

// // ==========================================
// // 4. ROUTES CHO DOCTOR (Bác sĩ - Bệnh nhân chờ khám)
// // ==========================================
// router.get("/appointments", doctorController.GetWaitingPatients);

// ==========================================
// 1. ROUTES CHO LAB REQUESTS (Yêu cầu xét nghiệm)
// ==========================================
router.post("/lab-requests", labRequestController.CreateLabRequest); // OK
router.get("/lab-requests", labRequestController.GetLabRequests); //OK
router.put("/lab-requests", labRequestController.UpdateLabRequest);
router.delete("/lab-requests", labRequestController.DeleteLabRequest);

// ==========================================
// 2. ROUTES CHO MEDICAL RECORDS (Bệnh án điện tử)
// ==========================================
router.post("/medical-records", medicalRecordController.CreateMedicalRecord);
router.get(
  "/medical-records/report",
  medicalRecordController.GetMedicalRecordPrintReport,
);
router.get("/medical-records", medicalRecordController.GetMedicalRecordById);
router.get(
  "/medical-records/patient",
  medicalRecordController.GetMedicalRecordsByPatient,
);
router.get(
  "/medical-records/patient/name",
  medicalRecordController.GetMedicalRecordsByName,
);
router.put("/medical-records", medicalRecordController.UpdateMedicalRecord);
router.delete("/medical-records", medicalRecordController.DeleteMedicalRecord);

// ==========================================
// 3. ROUTES CHO PRESCRIPTIONS (Đơn thuốc)
// ==========================================
router.post("/prescriptions", prescriptionController.CreatePrescription);
router.get("/prescriptions", prescriptionController.GetPrescriptionByRecord);
router.get(
  "/prescriptions/patient",
  prescriptionController.GetPrescriptionByRecord,
);
router.put("/prescriptions", prescriptionController.UpdatePrescription);
router.delete("/prescriptions", prescriptionController.DeletePrescription);

// ==========================================
// 4. ROUTES CHO DOCTOR (Bác sĩ - Bệnh nhân chờ khám)
// ==========================================
router.get("/appointments", doctorController.GetWaitingPatients);
router.put("/appointment/status", UpdateAppointmentStatus);
// GET /api/v1/doctor/lab-results?lab_request_id=12
router.get("/lab-results", labResultController.GetLabResultById);
router.get("/medicines", doctorMedicineController.GetMedicines);
router.post(
  "/appointments/:appointment_id/invoice",
  invoiceController.IssueAppointmentInvoice,
);

//chỉnh ca
router.get("/schedules", shiftChangeController.getMySchedules,);
router.post("/shift-change-requests", shiftChangeController.createRequest,);
router.get("/shift-change-requests", shiftChangeController.listRequests,);
router.patch("/shift-change-requests/:id/cancel", shiftChangeController.cancelRequest,);

module.exports = router;
