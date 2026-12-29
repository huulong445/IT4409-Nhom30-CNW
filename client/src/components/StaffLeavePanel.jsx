import api from "../services/api";
import React, { useMemo, useState, useCallback, useEffect, useRef } from "react";
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { addDaysYmd, getTodayYmd } from "../utils/scheduleCalendar";
import {
  LEAVE_STATUS_META,
  LEAVE_TYPES,
  cancelLeaveRequest,
  createLeaveRequest,
  getLeaveTypeLabel,
  readLeaveRequests,
} from "../utils/leaveRequests";

const formatDate = (value) => (value ? String(value).slice(0, 10) : "—");
const formatTime = (value) => (value ? String(value).slice(0, 5) : "");

export default function StaffLeavePanel({
  user,
  shifts = null,
  externalOpenRequest = null,
  onClearExternalOpen = null,
  onLeaveListChange = null,
}) {
  const todayYmd = useMemo(() => getTodayYmd(), []);
  const tomorrowYmd = useMemo(() => addDaysYmd(todayYmd, 1), [todayYmd]);

  const [requests, setRequests] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const [ownShifts, setOwnShifts] = useState([]);
  const [scheduleError, setScheduleError] = useState("");
  const needsShifts = shifts === null;
  useEffect(() => {
    if (!needsShifts) return;
    const controller = new AbortController();
    api.get("/leave-requests/schedules", { signal: controller.signal })
      .then(({ data }) => setOwnShifts(data.data))
      .catch(() => {
        if (!controller.signal.aborted) setScheduleError("Không tải được ca trực. Bạn vẫn có thể xin nghỉ theo ngày.");
      });
    return () => controller.abort();
  }, [needsShifts, user?.user_id]);

  const upcomingShifts = useMemo(
    () =>
      (shifts ?? ownShifts)
        .filter((item) => formatDate(item.work_date) > todayYmd)
        .sort((a, b) =>
          `${formatDate(a.work_date)} ${a.start_time}`.localeCompare(
            `${formatDate(b.work_date)} ${b.start_time}`,
          ),
        ),
    [shifts, ownShifts, todayYmd],
  );

  const [form, setForm] = useState(() => ({
    mode: "RANGE", // 'SHIFT' | 'RANGE'
    staff_shift_id: "",
    from_date: tomorrowYmd,
    to_date: tomorrowYmd,
    leave_type: "ANNUAL",
    suggested_replacement: "",
    reason: "",
  }));

  const currentUserId = user?.user_id ?? user?.id ?? null;
  const [loadError, setLoadError] = useState("");
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const ticket = ++version.current;
    try {
      const rows = await readLeaveRequests();
      if (version.current !== ticket) return;
      setRequests(rows);
      onLeaveListChange?.(rows);
      setLoadError("");
    } catch (err) {
      if (ticket === version.current) setLoadError(err.response?.data?.message || "Không tải được đơn nghỉ.");
    }
  }, [onLeaveListChange]);
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      version.current++;
      window.removeEventListener("focus", refresh);
    };
  }, [refresh, currentUserId]);

  const myRequests = useMemo(
    () =>
      requests.filter((item) => {
        if (currentUserId != null && item.user_id != null) {
          return Number(item.user_id) === Number(currentUserId);
        }
        return item.requester_username === user?.username;
      }),
    [requests, currentUserId, user?.username],
  );

  // Sync external prefill trigger (e.g. clicking "Xin nghỉ ca này" from shift detail modal)
  const effectiveOpen = modalOpen || Boolean(externalOpenRequest);
  const activeShiftPrefill = externalOpenRequest?.staff_shift_id
    ? String(externalOpenRequest.staff_shift_id)
    : form.staff_shift_id;
  const activeMode = externalOpenRequest?.staff_shift_id ? "SHIFT" : form.mode;

  const openModal = (mode = upcomingShifts.length > 0 ? "SHIFT" : "RANGE") => {
    setFormError("");
    setForm({
      mode,
      staff_shift_id: upcomingShifts[0]
        ? String(upcomingShifts[0].staff_shift_id)
        : "",
      from_date: tomorrowYmd,
      to_date: tomorrowYmd,
      leave_type: "ANNUAL",
      suggested_replacement: "",
      reason: "",
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setFormError("");
    if (onClearExternalOpen) onClearExternalOpen();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      await submit();
    } catch (err) {
      setFormError(err.response?.data?.message || "Không gửi được đơn nghỉ.");
    }
  };

  const submit = async () => {
    setFormError("");
    setNotice("");

    const trimmedReason = form.reason.trim();
    if (!trimmedReason) {
      setFormError("Vui lòng nhập lý do xin nghỉ.");
      return;
    }

    if (activeMode === "SHIFT") {
      const targetShift = upcomingShifts.find(
        (s) => String(s.staff_shift_id) === String(activeShiftPrefill),
      );
      if (!targetShift) {
        setFormError("Vui lòng chọn một ca trực sắp tới hợp lệ.");
        return;
      }

      await createLeaveRequest({
        mode: "SHIFT", staff_shift_id: targetShift.staff_shift_id,
        leave_type: form.leave_type, suggested_replacement: form.suggested_replacement,
        reason: trimmedReason,
      });
      await refresh();
      closeModal();
      setNotice("Đã ghi nhận đơn xin nghỉ ca trực, đang chờ duyệt.");
      return;
    }

    if (!form.from_date || !form.to_date) {
      setFormError("Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc.");
      return;
    }
    if (form.from_date <= todayYmd) {
      setFormError("Ngày bắt đầu xin nghỉ phải từ ngày mai trở đi.");
      return;
    }
    if (form.from_date > form.to_date) {
      setFormError("Ngày bắt đầu không được sau ngày kết thúc.");
      return;
    }

    await createLeaveRequest({
      mode: "RANGE", from_date: form.from_date, to_date: form.to_date,
      leave_type: form.leave_type, suggested_replacement: form.suggested_replacement,
      reason: trimmedReason,
    });
    await refresh();
    closeModal();
    setNotice("Đã ghi nhận đơn xin nghỉ phép, đang chờ duyệt.");
  };

  const handleCancel = async (leaveId) => {
    if (!window.confirm("Bạn chắc chắn muốn hủy đơn xin nghỉ này?")) return;
    try {
      await cancelLeaveRequest(leaveId);
      await refresh();
    } catch (err) {
      setLoadError(err.response?.data?.message || "Không hủy được đơn.");
      return;
    }
    setNotice(`Đã hủy đơn xin nghỉ #${leaveId}.`);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
            <CalendarOff size={18} className="text-[#004282]" />
            Đơn xin nghỉ phép / Nghỉ ca trực
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Gửi yêu cầu xin nghỉ theo ca trực cụ thể hoặc theo khoảng ngày để
            Admin sắp xếp người thay thế.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            openModal(upcomingShifts.length > 0 ? "SHIFT" : "RANGE")
          }
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#004282] px-4 py-2 text-sm font-semibold text-white hover:bg-[#003366] transition"
        >
          <Plus size={16} /> Tạo đơn xin nghỉ
        </button>
      </div>

      {/* <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
        <AlertCircle size={15} className="shrink-0 text-amber-600 mt-0.5" />
        <span>
          Chức năng xin nghỉ đang dùng dữ liệu tạm trên trình duyệt. Các đơn sẽ chỉ khả dụng trên thiết bị và trình duyệt hiện tại.
        </span>
      </div> */}

      <button type="button" className="text-sm text-blue-700" onClick={refresh}>Tải lại đơn nghỉ</button>
      {scheduleError && <p role="alert">{scheduleError}</p>}
      {loadError && <p className="text-red-700" role="alert">{loadError}</p>}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 size={15} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {myRequests.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
          Bạn chưa gửi đơn xin nghỉ nào.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Mã</th>
                <th className="px-4 py-3">Loại nghỉ</th>
                <th className="px-4 py-3">Thời gian / Ca xin nghỉ</th>
                <th className="px-4 py-3">Lý do & Người đề xuất thay</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {myRequests.map((item) => {
                const statusMeta =
                  LEAVE_STATUS_META[item.status] || LEAVE_STATUS_META.PENDING;
                return (
                  <tr key={item.leave_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      #{item.leave_id}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {getLeaveTypeLabel(item.leave_type)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.mode === "SHIFT" ? (
                        <div>
                          <div className="font-semibold text-[#004282]">
                            Ngày {item.shift_work_date}
                          </div>
                          <div>{item.shift_label}</div>
                          {item.room_label && (
                            <div className="text-slate-500">
                              {item.room_label}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="font-semibold text-[#004282]">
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
                          Đề xuất thay:{" "}
                          <strong>{item.suggested_replacement}</strong>
                        </p>
                      )}
                      {item.replacement_staff_name && (
                        <p className="text-emerald-700 mt-0.5">
                          Admin phân công thay:{" "}
                          <strong>{item.replacement_staff_name}</strong>
                        </p>
                      )}
                      {item.admin_note && (
                        <p className="text-slate-500 mt-0.5 italic">
                          Ghi chú Admin: {item.admin_note}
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
                        <button
                          type="button"
                          onClick={() => handleCancel(item.leave_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 size={13} /> Hủy đơn
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal tạo đơn xin nghỉ */}
      {effectiveOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl my-8">
            <div className="flex items-center justify-between rounded-t-2xl bg-[#004282] p-4 text-white">
              <h3 className="font-bold flex items-center gap-2">
                <CalendarOff size={18} />
                Tạo đơn xin nghỉ
              </h3>
              <button type="button" onClick={closeModal}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5 text-sm">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {formError}
                </div>
              )}

              {/* Mode toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={upcomingShifts.length === 0}
                  onClick={() => {
                    if (onClearExternalOpen) onClearExternalOpen();
                    setForm((prev) => ({
                      ...prev,
                      mode: "SHIFT",
                      staff_shift_id:
                        prev.staff_shift_id ||
                        (upcomingShifts[0]
                          ? String(upcomingShifts[0].staff_shift_id)
                          : ""),
                    }));
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                    activeMode === "SHIFT"
                      ? "border-[#004282] bg-[#004282] text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Clock size={14} /> Nghỉ theo ca trực
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onClearExternalOpen) onClearExternalOpen();
                    setForm((prev) => ({ ...prev, mode: "RANGE" }));
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    activeMode === "RANGE"
                      ? "border-[#004282] bg-[#004282] text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <CalendarOff size={14} /> Nghỉ theo khoảng ngày
                </button>
              </div>

              {activeMode === "SHIFT" ? (
                <label className="block font-medium text-slate-700">
                  Chọn ca trực muốn xin nghỉ *
                  <select
                    required
                    value={activeShiftPrefill}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        staff_shift_id: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Chọn ca sắp tới</option>
                    {upcomingShifts.map((s) => (
                      <option key={s.staff_shift_id} value={s.staff_shift_id}>
                        {formatDate(s.work_date)} — {s.shift_name} (
                        {formatTime(s.start_time)}–{formatTime(s.end_time)}) •{" "}
                        {s.room_name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <label className="block font-medium text-slate-700 text-xs">
                    Từ ngày *
                    <input
                      required
                      min={tomorrowYmd}
                      type="date"
                      value={form.from_date}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          from_date: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block font-medium text-slate-700 text-xs">
                    Đến ngày *
                    <input
                      required
                      min={form.from_date || tomorrowYmd}
                      type="date"
                      value={form.to_date}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          to_date: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block font-medium text-slate-700">
                  Loại nghỉ *
                  <select
                    value={form.leave_type}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        leave_type: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {LEAVE_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block font-medium text-slate-700">
                  Đề xuất người trực thay (tùy chọn)
                  <input
                    type="text"
                    value={form.suggested_replacement}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        suggested_replacement: e.target.value,
                      }))
                    }
                    placeholder="VD: BS. Trần Văn B"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>

              <label className="block font-medium text-slate-700">
                Lý do xin nghỉ *
                <textarea
                  required
                  rows={3}
                  value={form.reason}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder="Nêu rõ lý do xin nghỉ..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#004282] px-4 py-2 text-sm font-semibold text-white hover:bg-[#003366]"
                >
                  Gửi đơn xin nghỉ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
