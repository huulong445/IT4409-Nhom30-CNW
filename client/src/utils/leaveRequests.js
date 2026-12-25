import { getTodayYmd } from "./scheduleCalendar";

export const LEAVE_REQUESTS_STORAGE_KEY = "hospital_leave_requests_v1";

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

export const readLeaveRequests = () => {
  try {
    const raw = sessionStorage.getItem(LEAVE_REQUESTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeLeaveRequests = (list) => {
  try {
    sessionStorage.setItem(LEAVE_REQUESTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
  return list;
};

export const createLeaveRequest = (payload) => {
  const current = readLeaveRequests();
  const nextId =
    current.reduce((max, item) => Math.max(max, Number(item.leave_id) || 0), 0) + 1;
  const newItem = {
    leave_id: nextId,
    status: "PENDING",
    admin_note: "",
    replacement_staff_name: "",
    reviewed_by: "",
    reviewed_at: "",
    created_at: new Date().toISOString(),
    ...payload,
  };
  return writeLeaveRequests([newItem, ...current]);
};

export const cancelLeaveRequest = (leaveId) => {
  const current = readLeaveRequests();
  const updated = current.map((item) =>
    Number(item.leave_id) === Number(leaveId) && item.status === "PENDING"
      ? { ...item, status: "CANCELLED" }
      : item
  );
  return writeLeaveRequests(updated);
};

export const reviewLeaveRequest = (
  leaveId,
  { status, admin_note = "", replacement_staff_name = "", reviewed_by = "Admin" }
) => {
  const current = readLeaveRequests();
  const updated = current.map((item) =>
    Number(item.leave_id) === Number(leaveId) && item.status === "PENDING"
      ? {
          ...item,
          status,
          admin_note: admin_note.trim(),
          replacement_staff_name: replacement_staff_name.trim(),
          reviewed_by,
          reviewed_at: new Date().toISOString(),
        }
      : item
  );
  return writeLeaveRequests(updated);
};

export const doesLeaveCoverDate = (leave, ymd) => {
  if (!leave || !ymd) return false;
  if (leave.mode === "SHIFT") {
    return String(leave.shift_work_date || "").slice(0, 10) === ymd;
  }
  const from = String(leave.from_date || "").slice(0, 10);
  const to = String(leave.to_date || "").slice(0, 10);
  return Boolean(from && to && ymd >= from && ymd <= to);
};

export const getApprovedLeavesForDate = (requests, { userId, staffId, ymd }) =>
  requests.filter((item) => {
    if (item.status !== "APPROVED") return false;
    const sameStaff =
      (staffId != null && item.staff_id != null && Number(item.staff_id) === Number(staffId)) ||
      (userId != null && item.user_id != null && Number(item.user_id) === Number(userId));
    return sameStaff && doesLeaveCoverDate(item, ymd);
  });

export const isShiftPastOrToday = (workDate) => {
  const ymd = String(workDate || "").slice(0, 10);
  return Boolean(ymd) && ymd <= getTodayYmd();
};
