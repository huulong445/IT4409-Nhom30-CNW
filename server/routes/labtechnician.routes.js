const express = require("express");
const router = express.Router();

const LabProcessController = require("../controllers/labtechnician_controller/LabProcess.controller");
const { authenticate } = require("../middlewares/auth.middleware");
const { authorization } = require("../middlewares/rbac.middleware");
const { ROLES } = require("../config/roles");

router.use(authenticate, authorization(ROLES.LAB_TECH));

router.get("/lab/requests/today", LabProcessController.GetTodayLabRequests);
router.post("/lab/process", LabProcessController.CreateLabResult);
router.get("/lab/process", LabProcessController.GetLabResult);
router.put("/lab/process", LabProcessController.UpdateLabResult);
router.put("/lab/status", LabProcessController.updateStatusToProcessing);
router.put("/lab/reject", LabProcessController.RejectSample);

module.exports = router;
