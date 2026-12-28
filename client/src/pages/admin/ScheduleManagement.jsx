import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeftRight,
  Building2,
  Calendar as CalendarIcon,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  DoorOpen,
  Lock,
  Plus,
  RefreshCw,
  Repeat,
  StickyNote,
  Trash2,
  User,
  X,
  XCircle,
} from "lucide-react";
import api from "../../services/api";
import {
  LEAVE_STATUS_META,
  getApprovedLeavesForDate,
  getLeaveTypeLabel,
  readLeaveRequests,
  reviewLeaveRequest,
} from "../../utils/leaveRequests";
import {
  WEEKDAYS_MON_FIRST,
  addDaysYmd,
  buildMonthGrid,
  generateRecurrenceDates,
  getMonthRange,
  getShiftBadgeStyle,
  getTodayYmd,
  isShiftInPast,
  pad2,
} from "../../utils/scheduleCalendar";

const MAX_BATCH_DATES = 90;
const DAY_NOTES_STORAGE_KEY = "hospital_schedule_day_notes_v1";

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

const readDayNotesFromStorage = () => {
  try {
    const raw = localStorage.getItem(DAY_NOTES_STORAGE_KEY);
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

const createDefaultForm = () => {
  const tomorrow = addDaysYmd(getTodayYmd(), 1);
  return {
    department_id: "",
    room_id: "",
    staff_id: "",
    shift_id: "",
    recurrence_type: "SINGLE", // 'SINGLE' | 'DAILY' | 'WEEKLY'
    work_date: tomorrow,
    start_date: tomorrow,
    end_date: addDaysYmd(tomorrow, 13),
    interval: 1,
    weekdays: [1, 2, 3, 4, 5],
  };
};

export default function ScheduleManagement() {
  // Catalogs
  const [shifts, setShifts] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);

  // Calendar perspective: 'ROOM' (Khoa -> Phòng) | 'STAFF' (Nhân viên)
  const [calendarScope, setCalendarScope] = useState("ROOM");

  // Selection state for Calendar
  const [selectedDeptId, setSelectedDeptId] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [selectedStaffId, setSelectedStaffId] = useState("");

  // Active month (YYYY, 0-indexed month)
  const [currentMonth, setCurrentMonth] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex0: now.getMonth() };
  });

  // Calendar data
  const [monthSchedules, setMonthSchedules] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);

  // Shared UI feedback & modal state
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingOriginalDate, setEditingOriginalDate] = useState("");
  const [editingOriginalStartTime, setEditingOriginalStartTime] = useState("");
  const [form, setForm] = useState(createDefaultForm);
  const [formError, setFormError] = useState("");
  const [batchReport, setBatchReport] = useState(null);

  // Per-day notes (stored in localStorage, available for ALL days including today & past)
  const [dayNotes, setDayNotes] = useState(readDayNotesFromStorage);
  const [noteModal, setNoteModal] = useState(null); // { ymd, text, scopeLabel }

  // Leave request management (stored in localStorage until BE adds leave endpoints)
  const [activeTab, setActiveTab] = useState("CALENDAR"); // 'CALENDAR' | 'LEAVES' | 'SHIFT_CHANGES'
  const [leaveRequests, setLeaveRequests] = useState(readLeaveRequests);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState("ALL");
  const [reviewModal, setReviewModal] = useState(null); // { item, action: 'APPROVED' | 'REJECTED', replacement_staff_name, admin_note }
  const [shiftChanges, setShiftChanges] = useState([]);
  const [shiftChangeLoading, setShiftChangeLoading] = useState(false);
  const [shiftChangeStatusFilter, setShiftChangeStatusFilter] = useState("ALL");
  const [shiftChangeReviewModal, setShiftChangeReviewModal] = useState(null);
  const [shiftChangeReviewError, setShiftChangeReviewError] = useState("");
  const [shiftChangeBusy, setShiftChangeBusy] = useState(false);

  const pendingLeaveCount = useMemo(
    () => leaveRequests.filter((item) => item.status === "PENDING").length,
    [leaveRequests]
  );

  const pendingShiftChangeCount = useMemo(
    () =>
      shiftChanges.filter((item) => item.status === "PENDING").length,
    [shiftChanges]
  );

  const filteredShiftChanges = useMemo(
    () =>
      shiftChangeStatusFilter === "ALL"
        ? shiftChanges
        : shiftChanges.filter(
            (item) => item.status === shiftChangeStatusFilter
          ),
    [shiftChanges, shiftChangeStatusFilter]
  );

  const filteredLeaveRequests = useMemo(
    () =>
      leaveStatusFilter === "ALL"
        ? leaveRequests
        : leaveRequests.filter((item) => item.status === leaveStatusFilter),
    [leaveRequests, leaveStatusFilter]
  );

  const todayYmd = useMemo(() => getTodayYmd(), []);
  const minAssignableDate = todayYmd;
  const hasUpcomingShiftToday = useMemo(
    () => shifts.some((sh) => !isShiftInPast(todayYmd, sh.start_time)),
    [shifts, todayYmd]
  );
  const isEditingLocked =
    editingId !== null &&
    Boolean(editingOriginalDate) &&
    isShiftInPast(editingOriginalDate, editingOriginalStartTime);

  // Load catalogs (shifts, rooms, departments, all staff)
  useEffect(() => {
    let cancelled = false;

    const loadAllStaff = async () => {
      const first = await api.get("/admin/staff", { params: { page: 1, limit: 100 } });
      if (!first.data?.success || !Array.isArray(first.data.data)) return [];
      const rows = [...first.data.data];
      const pages = first.data.pagination?.total_pages || 1;
      for (let p = 2; p <= pages; p += 1) {
        const next = await api.get("/admin/staff", { params: { page: p, limit: 100 } });
        if (next.data?.success && Array.isArray(next.data.data)) {
          rows.push(...next.data.data);
        }
      }
      return rows;
    };

    Promise.all([
      api.get("/admin/schedules/shifts"),
      api.get("/admin/schedules/rooms"),
      loadAllStaff(),
      api.get("/admin/departments", { params: { page: 1, limit: 100 } }),
    ])
      .then(([shiftsRes, roomsRes, allStaff, deptRes]) => {
        if (cancelled) return;
        const nextShifts = shiftsRes.data?.success ? shiftsRes.data.data || [] : [];
        const nextRooms = roomsRes.data?.success ? roomsRes.data.data || [] : [];
        const nextDepts = deptRes.data?.success ? deptRes.data.data || [] : [];

        setShifts(nextShifts);
        setRooms(nextRooms);
        setStaffList(allStaff);
        setDepartments(nextDepts);

        // Initialize default Khoa -> Phòng & Staff selection
        const defaultDept =
          nextDepts.find((d) =>
            nextRooms.some((r) => Number(r.department_id) === Number(d.department_id))
          ) || nextDepts[0];

        if (defaultDept) {
          const deptIdStr = String(defaultDept.department_id);
          setSelectedDeptId(deptIdStr);
          const firstRoom = nextRooms.find(
            (r) => Number(r.department_id) === Number(defaultDept.department_id)
          );
          if (firstRoom) setSelectedRoomId(String(firstRoom.room_id));
        } else if (nextRooms[0]) {
          setSelectedRoomId(String(nextRooms[0].room_id));
        }

        if (allStaff[0]) {
          setSelectedStaffId(String(allStaff[0].staff_id));
        }
        setCatalogLoaded(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(getError(err, "Không thể tải danh mục ca trực / phòng / nhân sự."));
          setCatalogLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Rooms filtered by selected Khoa in Calendar ROOM mode
  const roomsInSelectedDept = useMemo(() => {
    if (!selectedDeptId) return rooms;
    return rooms.filter((r) => String(r.department_id) === String(selectedDeptId));
  }, [rooms, selectedDeptId]);

  // Staff filtered by optional Khoa in Calendar STAFF mode
  const staffForScopeSelector = useMemo(() => {
    if (!selectedDeptId) return staffList;
    return staffList.filter((s) => String(s.department_id) === String(selectedDeptId));
  }, [staffList, selectedDeptId]);

  const doctorList = useMemo(
    () => staffList.filter((staff) => staff.role === "DOCTOR"),
    [staffList]
  );

  // Ensure selectedRoomId belongs to selectedDeptId in ROOM mode
  const handleSelectDept = (deptId) => {
    setSelectedDeptId(deptId);
    const matchingRooms = deptId
      ? rooms.filter((r) => String(r.department_id) === String(deptId))
      : rooms;
    setSelectedRoomId(matchingRooms[0] ? String(matchingRooms[0].room_id) : "");

    if (calendarScope === "STAFF") {
      const matchingStaff = deptId
        ? staffList.filter((s) => String(s.department_id) === String(deptId))
        : staffList;
      if (matchingStaff.length > 0 && !matchingStaff.some((s) => String(s.staff_id) === String(selectedStaffId))) {
        setSelectedStaffId(String(matchingStaff[0].staff_id));
      }
    }
  };

  // Fetch all pages (limit <= 100) for current month & target Room or Staff
  const loadMonthSchedules = useCallback(async () => {
    if (!catalogLoaded) return;

    const targetValid =
      calendarScope === "ROOM" ? Boolean(selectedRoomId) : Boolean(selectedStaffId);

    if (!targetValid) {
      setMonthSchedules([]);
      return;
    }

    setCalendarLoading(true);
    setError("");
    const { from, to } = getMonthRange(currentMonth.year, currentMonth.monthIndex0);
    const baseParams = {
      from,
      to,
      limit: 100,
      ...(calendarScope === "ROOM"
        ? { room_id: selectedRoomId }
        : { staff_id: selectedStaffId }),
    };

    try {
      const firstRes = await api.get("/admin/schedules", {
        params: { ...baseParams, page: 1 },
      });
      if (!firstRes.data?.success || !Array.isArray(firstRes.data.data)) {
        throw new Error(firstRes.data?.message || "Dữ liệu lịch làm việc không hợp lệ.");
      }
      const allRows = [...firstRes.data.data];
      const totalPgs = firstRes.data.pagination?.total_pages || 1;
      for (let p = 2; p <= totalPgs; p += 1) {
        const nextRes = await api.get("/admin/schedules", {
          params: { ...baseParams, page: p },
        });
        if (nextRes.data?.success && Array.isArray(nextRes.data.data)) {
          allRows.push(...nextRes.data.data);
        }
      }
      setMonthSchedules(allRows);
    } catch (err) {
      setMonthSchedules([]);
      setError(getError(err, "Không thể tải lịch làm việc theo tháng."));
    } finally {
      setCalendarLoading(false);
    }
  }, [
    catalogLoaded,
    calendarScope,
    selectedRoomId,
    selectedStaffId,
    currentMonth.year,
    currentMonth.monthIndex0,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadMonthSchedules();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadMonthSchedules]);

  const reload = () => loadMonthSchedules();

  const loadShiftChanges = useCallback(async () => {
    setShiftChangeLoading(true);
    setError("");
    try {
      const res = await api.get("/admin/shift-change-requests", {
        params: { page: 1, limit: 100 },
      });
      if (!res.data?.success || !Array.isArray(res.data?.data)) {
        throw new Error(
          res.data?.message || "Dữ liệu yêu cầu đổi ca không hợp lệ."
        );
      }
      setShiftChanges(res.data.data);
    } catch (err) {
      setShiftChanges([]);
      setError(getError(err, "Không thể tải yêu cầu đổi ca."));
    } finally {
      setShiftChangeLoading(false);
    }
  }, []);

  // Month grid & grouping schedules by YYYY-MM-DD
  const monthCells = useMemo(
    () => buildMonthGrid(currentMonth.year, currentMonth.monthIndex0),
    [currentMonth.year, currentMonth.monthIndex0]
  );

  const schedulesByDate = useMemo(() => {
    const map = new Map();
    for (const item of monthSchedules) {
      const ymd = formatDate(item.work_date);
      if (!map.has(ymd)) map.set(ymd, []);
      map.get(ymd).push(item);
    }
    for (const list of map.values()) {
      list.sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
    }
    return map;
  }, [monthSchedules]);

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

  const monthInputValue = `${currentMonth.year}-${pad2(currentMonth.monthIndex0 + 1)}`;

  // Modal helpers
  const modalRooms = useMemo(() => {
    if (!form.department_id) return rooms;
    return rooms.filter((r) => String(r.department_id) === String(form.department_id));
  }, [rooms, form.department_id]);

  const modalStaff = useMemo(() => {
    const deptStaff = doctorList.filter(
      (s) => String(s.department_id) === String(form.department_id)
    );
    if (!form.department_id) return doctorList;
    if (editingId !== null && form.staff_id) {
      const currentStaff = staffList.find(
        (staff) => String(staff.staff_id) === String(form.staff_id)
      );
      if (
        currentStaff &&
        !deptStaff.some(
          (staff) => String(staff.staff_id) === String(currentStaff.staff_id)
        )
      ) {
        return [...deptStaff, currentStaff];
      }
    }
    return deptStaff;
  }, [doctorList, staffList, form.department_id, form.staff_id, editingId]);

  const previewDates = useMemo(() => {
    if (editingId !== null) return form.work_date ? [form.work_date] : [];
    return generateRecurrenceDates({
      recurrenceType: form.recurrence_type,
      workDate: form.work_date,
      startDate: form.start_date,
      endDate: form.end_date,
      interval: form.interval,
      weekdays: form.weekdays,
      maxDates: MAX_BATCH_DATES + 1,
    });
  }, [
    editingId,
    form.recurrence_type,
    form.work_date,
    form.start_date,
    form.end_date,
    form.interval,
    form.weekdays,
  ]);

  const openCreateModal = (prefillDate = "") => {
    if (prefillDate && prefillDate < todayYmd) {
      setError("Không thể phân ca cho các ngày trong quá khứ.");
      return;
    }
    if (prefillDate === todayYmd && shifts.length > 0 && !hasUpcomingShiftToday) {
      setError("Tất cả các ca trực trong ngày hôm nay đã bắt đầu. Vui lòng chọn từ ngày mai trở đi.");
      return;
    }
    const defaultAssignableDate =
      shifts.length > 0 && !hasUpcomingShiftToday
        ? addDaysYmd(todayYmd, 1)
        : minAssignableDate;
    const baseDate =
      prefillDate && prefillDate >= todayYmd ? prefillDate : defaultAssignableDate;
    const activeDeptId =
      selectedDeptId ||
      (calendarScope === "STAFF"
        ? String(
            staffList.find((s) => String(s.staff_id) === String(selectedStaffId))
              ?.department_id || ""
          )
        : "");

    const defaultRoom =
      calendarScope === "ROOM" && selectedRoomId
        ? selectedRoomId
        : String(
            rooms.find((r) => !activeDeptId || String(r.department_id) === activeDeptId)
              ?.room_id || ""
          );

    const defaultStaff =
      calendarScope === "STAFF" &&
      selectedStaffId &&
      doctorList.some(
        (staff) => String(staff.staff_id) === String(selectedStaffId)
      )
        ? selectedStaffId
        : "";

    const defaultShift =
      shifts.find((sh) => !isShiftInPast(baseDate, sh.start_time)) || shifts[0];

    setEditingId(null);
    setEditingOriginalDate("");
    setEditingOriginalStartTime("");
    setFormError("");
    setBatchReport(null);
    setForm({
      ...createDefaultForm(),
      department_id: activeDeptId,
      room_id: defaultRoom,
      staff_id: defaultStaff,
      shift_id: defaultShift ? String(defaultShift.shift_id) : "",
      work_date: baseDate,
      start_date: baseDate,
      end_date: addDaysYmd(baseDate, 13),
    });
    setModalOpen(true);
  };

  const openEditModal = async (id) => {
    setBusy(true);
    setError("");
    setFormError("");
    setBatchReport(null);
    try {
      const res = await api.get(`/admin/schedules/${id}`);
      if (!res.data?.success || !res.data?.data) {
        throw new Error("Không lấy được chi tiết lịch làm việc.");
      }
      const item = res.data.data;
      const roomObj = rooms.find((r) => Number(r.room_id) === Number(item.room_id));
      const deptId = roomObj?.department_id ?? item.department_id ?? "";
      const workDate = formatDate(item.work_date);

      setEditingId(item.staff_shift_id);
      setEditingOriginalDate(workDate);
      setEditingOriginalStartTime(item.start_time || "");
      setForm({
        ...createDefaultForm(),
        department_id: String(deptId),
        staff_id: String(item.staff_id || ""),
        shift_id: String(item.shift_id || ""),
        room_id: String(item.room_id || ""),
        recurrence_type: "SINGLE",
        work_date: workDate,
      });
      setModalOpen(true);
    } catch (err) {
      setError(getError(err, "Không thể tải chi tiết ca trực."));
    } finally {
      setBusy(false);
    }
  };

  const handleModalDeptChange = (deptId) => {
    const firstRoom = rooms.find((r) => !deptId || String(r.department_id) === String(deptId));
    const matchingDoctors = doctorList.filter(
      (staff) => !deptId || String(staff.department_id) === String(deptId)
    );
    setForm((prev) => {
      const keepRoom = rooms.some(
        (r) =>
          String(r.room_id) === String(prev.room_id) &&
          (!deptId || String(r.department_id) === String(deptId))
      );
      return {
        ...prev,
        department_id: deptId,
        room_id: keepRoom ? prev.room_id : firstRoom ? String(firstRoom.room_id) : "",
        staff_id: matchingDoctors.some(
          (staff) => String(staff.staff_id) === String(prev.staff_id)
        )
          ? prev.staff_id
          : "",
      };
    });
  };

  const toggleWeekday = (dow) => {
    setForm((prev) => {
      const exists = prev.weekdays.includes(dow);
      const next = exists
        ? prev.weekdays.filter((d) => d !== dow)
        : [...prev.weekdays, dow];
      return { ...prev, weekdays: next };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (busy) return;
    setFormError("");
    setNotice("");
    setBatchReport(null);

    if (!form.staff_id || !form.shift_id || !form.room_id) {
      setFormError("Vui lòng chọn đầy đủ nhân viên, ca trực và phòng làm việc.");
      return;
    }

    const selectedShift = shifts.find(
      (sh) => String(sh.shift_id) === String(form.shift_id)
    );

    // Edit single assignment
    if (editingId !== null) {
      if (isEditingLocked) {
        setFormError("Không thể chỉnh sửa ca trực đã bắt đầu hoặc thuộc các ngày trong quá khứ.");
        return;
      }
      if (!form.work_date) {
        setFormError("Vui lòng chọn ngày làm việc.");
        return;
      }
      if (form.work_date < todayYmd) {
        setFormError("Không thể chuyển ca trực về các ngày trong quá khứ.");
        return;
      }
      if (isShiftInPast(form.work_date, selectedShift?.start_time)) {
        setFormError("Không thể chọn ca trực đã bắt đầu hoặc đã qua trong ngày hôm nay.");
        return;
      }
      setBusy(true);
      try {
        const res = await api.put(`/admin/schedules/${editingId}`, {
          staff_id: Number(form.staff_id),
          shift_id: Number(form.shift_id),
          room_id: Number(form.room_id),
          work_date: form.work_date,
        });
        if (!res.data?.success) {
          throw new Error(res.data?.message || "Không thể cập nhật lịch làm việc.");
        }
        setModalOpen(false);
        setNotice(`Đã cập nhật lịch trực #${editingId}.`);
        reload();
      } catch (err) {
        setFormError(getError(err, "Không thể cập nhật lịch làm việc."));
      } finally {
        setBusy(false);
      }
      return;
    }

    // Create single or recurring assignments
    if (previewDates.length === 0) {
      setFormError(
        form.recurrence_type === "WEEKLY"
          ? "Vui lòng chọn khoảng ngày hợp lệ và ít nhất 1 thứ trong tuần."
          : "Vui lòng chọn ngày/khoảng ngày hợp lệ."
      );
      return;
    }
    if (previewDates.length > MAX_BATCH_DATES) {
      setFormError(
        `Mỗi lần phân ca lặp tối đa ${MAX_BATCH_DATES} ngày để đảm bảo ổn định. Vui lòng thu hẹp khoảng ngày.`
      );
      return;
    }
    if (previewDates.some((d) => d < todayYmd)) {
      setFormError(
        "Không được phân ca cho các ngày trong quá khứ. Vui lòng chọn từ ngày hiện tại trở đi."
      );
      return;
    }
    if (previewDates.some((d) => isShiftInPast(d, selectedShift?.start_time))) {
      setFormError(
        "Không thể phân ca đã bắt đầu hoặc đã qua trong ngày hôm nay. Vui lòng chọn các ca tiếp theo hoặc từ ngày mai trở đi."
      );
      return;
    }

    const chosenStaff = staffList.find((s) => String(s.staff_id) === String(form.staff_id));
    const conflictingLeaveDate = previewDates.find(
      (d) =>
        getApprovedLeavesForDate(leaveRequests, {
          staffId: chosenStaff?.staff_id ?? Number(form.staff_id),
          userId: chosenStaff?.user_id,
          ymd: d,
        }).length > 0
    );
    if (conflictingLeaveDate) {
      setFormError(
        `Nhân viên ${chosenStaff?.full_name || ""} đã được duyệt nghỉ ngày ${conflictingLeaveDate}. Không thể phân ca trùng ngày nghỉ.`
      );
      return;
    }

    setBusy(true);
    try {
      if (previewDates.length === 1) {
        const res = await api.post("/admin/schedules", {
          staff_id: Number(form.staff_id),
          shift_id: Number(form.shift_id),
          room_id: Number(form.room_id),
          work_date: previewDates[0],
        });
        if (!res.data?.success) {
          throw new Error(res.data?.message || "Không thể tạo lịch làm việc.");
        }
        setModalOpen(false);
        setNotice(`Đã phân ca ngày ${previewDates[0]} thành công.`);
        reload();
        return;
      }

      // Recurring batch creation
      const succeeded = [];
      const failed = [];
      for (const workDate of previewDates) {
        try {
          const res = await api.post("/admin/schedules", {
            staff_id: Number(form.staff_id),
            shift_id: Number(form.shift_id),
            room_id: Number(form.room_id),
            work_date: workDate,
          });
          if (res.data?.success) {
            succeeded.push(workDate);
          } else {
            failed.push({ date: workDate, reason: res.data?.message || "Lỗi không xác định" });
          }
        } catch (err) {
          failed.push({
            date: workDate,
            reason: getError(err, "Không thể tạo ca trực"),
          });
        }
      }

      if (failed.length === 0) {
        setModalOpen(false);
        setNotice(`Đã phân ca lặp thành công cho toàn bộ ${succeeded.length} ngày.`);
        reload();
      } else {
        setBatchReport({ succeeded, failed });
        if (succeeded.length > 0) reload();
      }
    } catch (err) {
      setFormError(getError(err, "Không thể lưu lịch làm việc."));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id, label = `#${id}`, workDate = "", startTime = "") => {
    if (busy) return;
    if (workDate && isShiftInPast(workDate, startTime)) {
      setError("Không thể xóa ca trực đã bắt đầu hoặc thuộc các ngày trong quá khứ.");
      return;
    }
    if (!window.confirm(`Xóa lịch trực ${label}?`)) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await api.delete(`/admin/schedules/${id}`);
      if (!res.data?.success) {
        throw new Error(res.data?.message || "Không thể xóa lịch làm việc.");
      }
      setModalOpen(false);
      setNotice(`Đã xóa lịch trực ${label}.`);
      reload();
    } catch (err) {
      const msg = getError(err, "Không thể xóa lịch làm việc.");
      if (modalOpen) setFormError(msg);
      else setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const selectedRoomObj = rooms.find((r) => String(r.room_id) === String(selectedRoomId));
  const selectedStaffObj = staffList.find((s) => String(s.staff_id) === String(selectedStaffId));

  // Day note helpers (scoped by current Room or Staff view)
  const getDayNoteKey = useCallback(
    (ymd) => {
      const targetId =
        calendarScope === "ROOM" ? selectedRoomId || "all" : selectedStaffId || "all";
      return `${calendarScope}:${targetId}:${ymd}`;
    },
    [calendarScope, selectedRoomId, selectedStaffId]
  );

  const openDayNoteModal = (ymd) => {
    const key = getDayNoteKey(ymd);
    const scopeLabel =
      calendarScope === "ROOM" && selectedRoomObj
        ? `Phòng ${selectedRoomObj.room_number} — ${selectedRoomObj.room_name}`
        : calendarScope === "STAFF" && selectedStaffObj
          ? `${selectedStaffObj.full_name} (${selectedStaffObj.department_name})`
          : "Lịch chung";
    setNoteModal({
      ymd,
      text: dayNotes[key] || "",
      scopeLabel,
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
      localStorage.setItem(DAY_NOTES_STORAGE_KEY, JSON.stringify(nextNotes));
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
      localStorage.setItem(DAY_NOTES_STORAGE_KEY, JSON.stringify(nextNotes));
    } catch {
      // Ignore storage quota errors
    }
    setNoteModal(null);
    setNotice(`Đã xóa ghi chú ngày ${noteModal.ymd}.`);
  };

  const openReviewModal = (item, action) => {
    setReviewModal({
      item,
      action,
      replacement_staff_name: item.suggested_replacement || "",
      admin_note: "",
    });
  };

  const handleConfirmReview = (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    const { item, action, replacement_staff_name, admin_note } = reviewModal;
    const nextList = reviewLeaveRequest(item.leave_id, {
      status: action,
      replacement_staff_name: action === "APPROVED" ? replacement_staff_name : "",
      admin_note,
      reviewed_by: "Admin",
    });
    setLeaveRequests(nextList);
    setReviewModal(null);
    setNotice(
      action === "APPROVED"
        ? `Đã duyệt đơn xin nghỉ #${item.leave_id} của ${item.requester_name}.`
        : `Đã từ chối đơn xin nghỉ #${item.leave_id} của ${item.requester_name}.`
    );
  };

  const openShiftChangeReviewModal = (item, action) => {
    setShiftChangeReviewError("");
    setShiftChangeReviewModal({
      item,
      action,
      admin_note: "",
    });
  };

  const handleConfirmShiftChangeReview = async (e) => {
    e.preventDefault();
    if (!shiftChangeReviewModal || shiftChangeBusy) return;

    const { item, action, admin_note } = shiftChangeReviewModal;
    const note = admin_note.trim();
    if (action === "REJECTED" && !note) {
      setShiftChangeReviewError("Vui lòng nhập lý do từ chối.");
      return;
    }

    setShiftChangeBusy(true);
    setShiftChangeReviewError("");
    try {
      const res = await api.patch(
        `/admin/shift-change-requests/${item.request_id}/review`,
        {
          status: action,
          admin_note: note || undefined,
        }
      );
      if (!res.data?.success) {
        throw new Error(
          res.data?.message || "Không thể xử lý yêu cầu đổi ca."
        );
      }
      setShiftChangeReviewModal(null);
      setNotice(
        action === "APPROVED"
          ? `Đã duyệt yêu cầu đổi ca #${item.request_id}.`
          : `Đã từ chối yêu cầu đổi ca #${item.request_id}.`
      );
      await loadShiftChanges();
      if (action === "APPROVED") reload();
    } catch (err) {
      setShiftChangeReviewError(
        getError(err, "Không thể xử lý yêu cầu đổi ca.")
      );
    } finally {
      setShiftChangeBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-800">
            <CalendarIcon className="text-[#004282]" /> Quản lý lịch làm việc & phân ca
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi lịch trực theo từng khoa/phòng hoặc theo nhân viên, hỗ trợ phân ca đột xuất và lặp lại theo ngày/tuần.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab("CALENDAR")}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "CALENDAR"
                  ? "bg-[#004282] text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <CalendarIcon size={14} /> Lịch phân ca
            </button>
            <button
              type="button"
              onClick={() => {
                setLeaveRequests(readLeaveRequests());
                setActiveTab("LEAVES");
              }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "LEAVES"
                  ? "bg-[#004282] text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <CalendarOff size={14} /> Đơn xin nghỉ
              {pendingLeaveCount > 0 && (
                <span className="ml-0.5 rounded-full bg-rose-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {pendingLeaveCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("SHIFT_CHANGES");
                loadShiftChanges();
              }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "SHIFT_CHANGES"
                  ? "bg-[#004282] text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              <ArrowLeftRight size={14} /> Yêu cầu đổi ca
              {pendingShiftChangeCount > 0 && (
                <span className="ml-0.5 rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {pendingShiftChangeCount}
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setLeaveRequests(readLeaveRequests());
              if (activeTab === "SHIFT_CHANGES") loadShiftChanges();
              else reload();
            }}
            disabled={calendarLoading || shiftChangeLoading}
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

      {/* ================= CALENDAR VIEW ================= */}
      {activeTab === "CALENDAR" && (
      <div className="space-y-4">
          {/* Scope selector: Khoa -> Phòng OR Nhân viên + Month controls */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Switch between Room view & Staff view */}
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setCalendarScope("ROOM")}
                  className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    calendarScope === "ROOM"
                      ? "bg-white text-[#004282] shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <DoorOpen size={16} /> Lịch theo Khoa & Phòng
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarScope("STAFF")}
                  className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    calendarScope === "STAFF"
                      ? "bg-white text-[#004282] shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <User size={16} /> Lịch theo Nhân viên
                </button>
              </div>

              {/* Month Navigation */}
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
                  value={monthInputValue}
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

            {/* Selectors row */}
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {/* Step 1: Select Khoa */}
              <label className="block text-xs font-semibold text-slate-700">
                <span className="flex items-center gap-1.5 mb-1">
                  <Building2 size={14} className="text-[#004282]" />
                  {calendarScope === "ROOM" ? "1. Chọn Khoa *" : "Lọc nhân viên theo Khoa"}
                </span>
                <select
                  value={selectedDeptId}
                  onChange={(e) => handleSelectDept(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800"
                >
                  <option value="">
                    {calendarScope === "ROOM" ? "Tất cả các khoa" : "Tất cả nhân viên toàn viện"}
                  </option>
                  {departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.department_name}
                    </option>
                  ))}
                </select>
              </label>

              {/* Step 2: Select Phòng OR Nhân viên */}
              {calendarScope === "ROOM" ? (
                <label className="block text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1.5 mb-1">
                    <DoorOpen size={14} className="text-[#004282]" />
                    2. Chọn Phòng làm việc *
                  </span>
                  <select
                    value={selectedRoomId}
                    onChange={(e) => setSelectedRoomId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800"
                  >
                    {roomsInSelectedDept.length === 0 ? (
                      <option value="">Khoa này chưa có phòng</option>
                    ) : (
                      roomsInSelectedDept.map((r) => (
                        <option key={r.room_id} value={r.room_id}>
                          {r.room_number} — {r.room_name} ({r.room_type})
                        </option>
                      ))
                    )}
                  </select>
                </label>
              ) : (
                <label className="block text-xs font-semibold text-slate-700">
                  <span className="flex items-center gap-1.5 mb-1">
                    <User size={14} className="text-[#004282]" />
                    Chọn Nhân viên *
                  </span>
                  <select
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800"
                  >
                    {staffForScopeSelector.length === 0 ? (
                      <option value="">Không có nhân viên trong khoa</option>
                    ) : (
                      staffForScopeSelector.map((s) => (
                        <option key={s.staff_id} value={s.staff_id}>
                          {s.full_name} — {s.department_name} ({s.role})
                        </option>
                      ))
                    )}
                  </select>
                </label>
              )}

              {/* Context summary & shift legend */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-col justify-center">
                <div className="text-xs font-semibold text-slate-700">
                  {calendarScope === "ROOM" && selectedRoomObj
                    ? `Phòng ${selectedRoomObj.room_number} — ${selectedRoomObj.room_name}`
                    : calendarScope === "STAFF" && selectedStaffObj
                      ? `${selectedStaffObj.full_name} (${selectedStaffObj.department_name})`
                      : "Chưa chọn đối tượng xem lịch"}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                  <span>
                    Tổng số ca trong tháng: <strong className="text-[#004282]">{monthSchedules.length}</strong>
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
            </div>
          </div>

          {/* Monthly Calendar Grid */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {/* Weekday headers */}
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

            {calendarLoading ? (
              <div className="p-12 text-center text-sm text-slate-500">
                Đang tải lịch trực tháng {pad2(currentMonth.monthIndex0 + 1)}/{currentMonth.year}...
              </div>
            ) : (
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
                {monthCells.map((cell) => {
                  const dayItems = schedulesByDate.get(cell.ymd) || [];
                  const isToday = cell.ymd === todayYmd;
                  const isPast = cell.ymd < todayYmd;
                  const isTodayFullyLocked =
                    isToday && shifts.length > 0 && !hasUpcomingShiftToday;
                  const dayNoteText = dayNotes[getDayNoteKey(cell.ymd)] || "";
                  const approvedLeaves =
                    calendarScope === "STAFF" && selectedStaffObj
                      ? getApprovedLeavesForDate(leaveRequests, {
                          staffId: selectedStaffObj.staff_id,
                          userId: selectedStaffObj.user_id,
                          ymd: cell.ymd,
                        })
                      : [];
                  const staffOnLeave = approvedLeaves.length > 0;

                  return (
                    <div
                      key={cell.ymd}
                      className={`min-h-[146px] p-2 flex flex-col transition ${
                        !cell.inCurrentMonth
                          ? "bg-slate-50/70"
                          : isToday
                            ? "bg-blue-50/35"
                            : isPast
                              ? "bg-slate-50/50"
                              : "bg-white"
                      }`}
                    >
                      {/* Day header */}
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-1">
                          <span
                            className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                              isToday
                                ? "bg-[#004282] text-white"
                                : cell.inCurrentMonth
                                  ? isPast
                                    ? "text-slate-500"
                                    : "text-slate-800"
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

                        {isPast || isTodayFullyLocked ? (
                          <span
                            title={
                              isPast
                                ? "Ngày quá khứ đã khóa phân ca"
                                : "Tất cả các ca hôm nay đã bắt đầu"
                            }
                            className="p-1 text-slate-300"
                          >
                            <Lock size={12} />
                          </span>
                        ) : (
                          cell.inCurrentMonth && (
                            <button
                              type="button"
                              onClick={() => openCreateModal(cell.ymd)}
                              title={`Phân ca ngày ${cell.ymd}`}
                              className="p-1 rounded-md text-slate-400 hover:bg-blue-50 hover:text-[#004282] transition"
                            >
                              <Plus size={14} />
                            </button>
                          )
                        )}
                      </div>

                      {/* Shifts in this day */}
                      <div className="space-y-1 flex-1">
                        {staffOnLeave && (
                          <div className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 flex items-center gap-1">
                            <CalendarOff size={11} className="shrink-0" />
                            <span className="truncate">Đã duyệt nghỉ</span>
                          </div>
                        )}
                        {dayItems.map((item) => {
                          const badge = getShiftBadgeStyle(item.shift_name, item.start_time);
                          const shiftLocked = isShiftInPast(cell.ymd, item.start_time);
                          return (
                            <button
                              key={item.staff_shift_id}
                              type="button"
                              onClick={() => openEditModal(item.staff_shift_id)}
                              className={`w-full text-left rounded-lg border px-2 py-1 text-[11px] leading-tight transition ${badge.wrapper}`}
                              title={
                                shiftLocked
                                  ? "Nhấn để xem chi tiết (ca đã bắt đầu, đã khóa chỉnh sửa)"
                                  : "Nhấn để sửa hoặc xóa ca trực"
                              }
                            >
                              <div className="flex items-center gap-1 font-semibold">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.dot}`} />
                                <span className="truncate">{item.shift_name}</span>
                                <span className={`ml-auto font-mono text-[10px] shrink-0 ${badge.timeText}`}>
                                  {formatTime(item.start_time)}–{formatTime(item.end_time)}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-slate-700 font-medium">
                                {calendarScope === "ROOM"
                                  ? item.full_name
                                  : `${item.room_number} • ${item.room_name}`}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Daily note (available on ALL days: past, today, future) */}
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
                        <span className="truncate">
                          {dayNoteText || "Ghi chú..."}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
      </div>
      )}

      {/* ================= LEAVE REQUESTS APPROVAL TAB ================= */}
      {activeTab === "LEAVES" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 text-amber-600 mt-0.5" />
            <span>
              Danh sách đơn xin nghỉ đang dùng dữ liệu tạm trên trình duyệt. Các thay đổi chỉ khả dụng trên thiết bị và trình duyệt hiện tại.
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[
                { key: "ALL", label: `Tất cả (${leaveRequests.length})` },
                {
                  key: "PENDING",
                  label: `Chờ duyệt (${leaveRequests.filter((r) => r.status === "PENDING").length})`,
                },
                {
                  key: "APPROVED",
                  label: `Đã duyệt (${leaveRequests.filter((r) => r.status === "APPROVED").length})`,
                },
                {
                  key: "REJECTED",
                  label: `Từ chối (${leaveRequests.filter((r) => r.status === "REJECTED").length})`,
                },
                {
                  key: "CANCELLED",
                  label: `Đã hủy (${leaveRequests.filter((r) => r.status === "CANCELLED").length})`,
                },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setLeaveStatusFilter(opt.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    leaveStatusFilter === opt.key
                      ? "bg-[#004282] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Mã</th>
                  <th className="px-4 py-3">Nhân viên</th>
                  <th className="px-4 py-3">Loại & Thời gian nghỉ</th>
                  <th className="px-4 py-3">Lý do & Người thay thế</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Xét duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeaveRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      Không có đơn xin nghỉ nào trong mục này.
                    </td>
                  </tr>
                ) : (
                  filteredLeaveRequests.map((item) => {
                    const statusMeta =
                      LEAVE_STATUS_META[item.status] || LEAVE_STATUS_META.PENDING;
                    return (
                      <tr key={item.leave_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          #{item.leave_id}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">
                            {item.requester_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.requester_role}
                            {item.department_name ? ` • ${item.department_name}` : ""}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-semibold text-slate-800">
                            {getLeaveTypeLabel(item.leave_type)}
                          </div>
                          {item.mode === "SHIFT" ? (
                            <div className="text-[#004282] mt-0.5">
                              Ngày {item.shift_work_date} • {item.shift_label}
                              {item.room_label ? ` (${item.room_label})` : ""}
                            </div>
                          ) : (
                            <div className="text-[#004282] mt-0.5">
                              {item.from_date === item.to_date
                                ? `Ngày ${item.from_date}`
                                : `${item.from_date} → ${item.to_date}`}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                          <p className="text-slate-800">{item.reason}</p>
                          {item.suggested_replacement && (
                            <p className="text-slate-500 mt-0.5">
                              Đề xuất thay: <strong>{item.suggested_replacement}</strong>
                            </p>
                          )}
                          {item.replacement_staff_name && (
                            <p className="text-emerald-700 mt-0.5">
                              Người thay: <strong>{item.replacement_staff_name}</strong>
                            </p>
                          )}
                          {item.admin_note && (
                            <p className="text-slate-500 mt-0.5 italic">
                              Ghi chú: {item.admin_note}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {item.status === "PENDING" ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openReviewModal(item, "APPROVED")}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CheckCircle2 size={13} /> Duyệt
                              </button>
                              <button
                                type="button"
                                onClick={() => openReviewModal(item, "REJECTED")}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <XCircle size={13} /> Từ chối
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Đã xử lý</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= SHIFT CHANGE REQUEST APPROVAL TAB ================= */}
      {activeTab === "SHIFT_CHANGES" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-800">
                  Yêu cầu đổi ca của bác sĩ
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Duyệt hoặc từ chối yêu cầu; khi duyệt, hệ thống cập nhật lịch trực trong transaction.
                </p>
              </div>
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
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Mã / Bác sĩ</th>
                  <th className="px-4 py-3">Ca hiện tại</th>
                  <th className="px-4 py-3">Ca đề xuất</th>
                  <th className="px-4 py-3">Lý do</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Xét duyệt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shiftChangeLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      Đang tải yêu cầu đổi ca...
                    </td>
                  </tr>
                ) : filteredShiftChanges.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      Không có yêu cầu đổi ca trong mục này.
                    </td>
                  </tr>
                ) : (
                  filteredShiftChanges.map((item) => {
                    const statusMeta =
                      SHIFT_CHANGE_STATUS_META[item.status] ||
                      SHIFT_CHANGE_STATUS_META.PENDING;
                    return (
                      <tr key={item.request_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-mono text-xs text-slate-500">
                            #{item.request_id}
                          </div>
                          <div className="font-semibold text-slate-800">
                            {item.requester_name}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <div>{formatDate(item.current_work_date)}</div>
                          <div className="font-semibold text-[#004282]">
                            {item.current_shift_name}
                          </div>
                          <div>{item.current_room_name}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {item.target_staff_shift_id ? (
                            <>
                              <div className="font-semibold text-slate-800">
                                Đổi chéo với {item.target_doctor_name}
                              </div>
                              <div>{formatDate(item.target_work_date)}</div>
                              <div>
                                {item.target_shift_name} • {item.target_room_name}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="font-semibold text-slate-800">
                                Chuyển sang ca mới
                              </div>
                              <div>{formatDate(item.desired_work_date)}</div>
                              <div>
                                {item.desired_shift_name} •{" "}
                                {item.desired_room_name || "Giữ phòng hiện tại"}
                              </div>
                            </>
                          )}
                        </td>
                        <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                          <p className="text-slate-800">{item.reason}</p>
                          {item.admin_note && (
                            <p className="mt-1 italic text-slate-500">
                              Ghi chú: {item.admin_note}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusMeta.badge}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {item.status === "PENDING" ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openShiftChangeReviewModal(item, "APPROVED")
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CheckCircle2 size={13} /> Duyệt
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openShiftChangeReviewModal(item, "REJECTED")
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <XCircle size={13} /> Từ chối
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Đã xử lý
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= SHIFT CHANGE REVIEW MODAL ================= */}
      {shiftChangeReviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
            <div
              className={`flex items-center justify-between rounded-t-2xl p-4 text-white ${
                shiftChangeReviewModal.action === "APPROVED"
                  ? "bg-emerald-700"
                  : "bg-rose-700"
              }`}
            >
              <h2 className="font-bold flex items-center gap-2">
                {shiftChangeReviewModal.action === "APPROVED" ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <XCircle size={18} />
                )}
                {shiftChangeReviewModal.action === "APPROVED"
                  ? `Duyệt yêu cầu đổi ca #${shiftChangeReviewModal.item.request_id}`
                  : `Từ chối yêu cầu đổi ca #${shiftChangeReviewModal.item.request_id}`}
              </h2>
              <button
                type="button"
                disabled={shiftChangeBusy}
                onClick={() => setShiftChangeReviewModal(null)}
              >
                <X size={20} />
              </button>
            </div>
            <form
              onSubmit={handleConfirmShiftChangeReview}
              className="space-y-4 p-5 text-sm"
            >
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <p>
                  Bác sĩ:{" "}
                  <strong>{shiftChangeReviewModal.item.requester_name}</strong>
                </p>
                <p className="mt-1">
                  Lý do: {shiftChangeReviewModal.item.reason}
                </p>
              </div>

              {shiftChangeReviewError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
                  {shiftChangeReviewError}
                </div>
              )}

              <label className="block font-medium text-slate-700">
                Ghi chú của Admin
                <textarea
                  rows={3}
                  value={shiftChangeReviewModal.admin_note}
                  onChange={(e) =>
                    setShiftChangeReviewModal((prev) => ({
                      ...prev,
                      admin_note: e.target.value,
                    }))
                  }
                  placeholder={
                    shiftChangeReviewModal.action === "APPROVED"
                      ? "Ghi chú khi duyệt (tùy chọn)..."
                      : "Nhập lý do từ chối..."
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={shiftChangeBusy}
                  onClick={() => setShiftChangeReviewModal(null)}
                  className="rounded-lg border px-4 py-2 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={shiftChangeBusy}
                  className={`rounded-lg px-4 py-2 font-semibold text-white ${
                    shiftChangeReviewModal.action === "APPROVED"
                      ? "bg-emerald-700 hover:bg-emerald-800"
                      : "bg-rose-700 hover:bg-rose-800"
                  } disabled:opacity-50`}
                >
                  {shiftChangeBusy
                    ? "Đang xử lý..."
                    : shiftChangeReviewModal.action === "APPROVED"
                      ? "Xác nhận duyệt"
                      : "Xác nhận từ chối"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= REVIEW LEAVE REQUEST MODAL ================= */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl">
            <div
              className={`flex items-center justify-between rounded-t-2xl p-4 text-white ${
                reviewModal.action === "APPROVED" ? "bg-emerald-700" : "bg-rose-700"
              }`}
            >
              <h2 className="font-bold flex items-center gap-2">
                {reviewModal.action === "APPROVED" ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <XCircle size={18} />
                )}
                {reviewModal.action === "APPROVED"
                  ? `Duyệt đơn xin nghỉ #${reviewModal.item.leave_id}`
                  : `Từ chối đơn xin nghỉ #${reviewModal.item.leave_id}`}
              </h2>
              <button type="button" onClick={() => setReviewModal(null)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleConfirmReview} className="space-y-4 p-5 text-sm">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <div>
                  Nhân viên: <strong>{reviewModal.item.requester_name}</strong>
                </div>
                <div>Lý do: {reviewModal.item.reason}</div>
              </div>

              {reviewModal.action === "APPROVED" && (
                <label className="block font-medium text-slate-700">
                  Phân công người trực thay (tùy chọn)
                  <input
                    type="text"
                    list="staff-replacement-options"
                    value={reviewModal.replacement_staff_name}
                    onChange={(e) =>
                      setReviewModal((prev) => ({
                        ...prev,
                        replacement_staff_name: e.target.value,
                      }))
                    }
                    placeholder="Chọn hoặc nhập tên nhân viên trực thay..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <datalist id="staff-replacement-options">
                    {staffList.map((s) => (
                      <option
                        key={s.staff_id}
                        value={`${s.full_name} (${s.department_name})`}
                      />
                    ))}
                  </datalist>
                </label>
              )}

              <label className="block font-medium text-slate-700">
                Ghi chú của Admin
                <textarea
                  rows={3}
                  value={reviewModal.admin_note}
                  onChange={(e) =>
                    setReviewModal((prev) => ({ ...prev, admin_note: e.target.value }))
                  }
                  placeholder={
                    reviewModal.action === "APPROVED"
                      ? "Ghi chú bàn giao công việc / lịch hẹn..."
                      : "Nhập lý do từ chối..."
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="rounded-xl border px-4 py-2 text-sm hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${
                    reviewModal.action === "APPROVED"
                      ? "bg-emerald-700 hover:bg-emerald-800"
                      : "bg-rose-700 hover:bg-rose-800"
                  }`}
                >
                  {reviewModal.action === "APPROVED" ? "Xác nhận duyệt" : "Xác nhận từ chối"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= CREATE / EDIT SCHEDULE MODAL (Google Calendar style) ================= */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl my-8">
            <div className="flex items-center justify-between rounded-t-2xl bg-[#004282] p-4 text-white">
              <h2 className="font-bold flex items-center gap-2">
                {isEditingLocked ? <Lock size={18} /> : <CalendarIcon size={18} />}
                {editingId === null
                  ? "Phân ca làm việc (Đột xuất / Lặp lại)"
                  : isEditingLocked
                    ? `Chi tiết lịch trực #${editingId} (Đã khóa)`
                    : `Chỉnh sửa lịch trực #${editingId}`}
              </h2>
              <button type="button" disabled={busy} onClick={() => setModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-5 text-sm">
              {isEditingLocked && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
                  <Lock size={14} className="shrink-0 text-amber-600" />
                  <span>
                    Ca trực đã bắt đầu hoặc thuộc các ngày trong quá khứ chỉ được xem, không cho phép chỉnh sửa hay xóa.
                  </span>
                </div>
              )}

              {formError && (
                <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-red-700">
                  {formError}
                </div>
              )}

              {batchReport && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-amber-900">
                    Kết quả phân ca lặp: Thành công {batchReport.succeeded.length} ngày, thất bại{" "}
                    {batchReport.failed.length} ngày.
                  </p>
                  <ul className="max-h-28 overflow-y-auto list-disc pl-4 text-amber-800 space-y-0.5">
                    {batchReport.failed.map((f) => (
                      <li key={f.date}>
                        <strong>{f.date}</strong>: {f.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Department & Room selection */}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block font-medium text-slate-700">
                  Khoa / Bộ phận
                  <select
                    disabled={isEditingLocked}
                    value={form.department_id}
                    onChange={(e) => handleModalDeptChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Tất cả các khoa</option>
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block font-medium text-slate-700">
                  Phòng làm việc *
                  <select
                    required
                    disabled={isEditingLocked}
                    value={form.room_id}
                    onChange={(e) => setForm((p) => ({ ...p, room_id: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Chọn phòng</option>
                    {modalRooms.map((r) => (
                      <option key={r.room_id} value={r.room_id}>
                        {r.room_number} — {r.room_name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Staff & Shift */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-slate-700">Bác sĩ *</label>
                  </div>
                  <select
                    required
                    disabled={isEditingLocked}
                    value={form.staff_id}
                    onChange={(e) => setForm((p) => ({ ...p, staff_id: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Chọn bác sĩ</option>
                    {modalStaff.map((s) => (
                      <option key={s.staff_id} value={s.staff_id}>
                        {s.full_name} ({s.department_name})
                      </option>
                    ))}
                  </select>
                </div>

                <label className="block font-medium text-slate-700">
                  Ca trực *
                  <select
                    required
                    disabled={isEditingLocked}
                    value={form.shift_id}
                    onChange={(e) => setForm((p) => ({ ...p, shift_id: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">Chọn ca trực</option>
                    {shifts.map((sh) => {
                      const shiftDisabled =
                        !isEditingLocked &&
                        previewDates.some((d) => isShiftInPast(d, sh.start_time));
                      return (
                        <option
                          key={sh.shift_id}
                          value={sh.shift_id}
                          disabled={shiftDisabled}
                        >
                          {sh.shift_name} ({formatTime(sh.start_time)} - {formatTime(sh.end_time)})
                          {shiftDisabled ? " (Đã qua)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </label>
              </div>

              {/* Recurrence selector (Create mode) or Single Date (Edit mode) */}
              {editingId !== null ? (
                <label className="block font-medium text-slate-700">
                  Ngày làm việc *
                  <input
                    required
                    disabled={isEditingLocked}
                    min={isEditingLocked ? undefined : minAssignableDate}
                    type="date"
                    value={form.work_date}
                    onChange={(e) => setForm((p) => ({ ...p, work_date: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </label>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-slate-800">
                    <Repeat size={15} className="text-[#004282]" />
                    Kiểu phân ca (Google Calendar)
                  </div>

                  {/* Recurrence Mode Tabs */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "SINGLE", label: "Đột xuất (1 ngày)", icon: Clock },
                      { id: "DAILY", label: "Lặp theo ngày", icon: Repeat },
                      { id: "WEEKLY", label: "Lặp theo tuần", icon: CalendarIcon },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = form.recurrence_type === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({ ...p, recurrence_type: opt.id }))
                          }
                          className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                            active
                              ? "border-[#004282] bg-[#004282] text-white"
                              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          <Icon size={13} />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {form.recurrence_type === "SINGLE" ? (
                    <label className="block font-medium text-slate-700">
                      Ngày trực *
                      <input
                        required
                        min={minAssignableDate}
                        type="date"
                        value={form.work_date}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, work_date: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </label>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="block font-medium text-slate-700 text-xs">
                          Từ ngày *
                          <input
                            required
                            min={minAssignableDate}
                            type="date"
                            value={form.start_date}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, start_date: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                          />
                        </label>

                        <label className="block font-medium text-slate-700 text-xs">
                          Đến ngày *
                          <input
                            required
                            min={minAssignableDate}
                            type="date"
                            value={form.end_date}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, end_date: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                          />
                        </label>

                        <label className="block font-medium text-slate-700 text-xs">
                          {form.recurrence_type === "DAILY"
                            ? "Lặp lại mỗi (ngày)"
                            : "Lặp lại mỗi (tuần)"}
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={form.interval}
                            onChange={(e) =>
                              setForm((p) => ({ ...p, interval: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                          />
                        </label>
                      </div>

                      {form.recurrence_type === "WEEKLY" && (
                        <div>
                          <span className="block text-xs font-medium text-slate-700 mb-1.5">
                            Lặp vào các thứ trong tuần *
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {WEEKDAYS_MON_FIRST.map((w) => {
                              const checked = form.weekdays.includes(w.dow);
                              return (
                                <button
                                  key={w.dow}
                                  type="button"
                                  onClick={() => toggleWeekday(w.dow)}
                                  className={`w-10 h-9 rounded-lg border text-xs font-bold transition ${
                                    checked
                                      ? "border-[#004282] bg-[#004282] text-white"
                                      : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                                  }`}
                                >
                                  {w.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Preview generated dates */}
                      <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-600">
                        {previewDates.length === 0 ? (
                          <span className="text-rose-600">
                            Chưa có ngày nào khớp điều kiện lặp.
                          </span>
                        ) : previewDates.length > MAX_BATCH_DATES ? (
                          <span className="text-rose-600">
                            Vượt quá giới hạn {MAX_BATCH_DATES} ngày/lần tạo. Vui lòng thu hẹp khoảng ngày.
                          </span>
                        ) : (
                          <div>
                            <span className="font-semibold text-[#004282]">
                              Sẽ phân ca cho {previewDates.length} ngày:
                            </span>{" "}
                            <span className="text-slate-600">
                              {previewDates.slice(0, 8).join(", ")}
                              {previewDates.length > 8
                                ? `, ... (+${previewDates.length - 8} ngày)`
                                : ""}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-between pt-2">
                <div>
                  {editingId !== null && !isEditingLocked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleDelete(
                          editingId,
                          `#${editingId}`,
                          editingOriginalDate,
                          editingOriginalStartTime
                        )
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 size={15} /> Xóa ca này
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border px-4 py-2 hover:bg-slate-50"
                  >
                    {isEditingLocked ? "Đóng" : "Hủy"}
                  </button>
                  {!isEditingLocked && (
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#004282] px-4 py-2 font-semibold text-white hover:bg-[#003366] disabled:opacity-50"
                    >
                      {busy
                        ? "Đang lưu..."
                        : editingId === null && previewDates.length > 1
                          ? `Lưu ${Math.min(previewDates.length, MAX_BATCH_DATES)} ca trực`
                          : "Lưu lịch trực"}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= DAILY NOTE MODAL ================= */}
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
                Đối tượng: <strong className="text-slate-800">{noteModal.scopeLabel}</strong>
              </div>
              <label className="block font-medium text-slate-700">
                Nội dung ghi chú
                <textarea
                  rows={4}
                  value={noteModal.text}
                  onChange={(e) =>
                    setNoteModal((prev) => ({ ...prev, text: e.target.value }))
                  }
                  placeholder="Nhập ghi chú điều phối, lưu ý bàn giao, nghỉ phép hoặc bảo trì phòng..."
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
