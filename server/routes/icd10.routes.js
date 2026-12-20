const express = require("express");
const icd10Controller = require("../controllers/icd10.controller");

const router = express.Router();
router.get("/", icd10Controller.searchIcd10);

module.exports = router;
