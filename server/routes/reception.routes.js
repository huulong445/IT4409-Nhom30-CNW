const express = require("express");
const receptionController = require("../controllers/reception.controller");
const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");

const router = express.Router();

router.use(authenticate, authorization(ROLES.RECEPTIONIST));

router.get("/patients/search", receptionController.searchPatients);
router.post("/patients", receptionController.createPatient);
router.post("/walk-in", receptionController.createWalkIn);
router.post(
  "/appointments/:appointment_id/check-in",
  receptionController.checkInAppointment,
);
router.get("/options", receptionController.getOptions);

module.exports = router;
