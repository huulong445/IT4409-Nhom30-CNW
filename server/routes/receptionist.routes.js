const express = require("express");
const router = express.Router();

const controller = require("../controllers/receptionist.controller");
const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");

router.use(authenticate, authorization(ROLES.RECEPTIONIST, ROLES.ADMIN));

router.get("/patients/search", controller.searchPatients);
router.post("/patients", controller.createWalkInPatient);
router.put("/patients/:id", controller.updatePatientAtDesk);

router.get("/today-clinics", controller.getTodayClinics);
router.get("/appointments", controller.getDailyAppointments);
router.post("/appointments/walk-in", controller.createWalkInAppointment);
router.post("/appointments/:id/check-in", controller.checkInAppointment);
router.patch("/appointments/:id/no-show", controller.markNoShow);
router.patch("/appointments/:id/cancel", controller.cancelAtDesk);

router.get("/schedules", controller.getMySchedules);

module.exports = router;
