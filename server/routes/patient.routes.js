const express = require("express");
const patientController = require("../controllers/patient.controller");
const appointmentController = require("../controllers/appointment.controller");
const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");
const paymentController = require("../controllers/payment.controller");

const router = express.Router();
router.use(authenticate, authorization(ROLES.PATIENT));

router.get("/", patientController.getOwnPatients);
router.post("/", patientController.createPatient);
router.put("/:id", patientController.updateOwnPatient);

router.get("/availability", appointmentController.getAvailability);
router.get("/booking-options", appointmentController.getBookingOptions);
router.get("/appointments", patientController.getOwnAppointments);
router.post("/appointments", appointmentController.createAppointment);
router.patch("/appointments/:id/cancel", appointmentController.cancelAppointment);
router.patch("/appointments/:id/reschedule", appointmentController.rescheduleAppointment);

router.get("/medical-records", patientController.getOwnMedicalRecords);
router.get("/lab-results", patientController.getOwnLabResults);
router.post("/invoices/:id/payments", paymentController.createPaymentRequest);

module.exports = router;
