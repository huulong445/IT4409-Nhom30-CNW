import { getTodayYmd } from "./scheduleCalendar";

import api from "../services/api";

export const LEAVE_TYPES = [
  { value: "ANNUAL", label: "Nghỉ phép năm" },
  { value: "SICK", label: "Nghỉ ốm / Khám bệnh" },
  { value: "PERSONAL", label: "Việc riêng" },
  { value: "BUSINESS", label: "Công tác / Hội thảo" },
];

export const LEAVE_STATUS_META = {
  PENDING: {
    label: "Chờ duyệt",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  APPROVED: {
    label: "Đã duyệt",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  REJECTED: {
    label: "Từ chối",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
  CANCELLED: {
    label: "Đã hủy",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export const getLeaveTypeLabel = (type) =>
  LEAVE_TYPES.find((item) => item.value === type)?.label || type;

export const readLeaveRequests = async () => {
  const { data } = await api.get("/leave-requests");
  return data.data;
};

export const createLeaveRequest = (payload) => {
  const { mode, staff_shift_id, from_date, to_date, reason, leave_type, suggested_replacement } = payload;
  return api.post("/leave-requests", {
    mode, staff_shift_id, from_date, to_date, reason, leave_type, suggested_replacement,
  });
};

export const cancelLeaveRequest = (key) => api.patch(`/leave-requests/${key}/cancel`);
export const reviewLeaveRequest = (key, body) => api.patch(`/leave-requests/${key}/review`, body);

export const doesLeaveCoverDate = (leave, ymd) => {
  if (!leave || !ymd) return false;
  if (leave.mode === "SHIFT") {
    return String(leave.shift_work_date || "").slice(0, 10) === ymd;
  }
  const from = String(leave.from_date || "").slice(0, 10);
  const to = String(leave.to_date || "").slice(0, 10);
  return Boolean(from && to && ymd >= from && ymd <= to);
};

export const getApprovedLeavesForDate = (requests, { userId, staffId, ymd, shiftId }) =>
  requests.filter((item) => {
    if (item.status !== "APPROVED") return false;
    if (shiftId && item.shift_id && Number(shiftId) !== Number(item.shift_id)) return false;
    const sameStaff =
      (staffId != null && item.staff_id != null && Number(item.staff_id) === Number(staffId)) ||
      (userId != null && item.user_id != null && Number(item.user_id) === Number(userId));
    return sameStaff && doesLeaveCoverDate(item, ymd);
  });

export const isShiftPastOrToday = (workDate) => {
  const ymd = String(workDate || "").slice(0, 10);
  return Boolean(ymd) && ymd <= getTodayYmd();
};
