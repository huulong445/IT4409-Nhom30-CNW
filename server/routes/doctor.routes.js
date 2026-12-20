const express = require("express");
const router = express.Router();

const labRequestController = require("../controllers/doctor_controller/LabRequest.controller");
const medicalRecordController = require("../controllers/doctor_controller/MedicalRecord.controller");
const prescriptionController = require("../controllers/doctor_controller/Prescription.controller");
const doctorController = require("../controllers/doctor_controller/WaitingPatients.controller");
const shiftChangeController = require("../controllers/ShiftChangeRequest.controller");
const labResultController = require("../controllers/doctor_controller/LabResult.controller");
const doctorMedicineController = require("../controllers/doctor_controller/Medicine.controller");
const invoiceController = require("../controllers/doctor_controller/Invoice.controller");

const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");

router.use(authenticate, authorization(ROLES.DOCTOR));

// 1. Chỉ định CLS
router.post("/lab-requests", labRequestController.CreateLabRequest);
router.get("/lab-requests", labRequestController.GetLabRequests);
router.put("/lab-requests", labRequestController.UpdateLabRequest);
router.delete("/lab-requests", labRequestController.DeleteLabRequest);
router.get("/lab-results", labResultController.GetLabResultById);

// 2. Bệnh án điện tử & phiếu đồng ý thủ thuật
router.post("/medical-records", medicalRecordController.CreateMedicalRecord);
router.get("/medical-records/report", medicalRecordController.GetMedicalRecordPrintReport);
router.get("/medical-records", medicalRecordController.GetMedicalRecordById);
router.get("/medical-records/patient", medicalRecordController.GetMedicalRecordsByPatient);
router.get("/medical-records/patient/name", medicalRecordController.GetMedicalRecordsByName);
router.put("/medical-records", medicalRecordController.UpdateMedicalRecord);
router.delete("/medical-records", medicalRecordController.DeleteMedicalRecord);
router.post("/consent-forms", medicalRecordController.CreateConsentForm);
router.get("/consent-forms", medicalRecordController.GetConsentForms);

// 3. Đơn thuốc & danh mục thuốc
router.post("/prescriptions", prescriptionController.CreatePrescription);
router.get("/prescriptions", prescriptionController.GetPrescriptionByRecord);
router.get("/prescriptions/patient", prescriptionController.GetPrescriptionByRecord);
router.put("/prescriptions", prescriptionController.UpdatePrescription);
router.delete("/prescriptions", prescriptionController.DeletePrescription);
router.get("/medicines", doctorMedicineController.GetMedicines);

// 4. Hàng đợi khám (chỉ các ca đã check-in), gọi bệnh nhân, chuyển trạng thái & hẹn tái khám
router.get("/appointments", doctorController.GetWaitingPatients);
router.put("/appointment/status", doctorController.UpdateAppointmentStatus);
router.post("/appointments/:id/call", doctorController.CallPatient);
router.post("/appointments/:id/follow-up", doctorController.CreateFollowUp);
router.post("/appointments/:appointment_id/invoice", invoiceController.IssueAppointmentInvoice);

// 5. Lịch trực & yêu cầu đổi ca
router.get("/schedules", shiftChangeController.getMySchedules);
router.post("/shift-change-requests", shiftChangeController.createRequest);
router.get("/shift-change-requests", shiftChangeController.listRequests);
router.patch("/shift-change-requests/:id/cancel", shiftChangeController.cancelRequest);

module.exports = router;
