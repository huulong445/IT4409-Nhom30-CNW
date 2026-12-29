const router = require("express").Router();
const { authenticate } = require("../middlewares/auth.middleware");
const leave = require("../models/leave.model");
const schedules = require("../models/ShiftChangeRequest.model");
const staff = ["DOCTOR", "RECEPTIONIST", "LAB_TECH"];

function handle(roles, action, code = 200) {
  return async (req, res) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ success:false, message:"Không có quyền thực hiện." });
    try {
      const data = await action(req);
      res.set("Cache-Control","no-store").status(code).json({ success:true, data: data ?? null });
    } catch (err) {
      const status = [400,403,404,409].includes(err.status) ? err.status : 500;
      if (status === 500) console.error("leave:", err.code);
      res.status(status).json({ success:false, message:status === 500 ? "Không xử lý được đơn nghỉ. Kiểm tra migration và kết nối." : err.message });
    }
  };
}

router.use(authenticate);
router.get("/", handle([...staff,"ADMIN"], req => leave.list(req.user)));
router.get("/schedules", handle(staff, req => schedules.getMySchedules(req.user.user_id)));
router.post("/", handle(staff, req => leave.create(req.user,req.body || {}),201));
router.patch("/:id/cancel", handle(staff, req => leave.cancel(req.user,req.params.id)));
router.patch("/:id/review", handle(["ADMIN"], req => leave.review(req.user,req.params.id,req.body || {})));
module.exports = router;
