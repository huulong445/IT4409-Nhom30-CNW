const express = require("express");
const patientController = require("../controllers/patient.controller");
const appointmentController = require("../controllers/appointment.controller");
const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");
const paymentController = require("../controllers/payment.controller");
const router = express.Router();
const notificationController = require("../controllers/notification.controller",);

router.get(
  "/",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.getOwnPatients,
);
router.get(
  "/availability",
  authenticate,
  authorization(ROLES.PATIENT, ROLES.RECEPTIONIST),
  appointmentController.getAvailability,
);
router.get(
  "/booking-options",
  authenticate,
  authorization(ROLES.PATIENT),
  appointmentController.getBookingOptions,
);
router.get(
  "/appointments",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.getOwnAppointments,
);
router.get(
  "/medical-records",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.getOwnMedicalRecords,
);
router.get(
  "/lab-results",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.getOwnLabResults,
);
router.get(
  "/prescriptions",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.getOwnPrescriptions,
);
router.post(
  "/",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.createPatient,
);
router.put(
  "/:patient_id",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.updatePatient,
);
router.patch(
  "/:patient_id",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.updatePatient,
);
router.delete(
  "/:patient_id",
  authenticate,
  authorization(ROLES.PATIENT),
  patientController.deletePatient,
);
router.post(
  "/appointments",
  authenticate,
  authorization(ROLES.PATIENT),
  appointmentController.createAppointment,
);
router.patch(
  "/appointments/:appointment_id/cancel",
  authenticate,
  authorization(ROLES.PATIENT),
  appointmentController.cancelAppointment,
);
router.post(
  "/invoices/:id/payments",
  authenticate,
  authorization(ROLES.PATIENT),
  paymentController.createPaymentRequest,
);
router.get(
  "/notifications",
  authenticate,
  authorization(ROLES.PATIENT),
  notificationController.getOwnNotifications,
);

module.exports = router;