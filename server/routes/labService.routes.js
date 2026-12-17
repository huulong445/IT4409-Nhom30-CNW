const express = require("express");
const labServiceController = require("../controllers/labService.controller");

const router = express.Router();

router.get("/", labServiceController.getActiveServices);

module.exports = router;
