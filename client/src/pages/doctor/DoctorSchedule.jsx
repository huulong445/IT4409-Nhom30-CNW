import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Calendar as CalendarIcon,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Clock,
  DoorOpen,
  RefreshCw,
  StickyNote,
  Send,
  Trash2,
  User,
  X,
} from "lucide-react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import api from "../../services/api";
import StaffLeavePanel from "../../components/StaffLeavePanel";
import {
  getApprovedLeavesForDate,
  isShiftPastOrToday,
  readLeaveRequests,
} from "../../utils/leaveRequests";
import {
  addDaysYmd,
  WEEKDAYS_MON_FIRST,
  buildMonthGrid,
  getShiftBadgeStyle,
  getTodayYmd,
  pad2,
} from "../../utils/scheduleCalendar";

const DOCTOR_DAY_NOTES_STORAGE_KEY = "hospital_doctor_schedule_day_notes_v1";

const readDayNotesFromStorage = () => {
  try {
    const raw = localStorage.getItem(DOCTOR_DAY_NOTES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const formatDate = (value) => (value ? String(value).slice(0, 10) : "—");
const formatTime = (value) => (value ? String(value).slice(0, 5) : "");
const getError = (err, fallback) =>
  err.response?.data?.message || err.message || fallback;

const SHIFT_CHANGE_STATUS_META = {
  PENDING: {
    label: "Chờ duyệt",
    badge: "border-amber-200 bg-amber-50 text-amber-800",
  },
  APPROVED: {
    label: "Đã duyệt",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  REJECTED: {
    label: "Đã từ chối",
    badge: "border-rose-200 bg-rose-50 text-rose-800",
  },
  CANCELLED: {
    label: "Đã hủy",
    badge: "border-slate-200 bg-slate-50 text-slate-600",
  },
};

export default function DoctorSchedule() {
  const { user } = useAuth();

  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedShift, setSelectedShift] = useState(null);
  const [dayNotes, setDayNotes] = useState(readDayNotesFromStorage);
  const [noteModal, setNoteModal] = useState(null); // { ymd, text }
  const [leaveRequests, setLeaveRequests] = useState(readLeaveRequests);
  const [leavePrefillShift, setLeavePrefillShift] = useState(null);
  const [shiftChangeRequests, setShiftChangeRequests] = useState([]);
  const [shiftChangeLoading, setShiftChangeLoading] = useState(false);
  const [shiftChangeListOpen, setShiftChangeListOpen] = useState(false);
  const [shiftChangeStatusFilter, setShiftChangeStatusFilter] = useState("ALL");
  const [shiftChangeModal, setShiftChangeModal] = useState(null);
  const [shiftChangeBusy, setShiftChangeBusy] = useState(false);
  const [shiftChangeFormError, setShiftChangeFormError] = useState("");

  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex0: now.getMonth() };
  });

  const todayYmd = useMemo(() => getTodayYmd(), []);

  const loadSchedules = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/doctor/schedules");
      if (!res.data?.success || !Array.isArray(res.data?.data)) {
        throw new Error(res.data?.message || "Dữ liệu lịch trực không hợp lệ.");
      }
      setSchedules(res.data.data);
    } catch (err) {
      setSchedules([]);
      setError(getError(err, "Không thể tải lịch trực phòng khám."));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadShiftChangeRequests = useCallback(async () => {
    setShiftChangeLoading(true);
    try {
      const res = await api.get("/doctor/shift-change-requests", {
        params: { page: 1, limit: 100 },
      });
      if (!res.data?.success || !Array.isArray(res.data?.data)) {
        throw new Error(res.data?.message || "Dữ liệu yêu cầu đổi ca không hợp lệ.");
      }
      setShiftChangeRequests(res.data.data);
    } catch (err) {
      setShiftChangeRequests([]);
      setError(getError(err, "Không thể tải yêu cầu đổi ca."));
    } finally {
      setShiftChangeLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "PARACLINICAL" || user?.role === "LAB_TECH") return;
    const timer = setTimeout(() => {
      loadSchedules();
      loadShiftChangeRequests();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSchedules, loadShiftChangeRequests, user?.role]);

  const monthCells = useMemo(
    () => buildMonthGrid(currentMonth.year, currentMonth.monthIndex0),
    [currentMonth.year, currentMonth.monthIndex0]
  );

  const monthPrefix = `${currentMonth.year}-${pad2(currentMonth.monthIndex0 + 1)}`;

  const schedulesByDate = useMemo(() => {
    const map = new Map();
    for (const item of schedules) {
      const ymd = formatDate(item.work_date);
      if (!map.has(ymd)) map.set(ymd, []);
      map.get(ymd).push(item);
    }
    for (const list of map.values()) {
      list.sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
    }
    return map;
  }, [schedules]);

  const monthShiftCount = useMemo(
    () => schedules.filter((item) => formatDate(item.work_date).startsWith(monthPrefix)).length,
    [schedules, monthPrefix]
  );

  const shiftOptions = useMemo(() => {
    const map = new Map();
    for (const item of schedules) {
      if (!map.has(item.shift_id)) {
        map.set(item.shift_id, item);
      }
    }
    return [...map.values()];
  }, [schedules]);

  const roomOptions = useMemo(() => {
    const map = new Map();
    for (const item of schedules) {
      if (!map.has(item.room_id)) {
        map.set(item.room_id, item);
      }
    }
    return [...map.values()];
  }, [schedules]);

  const filteredShiftChangeRequests = useMemo(
    () =>
      shiftChangeStatusFilter === "ALL"
        ? shiftChangeRequests
        : shiftChangeRequests.filter(
            (item) => item.status === shiftChangeStatusFilter
          ),
    [shiftChangeRequests, shiftChangeStatusFilter]
  );

  const pendingShiftChangeCount = useMemo(
    () =>
      shiftChangeRequests.filter((item) => item.status === "PENDING").length,
    [shiftChangeRequests]
  );

  if (user?.role === "PARACLINICAL" || user?.role === "LAB_TECH") {
    return <Navigate to="/paraclinical/schedule" replace />;
  }

  const goPrevMonth = () => {
    setCurrentMonth(({ year, monthIndex0 }) =>
      monthIndex0 === 0
        ? { year: year - 1, monthIndex0: 11 }
        : { year, monthIndex0: monthIndex0 - 1 }
    );
  };

  const goNextMonth = () => {
    setCurrentMonth(({ year, monthIndex0 }) =>
      monthIndex0 === 11
        ? { year: year + 1, monthIndex0: 0 }
        : { year, monthIndex0: monthIndex0 + 1 }
    );
  };

  const goTodayMonth = () => {
    const now = new Date();
    setCurrentMonth({ year: now.getFullYear(), monthIndex0: now.getMonth() });
  };

  const doctorNoteOwner = String(user?.user_id || user?.id || user?.username || "doctor");
  const getDayNoteKey = (ymd) => `${doctorNoteOwner}:${ymd}`;

  const openDayNoteModal = (ymd) => {
    setNoteModal({
      ymd,
      text: dayNotes[getDayNoteKey(ymd)] || "",
    });
  };

  const handleSaveDayNote = (e) => {
    e.preventDefault();
    if (!noteModal) return;
    const key = getDayNoteKey(noteModal.ymd);
    const trimmed = noteModal.text.trim();
    const nextNotes = { ...dayNotes };
    if (trimmed) nextNotes[key] = trimmed;
    else delete nextNotes[key];

    setDayNotes(nextNotes);
    try {
      localStorage.setItem(DOCTOR_DAY_NOTES_STORAGE_KEY, JSON.stringify(nextNotes));
    } catch {
      // Ignore storage quota errors
    }
    setNoteModal(null);
    setNotice(trimmed ? `Đã lưu ghi chú ngày ${noteModal.ymd}.` : `Đã xóa ghi chú ngày ${noteModal.ymd}.`);
  };

  const handleClearDayNote = () => {
    if (!noteModal) return;
    const key = getDayNoteKey(noteModal.ymd);
    const nextNotes = { ...dayNotes };
    delete nextNotes[key];
    setDayNotes(nextNotes);
    try {
      localStorage.setItem(DOCTOR_DAY_NOTES_STORAGE_KEY, JSON.stringify(nextNotes));
    } catch {
      // Ignore storage quota errors
    }
    setNoteModal(null);
    setNotice(`Đã xóa ghi chú ngày ${noteModal.ymd}.`);
  };

  const openShiftChangeModal = (currentShift) => {
    setShiftChangeFormError("");
    setShiftChangeModal({
      currentShift,
      mode: "DESIRED",
      desired_work_date: addDaysYmd(getTodayYmd(), 1),
      desired_shift_id: String(currentShift.shift_id),
      desired_room_id: String(currentShift.room_id),
      target_staff_shift_id: "",
      reason: "",
    });
    setSelectedShift(null);
  };

  const handleSubmitShiftChange = async (e) => {
    e.preventDefault();
    if (!shiftChangeModal || shiftChangeBusy) return;

    const reason = shiftChangeModal.reason.trim();
    if (!reason) {
      setShiftChangeFormError("Vui lòng nhập lý do yêu cầu đổi ca.");
      return;
    }

    const payload = {
      current_staff_shift_id: shiftChangeModal.currentShift.staff_shift_id,
      reason,
    };

    if (shiftChangeModal.mode === "SWAP") {
      if (!/^[1-9]\d*$/.test(shiftChangeModal.target_staff_shift_id)) {
        setShiftChangeFormError("Vui lòng nhập mã ca của bác sĩ muốn đổi chéo.");
        return;
      }
      payload.target_staff_shift_id = Number(
        shiftChangeModal.target_staff_shift_id
      );
    } else {
      if (!shiftChangeModal.desired_work_date) {
        setShiftChangeFormError("Vui lòng chọn ngày ca mong muốn.");
        return;
      }
      if (!shiftChangeModal.desired_shift_id) {
        setShiftChangeFormError("Vui lòng chọn ca mong muốn.");
        return;
      }
      payload.desired_work_date = shiftChangeModal.desired_work_date;
      payload.desired_shift_id = Number(shiftChangeModal.desired_shift_id);
      if (shiftChangeModal.desired_room_id) {
        payload.desired_room_id = Number(shiftChangeModal.desired_room_id);
      }
    }

    setShiftChangeBusy(true);
    setShiftChangeFormError("");
    try {
      const res = await api.post("/doctor/shift-change-requests", payload);
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể gửi yêu cầu đổi ca.");
      }
      setShiftChangeModal(null);
      setNotice("Đã gửi yêu cầu đổi ca, đang chờ Admin duyệt.");
      await loadShiftChangeRequests();
    } catch (err) {
      setShiftChangeFormError(getError(err, "Không thể gửi yêu cầu đổi ca."));
    } finally {
      setShiftChangeBusy(false);
    }
  };

  const handleCancelShiftChange = async (requestId) => {
    if (!window.confirm(`Hủy yêu cầu đổi ca #${requestId}?`)) return;
    setShiftChangeBusy(true);
    setError("");
    try {
      const res = await api.patch(
        `/doctor/shift-change-requests/${requestId}/cancel`
      );
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể hủy yêu cầu.");
      }
      setNotice(`Đã hủy yêu cầu đổi ca #${requestId}.`);
      await loadShiftChangeRequests();
    } catch (err) {
      setError(getError(err, "Không thể hủy yêu cầu đổi ca."));
    } finally {
      setShiftChangeBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800">
            <CalendarIcon className="text-[#004282]" /> Lịch trực phòng khám
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi lịch trực cá nhân theo tháng: ca trực, khung giờ và phòng làm việc được phân công.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShiftChangeListOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[#004282] bg-white px-3.5 py-2 text-sm font-semibold text-[#004282] hover:bg-blue-50"
          >
            <ArrowLeftRight size={15} />
            Yêu cầu đổi ca
            {pendingShiftChangeCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                {pendingShiftChangeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={loadSchedules}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw size={15} /> Làm mới
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      {/* Doctor context & Month Navigation */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <User size={16} className="text-[#004282]" />
            <span>BS. {user?.name || user?.username}</span>
            {user?.departmentName && (
              <span className="text-xs font-normal text-slate-500">
                • {user.departmentName}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span>
              Tổng số ca trong tháng:{" "}
              <strong className="text-[#004282]">{monthShiftCount}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-500" /> Sáng
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> Chiều
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-500" /> Đêm
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={goPrevMonth}
            title="Tháng trước"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          >
            <ChevronLeft size={16} />
          </button>
          <input
            type="month"
            aria-label="Chọn tháng"
            value={monthPrefix}
            onChange={(e) => {
              const val = e.target.value;
              if (!/^\d{4}-\d{2}$/.test(val)) return;
              const [y, m] = val.split("-").map(Number);
              setCurrentMonth({ year: y, monthIndex0: m - 1 });
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-[#004282]"
          />
          <button
            type="button"
            onClick={goNextMonth}
            title="Tháng sau"
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            onClick={goTodayMonth}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Hôm nay
          </button>
        </div>
      </div>

      {/* Monthly Calendar Grid */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
          {WEEKDAYS_MON_FIRST.map((w) => (
            <div
              key={w.dow}
              className={`py-2.5 px-2 text-center text-xs font-bold uppercase tracking-wide ${
                w.dow === 0 || w.dow === 6 ? "text-rose-600" : "text-slate-600"
              }`}
            >
              {w.full}
            </div>
          ))}
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">
            Đang tải lịch trực tháng {pad2(currentMonth.monthIndex0 + 1)}/{currentMonth.year}...
          </div>
        ) : (
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
            {monthCells.map((cell) => {
              const dayItems = schedulesByDate.get(cell.ymd) || [];
              const isToday = cell.ymd === todayYmd;
              const dayNoteText = dayNotes[getDayNoteKey(cell.ymd)] || "";
              const approvedLeaves = getApprovedLeavesForDate(leaveRequests, {
                userId: user?.user_id ?? user?.id,
                staffId: schedules[0]?.staff_id,
                ymd: cell.ymd,
              });

              return (
                <div
                  key={cell.ymd}
                  className={`min-h-[146px] p-2 flex flex-col transition ${
                    !cell.inCurrentMonth
                      ? "bg-slate-50/70"
                      : isToday
                        ? "bg-blue-50/35"
                        : "bg-white"
                  }`}
                >
                  <div className="flex items-center gap-1 mb-1.5">
                    <span
                      className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                        isToday
                          ? "bg-[#004282] text-white"
                          : cell.inCurrentMonth
                            ? "text-slate-800"
                            : "text-slate-400"
                      }`}
                    >
                      {cell.day}
                    </span>
                    {isToday && (
                      <span className="text-[10px] font-semibold text-[#004282]">
                        Hôm nay
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 flex-1">
                    {approvedLeaves.length > 0 && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 flex items-center gap-1">
                        <CalendarOff size={11} className="shrink-0" />
                        <span className="truncate">Đã duyệt nghỉ</span>
                      </div>
                    )}
                    {dayItems.map((item) => {
                      const badge = getShiftBadgeStyle(item.shift_name, item.start_time);
                      const roomLabel = item.room_number
                        ? `${item.room_number} • ${item.room_name}`
                        : item.room_name;
                      return (
                        <button
                          key={item.staff_shift_id}
                          type="button"
                          onClick={() => setSelectedShift(item)}
                          className={`w-full text-left rounded-lg border px-2 py-1 text-[11px] leading-tight transition ${badge.wrapper}`}
                          title="Nhấn để xem chi tiết ca trực"
                        >
                          <div className="flex items-center gap-1 font-semibold">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.dot}`} />
                            <span className="truncate">{item.shift_name}</span>
                            <span className={`ml-auto font-mono text-[10px] shrink-0 ${badge.timeText}`}>
                              {formatTime(item.start_time)}–{formatTime(item.end_time)}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-slate-700 font-medium">
                            {roomLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Daily note (available on ALL days) */}
                  <button
                    type="button"
                    onClick={() => openDayNoteModal(cell.ymd)}
                    title={dayNoteText ? `Ghi chú: ${dayNoteText}` : "Thêm ghi chú cho ngày này"}
                    className={`mt-1.5 w-full flex items-center gap-1 rounded-md px-1.5 py-1 text-left text-[11px] transition ${
                      dayNoteText
                        ? "bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100"
                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    }`}
                  >
                    <StickyNote size={11} className="shrink-0" />
                    <span className="truncate">{dayNoteText || "Ghi chú..."}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Read-only Shift Detail Modal */}
      {selectedShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between rounded-t-2xl bg-[#004282] p-4 text-white">
              <h2 className="font-bold flex items-center gap-2">
                <CalendarIcon size={18} />
                Chi tiết ca trực #{selectedShift.staff_shift_id}
              </h2>
              <button type="button" onClick={() => setSelectedShift(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3 p-5 text-sm text-slate-700">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="text-slate-500">Ngày trực</span>
                <span className="font-semibold text-[#004282]">
                  {formatDate(selectedShift.work_date)}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Clock size={14} /> Ca & Giờ làm
                </span>
                <span className="font-semibold">
                  {selectedShift.shift_name} ({formatTime(selectedShift.start_time)}–
                  {formatTime(selectedShift.end_time)})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <DoorOpen size={14} /> Phòng khám
                </span>
                <span className="font-semibold">
                  {selectedShift.room_number
                    ? `${selectedShift.room_number} — ${selectedShift.room_name}`
                    : selectedShift.room_name}
                </span>
              </div>
              <div className="pt-2 flex items-center justify-between gap-2">
                {!isShiftPastOrToday(selectedShift.work_date) ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openShiftChangeModal(selectedShift)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#004282] hover:bg-blue-100"
                    >
                      <ArrowLeftRight size={14} /> Yêu cầu đổi ca
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLeavePrefillShift(selectedShift);
                        setSelectedShift(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <CalendarOff size={14} /> Xin nghỉ ca này
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">
                    Ca đã qua / hôm nay
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedShift(null)}
                  className="rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white hover:bg-[#003366]"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <StaffLeavePanel
        user={user}
        shifts={schedules}
        externalOpenRequest={leavePrefillShift}
        onClearExternalOpen={() => setLeavePrefillShift(null)}
        onLeaveListChange={setLeaveRequests}
      />

      {/* Shift change request list */}
      {shiftChangeListOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-4xl rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between rounded-t-2xl bg-[#004282] p-4 text-white">
              <h2 className="font-bold flex items-center gap-2">
                <ArrowLeftRight size={18} />
                Yêu cầu đổi ca của tôi
              </h2>
              <button type="button" onClick={() => setShiftChangeListOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"].map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setShiftChangeStatusFilter(status)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          shiftChangeStatusFilter === status
                            ? "bg-[#004282] text-white"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {status === "ALL"
                          ? "Tất cả"
                          : SHIFT_CHANGE_STATUS_META[status]?.label}
                      </button>
                    )
                  )}
                </div>
                <button
                  type="button"
                  onClick={loadShiftChangeRequests}
                  disabled={shiftChangeLoading}
                  className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw size={13} /> Làm mới
                </button>
              </div>

              {shiftChangeLoading ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  Đang tải yêu cầu...
                </div>
              ) : filteredShiftChangeRequests.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                  Chưa có yêu cầu đổi ca trong mục này.
                </div>
              ) : (
                <div className="max-h-[60vh] space-y-3 overflow-y-auto">
                  {filteredShiftChangeRequests.map((item) => {
                    const statusMeta =
                      SHIFT_CHANGE_STATUS_META[item.status] ||
                      SHIFT_CHANGE_STATUS_META.PENDING;
                    return (
                      <div
                        key={item.request_id}
                        className="rounded-xl border border-slate-200 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-800">
                              Yêu cầu #{item.request_id}
                            </div>
                            <div className="mt-1 text-xs text-slate-500">
                              Ca hiện tại: {formatDate(item.current_work_date)} •{" "}
                              {item.current_shift_name} • {item.current_room_name}
                            </div>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${statusMeta.badge}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>

                        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                          {item.target_staff_shift_id ? (
                            <p>
                              Đổi chéo với <strong>{item.target_doctor_name}</strong>:{" "}
                              {formatDate(item.target_work_date)} •{" "}
                              {item.target_shift_name} • {item.target_room_name}
                            </p>
                          ) : (
                            <p>
                              Mong muốn: {formatDate(item.desired_work_date)} •{" "}
                              {item.desired_shift_name} •{" "}
                              {item.desired_room_name || "Giữ phòng hiện tại"}
                            </p>
                          )}
                          <p className="mt-1">Lý do: {item.reason}</p>
                          {item.admin_note && (
                            <p className="mt-1 italic text-slate-500">
                              Ghi chú Admin: {item.admin_note}
                            </p>
                          )}
                        </div>

                        {item.status === "PENDING" && (
                          <div className="mt-3 text-right">
                            <button
                              type="button"
                              disabled={shiftChangeBusy}
                              onClick={() =>
                                handleCancelShiftChange(item.request_id)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Trash2 size={13} /> Hủy yêu cầu
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create shift change request */}
      {shiftChangeModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between rounded-t-2xl bg-[#004282] p-4 text-white">
              <h2 className="font-bold flex items-center gap-2">
                <ArrowLeftRight size={18} />
                Yêu cầu đổi ca
              </h2>
              <button
                type="button"
                disabled={shiftChangeBusy}
                onClick={() => setShiftChangeModal(null)}
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={handleSubmitShiftChange}
              className="space-y-4 p-5 text-sm"
            >
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Ca hiện tại: <strong>{formatDate(shiftChangeModal.currentShift.work_date)}</strong>{" "}
                • {shiftChangeModal.currentShift.shift_name} •{" "}
                {shiftChangeModal.currentShift.room_name}
              </div>

              {shiftChangeFormError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
                  {shiftChangeFormError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setShiftChangeModal((prev) => ({ ...prev, mode: "DESIRED" }))
                  }
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    shiftChangeModal.mode === "DESIRED"
                      ? "border-[#004282] bg-[#004282] text-white"
                      : "border-slate-300 text-slate-700"
                  }`}
                >
                  Chuyển sang ngày/ca
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setShiftChangeModal((prev) => ({ ...prev, mode: "SWAP" }))
                  }
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    shiftChangeModal.mode === "SWAP"
                      ? "border-[#004282] bg-[#004282] text-white"
                      : "border-slate-300 text-slate-700"
                  }`}
                >
                  Đổi chéo ca
                </button>
              </div>

              {shiftChangeModal.mode === "DESIRED" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block font-medium text-slate-700">
                    Ngày mong muốn *
                    <input
                      required
                      type="date"
                      min={addDaysYmd(getTodayYmd(), 1)}
                      value={shiftChangeModal.desired_work_date}
                      onChange={(e) =>
                        setShiftChangeModal((prev) => ({
                          ...prev,
                          desired_work_date: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block font-medium text-slate-700">
                    Ca mong muốn *
                    <select
                      required
                      value={shiftChangeModal.desired_shift_id}
                      onChange={(e) =>
                        setShiftChangeModal((prev) => ({
                          ...prev,
                          desired_shift_id: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    >
                      {shiftOptions.map((item) => (
                        <option key={item.shift_id} value={item.shift_id}>
                          {item.shift_name} ({formatTime(item.start_time)}–
                          {formatTime(item.end_time)})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block font-medium text-slate-700 sm:col-span-2">
                    Phòng mong muốn
                    <select
                      value={shiftChangeModal.desired_room_id}
                      onChange={(e) =>
                        setShiftChangeModal((prev) => ({
                          ...prev,
                          desired_room_id: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    >
                      {roomOptions.map((item) => (
                        <option key={item.room_id} value={item.room_id}>
                          {item.room_number
                            ? `${item.room_number} — ${item.room_name}`
                            : item.room_name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <label className="block font-medium text-slate-700">
                  Mã ca của bác sĩ muốn đổi chéo *
                  <input
                    required
                    type="number"
                    min="1"
                    value={shiftChangeModal.target_staff_shift_id}
                    onChange={(e) =>
                      setShiftChangeModal((prev) => ({
                        ...prev,
                        target_staff_shift_id: e.target.value,
                      }))
                    }
                    placeholder="Ví dụ: 55"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                  <span className="mt-1 block text-xs font-normal text-slate-500">
                    Mã ca được lấy từ lịch phân ca của bác sĩ đối tác.
                  </span>
                </label>
              )}

              <label className="block font-medium text-slate-700">
                Lý do *
                <textarea
                  required
                  rows={3}
                  value={shiftChangeModal.reason}
                  onChange={(e) =>
                    setShiftChangeModal((prev) => ({
                      ...prev,
                      reason: e.target.value,
                    }))
                  }
                  placeholder="Nhập lý do cần đổi ca..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={shiftChangeBusy}
                  onClick={() => setShiftChangeModal(null)}
                  className="rounded-lg border px-4 py-2 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={shiftChangeBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#004282] px-4 py-2 font-semibold text-white hover:bg-[#003366] disabled:opacity-50"
                >
                  <Send size={15} />
                  {shiftChangeBusy ? "Đang gửi..." : "Gửi yêu cầu"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Daily Note Modal */}
      {noteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between rounded-t-2xl bg-[#004282] p-4 text-white">
              <h2 className="font-bold flex items-center gap-2">
                <StickyNote size={18} />
                Ghi chú ngày {noteModal.ymd}
              </h2>
              <button type="button" onClick={() => setNoteModal(null)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveDayNote} className="space-y-4 p-5 text-sm">
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
                Bác sĩ: <strong className="text-slate-800">{user?.name || user?.username}</strong>
              </div>
              <label className="block font-medium text-slate-700">
                Nội dung ghi chú
                <textarea
                  rows={4}
                  value={noteModal.text}
                  onChange={(e) =>
                    setNoteModal((prev) => ({ ...prev, text: e.target.value }))
                  }
                  placeholder="Nhập ghi chú công việc, ca hội chẩn, lưu ý bệnh nhân..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#004282]"
                />
              </label>
              <p className="text-[11px] text-slate-400">
                Ghi chú ngày được lưu riêng trên trình duyệt hiện tại và áp dụng cho cả ngày quá khứ, hôm nay và tương lai.
              </p>
              <div className="flex items-center justify-between pt-1">
                <div>
                  {dayNotes[getDayNoteKey(noteModal.ymd)] && (
                    <button
                      type="button"
                      onClick={handleClearDayNote}
                      className="flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={13} /> Xóa ghi chú
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNoteModal(null)}
                    className="rounded-lg border px-4 py-2 text-sm hover:bg-slate-50"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#004282] px-4 py-2 text-sm font-semibold text-white hover:bg-[#003366]"
                  >
                    Lưu ghi chú
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
