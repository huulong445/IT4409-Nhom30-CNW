const express = require("express");
const controller = require("../../controllers/admin_controller/AdminUser.controller");
const { authenticate } = require("../../middlewares/auth.middleware");
const { authorization } = require("../../middlewares/rbac.middleware");
const { ROLES } = require("../../config/roles");
const medicineController = require("../../controllers/admin_controller/AdminMedicine.controller");
const router = express.Router();
const departmentController = require("../../controllers/admin_controller/AdminDepartment.controller");
const staffController = require("../../controllers/admin_controller/AdminStaff.controller");
const scheduleController = require("../../controllers/admin_controller/AdminSchedule.controller");
const statisticsController = require( "../../controllers/admin_controller/AdminStatistics.controller");
const shiftChangeController = require("../../controllers/ShiftChangeRequest.controller");

router.use(authenticate, authorization(ROLES.ADMIN));


//Quan ly nhan vien
router.get("/staff", staffController.getAllStaff);
router.get("/staff/:id", staffController.getStaffById);
router.post("/staff", staffController.createStaff);
router.put("/staff/:id", staffController.updateStaff);
router.delete("/staff/:id", staffController.deleteStaff);

// Quan ly lich lam viec
router.get("/schedules", scheduleController.getAssignments);
router.get("/schedules/shifts", scheduleController.getCatalog);
router.get("/schedules/rooms", scheduleController.getCatalog);
router.get("/schedules/:id", scheduleController.getAssignment);
router.post("/schedules", scheduleController.createAssignment);
router.put("/schedules/:id", scheduleController.updateAssignment);
router.delete("/schedules/:id", scheduleController.deleteAssignment);

//Quan ly phong ban
router.get("/departments", departmentController.getAllDepartments);
router.get("/departments/:id", departmentController.getDepartmentById);
router.post("/departments", departmentController.createDepartment);
router.put("/departments/:id", departmentController.updateDepartment);
router.delete("/departments/:id", departmentController.deleteDepartment);

//Quan ly nguoi dung
router.get("/users", controller.getAllUsers);
router.get("/users/:id", controller.getUserById);
router.post("/users", controller.createUserByAdmin);
router.put("/users/:id", controller.updateUser);
router.patch("/users/:id/status", controller.updateUserStatus);
router.delete("/users/:id", controller.deleteUser);

// Quản lý thuốc
router.get("/medicines", medicineController.getAllMedicines);
router.get("/medicines/:id", medicineController.getMedicineById);
router.post("/medicines", medicineController.createMedicine);
router.put("/medicines/:id", medicineController.updateMedicine);
router.delete("/medicines/:id", medicineController.deleteMedicine);


// ADMIN STATISTICS
router.get("/statistics/overview", statisticsController.getOverview);// Tổng quan thống kê
router.get("/statistics/doctors", statisticsController.getDoctorStatistics);// Số lượt khám theo bác sĩ
router.get("/statistics/staff", statisticsController.getStaffStatistics);// Thống kê nhân viên
router.get("/statistics/low-stock", statisticsController.getLowStock);// Thuốc dưới ngưỡng tồn kho

//Quản lý yêu cầu chỉnh ca
router.get("/shift-change-requests", shiftChangeController.listRequests,);
router.patch("/shift-change-requests/:id/review", shiftChangeController.reviewRequest,);

module.exports = router;
