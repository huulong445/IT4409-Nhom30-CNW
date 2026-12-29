const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config();
require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

if (!process.env.JWT_SECRET) {
  throw new Error("Thiếu JWT_SECRET trong file .env");
}
const app = express();

// Tin tưởng 1 lớp reverse proxy của Railway
app.set("trust proxy", 1);

// Middlewares
app.use(
  cors({
    origin: process.env.CLIENT_URL || "*",
  }),
);

app.use(express.json());

// Import Routes
const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const patientRoutes = require("./routes/patient.routes");
const doctorRoutes = require("./routes/doctor.routes");
const labtechnicianRoutes = require("./routes/labtechnician.routes");
const adminRoutes = require("./routes/admin_routes/admin.routes");
const labServiceRoutes = require("./routes/labService.routes");
const receptionRoutes = require("./routes/reception.routes");
// Mount Routes
app.use("/api/v1/leave-requests", require("./routes/leave.routes"));
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/patients", patientRoutes);
app.use("/api/v1/lab-services", labServiceRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/doctor", doctorRoutes);
app.use("/api/v1/labtechnician", labtechnicianRoutes);
app.use("/api/reception", receptionRoutes);
app.use("/api/v1/reception", receptionRoutes);

// test
app.get("/api/v1/test", (req, res) => {
  res.status(200).json({ status: "OK", message: "Server đang chạy tốt!" });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server đang chạy tại port ${PORT}`);
  });
}

module.exports = app;
